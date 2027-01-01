import { useCallback, useMemo, useState } from "react";
import dayjs from "dayjs";
import { apiFetch } from "../utils/session";
import type { SupplierCreditNotePrintData } from "../components/Transaction/SupplierCreditNote/SupplierCreditNotePrint";
import { getDocTypeNo } from "../utils/docTypeNo";
import { getLoginYearDate } from "../utils/loginYearDate";
import type { AttachmentSaveRow } from "../components/common/AttachPopup";

/* document type of the Supplier Credit Note (same as the backend DOC_TYPE) */
export const SUPPLIER_CREDIT_NOTE_DOC_TYPE = "SCN";

const API_URL = import.meta.env.VITE_API_URL;
const BASE = "/supplier-credit-note";
/* read only: the Supplier Invoice whose lines can be copied (SI Entry No.) */
const SOURCE_BASE = "/supplier-invoice";

/* ---------- types ---------- */

export type SupplierCreditNoteHeader = {
  brId: string;
  docNo: string;
  date: string; // "DD-MM-YYYY"
  supplierId: string;
  miscSupplierId: string;
  supInvNo: string;
  supInvDate: string; // "DD-MM-YYYY" or ""
  note: string;
  siNo: string; // SI Entry No.
};

export type SupplierCreditNoteRow = {
  /** line no. of a saved line (its database key); absent on a row that is not saved yet */
  slNo?: number;
  accountId: string;
  accountName: string;
  ccId: string;
  vatSlab: string;
  vatPercent: string;
  amountExclVat: string;
  vatAmt: string;
  amountInclVat: string;
  /** the line's own description */
  description: string;
};

export type BranchLookup = { id: string; name: string };
export type PartyLookup = { id: string; name: string };
/* haveCc = the account takes a cost centre (fhavecc), as in Receipt / Payment */
export type AccountLookup = { id: string; name: string; haveCc: boolean };
export type CostCenterLookup = { id: string; name: string };
export type VatSlabLookup = {
  id: string;
  description: string;
  vatPer: string;
};

export type LoadedInvoice = {
  header: SupplierCreditNoteHeader;
  rows: SupplierCreditNoteRow[];
  savedBy?: string;
  modifiedBy?: string;
};

export type SaveInvoiceArgs = {
  mode: "S" | "M";
  year: string;
  header: SupplierCreditNoteHeader;
  rows: SupplierCreditNoteRow[];
  /* files picked before the first save */
  attachments?: AttachmentSaveRow[];
};

export type SaveInvoiceResult = { docNo: string; docNoChanged: boolean };

/* ---------- empty values ---------- */

const UI_DATE_FORMAT = "DD-MM-YYYY";
const API_DATE_FORMAT = "YYYY-MM-DD";

export const emptyHeader = (): SupplierCreditNoteHeader => ({
  brId: "",
  docNo: "",
  date: getLoginYearDate("-"),
  supplierId: "",
  miscSupplierId: "",
  supInvNo: "",
  supInvDate: "",
  note: "",
  siNo: "",
});

export const emptyRow = (): SupplierCreditNoteRow => ({
  accountId: "",
  accountName: "",
  ccId: "",
  vatSlab: "",
  vatPercent: "",
  amountExclVat: "",
  vatAmt: "",
  amountInclVat: "",
  description: "",
});

/* ---------- API shapes ---------- */

type BranchApi = { fbrid: string; fbrname: string | null };

type InvoiceApi = {
  header: {
    brId: string;
    docNo: string;
    date: string; // yyyy-mm-dd
    supplierId: string;
    miscSupplierId: string;
    supInvNo: string;
    supInvDate: string; // yyyy-mm-dd or ""
    note: string;
    siNo?: string;
  };
  rows: {
    slNo?: number | string;
    accountId: string;
    accountName: string;
    ccId: string;
    vatSlab: string;
    vatPercent: string;
    amountExclVat: string;
    vatAmt: string;
    amountInclVat: string;
    description: string;
  }[];
  savedBy: string;
  modifiedBy: string;
};

const s = (v: unknown): string => (v == null ? "" : String(v));

const toUiDate = (v: string): string =>
  v ? dayjs(v, API_DATE_FORMAT).format(UI_DATE_FORMAT) : "";

