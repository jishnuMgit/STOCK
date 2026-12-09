// services/Finance/Report/GeneralLedger/RptGLGroupService.ts
// Data access for the General Ledger - Group REPORT page
// (port of rptGLGroup + rptGLGroupRpt / rptGLGroupPRpt + SP_rptGLGroup / SP_rptGLGroupP -> dbo.sp_rptglgroup).
import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";

export type Branch = { brId: string; brName: string };
export type AccountGroup = { accountId: string; accountName: string };

export type GLGroupRow = {
  accountId: string; // the child account / group
  accountName: string;
  opening: number; // Dr (+) / Cr (-); 0 for "As On Date"
  debit: number;
  credit: number;
  closing: number; // Dr (+) / Cr (-) of this row alone (the page adds them up as a running balance)
};

export type GLGroupData = {
  parentId: string;
  parentName: string;
  rows: GLGroupRow[];
};

export type GLGroupParams = {
  coId: string;
  allBranches: boolean;
  branchId: string;
  accountGroupId: string;
  period: boolean; // false: As On Date, true: For A Period
  fromDate: string; // DD/MM/YYYY (the As On Date when period is false)
  toDate: string; // DD/MM/YYYY
  postStatus: 0 | 1 | 2; // 0 not posted, 1 posted, 2 all
  print0Bal: boolean;
};

type Db = Pick<PoolClient, "query">;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = Record<string, any>;

const text = (v: unknown): string => String(v ?? "");

// numeric columns come back from pg as strings
const money = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

// ------------------------------------------------------------
// Calls a Postgres PROCEDURE that returns a refcursor (INOUT):
// CALL + FETCH must run in ONE transaction.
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

// ------------------------------------------------------------
// LOOKUPS (VB FillCombos)
// ------------------------------------------------------------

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
      brId: text(r.fbrid ?? r.brid).trim(),
      brName: text(r.fbrname ?? r.brname).trim(),
    }))
    .filter((b) => b.brId !== "");
};

// lkpAccountGroupID / lkpAccountGroupName: the account GROUPS only (fGroupOrHead = 'G')
export const getAccountGroups = async (
  coId: string,
): Promise<AccountGroup[]> => {
  const { rows } = await q(
    pool,
    `SELECT faccountid, faccountname
       FROM dbo.tblaccount
      WHERE fcoid = $1::varchar AND fgph = 'G'
      ORDER BY faccountid`,
    [coId],
  );
  return rows.map((r) => ({
    accountId: text(r.faccountid).trim(),
    accountName: text(r.faccountname).trim(),
  }));
};

// ------------------------------------------------------------
// THE REPORT - dbo.sp_rptglgroup (PROCEDURE with an INOUT refcursor)
// ------------------------------------------------------------
export const getGLGroup = async (p: GLGroupParams): Promise<GLGroupData> => {
  const rows = await callCursor(
    "sp_rptglgroup",
    [
      p.coId,
      p.allBranches ? 1 : 0,
      p.allBranches ? null : p.branchId,
      p.accountGroupId,
      p.period ? 1 : 0,
      p.fromDate,
      p.period ? p.toDate : null,
      p.postStatus,
      p.print0Bal,
    ],
    [
      "varchar",
      "smallint",
      "varchar",
      "varchar",
      "smallint",
      "varchar",
      "varchar",
      "smallint",
      "boolean",
    ],
  );

  return {
    parentId: text(rows[0]?.fparentaccountid).trim(),
    parentName: text(rows[0]?.parentaccountname).trim(),
    rows: rows.map((r) => ({
      accountId: text(r.fchildaccountid).trim(),
      accountName: text(r.childaccountname).trim(),
      opening: money(r.fopdrcr),
      debit: money(r.fdr),
      credit: money(r.fcr),
      closing: money(r.fcldrcr),
    })),
  };
};
