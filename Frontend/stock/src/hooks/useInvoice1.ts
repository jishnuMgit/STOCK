import { useCallback, useState } from "react";
import dayjs from "dayjs";
import { apiFetch } from "../utils/session";
import { getDocTypeNo } from "../utils/docTypeNo";
import type { VatSlabTotals } from "../utils/vatSlabTotals";
import { getLoginYearDate } from "../utils/loginYearDate";

/* document type of the Finance Invoice (same as the backend DOC_TYPE) */
const INVOICE_DOC_TYPE = "INV";

const API_URL = import.meta.env.VITE_API_URL;
const BASE = "/invoice";

/* =========================================================
   TYPES  (UI shapes: every input is a string,
           header.date is "DD-MM-YYYY" like the page shows it)
========================================================= */

export type InvoiceHeader = {
  brId: string;
  docNo: string;
  date: string; // DD-MM-YYYY
  customerId: string;
  divId: string;
  refNo: string;
  poNo: string;
  proformaNo: string;
  paymentTerms: string;
  note: string;
};

export type InvoiceRow = {
  /** line no. of a saved line (its database key); absent on a row that is not saved yet */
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
export type DivisionLookup = { id: string; name: string };
export type BranchLookup = { id: string; name: string };

export type LoadedInvoice = {
  header: InvoiceHeader;
  rows: InvoiceRow[];
  savedBy?: string;
  modifiedBy?: string;
};

export type SaveInvoicePayload = VatSlabTotals & {
  mode: "S" | "M";
  year: string;
  header: InvoiceHeader;
  rows: InvoiceRow[];
};

export type SaveInvoiceResult = {
  docNo: string;
  /** the entered no. was already taken, the server used the next free one */
  docNoChanged: boolean;
};

export const DEFAULT_VAT = "15.00";
export const UI_DATE_FORMAT = "DD-MM-YYYY";
const API_DATE_FORMAT = "YYYY-MM-DD";

export const emptyHeader = (): InvoiceHeader => ({
  brId: "",
  docNo: "",
  date: getLoginYearDate("-"),
  customerId: "",
  divId: "",
  refNo: "",
  poNo: "",
  proformaNo: "",
  paymentTerms: "",
  note: "",
});

export const emptyRow = (): InvoiceRow => ({
  description: "",
  vatSlab: "",
  amountExclVat: "",
  vatPercent: "",
  vatAmt: "",
  amountInclVat: "",
});

/* =========================================================
   API shapes
========================================================= */

type BranchApi = { fbrid: string; fbrname: string | null };

type InvoiceApi = {
  header: {
    brId: string;
    docNo: string;
    date: string; // yyyy-mm-dd
    customerId: string;
    divId?: string;
    refNo: string;
    poNo: string;
    proformaNo: string;
    paymentTerms: string;
    note: string;
  };
  rows: {
    slNo?: number | string;
    description: string;
    vatSlab: string;
    amountExclVat: string;
    vatPercent: string;
    vatAmt: string;
    amountInclVat: string;
  }[];
  savedBy: string;
  modifiedBy: string;
};

const s = (v: unknown): string => (v == null ? "" : String(v));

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

/* =========================================================
   HOOK
========================================================= */

export const useInvoice1 = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  /* loading + error for the actions that change data */
  const wrap = useCallback(async <T>(fn: () => Promise<T>): Promise<T> => {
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

  /* "" when the branch has no invoice-number setup (type it by hand) */
  const fetchNextDocNo = useCallback(
    async (year: string, brId: string): Promise<string> => {
      const params = new URLSearchParams({ year, brId });
      const result = await apiRequest<{ data: { docNo: string } }>(
        "GET",
        `${BASE}/next-doc-no?${params}`,
      );
      return s(result.data?.docNo);
    },
    [],
  );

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

  const fetchCustomers = useCallback(
    async (_coId?: string): Promise<CustomerLookup[]> => {
      // the company comes from the login session (x-co-id header / token)
      const result = await apiRequest<{ data: CustomerLookup[] }>(
        "GET",
        `${BASE}/customers`,
      );
      return (result.data ?? []).map((c) => ({
        id: s(c.id),
        name: s(c.name),
      }));
    },
    [],
  );

  /* divisions of one customer (dbo.fillcustomerdivisions); [] when it has none */
  const fetchDivisions = useCallback(
    async (customerId: string): Promise<DivisionLookup[]> => {
      if (!customerId) return [];
      const params = new URLSearchParams({ customerId });
      const result = await apiRequest<{ data: DivisionLookup[] }>(
        "GET",
        `${BASE}/divisions?${params}`,
      );
      return (result.data ?? []).map((d) => ({ id: s(d.id), name: s(d.name) }));
    },
    [],
  );

  /* returns null when the invoice does not exist (new entry) */
  const fetchInvoice = useCallback(
    async (
      year: string,
      brId: string,
      docNo: string,
    ): Promise<LoadedInvoice | null> => {
      const params = new URLSearchParams({ year, brId, docNo });
      const result = await apiRequest<{ data: InvoiceApi | null }>(
        "GET",
        `${BASE}?${params}`,
      );
      const d = result.data;
      if (!d) return null;

      return {
        header: {
          brId: s(d.header.brId),
          docNo: s(d.header.docNo),
          date: d.header.date
            ? dayjs(d.header.date, API_DATE_FORMAT).format(UI_DATE_FORMAT)
            : "",
          customerId: s(d.header.customerId),
          divId: s(d.header.divId),
          refNo: s(d.header.refNo),
          poNo: s(d.header.poNo),
          proformaNo: s(d.header.proformaNo),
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
    },
    [],
  );

  const saveInvoice = useCallback(
    (payload: SaveInvoicePayload): Promise<SaveInvoiceResult> =>
      wrap(async () => {
        const { header, rows } = payload;
        const date = dayjs(header.date, UI_DATE_FORMAT, true);

        const result = await apiRequest<{ data: SaveInvoiceResult }>(
          "POST",
          BASE,
          {
            mode: payload.mode,
            year: payload.year,
            brId: header.brId,
            docNo: header.docNo,
            docTypeNo: getDocTypeNo(INVOICE_DOC_TYPE, header.docNo),
            date: date.isValid() ? date.format(API_DATE_FORMAT) : "",
            customerId: header.customerId,
            divId: header.divId,
            refNo: header.refNo,
            poNo: header.poNo,
            proformaNo: header.proformaNo,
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
            })),
          },
        );
        return result.data;
      }),
    [wrap],
  );

  const deleteInvoice = useCallback(
    (year: string, brId: string, docNo: string) =>
      wrap(async () => {
        const params = new URLSearchParams({ year, brId, docNo });
        await apiRequest("DELETE", `${BASE}?${params}`);
      }),
    [wrap],
  );

  /* deletes ONE saved line (by its slno) from the database; the server renumbers the later lines and re-posts the invoice */
  const deleteInvoiceLine = useCallback(
    (year: string, brId: string, docNo: string, slNo: number) =>
      wrap(async () => {
        const params = new URLSearchParams({ year, brId, docNo, slNo: String(slNo) });
        await apiRequest("DELETE", `${BASE}/line?${params}`);
      }),
    [wrap],
  );

  return {
    fetchBranches,
    fetchDefaultBranch,
    fetchNextDocNo,
    fetchCustomers,
    fetchDivisions,
    fetchVatSlabs,
    fetchInvoice,
    saveInvoice,
    deleteInvoice,
    deleteInvoiceLine,
    loading,
    error,
  };
};