const toApiDate = (v: string): string => {
  const d = dayjs(v, UI_DATE_FORMAT, true);
  return d.isValid() ? d.format(API_DATE_FORMAT) : "";
};

/* ---------- shared request helper ---------- */

const apiRequest = async <T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> => {
  const response = await apiFetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.success) {
    throw new Error(result.message || "Request failed");
  }

  return result as T;
};

const getList = async <T>(path: string): Promise<T[]> => {
  const result = await apiRequest<{ data: T[] }>("GET", path);
  return result.data ?? [];
};

/* ---------- API (defined outside the hook: stable identity, the page
   uses these in useEffect dependency lists) ---------- */

const fetchBranches = async (): Promise<BranchLookup[]> => {
  const list = await getList<BranchApi>("/branch");
  return list.map((b) => ({ id: s(b.fbrid), name: s(b.fbrname) }));
};

const fetchDefaultBranch = async (): Promise<string> => {
  const result = await apiRequest<{ data: string }>("GET", "/branch/default");
  return s(result.data);
};

/* "" when the branch has no entry-number setup (type it by hand) */
const fetchNextDocNo = async (year: string, brId: string): Promise<string> => {
  const params = new URLSearchParams({ year, brId });
  const result = await apiRequest<{ data: { docNo: string } }>(
    "GET",
    `${BASE}/next-doc-no?${params}`,
  );
  return s(result.data?.docNo);
};

const toParty = (x: PartyLookup): PartyLookup => ({
  id: s(x.id),
  name: s(x.name),
});

/* the company comes from the login session, so _coId is not sent */
const fetchSuppliers = async (_coId?: string): Promise<PartyLookup[]> =>
  (await getList<PartyLookup>(`${BASE}/suppliers`)).map(toParty);

const fetchMiscSuppliers = async (_coId?: string): Promise<PartyLookup[]> =>
  (await getList<PartyLookup>(`${BASE}/misc-suppliers`)).map(toParty);

const fetchAccounts = async (_coId?: string): Promise<AccountLookup[]> =>
  (await getList<AccountLookup>(`${BASE}/accounts`)).map((a) => ({
    ...toParty(a),
    haveCc: a.haveCc === true,
  }));

const fetchCostCenters = async (_coId?: string): Promise<CostCenterLookup[]> =>
  (await getList<CostCenterLookup>(`${BASE}/cost-centers`)).map(toParty);

const fetchVatSlabs = async (): Promise<VatSlabLookup[]> =>
  (await getList<VatSlabLookup>(`${BASE}/vat-slabs`)).map((v) => ({
    id: s(v.id),
    vatPer: s(v.vatPer),
    description: s(v.description),
  }));

/* null when the invoice does not exist (new entry) */
const loadDocument = async (
  base: string,
  year: string,
  brId: string,
  docNo: string,
): Promise<LoadedInvoice | null> => {
  const params = new URLSearchParams({ year, brId, docNo });
  const result = await apiRequest<{ data: InvoiceApi | null }>(
    "GET",
    `${base}?${params}`,
  );
  const d = result.data;
  if (!d) return null;

  return {
    header: {
      brId: s(d.header.brId),
      docNo: s(d.header.docNo),
      date: toUiDate(d.header.date),
      supplierId: s(d.header.supplierId),
      miscSupplierId: s(d.header.miscSupplierId),
      supInvNo: s(d.header.supInvNo),
      supInvDate: toUiDate(d.header.supInvDate),
      note: s(d.header.note),
      siNo: s(d.header.siNo),
    },
    rows: d.rows.map((r) => ({
      slNo: Number(r.slNo) || undefined,
      accountId: s(r.accountId),
      accountName: s(r.accountName),
      ccId: s(r.ccId),
      vatSlab: s(r.vatSlab),
      vatPercent: s(r.vatPercent),
      amountExclVat: s(r.amountExclVat),
      vatAmt: s(r.vatAmt),
      amountInclVat: s(r.amountInclVat),
      description: s(r.description),
    })),
    savedBy: s(d.savedBy),
    modifiedBy: s(d.modifiedBy),
  };
};

const fetchInvoice = (year: string, brId: string, docNo: string) =>
  loadDocument(BASE, year, brId, docNo);

