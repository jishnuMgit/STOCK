import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";
import { resolveServerDate } from "../../../common/DateTimeService.js";
import { savedByInfo } from "../../../../utils/savedByInfo.js";
import { toAmount } from "../../../../validators/GLBeginningBalanceValidator.js";

/* =========================================================
   FINANCE > TRANSACTION > CUSTOMER/SUPPLIER BEGINNING BALANCE - calls dbo.sp_pagecustsuppbeginningbalance
   (sreerenjini-sql/custsuppbeginningbalance). The lines are kept in dbo.tblarap.
   The Branch box uses the Beginning Balance lookup (the user's branches, by position no).
========================================================= */

// fcs: "C" customer, "S" supplier
export type CSAccount = { fcsaccountid: string; fcsaccountname: string | null; fcs: string | null };

export type CustSuppBeginningBalanceHeader = {
  flines: number;
  fcuserid: string | null;
  // the creator time, handed back on a Modify
  fcuserdateraw: string | null;
  // for the page's C.: / M.:
  fcuserdate?: string | null;
  fmuserid?: string | null;
  fmuserdate?: string | null;
  fpost: boolean;
};

export type CustSuppBeginningBalanceLine = {
  // the line number in the table (a loaded line has it)
  fslno?: number;
  fbrid: string;
  fdocno: string;
  // a loaded line has it ("BG/<Document No.>"); empty on a row saved before it was stored
  fdoctypeno?: string | null;
  fdate: string | null;
  fdebit: string;
  fcredit: string;
  fdescription: string | null;
  // the customer's division (one for all the lines)
  fdivid?: string | null;
};

export interface CustSuppBeginningBalanceRowPayload {
  lkpBranch: string;
  txtDocNo: string;
  // fdoctypeno, built by the frontend (getDocTypeNo) and passed on unchanged
  txtDocTypeNo: string;
  // yyyy-mm-dd
  dtpDate: string;
  txtDebit?: string | number | null;
  txtCredit?: string | number | null;
  txtDescription?: string | null;
  txtGridRow?: number;
}

/* ---------------------------------------------------------
   CUSTOMERS AND SUPPLIERS of the company (tblaccountcs), the same rows twice:
   by Account ID (the ID box) and by Account Name (the name box).
--------------------------------------------------------- */

export async function getCustSuppBeginningBalanceAccountListService(
  PstrCoID: string
): Promise<{ byId: CSAccount[]; byName: CSAccount[] }> {
  const byId = await pool.query(
    `SELECT fcsaccountid, fcsaccountname, fcs FROM dbo.tblaccountcs WHERE fcoid = $1 ORDER BY fcsaccountid`,
    [PstrCoID]
  );

  const byName = await pool.query(
    `SELECT fcsaccountid, fcsaccountname, fcs FROM dbo.tblaccountcs WHERE fcoid = $1 ORDER BY fcsaccountname, fcsaccountid`,
    [PstrCoID]
  );

  return { byId: byId.rows, byName: byName.rows };
}

// the divisions of one customer (none for a supplier)
export async function getCustSuppBeginningBalanceDivisionListService(PstrCoID: string, lkpCSAccountID: string) {
  const { rows } = await pool.query(`SELECT fdivid, fdivname FROM dbo.fillcustomerdivisions($1, $2)`, [
    PstrCoID,
    lkpCSAccountID,
  ]);

  return rows;
}

/* ---------------------------------------------------------
   THE PROCEDURE
--------------------------------------------------------- */

type SpParams = {
  strmode: "GHD" | "GTL" | "S" | "D1" | "D" | "T";
  PstrCoID: string;
  lkpCSAccountID: string;
  lkpBranch?: string | null;
  txtDocNo?: string | null;
  txtDocTypeNo?: string | null;
  slNo?: number;
  dtpDate?: string | null;
  debit?: number;
  credit?: number;
  txtDescription?: string | null;
  lkpDivID?: string | null;
  PstrUserID?: string | null;
  savedBy?: string | null;
  savedOn?: string | null;
  serverDate?: string | null;
  cursor?: string;
};

