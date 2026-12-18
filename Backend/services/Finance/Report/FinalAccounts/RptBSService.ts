// services/Finance/Report/FinalAccounts/RptBSService.ts
// Data access for the Balance Sheet REPORT page
// (port of the rptBS form + rptBSRpt / SP_rptBS -> dbo.sp_rptbs).
import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";

export type Branch = { brId: string; brName: string };

export type BSAccountRow = {
  accountId: string;
  accountName: string;
  accountLevel: number;
  current: number; // As On Date
  previous: number; // one year back
};

// what the printed report draws, row by row
//   group      - "ASSETS" (heading)
//   sub        - "CURRENT ASSETS" (heading)
//   accountGroup - a level-3 account total (shown above its level-4 accounts)
//   line       - an account, with its two amounts
//   subTotal   - "CURRENT ASSETS TOTAL :"
//   groupTotal - "ASSETS TOTAL :"
export type BSLine = {
  kind: "group" | "sub" | "accountGroup" | "line" | "subTotal" | "groupTotal";
  accountId: string;
  accountLevel: number;
  text: string;
  indent: number;
  current: number | null;
  previous: number | null;
};

type BSBalanceRow = {
  accountId: string;
  accountName: string;
  accountLevel: number;
  balance: number;
};

type BSAccountMeta = {
  accountId: string;
  parentId: string;
  accountName: string;
  accountLevel: number;
};

export type BSParams = {
  coId: string;
  allBranches: boolean;
  branchId: string;
  asOnDate: string; // DD/MM/YYYY (what the procedure expects)
  accountLevel: number; // 2, 3 or 4
  postStatus: 0 | 1 | 2; // 0 unposted, 1 posted, 2 all
  print0Bal: boolean;
  printAcGroup: boolean;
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
export const getBalanceSheet = async (p: BSParams): Promise<BSBalanceRow[]> => {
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
      p.printAcGroup,
    ],
    ["varchar", "smallint", "varchar", "varchar", "smallint", "boolean", "smallint", "boolean"],
  );

  return rows
    .map((r) => ({
      accountId: text(r.faccountid).trim(),
      accountName: text(r.faccountname).trim(),
      accountLevel: money(r.faccountlevel),
      balance: money(r.fdrcr),
    }))
    .filter((row) => row.accountId !== "" && row.accountLevel === p.accountLevel);
};

export const getAccountHierarchy = async (coId: string): Promise<BSAccountMeta[]> => {
  const { rows } = await pool.query(
    `SELECT faccountid      AS "accountId",
            faccountgroupid AS "parentId",
            faccountname    AS "accountName",
            faccountlevel   AS "accountLevel"
       FROM dbo.tblaccount
      WHERE fcoid = $1`,
    [coId],
  );
  return rows.map((row) => ({
    accountId: text(row.accountId).trim(),
    parentId: text(row.parentId).trim(),
    accountName: text(row.accountName).trim(),
    accountLevel: money(row.accountLevel),
  }));
};

export const mergeBalanceSheetRows = (
  currentRows: BSBalanceRow[],
  previousRows: BSBalanceRow[],
): BSAccountRow[] => {
  const merged = new Map<string, BSAccountRow>();
  const addPeriod = (periodRows: BSBalanceRow[], period: "current" | "previous") => {
    for (const row of periodRows) {
      let existing = merged.get(row.accountId);
      if (!existing) {
        existing = {
          accountId: row.accountId,
          accountName: row.accountName,
          accountLevel: row.accountLevel,
          current: 0,
          previous: 0,
        };
        merged.set(row.accountId, existing);
      }
      existing[period] = row.balance;
    }
  };

  addPeriod(currentRows, "current");
  addPeriod(previousRows, "previous");
  return [...merged.values()].sort((a, b) => a.accountId.localeCompare(b.accountId));
};