const fetchSourceInvoice = (year: string, brId: string, docNo: string) =>
  loadDocument(SOURCE_BASE, year, brId, docNo);

const saveInvoice = async (
  args: SaveInvoiceArgs,
): Promise<SaveInvoiceResult> => {
  const { header, rows } = args;

  const result = await apiRequest<{ data: SaveInvoiceResult }>("POST", BASE, {
    mode: args.mode,
    year: args.year,
    brId: header.brId,
    docNo: header.docNo,
    docTypeNo: getDocTypeNo(SUPPLIER_CREDIT_NOTE_DOC_TYPE, header.docNo),
    date: toApiDate(header.date),
    supplierId: header.supplierId,
    miscSupplierId: header.miscSupplierId,
    supInvNo: header.supInvNo,
    supInvDate: toApiDate(header.supInvDate),
    note: header.note,
    siNo: header.siNo,
    attachments: args.attachments,
    rows: rows.map((r) => ({
      accountId: r.accountId,
      ccId: r.ccId,
      vatSlab: r.vatSlab,
      vatPercent: r.vatPercent,
      amountExclVat: r.amountExclVat,
      description: r.description,
    })),
  });

  return {
    docNo: s(result.data?.docNo),
    docNoChanged: result.data?.docNoChanged === true,
  };
};

const deleteInvoice = async (
  year: string,
  brId: string,
  docNo: string,
): Promise<void> => {
  const params = new URLSearchParams({ year, brId, docNo });
  await apiRequest("DELETE", `${BASE}?${params}`);
};

/* deletes ONE saved line (by its slno); the server renumbers the later lines, recalculates the totals and re-posts the entries */
const deleteInvoiceLine = async (
  year: string,
  brId: string,
  docNo: string,
  slNo: number,
): Promise<void> => {
  const params = new URLSearchParams({ year, brId, docNo, slNo: String(slNo) });
  await apiRequest("DELETE", `${BASE}/line?${params}`);
};

/* VB cmdPost_Click -> FinDocPost.Apply; returns the number of documents posted */
const postInvoice = async (
  year: string,
  brId: string,
  docNo: string,
): Promise<number> => {
  const result = await apiRequest<{ data?: { intDocPostCount?: number } }>(
    "POST",
    `${BASE}/post`,
    { year, brId, docNo },
  );
  return Number(result.data?.intDocPostCount ?? 0);
};

const fetchPrintData = async (
  year: string,
  brId: string,
  docNo: string,
): Promise<SupplierCreditNotePrintData> => {
  const params = new URLSearchParams({ year, brId, docNo });
  const result = await apiRequest<{ data: SupplierCreditNotePrintData }>(
    "GET",
    `${BASE}/print?${params}`,
  );
  return result.data;
};

/* ---------- hook ---------- */

export const useSupplierCreditNote = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  /* loading + error for the actions that change data */
  const wrap = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setLoading(true);
    setError("");
    try {
      return await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const save = useCallback(
    (args: SaveInvoiceArgs) => wrap(() => saveInvoice(args)),
    [wrap],
  );

  const remove = useCallback(
    (year: string, brId: string, docNo: string) =>
      wrap(() => deleteInvoice(year, brId, docNo)),
    [wrap],
  );

  const removeLine = useCallback(
    (year: string, brId: string, docNo: string, slNo: number) =>
      wrap(() => deleteInvoiceLine(year, brId, docNo, slNo)),
    [wrap],
  );

  const post = useCallback(
    (year: string, brId: string, docNo: string) =>
      wrap(() => postInvoice(year, brId, docNo)),
    [wrap],
  );

  return useMemo(
    () => ({
      fetchBranches,
      fetchDefaultBranch,
      fetchNextDocNo,
      fetchSuppliers,
      fetchMiscSuppliers,
      fetchAccounts,
      fetchCostCenters,
      fetchVatSlabs,
      fetchInvoice,
      fetchSourceInvoice,
      fetchPrintData,
      saveInvoice: save,
      deleteInvoice: remove,
      deleteInvoiceLine: removeLine,
      postInvoice: post,
      loading,
      error,
    }),
    [save, remove, removeLine, loading, error],
  );
};