const callSp = async (client: PoolClient, a: SpParams): Promise<void> => {
  await client.query(
    `
    CALL dbo.sp_pagecustsuppbeginningbalance(
      p_strmode        => $1::varchar,
      p_pstrcoid       => $2::varchar,
      p_strcsaccountid => $3::varchar,
      p_strbrid        => $4::varchar,
      p_strdocno       => $5::varchar,
      p_intslno        => $6::smallint,
      p_dtpdate        => $7::timestamp,
      p_numdebit       => $8::numeric,
      p_numcredit      => $9::numeric,
      p_strdescription => $10::varchar,
      p_pstruserid     => $11::varchar,
      p_strcuserid     => $12::varchar,
      p_dtpcuserdate   => $13::timestamp,
      p_dtpserverdate  => $14::timestamp,
      p_result_cursor  => $15::refcursor,
      p_strdoctypeno   => $16::varchar${a.lkpDivID ? ",\n      p_strdivid       => $17::varchar" : ""}
    )
    `,
    [
      a.strmode,
      a.PstrCoID,
      a.lkpCSAccountID,
      a.lkpBranch ?? null,
      a.txtDocNo ?? null,
      a.slNo ?? 0,
      a.dtpDate ?? null,
      a.debit ?? 0,
      a.credit ?? 0,
      a.txtDescription ?? null,
      a.PstrUserID ?? null,
      a.savedBy ?? null,
      a.savedOn ?? null,
      a.serverDate ?? null,
      a.cursor ?? "cur_custsuppbeginningbalance",
      a.txtDocTypeNo ?? null,
      ...(a.lkpDivID ? [a.lkpDivID] : []),
    ]
  );
};