// ------------------------------------------------------------
// The rows of the printed report (VB group headers / footers):
//   ASSETS                     <- group heading
//     CURRENT ASSETS           <- sub-group heading        (only when "Print A/c Group" is Yes and the level is 3 or 4)
//       CASH        1,234.50
//     CURRENT ASSETS TOTAL :
//   ASSETS TOTAL :
// The two amounts of a total are the sums of the lines under it.
// ------------------------------------------------------------
export const buildLines = (
  rows: BSAccountRow[],
  hierarchy: BSAccountMeta[],
  accountLevel: number,
  printAcGroup: boolean,
): BSLine[] => {
  const lines: BSLine[] = [];
  const showSub = printAcGroup && accountLevel >= 3;

  const accounts = new Map(hierarchy.map((account) => [account.accountId, account]));
  const ancestorAtLevel = (accountId: string, level: number) => {
    let account = accounts.get(accountId);
    const seen = new Set<string>();
    while (account && account.accountLevel !== level && !seen.has(account.accountId)) {
      seen.add(account.accountId);
      if (account.accountLevel < level || !account.parentId || account.parentId === account.accountId) {
        return undefined;
      }
      account = accounts.get(account.parentId);
    }
    return account?.accountLevel === level ? account : undefined;
  };

  type Sum = { current: number; previous: number };
  const zero = (): Sum => ({ current: 0, previous: 0 });
  const add = (s: Sum, r: BSAccountRow) => {
    s.current += r.current;
    s.previous += r.previous;
  };
  const amounts = (s: Sum) => ({
    current: round2(s.current),
    previous: round2(s.previous),
  });

  const detailRows = rows.filter((row) => row.accountLevel === accountLevel);
  const level3Totals = new Map<string, Sum>();
  if (accountLevel === 4) {
    for (const row of detailRows) {
      const parent = ancestorAtLevel(row.accountId, 3);
      if (!parent) throw new Error(`Account level 3 parent not found for ${row.accountId}`);
      const total = level3Totals.get(parent.accountId) ?? zero();
      add(total, row);
      level3Totals.set(parent.accountId, total);
    }
  }

  let group = "";
  let sub = "";
  let accountGroup = "";
  let groupSum = zero();
  let subSum = zero();
  let groupName = "";
  let subName = "";

  const closeSub = () => {
    if (showSub && sub !== "") {
      lines.push({
        kind: "subTotal",
        accountId: "",
        accountLevel: 2,
        text: `${subName} TOTAL :`,
        indent: 0,
        ...amounts(subSum),
      });
    }
    sub = "";
  };
  const closeGroup = () => {
    closeSub();
    if (group !== "") {
      lines.push({
        kind: "groupTotal",
        accountId: "",
        accountLevel: 1,
        text: `${groupName} TOTAL :`,
        indent: 0,
        ...amounts(groupSum),
      });
    }
    group = "";
  };

  for (const r of detailRows) {
    const groupAccount = ancestorAtLevel(r.accountId, 1);
    if (!groupAccount) throw new Error(`Account group not found for ${r.accountId}`);

    if (groupAccount.accountId !== group) {
      closeGroup();
      group = groupAccount.accountId;
      groupName = groupAccount.accountName;
      groupSum = zero();
      accountGroup = "";
      lines.push({
        kind: "group",
        accountId: groupAccount.accountId,
        accountLevel: 1,
        text: groupName,
        indent: 0,
        current: null,
        previous: null,
      });
    }

    const subAccount = showSub ? ancestorAtLevel(r.accountId, 2) : undefined;
    if (showSub && !subAccount) throw new Error(`Account subgroup not found for ${r.accountId}`);
    if (showSub && subAccount!.accountId !== sub) {
      closeSub();
      sub = subAccount!.accountId;
      subName = subAccount!.accountName;
      subSum = zero();
      accountGroup = "";
      if (showSub) {
        lines.push({
          kind: "sub",
          accountId: subAccount!.accountId,
          accountLevel: 2,
          text: subName,
          indent: 1,
          current: null,
          previous: null,
        });
      }
    }

    if (accountLevel === 4) {
      const parent = ancestorAtLevel(r.accountId, 3);
      if (!parent) throw new Error(`Account level 3 parent not found for ${r.accountId}`);
      if (parent.accountId !== accountGroup) {
        accountGroup = parent.accountId;
        const total = level3Totals.get(parent.accountId) ?? zero();
        lines.push({
          kind: "accountGroup",
          accountId: parent.accountId,
          accountLevel: 3,
          text: parent.accountName,
          indent: showSub ? 2 : 1,
          ...amounts(total),
        });
      }
    }

    lines.push({
      kind: "line",
      accountId: r.accountId,
      accountLevel: r.accountLevel,
      text: accounts.get(r.accountId)?.accountName ?? r.accountName,
      indent: accountLevel === 4 ? (showSub ? 3 : 2) : showSub ? 2 : 1,
      current: r.current,
      previous: r.previous,
    });
    add(subSum, r);
    add(groupSum, r);
  }
  closeGroup();

  return lines;
};
