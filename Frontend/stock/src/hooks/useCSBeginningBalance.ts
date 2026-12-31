import { useCallback, useState } from "react";
import { tryGetServerDate } from "../utils/serverDate";
import { getDocTypeNo } from "../utils/docTypeNo";
import type { PrintReport } from "../components/Transaction/CSBeginningBalance/RptCSBeginningBalance";

// the doc type of this screen's rows in tblarap / tblcsbg
const DOC_TYPE = "BG";

export type Lookup = { id: string; name: string; saved?: boolean };

// the same customers/suppliers twice: by ID (the ID box) and by name (the name box); rdgCS: "C" customer, "S" supplier
export type Party = Lookup & { rdgCS: string };
export type PartyLists = { byId: Party[]; byName: Party[] };

export type BalanceRow = {
  lkpBranch: string;
  txtDocNo: string;
  dtpDate: string; // "DD-MM-YYYY" on the page, "YYYY-MM-DD" to and from the server
  txtDebit: string;
  txtCredit: string;
  txtDescription: string;
  // a line that is saved: its line number, branch and Document No. as loaded (a new line has none)
  txtOriginalSlNo?: number;
  lkpOriginalBranch?: string;
  txtOriginalDocNo?: string;
};

// audit: who saved / last modified the balance and when, shown as C.: / M.:
export type Audit = { createdBy: string; modifiedBy: string };

export type Balance = { chkSaved: boolean; chkPosted: boolean; audit: Audit; lkpDivID: string; rows: BalanceRow[] };

export const emptyRow = (): BalanceRow => ({
  lkpBranch: "",
  txtDocNo: "",
  dtpDate: "",
  txtDebit: "",
  txtCredit: "",
  txtDescription: "",
});

// a refused request, with the element id to put the cursor on
export class ApiError extends Error {
  field?: string;

  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}

const api = import.meta.env.VITE_API_URL;

