// services/Finance/Report/RptAgeingReceivablesService.ts
// Data access for the Ageing of Receivables REPORT page
// (port of rptAgeingDr + rptAgeingDrRpt / SP_rptAgeingDr -> dbo.sp_rptageingdr).
import pool from "../.././../DB/db.js";

export type Branch = { brId: string; brName: string };
export type Account = { accountId: string; accountName: string };
export type AgeingMode = "Days" | "Month";

export type AgeingParams = {
  coId: string;
  userId: string;
  allBranches: boolean;
  branchId: string;
  allAccounts: boolean;
  gAccountId: string;
  asOnDate: string; // DD/MM/YYYY
  ageingMode: AgeingMode;
  postStatus: 0 | 1 | 2; // 0 non posted, 1 posted, 2 all
  print0Bal: boolean;
  balanceType: 0 | 1 | 2; // 0 debit only, 1 credit only, 2 all
};

// amounts: Balance, 7 ageing columns, Collection (9 values)
export type AgeingRow = { accountId: string; accountName: string; amounts: number[] };
export type AgeingData = { rows: AgeingRow[]; totals: number[] };
export type AgeingPeriod = { from: number; to: number };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = Record<string, any>;

const AMOUNT_COLUMNS = [
  "fbal", "fbaldr1", "fbaldr2", "fbaldr3", "fbaldr4", "fbaldr5", "fbaldr6", "fbaldr7", "fcumonthcollection",
];

const text = (v: unknown): string => String(v ?? "").trim();

// numeric columns come back from pg as strings
const money = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

// CALL + FETCH must run in ONE transaction (the procedure's temporary tables live until it ends)
let cursorSeq = 0;

const callCursor = async (name: string, args: unknown[], casts: string[]): Promise<DbRow[]> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const cur = `cur_${name}_${process.pid}_${++cursorSeq}`.toLowerCase();
    const list = casts.map((c, i) => `$${i + 1}::${c}`).join(", ");

    await client.query(`CALL dbo.${name}(${list}, $${args.length + 1}::refcursor)`, [...args, cur]);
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

export const getUserBranches = async (coId: string, userId: string): Promise<Branch[]> => {
  const { rows } = await pool.query(`SELECT * FROM dbo.fillbranchofuser($1::varchar, $2::varchar)`, [coId, userId]);
  return rows
    .map((r: DbRow) => ({ brId: text(r.fbrid ?? r.brid), brName: text(r.fbrname ?? r.brname) }))
    .filter((b: Branch) => b.brId !== "");
};

const getAccounts = async (fn: "fillparentaccountreceivablesid" | "fillparentaccountreceivablesname", coId: string): Promise<Account[]> => {
  const { rows } = await pool.query(`SELECT * FROM dbo.${fn}($1::varchar)`, [coId]);
  return rows.map((r: DbRow) => ({ accountId: text(r.faccountid), accountName: text(r.faccountname) }));
};

export const getGAccountsById = (coId: string) => getAccounts("fillparentaccountreceivablesid", coId);
export const getGAccountsByName = (coId: string) => getAccounts("fillparentaccountreceivablesname", coId);

export const getCompanyName = async (coId: string): Promise<string> => {
  const { rows } = await pool.query(`SELECT fconame FROM dbo.tblcompany WHERE fcoid = $1`, [coId]);
  return text(rows[0]?.fconame);
};

// the column ranges (VB GetAgeingPeriod), oldest last
export const getAgeingPeriods = async (coId: string, mode: AgeingMode): Promise<AgeingPeriod[]> => {
  const rows = await callCursor("sp_getageingperiod", [coId, "FIN", mode], ["varchar", "varchar", "varchar"]);
  return rows
    .map((r) => ({ from: money(r.ffrom), to: money(r.fto) }))
    .filter((p) => p.to > 0)
    .sort((a, b) => a.to - b.to)
    .slice(0, 6);
};

export const getAgeing = async (p: AgeingParams): Promise<AgeingData> => {
  const rows = await callCursor(
    "sp_rptageingdr",
    [
      p.coId,
      p.allBranches ? 1 : 0,
      p.allBranches ? null : p.branchId,
      p.allAccounts ? 1 : 0,
      p.allAccounts ? null : p.gAccountId,
      p.asOnDate,
      p.ageingMode,
      p.postStatus,
      p.print0Bal,
      p.balanceType,
      p.userId,
    ],
    [
      "varchar", // p_pstrcoid
      "smallint", // p_rdgbranch
      "varchar", // p_strbrid
      "smallint", // p_rdgaccount
      "varchar", // p_strgaccountid
      "varchar", // p_strasondate
      "varchar", // p_strageingmode
      "smallint", // p_cbopoststatus
      "boolean", // p_blnprint0bal
      "smallint", // p_rdgdrorcr
      "varchar", // p_pstruserid
    ],
  );

  const list: AgeingRow[] = rows.map((r) => ({
    accountId: text(r.fcsaccountid),
    accountName: text(r.faccountname),
    amounts: AMOUNT_COLUMNS.map((c) => money(r[c])),
  }));

  const totals = AMOUNT_COLUMNS.map((_, i) => Number(list.reduce((t, r) => t + r.amounts[i], 0).toFixed(2)));

  return { rows: list, totals };
};
