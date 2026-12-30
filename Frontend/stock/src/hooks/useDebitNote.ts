import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { apiFetch } from "../utils/session";
import { getDocTypeNo } from "../utils/docTypeNo";
import type { CreditNotePrintData } from "../types/creditNotePrintTypes";

dayjs.extend(customParseFormat);

const API_URL = import.meta.env.VITE_API_URL;
const BASE = "/debit-note";
const DOC_TYPE = "DN"; // same as the backend DOC_TYPE
const UI_DATE_FORMAT = "DD-MM-YYYY";
const API_DATE_FORMAT = "YYYY-MM-DD";

export type Lookup = { id: string; name: string; haveCc?: boolean };

export type DebitNoteHeader = {
  brId: string;
  docNo: string;
  date: string; // DD-MM-YYYY
  debitAccountId: string;
  creditAccountId: string;
  type: string;
  ccId: string;
  invoiceType: string;
  invoiceNo: string;
  invoiceDate: string; // DD-MM-YYYY
  note: string;
};

export type DebitNoteRow = {
  documentNo: string;
  description: string;
  taxableAmt: string;
  vatSlab: string;
  vatPercent: string;
  vatAmt: string;
  amountInclVat: string;
  /** "incl" when Amt. In. VAT was typed: a VAT Slab change then keeps it (screen only) */
  basis: "" | "incl";
};

export type VatSlabLookup = { id: string; vatPer: string; description: string };

export type LoadedDebitNote = {
  header: DebitNoteHeader;
  rows: DebitNoteRow[];
  /** a posted document is locked */
  posted: boolean;
};

const s = (v: unknown): string => (v == null ? "" : String(v));
const toApiDate = (v: string) => {
  const d = dayjs(v, UI_DATE_FORMAT, true);
  return d.isValid() ? d.format(API_DATE_FORMAT) : "";
};
const toUiDate = (v: string) => (v ? dayjs(v, API_DATE_FORMAT).format(UI_DATE_FORMAT) : "");

const request = async <T>(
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
  if (!response.ok || !result.success) throw new Error(result.message || "Request failed");
  return result.data as T;
};

const keyParams = (year: string, brId: string, docNo: string) =>
  new URLSearchParams({ year, brId, docNo });

/* module-level object, so the functions stay stable between renders */
const api = {
  fetchBranches: async (): Promise<Lookup[]> => {
    const data = await request<{ fbrid: string; fbrname: string | null }[]>("GET", "/branch");
    return (data ?? []).map((b) => ({ id: s(b.fbrid), name: s(b.fbrname) }));
  },
  fetchDefaultBranch: async (): Promise<string> =>
    s(await request<string>("GET", "/branch/default")),
  /* "" unless the branch numbers debit notes automatically */
  /* the print preview has the Credit Note data shape */
  fetchPrintData: (year: string, brId: string, docNo: string): Promise<CreditNotePrintData> =>
    request<CreditNotePrintData>("GET", `${BASE}/print?${keyParams(year, brId, docNo)}`),
  fetchNextDocNo: async (year: string, brId: string): Promise<string> => {
    const params = new URLSearchParams({ year, brId });
    const data = await request<{ docNo: string }>("GET", `${BASE}/next-doc-no?${params}`);
    return s(data?.docNo);
  },
  fetchCustomers: async (): Promise<Lookup[]> =>
    (await request<Lookup[]>("GET", `${BASE}/customers`)) ?? [],
  fetchRevenueAccounts: async (): Promise<Lookup[]> =>
    (await request<Lookup[]>("GET", `${BASE}/revenue-accounts`)) ?? [],
  /* the Finance Invoice's VAT Slab list */
  fetchVatSlabs: async (): Promise<VatSlabLookup[]> =>
    (await request<VatSlabLookup[]>("GET", "/invoice/vat-slabs")) ?? [],
  fetchCostCenters: async (): Promise<Lookup[]> =>
    (await request<Lookup[]>("GET", `${BASE}/cost-centers`)) ?? [],
  fetchDebitNote: async (
    year: string,
    brId: string,
    docNo: string,
  ): Promise<LoadedDebitNote | null> => {
    const data = await request<LoadedDebitNote | null>(
      "GET",
      `${BASE}?${keyParams(year, brId, docNo)}`,
    );
    if (!data) return null;
    return {
      ...data,
      /* only the VAT % is saved: the page picks the slab from it */
      rows: data.rows.map((r) => ({ ...r, vatSlab: "", basis: "" })),
      header: {
        ...data.header,
        date: toUiDate(data.header.date),
        invoiceDate: toUiDate(data.header.invoiceDate),
      },
    };
  },
  saveDebitNote: async ({ mode, year, header, rows }: {
    mode: "S" | "M";
    year: string;
    header: DebitNoteHeader;
    rows: DebitNoteRow[];
  }): Promise<{ docNo: string; docNoChanged: boolean }> => {
    const docNo = header.docNo.trim().toUpperCase();
    return request("POST", BASE, {
      ...header,
      mode,
      year,
      docNo,
      docTypeNo: getDocTypeNo(DOC_TYPE, docNo),
      date: toApiDate(header.date),
      invoiceDate: toApiDate(header.invoiceDate),
      rows,
    });
  },
  deleteDebitNote: async (year: string, brId: string, docNo: string): Promise<void> => {
    await request("DELETE", `${BASE}?${keyParams(year, brId, docNo)}`);
  },
  postDebitNote: async (year: string, brId: string, docNo: string): Promise<void> => {
    await request("POST", `${BASE}/post`, { year, brId, docNo });
  },
};

export const useDebitNote = () => api;