// needs the login: the branches and the rights depend on WHO is logged in
const request = async (path: string, init?: RequestInit) => {
  const response = await fetch(`${api}/CSBeginningBalance/${path}`, {
    credentials: "include",
    ...init,
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new ApiError(result.message, result.field);
  return result;
};

const post = (path: string, body: object) =>
  request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const toParty = (row: { lkpCSAccountID: string; lkpCSAccountName: string | null; rdgCS: string | null }): Party => ({
  id: row.lkpCSAccountID,
  name: row.lkpCSAccountName ?? "",
  rdgCS: row.rdgCS ?? "",
});

// DD-MM-YYYY <-> YYYY-MM-DD
const flipDate = (value: string) => value.split("-").reverse().join("-");

// a saved line has an amount: the other one shows 0.00
const amount = (value: string) => (Number(value) ? String(value) : "0.00");

const keys = () => ({
  PstrCoID: localStorage.getItem("PstrCoID") ?? "",
  PstrYear: localStorage.getItem("PstrYear") ?? "",
});

export function useCSBeginningBalance() {
  const [loading, setLoading] = useState(false);

  // the buttons wait while a save, delete or post is running
  const busy = useCallback(async <T>(work: () => Promise<T>): Promise<T> => {
    setLoading(true);
    try {
      return await work();
    } finally {
      setLoading(false);
    }
  }, []);

  // the user's branches, ordered by position no
  const fetchBranches = useCallback(async (coId: string): Promise<Lookup[]> => {
    const result = await request(`getBranchList?PstrCoID=${encodeURIComponent(coId)}`);
    return result.data.map((row: { lkpBranch: string; txtBranchName: string }) => ({
      id: row.lkpBranch,
      name: row.txtBranchName,
    }));
  }, []);

  const fetchParties = useCallback(async (coId: string): Promise<PartyLists> => {
    const result = await request(`getAccountList?PstrCoID=${encodeURIComponent(coId)}`);
    return {
      byId: result.accountsByID.map(toParty),
      byName: result.accountsByName.map(toParty),
    };
  }, []);

  // the divisions of a customer (a supplier has none)
  const fetchDivisions = useCallback(async (coId: string, lkpCSAccountID: string): Promise<Lookup[]> => {
    const result = await request(
      `getDivisionList?PstrCoID=${encodeURIComponent(coId)}&lkpCSAccountID=${encodeURIComponent(lkpCSAccountID)}`,
    );
    return result.data.map((row: { lkpDivID: string; txtDivName: string | null; chkSaved: boolean }) => ({
      id: row.lkpDivID,
      name: row.txtDivName ?? "",
      saved: row.chkSaved, // the division has a balance
    }));
  }, []);

  // the balance of one division ("" = the lines without a division)
  const fetchBalances = useCallback(async (coId: string, lkpCSAccountID: string, lkpDivID: string): Promise<Balance> => {
    const result = await request(
      `getBeginningBalance?PstrCoID=${encodeURIComponent(coId)}&lkpCSAccountID=${encodeURIComponent(lkpCSAccountID)}&lkpDivID=${encodeURIComponent(lkpDivID)}`,
    );
    return {
      chkSaved: result.chkSaved,
      chkPosted: result.chkPosted,
      lkpDivID: result.lkpDivID ?? "",
      audit: {
        createdBy: result.txtSavedBy ? `${result.txtSavedBy} ${result.txtSavedOn ?? ""}`.trim() : "",
        modifiedBy: result.txtModifiedBy ? `${result.txtModifiedBy} ${result.txtModifiedOn ?? ""}`.trim() : "",
      },
      rows: result.data.map((row: BalanceRow & { txtSlNo?: number }) => ({
        txtOriginalSlNo: row.txtSlNo,
        lkpOriginalBranch: row.lkpBranch,
        txtOriginalDocNo: row.txtDocNo,
        lkpBranch: row.lkpBranch,
        txtDocNo: row.txtDocNo,
        dtpDate: row.dtpDate ? flipDate(row.dtpDate) : "",
        txtDebit: amount(row.txtDebit),
        txtCredit: amount(row.txtCredit),
        txtDescription: row.txtDescription ?? "",
      })),
    };
  }, []);

  // rows: the entered lines, each with its position in the grid
  const saveBalances = useCallback(
    (lkpCSAccountID: string, lkpDivID: string, rows: (BalanceRow & { txtGridRow: number })[]): Promise<string> =>
      busy(async () => {
        // the time of the save: the database server's clock, written on every line
        const dtpServerDate = await tryGetServerDate();
        const result = await post("saveBeginningBalance", {
          ...keys(),
          lkpCSAccountID,
          lkpDivID,
          dtpServerDate,
          rows: rows.map((row) => ({
            ...row,
            // stored as fdoctypeno: BG/<customer or supplier ID> (the typed Document No. stays in fdocno)
            txtDocTypeNo: getDocTypeNo(DOC_TYPE, lkpCSAccountID),
            dtpDate: flipDate(row.dtpDate),
          })),
        });
        return result.message;
      }),
    [busy],
  );

  const deleteBalances = useCallback(
    (lkpCSAccountID: string, lkpDivID: string): Promise<string> =>
      busy(async () => (await post("deleteBeginningBalance", { ...keys(), lkpCSAccountID, lkpDivID })).message),
    [busy],
  );

  // one saved line leaves the database at once
  const deleteLine = useCallback(
    (lkpCSAccountID: string, lkpDivID: string, row: BalanceRow): Promise<{ message: string; chkBalanceDeleted: boolean }> =>
      busy(() =>
        post("deleteBeginningBalanceLine", {
          ...keys(),
          lkpCSAccountID,
          lkpDivID,
          txtSlNo: row.txtOriginalSlNo,
          lkpBranch: row.lkpOriginalBranch,
          txtDocNo: row.txtOriginalDocNo,
        }),
      ),
    [busy],
  );

  const postBalances = useCallback(
    (lkpCSAccountID: string, lkpDivID: string): Promise<string> =>
      busy(async () => (await post("postBeginningBalance", { ...keys(), lkpCSAccountID, lkpDivID })).message),
    [busy],
  );

  // the saved lines as the printed report
  const fetchPrint = useCallback(
    (lkpCSAccountID: string, lkpDivID: string): Promise<PrintReport> =>
      busy(async () => {
        const result = await post("printBeginningBalance", { ...keys(), lkpCSAccountID, lkpDivID });
        return { ...result.header, rows: result.data } as PrintReport;
      }),
    [busy],
  );

  // the Excel file of the Print Preview, made by the server
  const fetchExcelFile = useCallback(async (lkpCSAccountID: string, lkpDivID: string): Promise<Blob> => {
    const response = await fetch(`${api}/CSBeginningBalance/downloadBeginningBalanceExcel`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...keys(), lkpCSAccountID, lkpDivID }),
    });

    // an error comes back as JSON, the file as a blob
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new ApiError(result?.message || "Could not create the Excel file");
    }

    return response.blob();
  }, []);

  return {
    fetchBranches,
    fetchPrint,
    fetchExcelFile,
    fetchParties,
    fetchDivisions,
    fetchBalances,
    saveBalances,
    deleteBalances,
    deleteLine,
    postBalances,
    loading,
  };
}
