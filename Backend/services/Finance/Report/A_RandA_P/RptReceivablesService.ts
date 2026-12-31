// services/Finance/Report/RptReceivablesService.ts
// Data access for the Receivables REPORT page
// (port of the rptReceivables form + rptReceivablesRpt / SP_rptReceivables
//  -> dbo.sp_rptreceivables).
import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";

export type Branch = { brId: string; brName: string };

export type ReceivablesParams = {
  coId: string;
  allBranches: boolean;
  branchId: string;
  forPeriod: boolean; // false = As On Date
  asOnDate: string; // DD/MM/YYYY - the As On Date (the end of the period too)
  fromDate: string | null; // DD/MM/YYYY - For A Period only (null = As On Date)
  toDate: string | null; // DD/MM/YYYY - For A Period only
  postStatus: 0 | 1 | 2; // 0 non posted, 1 posted, 2 all
  print0Bal: boolean;
  allAccounts: boolean; // false = One GL Account
  groupId: string; // GL Account Group ID (One GL Account)
  gAccountId: string; // GL Account ID (One GL Account)
};

export type ReceivableRow = {
  accountId: string;
  accountName: string;
  opening: number; // as the procedure returns it (fopbal)
  balance: number; // as the procedure returns it (fbalance)
  debit: number;
  credit: number;
  glId: string; // the GL account of the customer (the sections of All GL Accounts)
  glName: string;
};

export type ReceivablesData = {
  rows: ReceivableRow[];
  totalOpening: number;
  totalBalance: number;
  totalDebit: number;
  totalCredit: number;
};

type Db = Pick<PoolClient, "query">;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = Record<string, any>;

const text = (v: unknown): string => String(v ?? "").trim();

// numeric columns come back from pg as strings
const money = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n: number) => Number(n.toFixed(2));

// ------------------------------------------------------------
// Calls a Postgres PROCEDURE that returns a refcursor (INOUT):
// CALL + FETCH must run in ONE transaction (the procedure's temporary table
// lives until that transaction ends).
// ------------------------------------------------------------
let cursorSeq = 0;

const callCursor = async (
  name: string,
  args: unknown[],
  casts: string[],
): Promise<DbRow[]> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const cur = `cur_${name}_${process.pid}_${++cursorSeq}`.toLowerCase();
    const list = casts.map((c, i) => `$${i + 1}::${c}`).join(", ");

    await client.query(
      `CALL dbo.${name}(${list}, $${args.length + 1}::refcursor)`,
      [...args, cur],
    );
    const { rows } = await client.query(`FETCH ALL FROM "${cur}"`);
    await client.query("COMMIT");
    return rows;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    client.release();
  }
};

const q = (db: Db, sql: string, args: unknown[]) => db.query(sql, args);



// the branches the user may use (lkpBranch)
export const getUserBranches = async (
  coId: string,
  userId: string,
): Promise<Branch[]> => {
  const { rows } = await q(
    pool,
    `SELECT * FROM dbo.fillbranchofuser($1::varchar, $2::varchar)`,
    [coId, userId],
  );
  return rows
    .map((r) => ({
      brId: text(r.fbrid ?? r.brid),
      brName: text(r.fbrname ?? r.brname),
    }))
    .filter((b) => b.brId !== "");
};

// the GL Account Group of a GL account (tblAccount.fAccountGroupID) - sent to the procedure next to the GL Account ID
export const getGlGroup = async (coId: string, glId: string): Promise<{ groupId: string; glName: string }> => {
  const { rows } = await pool.query(
    `SELECT faccountgroupid, faccountname FROM dbo.tblaccount WHERE fcoid = $1 AND faccountid = $2`,
    [coId, glId],
  );
  return { groupId: text(rows[0]?.faccountgroupid), glName: text(rows[0]?.faccountname) };
};

// ------------------------------------------------------------
// THE REPORT - dbo.sp_rptreceivables (PROCEDURE with an INOUT refcursor)
//   rdgbranch: 0 = ONE, 1 = ALL
//   rdgperiod: 0 = As On Date, 1 = For A Period
//   cbopoststatus: 0 non posted, 1 posted, 2 all
//   strfromdate / strtodate: For A Period only (NULL = As On Date)
//   strasondate: the As On Date (or the end of the period)
//   chkorderbyacname: false = by account id, true = by account name
//   rdgaccount: 0 = One GL Account, 1 = All GL Accounts; strgroupid / straccountid: GL Account Group ID / GL Account ID
//   columns: fcsaccountid, fcsaccountname, fdebit, fcredit, fgaccountid, fgaccountname, fgroupid, fgroupname (+ others)
// ------------------------------------------------------------
export const getReceivables = async (
  p: ReceivablesParams,
): Promise<ReceivablesData> => {
  const rows = await callCursor(
    "sp_rptreceivables",
    [
      p.coId,
      p.allBranches ? 1 : 0,
      p.allBranches ? null : p.branchId,
      p.forPeriod ? 1 : 0, // p_rdgperiod
      p.fromDate,
      p.toDate,
      p.asOnDate, // p_strasondate
      p.postStatus,
      p.print0Bal,
      false, // p_chkorderbyacname: by account id
      p.allAccounts ? 1 : 0, // p_rdgaccount
      p.allAccounts ? null : p.groupId, // p_strgroupid
      p.allAccounts ? null : p.gAccountId, // p_straccountid
    ],
    [
      "varchar", // p_pstrcoid
      "smallint", // p_rdgbranch
      "varchar", // p_strbrid
      "smallint", // p_rdgperiod
      "varchar", // p_strfromdate
      "varchar", // p_strtodate
      "varchar", // p_strasondate
      "smallint", // p_cbopoststatus
      "boolean", // p_blnprint0bal
      "boolean", // p_chkorderbyacname
      "smallint", // p_rdgaccount
      "varchar", // p_strgroupid
      "varchar", // p_straccountid
    ],
  );

  const list: ReceivableRow[] = rows.map((r) => ({
    accountId: text(r.fcsaccountid),
    accountName: text(r.fcsaccountname),
    opening: money(r.fopbal),
    balance: money(r.fbalance),
    debit: money(r.fdebit),
    credit: money(r.fcredit),
    glId: text(r.fgaccountid),
    glName: text(r.fgaccountname),
  }));

  list.sort((a, b) =>
    a.accountId < b.accountId ? -1 : a.accountId > b.accountId ? 1 : 0,
  );

  return {
    rows: list,
    totalOpening: round2(list.reduce((t, r) => t + r.opening, 0)),
    totalBalance: round2(list.reduce((t, r) => t + r.balance, 0)),
    totalDebit: round2(list.reduce((t, r) => t + r.debit, 0)),
    totalCredit: round2(list.reduce((t, r) => t + r.credit, 0)),
  };
};
