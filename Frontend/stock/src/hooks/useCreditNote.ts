import { useCallback, useState } from "react";
import dayjs from "dayjs";
import { apiFetch } from "../utils/session";
import { getDocTypeNo } from "../utils/docTypeNo";
import type { VatSlabTotals } from "../utils/vatSlabTotals";
import { getLoginYearDate } from "../utils/loginYearDate";

/* document type of the Credit Note (same as the backend DOC_TYPE) */
const CREDIT_NOTE_DOC_TYPE = "INVR";

const API_URL = import.meta.env.VITE_API_URL;
const BASE = "/credit-note";

/* =========================================================
   TYPES  (UI shapes: every input is a string,
           header.date is "DD-MM-YYYY" like the page shows it)
========================================================= */

export type CreditNoteHeader = {
  brId: string;
  docNo: string;
  /** the Sales Invoice being refunded */
  salesInvoiceNo: string;
  date: string; // DD-MM-YYYY
  customerId: string;
  refNo: string;
  paymentTerms: string;
  note: string;
};

export type CreditNoteRow = {
  /** line no. of a saved line; absent on a row that is not saved yet */
  slNo?: number;
  description: string;
  vatSlab: string;
  amountExclVat: string;
  vatPercent: string;
  vatAmt: string;
  amountInclVat: string;
};

export type VatSlabLookup = { id: string; vatPer: string; description: string };
export type CustomerLookup = { id: string; name: string };
export type BranchLookup = { id: string; name: string };

export type LoadedCreditNote = {
  header: CreditNoteHeader;
  rows: CreditNoteRow[];
  savedBy: string;
  modifiedBy: string;
};

export type SaveCreditNotePayload = VatSlabTotals & {
  mode: "S" | "M";
  year: string;
  header: CreditNoteHeader;
  rows: CreditNoteRow[];
};

export type SaveCreditNoteResult = {
  docNo: string;
  /** the entered no. was already taken, the server used the next free one */
  docNoChanged: boolean;
};

export const UI_DATE_FORMAT = "DD-MM-YYYY";
const API_DATE_FORMAT = "YYYY-MM-DD";

export const emptyHeader = (): CreditNoteHeader => ({
  brId: "",
  docNo: "",
  salesInvoiceNo: "",
  date: getLoginYearDate("-"),
  customerId: "",
  refNo: "",
  paymentTerms: "",
  note: "",
});

export const emptyRow = (): CreditNoteRow => ({
  description: "",
  vatSlab: "",
  amountExclVat: "",
  vatPercent: "",
  vatAmt: "",
  amountInclVat: "",
});

type BranchApi = { fbrid: string; fbrname: string | null };

type DocumentApi = {
  header: {
    brId: string;
    docNo: string;
    date: string; // yyyy-mm-dd
    salesInvoiceNo?: string;
    customerId: string;
    refNo: string;
    paymentTerms: string;
    note: string;
  };
  rows: (Omit<CreditNoteRow, "slNo"> & { slNo?: number })[];
  savedBy: string;
  modifiedBy: string;
};

const s = (v: unknown): string => (v == null ? "" : String(v));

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

/* a saved document (credit note or Sales Invoice) in UI shape; null = not found */
const fetchDocument = async (
  path: string,
  year: string,
  brId: string,
  docNo: string,
): Promise<LoadedCreditNote | null> => {
  const params = new URLSearchParams({ year, brId, docNo });
  const result = await apiRequest<{ data: DocumentApi | null }>(
    "GET",
    `${path}?${params}`,
  );
  const d = result.data;
  if (!d) return null;

  return {
    header: {
      brId: s(d.header.brId),
      docNo: s(d.header.docNo),
      salesInvoiceNo: s(d.header.salesInvoiceNo),
      date: d.header.date
        ? dayjs(d.header.date, API_DATE_FORMAT).format(UI_DATE_FORMAT)
        : "",
      customerId: s(d.header.customerId),
      refNo: s(d.header.refNo),
      paymentTerms: s(d.header.paymentTerms),
      note: s(d.header.note),
    },
    rows: d.rows.map((r) => ({
      slNo: Number(r.slNo) || undefined,
      description: s(r.description),
      vatSlab: s(r.vatSlab),
      amountExclVat: s(r.amountExclVat),
      vatPercent: s(r.vatPercent),
      vatAmt: s(r.vatAmt),
      amountInclVat: s(r.amountInclVat),
    })),
    savedBy: s(d.savedBy),
    modifiedBy: s(d.modifiedBy),
  };
};

