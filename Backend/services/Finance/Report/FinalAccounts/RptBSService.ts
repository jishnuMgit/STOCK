// services/Finance/Report/FinalAccounts/RptBSService.ts
// Data access for the Balance Sheet REPORT page
// (port of the rptBS form + rptBSRpt / SP_rptBS -> dbo.sp_rptbs).
import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";

export type Branch = { brId: string; brName: string };

// one account line of the report (at the requested account level), with its group and sub-group
export type BSAccountRow = {
  groupId: string; // level 1: ASSETS / LIABILITIES
  groupName: string;
  subGroupId: string; // level 2: CURRENT ASSETS ...
  subGroupName: string;
  accountId: string;
  accountName: string;
  current: number; // As On Date
  previous: number; // one year back
  yearBefore: number; // two years back
};

// what the printed report draws, row by row
//   group      - "ASSETS" (heading)
//   sub        - "CURRENT ASSETS" (heading)
//   line       - an account, with its three amounts
//   subTotal   - "CURRENT ASSETS TOTAL :"
//   groupTotal - "ASSETS TOTAL :"
export type BSLine = {
  kind: "group" | "sub" | "line" | "subTotal" | "groupTotal";
  text: string;
  current: number | null;
  previous: number | null;
  yearBefore: number | null;
};

export type BSParams = {
  coId: string;
  allBranches: boolean;
  branchId: string;
  asOnDate: string; // DD/MM/YYYY (what the procedure expects)
  accountLevel: number; // 2, 3 or 4
  postStatus: 0 | 1 | 2; // 0 unposted, 1 posted, 2 all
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

const round2 = (n: number) => Number(n.toFixed(2));

// ------------------------------------------------------------
// Calls a Postgres PROCEDURE that returns a refcursor (INOUT):
// CALL + FETCH must run in ONE transaction.
// ------------------------------------------------------------
let cursorSeq = 0;

export const callCursor = async (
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

// ------------------------------------------------------------
// LOOKUPS (VB FillCombos) - a plain FUNCTION, called with SELECT
// ------------------------------------------------------------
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
      brId: text(r.fbrid ?? r.brid).trim(),
      brName: text(r.fbrname ?? r.brname).trim(),
    }))
    .filter((b) => b.brId !== "");
};

// ------------------------------------------------------------
// THE REPORT - dbo.sp_rptbs (PROCEDURE with an INOUT refcursor)
//   rdgbranch: 0 one branch, 1 all branches
// ------------------------------------------------------------
export const getBalanceSheet = async (p: BSParams): Promise<BSAccountRow[]> => {
  const rows = await callCursor(
    "sp_rptbs",
    [
      p.coId,
      p.allBranches ? 1 : 0,
      p.allBranches ? null : p.branchId,
      p.asOnDate,
      p.accountLevel,
      p.print0Bal,
      p.postStatus,
    ],
    ["varchar", "smallint", "varchar", "varchar", "smallint", "boolean", "smallint"],
  );

  return rows.map((r) => ({
    groupId: text(r.fgroupid).trim(),
    groupName: text(r.fgroupname).trim(),
    subGroupId: text(r.fsubgroupid).trim(),
    subGroupName: text(r.fsubgroupname).trim(),
    accountId: text(r.faccountid).trim(),
    accountName: text(r.faccountname).trim(),
    current: money(r.fdrcr),
    previous: money(r.fprevdrcr),
    yearBefore: money(r.fyearbefprevdrcr),
  }));
};

// ------------------------------------------------------------
// The rows of the printed report (VB group headers / footers):
//   ASSETS                     <- group heading
//     CURRENT ASSETS           <- sub-group heading        (only when "Print A/c Group" is Yes and the level is 3 or 4)
//       CASH        1,234.50
//     CURRENT ASSETS TOTAL :
//   ASSETS TOTAL :
// The three amounts of a total are the sums of the lines under it.
// ------------------------------------------------------------
export const buildLines = (
  rows: BSAccountRow[],
  accountLevel: number,
  printAcGroup: boolean,
): BSLine[] => {
  const lines: BSLine[] = [];
  const showSub = printAcGroup && accountLevel >= 3;

  type Sum = { current: number; previous: number; yearBefore: number };
  const zero = (): Sum => ({ current: 0, previous: 0, yearBefore: 0 });
  const add = (s: Sum, r: BSAccountRow) => {
    s.current += r.current;
    s.previous += r.previous;
    s.yearBefore += r.yearBefore;
  };
  const amounts = (s: Sum) => ({
    current: round2(s.current),
    previous: round2(s.previous),
    yearBefore: round2(s.yearBefore),
  });

  let group = "";
  let sub = "";
  let groupSum = zero();
  let subSum = zero();
  let groupName = "";
  let subName = "";

  const closeSub = () => {
    if (showSub && sub !== "") {
      lines.push({ kind: "subTotal", text: `${subName} TOTAL :`, ...amounts(subSum) });
    }
    sub = "";
  };
  const closeGroup = () => {
    closeSub();
    if (group !== "") {
      lines.push({ kind: "groupTotal", text: `${groupName} TOTAL :`, ...amounts(groupSum) });
    }
    group = "";
  };

  for (const r of rows) {
    if (r.groupId !== group) {
      closeGroup();
      group = r.groupId;
      groupName = r.groupName;
      groupSum = zero();
      lines.push({ kind: "group", text: r.groupName, current: null, previous: null, yearBefore: null });
    }
    if (r.subGroupId !== sub) {
      closeSub();
      sub = r.subGroupId;
      subName = r.subGroupName;
      subSum = zero();
      if (showSub) {
        lines.push({ kind: "sub", text: r.subGroupName, current: null, previous: null, yearBefore: null });
      }
    }

    lines.push({
      kind: "line",
      text: r.accountName,
      current: r.current,
      previous: r.previous,
      yearBefore: r.yearBefore,
    });
    add(subSum, r);
    add(groupSum, r);
  }
  closeGroup();

  return lines;
};
