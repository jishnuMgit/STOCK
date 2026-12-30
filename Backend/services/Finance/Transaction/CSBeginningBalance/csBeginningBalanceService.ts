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

export type CSBeginningBalanceHeader = {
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

export type CSBeginningBalanceLine = {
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

export interface CSBeginningBalanceRowPayload {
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

export async function getCSBeginningBalanceAccountListService(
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

// the divisions of one customer (none for a supplier), and whether each has a balance (fhaslines). A division that was
// removed from the customer but still has lines is listed too, so that its lines can be opened
export async function getCSBeginningBalanceDivisionListService(PstrCoID: string, lkpCSAccountID: string) {
  const { rows } = await pool.query(
    `
    WITH used AS (
      SELECT DISTINCT trim(fdivid) AS fdivid FROM dbo.tblarap
       WHERE fcoid = $1 AND fdoctype = 'BG' AND fcsaccountid = $2 AND coalesce(trim(fdivid), '') <> ''
    ), own AS (
      SELECT fdivid, fdivname FROM dbo.fillcustomerdivisions($1, $2)
    )
    SELECT coalesce(trim(own.fdivid), used.fdivid) AS fdivid, own.fdivname, used.fdivid IS NOT NULL AS fhaslines
      FROM own
      FULL JOIN used ON used.fdivid = trim(own.fdivid)
     ORDER BY 1
    `,
    [PstrCoID, lkpCSAccountID]
  );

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
  // "" = the lines without a division: every mode works on one division only
  lkpDivID: string;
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
      p_strdoctypeno   => $16::varchar,
      p_lkpdivid       => $17::varchar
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
      a.lkpDivID,
    ]
  );
};

const fetchCursor = async <T>(
  client: PoolClient,
  strmode: "GHD" | "GTL",
  PstrCoID: string,
  lkpCSAccountID: string,
  lkpDivID: string
): Promise<T[]> => {
  const cursor = `cur_csbg_${strmode}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

  await callSp(client, { strmode, PstrCoID, lkpCSAccountID, lkpDivID, cursor });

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
   VIEW: the lines of the customer's division, and whether they are posted
--------------------------------------------------------- */

export async function getCSBeginningBalanceService(
  PstrCoID: string,
  lkpCSAccountID: string,
  lkpDivID: string
): Promise<{ lines: CSBeginningBalanceLine[]; posted: boolean; header?: CSBeginningBalanceHeader }> {
  return inTransaction(async (client) => {
    const header = (await fetchCursor<CSBeginningBalanceHeader>(client, "GHD", PstrCoID, lkpCSAccountID, lkpDivID))[0];
    const lines = await fetchCursor<CSBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID, lkpDivID);

    return { lines, posted: header?.fpost === true, header };
  });
}

/* ---------------------------------------------------------
   SAVE / MODIFY (the old Apply): take all the lines of this division away, put every line in again
--------------------------------------------------------- */

export async function saveCSBeginningBalanceService(p: {
  PstrCoID: string;
  lkpCSAccountID: string;
  lkpDivID: string;
  rows: CSBeginningBalanceRowPayload[];
  PstrUserID: string;
  dtpServerDate?: string;
}): Promise<{ mode: "S" | "M"; before: CSBeginningBalanceLine[]; after: CSBeginningBalanceLine[] }> {
  return inTransaction(async (client) => {
    // one time for every line of this save
    const serverDate = await resolveServerDate(client, p.dtpServerDate);

    const header = (await fetchCursor<CSBeginningBalanceHeader>(client, "GHD", p.PstrCoID, p.lkpCSAccountID, p.lkpDivID))[0];
    const modify = Number(header?.flines ?? 0) > 0;
    const key = { PstrCoID: p.PstrCoID, lkpCSAccountID: p.lkpCSAccountID, lkpDivID: p.lkpDivID, PstrUserID: p.PstrUserID };

    // what the division has now, for the audit note
    const before = await fetchCursor<CSBeginningBalanceLine>(client, "GTL", p.PstrCoID, p.lkpCSAccountID, p.lkpDivID);
    const after: CSBeginningBalanceLine[] = [];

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
        // a Modify hands the creator back in
        savedBy: modify ? header?.fcuserid ?? null : null,
        savedOn: modify ? header?.fcuserdateraw ?? null : null,
        serverDate,
      });

      after.push({
        fslno: slNo,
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
   DELETE and POST: all the lines of the customer's division
--------------------------------------------------------- */

// -> the lines that were deleted / posted
const changeAll = (strmode: "D" | "T", PstrCoID: string, lkpCSAccountID: string, lkpDivID: string) =>
  inTransaction(async (client) => {
    const lines = await fetchCursor<CSBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID, lkpDivID);

    await callSp(client, { strmode, PstrCoID, lkpCSAccountID, lkpDivID });

    return lines;
  });

// one line (D1) -> the lines before and after
export const deleteCSBeginningBalanceLineService = (PstrCoID: string, lkpCSAccountID: string, lkpDivID: string, slNo: number) =>
  inTransaction(async (client) => {
    const before = await fetchCursor<CSBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID, lkpDivID);

    await callSp(client, { strmode: "D1", PstrCoID, lkpCSAccountID, lkpDivID, slNo });

    const after = await fetchCursor<CSBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID, lkpDivID);

    return { before, after };
  });

export const deleteCSBeginningBalanceService = (PstrCoID: string, lkpCSAccountID: string, lkpDivID: string) =>
  changeAll("D", PstrCoID, lkpCSAccountID, lkpDivID);

export const postCSBeginningBalanceService = (PstrCoID: string, lkpCSAccountID: string, lkpDivID: string) =>
  changeAll("T", PstrCoID, lkpCSAccountID, lkpDivID);

/* ---------------------------------------------------------
   THE AUDIT NOTE (as on the Beginning Balance screen): the division, the number(s) of the line(s)
   worked on and the totals, then the lines added, changed and removed by a Save / Modify, or the
   lines deleted / posted.
--------------------------------------------------------- */

const two = (value: unknown): string => Number(value).toFixed(2);

const showDate = (value: string | null): string => (value ? value.split("-").reverse().join("/") : "");

const entry = (line: CSBeginningBalanceLine): string =>
  `Document No. : ${line.fdocno} (${line.fbrid}) Date ${showDate(line.fdate)} Debit ${two(line.fdebit)} Credit ${two(line.fcredit)}`;

// a line is known by its branch and Document No. (and its turn, when the same one is entered twice)
const byKey = (lines: CSBeginningBalanceLine[]) => {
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

export function buildCSBeginningBalanceAuditNote(
  lkpDivID: string,
  action: "S" | "M" | "D" | "T",
  before: CSBeginningBalanceLine[],
  after: CSBeginningBalanceLine[]
): string {
  const lines = action === "D" ? before : after;
  const sum = (field: "fdebit" | "fcredit") => lines.reduce((total, line) => total + Number(line[field]), 0);

  const parts: string[] = [];
  // the lines this note is about: all of them, unless a Save / Modify touched only some
  let worked = lines;

  if (action === "D") parts.push(`Deleted: ${before.map(entry).join("; ")}`);
  if (action === "T") parts.push(`Posted: ${after.map(entry).join("; ")}`);

  if (action === "S" || action === "M") {
    const old = byKey(before);
    const now = byKey(after);

    const addedLines = [...now].filter(([key]) => !old.has(key)).map(([, line]) => line);
    const removedLines = [...old].filter(([key]) => !now.has(key)).map(([, line]) => line);
    const added = addedLines.map(entry);
    const removed = removedLines.map(entry);
    const changed: string[] = [];
    const changedLines: CSBeginningBalanceLine[] = [];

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

      if (changes.length > 0) changedLines.push(line);
      if (changes.length > 0) changed.push(`Document No. : ${line.fdocno} (${line.fbrid}) (${changes.join("; ")})`);
    }

    if (added.length > 0) parts.push(`Added: ${added.join("; ")}`);
    if (changed.length > 0) parts.push(`Changed: ${changed.join("; ")}`);
    if (removed.length > 0) parts.push(`Removed: ${removed.join("; ")}`);

    const touched = [...addedLines, ...changedLines, ...removedLines];
    if (touched.length > 0) worked = touched;
  }

  const lineNos = [...new Set(worked.map((line) => Number(line.fslno)))].sort((a, b) => a - b).join(", ");
  parts.unshift(
    `${lkpDivID ? `Division : ${lkpDivID}; ` : ""}Line : ${lineNos}; Debit Amt: ${two(sum("fdebit"))}; Credit Amt: ${two(sum("fcredit"))}`
  );

  const note = parts.join("\n");

  // tbluseraudit.fnote is varchar(2000)
  return note.length > 2000 ? `${note.slice(0, 1996)}...` : note;
}

/* ---------------------------------------------------------
   PRINT (the old rptCustBeginningBalancePrint): the company, the customer/supplier and
   the saved lines - Branch (its name), Document No. (fdoctypeno), Date, Debit, Credit, Description.
--------------------------------------------------------- */

export type CSBeginningBalancePrintLine = Omit<CSBeginningBalanceLine, "fbrid"> & { fbrname: string };

export type CSBeginningBalancePrint = {
  header: {
    fconame: string;
    fcsaccountid: string;
    fcsaccountname: string;
    // "Customer" or "Supplier" (the account's fcs): the word before the ID on the print
    fcsname: string;
    // "<user>  dd/mm/yyyy hh:mm" of the save: the "Created By" line at the bottom right of the print
    fsavedby: string;
    fdivision: string;
  };
  lines: CSBeginningBalancePrintLine[];
};

export async function getCSBeginningBalancePrintService(
  PstrCoID: string,
  lkpCSAccountID: string,
  lkpDivID: string
): Promise<CSBeginningBalancePrint> {
  const saved = await inTransaction(async (client) => ({
    header: (await fetchCursor<CSBeginningBalanceHeader>(client, "GHD", PstrCoID, lkpCSAccountID, lkpDivID))[0],
    lines: await fetchCursor<CSBeginningBalanceLine>(client, "GTL", PstrCoID, lkpCSAccountID, lkpDivID),
  }));

  // "D1  Test Div 1" on the line of the customer ("" for a balance without a division)
  const division = lkpDivID
    ? await pool.query(`SELECT fdivname FROM dbo.tblcustdivision WHERE fcoid = $1 AND fcustomerid = $2 AND trim(fdivid) = $3`, [
        PstrCoID,
        lkpCSAccountID,
        lkpDivID,
      ])
    : null;

  const company = await pool.query(`SELECT fconame FROM dbo.tblcompany WHERE fcoid = $1`, [PstrCoID]);

  const account = await pool.query(
    `SELECT fcsaccountname, fcs FROM dbo.tblaccountcs WHERE fcoid = $1 AND fcsaccountid = $2`,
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
      fcsname: String(account.rows[0]?.fcs ?? "").trim() === "S" ? "Supplier" : "Customer",
      fdivision: lkpDivID ? `${lkpDivID}  ${String(division?.rows[0]?.fdivname ?? "").trim()}`.trim() : "",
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