const fetchCursor = async <T>(
  client: PoolClient,
  strmode: "GHD" | "GTL",
  PstrCoID: string,
  lkpCSAccountID: string
): Promise<T[]> => {
  const cursor = `cur_csbg_${strmode}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

  await callSp(client, { strmode, PstrCoID, lkpCSAccountID, cursor });

  const { rows } = await client.query(`FETCH ALL FROM "${cursor}"`);
  await client.query(`CLOSE "${cursor}"`);

  return rows as T[];
};

// one transaction: everything the work does, or nothing
const inTransaction = async <T>(work: (client: PoolClient) => Promise<T>): Promise<T> => {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");

    return result;
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

/* ---------------------------------------------------------
   VIEW: the customer's lines, and whether they are posted
--------------------------------------------------------- */

export async function getCustSuppBeginningBalanceService(
  PstrCoID: string,
  lkpCSAccountID: string
): Promise<{ lines: CustSuppBeginningBalanceLine[]; posted: boolean; header?: CustSuppBeginningBalanceHeader }> {
  return inTransaction(async (client) => {
    const header = (await fetchCursor<CustSuppBeginningBalanceHeader>(client, "GHD", PstrCoID, lkpCSAccountID))[0];
    const lines = await fetchCursor<CustSuppBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID);

    return { lines, posted: header?.fpost === true, header };
  });
}

/* ---------------------------------------------------------
   SAVE / MODIFY (the old Apply): take all the customer's lines away, put every line in again
--------------------------------------------------------- */

export async function saveCustSuppBeginningBalanceService(p: {
  PstrCoID: string;
  lkpCSAccountID: string;
  lkpDivID?: string;
  rows: CustSuppBeginningBalanceRowPayload[];
  PstrUserID: string;
  dtpServerDate?: string;
}): Promise<{ mode: "S" | "M"; before: CustSuppBeginningBalanceLine[]; after: CustSuppBeginningBalanceLine[] }> {
  return inTransaction(async (client) => {
    // one time for every line of this save
    const serverDate = await resolveServerDate(client, p.dtpServerDate);

    const header = (await fetchCursor<CustSuppBeginningBalanceHeader>(client, "GHD", p.PstrCoID, p.lkpCSAccountID))[0];
    const modify = Number(header?.flines ?? 0) > 0;
    const key = { PstrCoID: p.PstrCoID, lkpCSAccountID: p.lkpCSAccountID, PstrUserID: p.PstrUserID };

    // what the customer has now, for the audit note
    const before = await fetchCursor<CustSuppBeginningBalanceLine>(client, "GTL", p.PstrCoID, p.lkpCSAccountID);
    const after: CustSuppBeginningBalanceLine[] = [];

    await callSp(client, { ...key, strmode: "D" });

    let slNo = 0;

    for (const row of p.rows) {
      slNo += 1;

      const debit = Math.round(toAmount(row.txtDebit) * 100) / 100;
      const credit = Math.round(toAmount(row.txtCredit) * 100) / 100;

      await callSp(client, {
        ...key,
        strmode: "S",
        slNo,
        lkpBranch: String(row.lkpBranch).trim(),
        txtDocNo: String(row.txtDocNo).trim(),
        txtDocTypeNo: String(row.txtDocTypeNo).trim(),
        dtpDate: row.dtpDate,
        debit,
        credit,
        txtDescription: String(row.txtDescription ?? "").trim(),
        lkpDivID: p.lkpDivID,
        // a Modify hands the creator back in
        savedBy: modify ? header?.fcuserid ?? null : null,
        savedOn: modify ? header?.fcuserdateraw ?? null : null,
        serverDate,
      });

      after.push({
        fbrid: String(row.lkpBranch).trim(),
        fdocno: String(row.txtDocNo).trim(),
        fdate: row.dtpDate,
        fdebit: String(debit),
        fcredit: String(credit),
        fdescription: String(row.txtDescription ?? "").trim(),
      });
    }

    return { mode: modify ? "M" : "S", before, after };
  });
}

/* ---------------------------------------------------------
   DELETE and POST: all the customer's lines
--------------------------------------------------------- */

// -> the lines that were deleted / posted
const changeAll = (strmode: "D" | "T", PstrCoID: string, lkpCSAccountID: string) =>
  inTransaction(async (client) => {
    const lines = await fetchCursor<CustSuppBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID);

    await callSp(client, { strmode, PstrCoID, lkpCSAccountID });

    return lines;
  });

// one line (D1) -> the lines before and after
export const deleteCustSuppBeginningBalanceLineService = (PstrCoID: string, lkpCSAccountID: string, slNo: number) =>
  inTransaction(async (client) => {
    const before = await fetchCursor<CustSuppBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID);

    await callSp(client, { strmode: "D1", PstrCoID, lkpCSAccountID, slNo });

    const after = await fetchCursor<CustSuppBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID);

    return { before, after };
  });

export const deleteCustSuppBeginningBalanceService = (PstrCoID: string, lkpCSAccountID: string) =>
  changeAll("D", PstrCoID, lkpCSAccountID);

export const postCustSuppBeginningBalanceService = (PstrCoID: string, lkpCSAccountID: string) =>
  changeAll("T", PstrCoID, lkpCSAccountID);

/* ---------------------------------------------------------
   THE AUDIT NOTE (as on the Beginning Balance screen): the totals, then the lines added,
   changed and removed by a Save / Modify, or the lines deleted / posted.
--------------------------------------------------------- */

const two = (value: unknown): string => Number(value).toFixed(2);

const showDate = (value: string | null): string => (value ? value.split("-").reverse().join("/") : "");

const entry = (line: CustSuppBeginningBalanceLine): string =>
  `Doc No : ${line.fdocno} (${line.fbrid}) Date ${showDate(line.fdate)} Debit ${two(line.fdebit)} Credit ${two(line.fcredit)}`;

// a line is known by its branch and Document No. (and its turn, when the same one is entered twice)
const byKey = (lines: CustSuppBeginningBalanceLine[]) => {
  const seen = new Map<string, number>();

  return new Map(
    lines.map((line) => {
      const name = `${line.fbrid}|${line.fdocno}`;
      const turn = (seen.get(name) ?? 0) + 1;
      seen.set(name, turn);

      return [`${name}|${turn}`, line] as const;
    })
  );
};

export function buildCustSuppBeginningBalanceAuditNote(
  account: string,
  action: "S" | "M" | "D" | "T",
  before: CustSuppBeginningBalanceLine[],
  after: CustSuppBeginningBalanceLine[]
): string {
  const lines = action === "D" ? before : after;
  const sum = (field: "fdebit" | "fcredit") => lines.reduce((total, line) => total + Number(line[field]), 0);

  const parts: string[] = [
    `Customer/Supplier : ${account}; Lines : ${lines.length}; Total Debit : ${two(sum("fdebit"))}; Total Credit : ${two(sum("fcredit"))}`,
  ];

  if (action === "D") parts.push(`Deleted: ${before.map(entry).join("; ")}`);
  if (action === "T") parts.push(`Posted: ${after.map(entry).join("; ")}`);

  if (action === "S" || action === "M") {
    const old = byKey(before);
    const now = byKey(after);

    const added = [...now].filter(([key]) => !old.has(key)).map(([, line]) => entry(line));
    const removed = [...old].filter(([key]) => !now.has(key)).map(([, line]) => entry(line));
    const changed: string[] = [];

    for (const [key, line] of now) {
      const was = old.get(key);
      if (!was) continue;

      const changes: string[] = [];
      if (showDate(was.fdate) !== showDate(line.fdate)) changes.push(`Date ${showDate(was.fdate)} -> ${showDate(line.fdate)}`);
      if (two(was.fdebit) !== two(line.fdebit)) changes.push(`Debit ${two(was.fdebit)} -> ${two(line.fdebit)}`);
      if (two(was.fcredit) !== two(line.fcredit)) changes.push(`Credit ${two(was.fcredit)} -> ${two(line.fcredit)}`);
      if ((was.fdescription ?? "") !== (line.fdescription ?? "")) {
        changes.push(`Description '${was.fdescription ?? ""}' -> '${line.fdescription ?? ""}'`);
      }

      if (changes.length > 0) changed.push(`Doc No : ${line.fdocno} (${line.fbrid}) (${changes.join("; ")})`);
    }

    if (added.length > 0) parts.push(`Added: ${added.join("; ")}`);
    if (changed.length > 0) parts.push(`Changed: ${changed.join("; ")}`);
    if (removed.length > 0) parts.push(`Removed: ${removed.join("; ")}`);
  }

  const note = parts.join("\n");

  // tbluseraudit.fnote is varchar(2000)
  return note.length > 2000 ? `${note.slice(0, 1996)}...` : note;
}

/* ---------------------------------------------------------
   PRINT (the old rptCustBeginningBalancePrint): the company, the customer/supplier and
   the saved lines - Branch (its name), Document No. (fdoctypeno), Date, Debit, Credit, Description.
--------------------------------------------------------- */

export type CustSuppBeginningBalancePrintLine = Omit<CustSuppBeginningBalanceLine, "fbrid"> & { fbrname: string };

export type CustSuppBeginningBalancePrint = {
  header: {
    fconame: string;
    fcsaccountid: string;
    fcsaccountname: string;
    // "<user>  dd/mm/yyyy hh:mm" of the save: the "Created By" line at the bottom right of the print
    fsavedby: string;
  };
  lines: CustSuppBeginningBalancePrintLine[];
};

export async function getCustSuppBeginningBalancePrintService(
  PstrCoID: string,
  lkpCSAccountID: string
): Promise<CustSuppBeginningBalancePrint> {
  const saved = await inTransaction(async (client) => ({
    header: (await fetchCursor<CustSuppBeginningBalanceHeader>(client, "GHD", PstrCoID, lkpCSAccountID))[0],
    lines: await fetchCursor<CustSuppBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID),
  }));

  const company = await pool.query(`SELECT fconame FROM dbo.tblcompany WHERE fcoid = $1`, [PstrCoID]);

  const account = await pool.query(
    `SELECT fcsaccountname FROM dbo.tblaccountcs WHERE fcoid = $1 AND fcsaccountid = $2`,
    [PstrCoID, lkpCSAccountID]
  );

  const branches = await pool.query(`SELECT fbrid, fbrname FROM dbo.tblbranch WHERE fcoid = $1`, [PstrCoID]);
  const branchName = new Map(
    branches.rows.map((b) => [String(b.fbrid).trim(), String(b.fbrname ?? "").trim()] as const)
  );

  return {
    header: {
      fconame: String(company.rows[0]?.fconame ?? "").trim(),
      fcsaccountid: lkpCSAccountID,
      fcsaccountname: String(account.rows[0]?.fcsaccountname ?? "").trim(),
      fsavedby: savedByInfo(saved.header?.fcuserid, saved.header?.fcuserdateraw),
    },
    lines: saved.lines.map(({ fbrid, ...line }) => ({
      ...line,
      // the print's Document No.; a row without it gets "BG/<Document No.>", as the General Ledger does
      fdoctypeno: String(line.fdoctypeno ?? "").trim() || `BG/${line.fdocno}`,
      fbrname: branchName.get(String(fbrid).trim()) || String(fbrid).trim(),
    })),
  };
}