/* =========================================================
   HOOK
========================================================= */

export const useCreditNote = () => {
  const [loading, setLoading] = useState(false);

  const wrap = useCallback(async <T>(fn: () => Promise<T>): Promise<T> => {
    setLoading(true);
    try {
      return await fn();
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchBranches = useCallback(async (): Promise<BranchLookup[]> => {
    const result = await apiRequest<{ data: BranchApi[] }>("GET", "/branch");
    return (result.data ?? []).map((b) => ({
      id: s(b.fbrid),
      name: s(b.fbrname),
    }));
  }, []);

  const fetchDefaultBranch = useCallback(async (): Promise<string> => {
    const result = await apiRequest<{ data: string }>("GET", "/branch/default");
    return s(result.data);
  }, []);

  /* docNo is "" unless the branch numbers credit notes automatically */
  const fetchNextDocNo = useCallback(async (year: string, brId: string) => {
    const params = new URLSearchParams({ year, brId });
    const result = await apiRequest<{
      data: { docNo: string; strictSerial: boolean };
    }>("GET", `${BASE}/next-doc-no?${params}`);
    return {
      docNo: s(result.data?.docNo),
      strictSerial: Boolean(result.data?.strictSerial),
    };
  }, []);

  const fetchVatSlabs = useCallback(async (): Promise<VatSlabLookup[]> => {
    const result = await apiRequest<{ data: VatSlabLookup[] }>(
      "GET",
      `${BASE}/vat-slabs`,
    );
    return (result.data ?? []).map((v) => ({
      id: s(v.id),
      vatPer: s(v.vatPer),
      description: s(v.description),
    }));
  }, []);

  const fetchCustomers = useCallback(async (): Promise<CustomerLookup[]> => {
    const result = await apiRequest<{ data: CustomerLookup[] }>(
      "GET",
      `${BASE}/customers`,
    );
    return (result.data ?? []).map((c) => ({ id: s(c.id), name: s(c.name) }));
  }, []);

  const fetchCreditNote = useCallback(
    (year: string, brId: string, docNo: string) =>
      fetchDocument(BASE, year, brId, docNo),
    [],
  );

  const fetchSourceInvoice = useCallback(
    (year: string, brId: string, docNo: string) =>
      fetchDocument(`${BASE}/source-invoice`, year, brId, docNo),
    [],
  );

  const saveCreditNote = useCallback(
    (payload: SaveCreditNotePayload): Promise<SaveCreditNoteResult> =>
      wrap(async () => {
        const { header, rows } = payload;
        const date = dayjs(header.date, UI_DATE_FORMAT, true);
        const docNo = header.docNo.trim().toUpperCase();

        const result = await apiRequest<{ data: SaveCreditNoteResult }>(
          "POST",
          BASE,
          {
            mode: payload.mode,
            year: payload.year,
            brId: header.brId,
            docNo,
            docTypeNo: getDocTypeNo(CREDIT_NOTE_DOC_TYPE, docNo),
            date: date.isValid() ? date.format(API_DATE_FORMAT) : "",
            salesInvoiceNo: header.salesInvoiceNo,
            customerId: header.customerId,
            refNo: header.refNo,
            paymentTerms: header.paymentTerms,
            note: header.note,
            TotNtAmt: payload.TotNtAmt,
            TotSAmt: payload.TotSAmt,
            TotZAmt: payload.TotZAmt,
            rows: rows.map((r) => ({
              description: r.description,
              vatSlab: r.vatSlab,
              amountExclVat: r.amountExclVat,
              vatPercent: r.vatPercent,
              amountInclVat: r.amountInclVat,
            })),
          },
        );
        return result.data;
      }),
    [wrap],
  );

  const deleteCreditNote = useCallback(
    (year: string, brId: string, docNo: string) =>
      wrap(async () => {
        const params = new URLSearchParams({ year, brId, docNo });
        await apiRequest("DELETE", `${BASE}?${params}`);
      }),
    [wrap],
  );

  return {
    fetchBranches,
    fetchDefaultBranch,
    fetchNextDocNo,
    fetchCustomers,
    fetchVatSlabs,
    fetchCreditNote,
    fetchSourceInvoice,
    saveCreditNote,
    deleteCreditNote,
    loading,
  };
};
