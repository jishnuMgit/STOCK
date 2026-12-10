// services/Finance/Report/FinalAccounts/RptPLService.ts
// Data access for the Profit & Loss REPORT page
// (port of the rptPL form + rptPL_PRpt / rptPL_MRpt and SP_rptPL_P / SP_rptPL_M -> dbo.sp_rptpl_p / dbo.sp_rptpl_m).
import pool from "../../../../DB/db.js";
import { callCursor } from "./RptBSService.js";

export type CostCenter = { ccId: string; ccName: string };

// one Income / Expense account row of the procedure
export type PLAccountRow = {
  groupBy: number; // 1 income, 2 expense
  accountId: string;
  accountName: string;
  level: number; // 1 - 4
  opening: number; // from the start of the year to the day before From Date
  current: number; // From Date to To Date ("For the Month")
  closing: number; // opening + current ("Upto the Month")
};

// what the printed report draws, row by row
//   group      - "Income" / "Expense" (heading)
//   line       - an account, with its amounts
//   groupTotal - "Income Total :" / "Expense Total :"
//   net        - "Net Profit / (Loss) :" (income - expense)
export type PLLine = {
  kind: "group" | "line" | "groupTotal" | "net";
  level: number; // the account level of a line (its colour and indent), 0 on the other rows
  accountId: string;
  text: string;
  amounts: number[]; // one per amount column; none on a heading row
};

export type PLParams = {
  coId: string;
  allBranches: boolean;
  branchId: string;
  allCostCenters: boolean;
  costCenterId: string;
  monthly: boolean; // For A Month (sp_rptpl_m, as on toDate) or For A Period (sp_rptpl_p)
  fromDate: string; // DD/MM/YYYY (what the procedure expects)
  toDate: string; // DD/MM/YYYY
  accountLevel: number; // 1 - 4
  postStatus: 0 | 1 | 2; // 0 unposted, 1 posted, 2 all
  print0Bal: boolean;
  printAcGroup: boolean;
};

const text = (v: unknown): string => String(v ?? "");

// numeric columns come back from pg as strings
const money = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number) => Number(n.toFixed(2));

// the cost centers of the company (dbo.fillcostcenters), in their position order
export const getCostCenters = async (coId: string): Promise<CostCenter[]> => {
  const { rows } = await pool.query(
    `SELECT fccid, fccname FROM dbo.fillcostcenters($1::varchar)`,
    [coId],
  );
  return rows
    .map((r) => ({ ccId: text(r.fccid).trim(), ccName: text(r.fccname).trim() }))
    .filter((c) => c.ccId !== "");
};

// ------------------------------------------------------------
// THE REPORT - two procedures with an INOUT refcursor, as the old app had:
//   For A Month  : dbo.sp_rptpl_m (as on the last day of the month) -> ffm_drcr, fum_drcr
//   For A Period : dbo.sp_rptpl_p (From Date, To Date)              -> fop_drcr, fcu_drcr, fcl_drcr
//   rdgbranch: 0 one branch, 1 all branches;  rdgcc: 0 one cost center, 1 all
// ------------------------------------------------------------
export const getProfitLoss = async (p: PLParams): Promise<PLAccountRow[]> => {
  const filters = [
    p.coId,
    p.allBranches ? 1 : 0,
    p.allBranches ? null : p.branchId,
    p.allCostCenters ? 1 : 0,
    p.allCostCenters ? null : p.costCenterId,
  ];
  const filterTypes = ["varchar", "smallint", "varchar", "smallint", "varchar"];
  const options = [p.accountLevel, p.postStatus, p.print0Bal, p.printAcGroup];
  const optionTypes = ["smallint", "smallint", "boolean", "boolean"];

  const rows = p.monthly
    ? await callCursor(
        "sp_rptpl_m",
        [...filters, p.toDate, ...options],
        [...filterTypes, "varchar", ...optionTypes],
      )
    : await callCursor(
        "sp_rptpl_p",
        [...filters, p.fromDate, p.toDate, ...options],
        [...filterTypes, "varchar", "varchar", ...optionTypes],
      );

  return rows.map((r) => ({
    groupBy: Number(r.fgroupby),
    accountId: text(r.faccountid).trim(),
    accountName: text(r.faccountname).trim(),
    level: Number(r.faccountlevel),
    opening: p.monthly ? 0 : money(r.fop_drcr), // a month has no Opening column
    current: money(p.monthly ? r.ffm_drcr : r.fcu_drcr),
    closing: money(p.monthly ? r.fum_drcr : r.fcl_drcr),
  }));
};

// ------------------------------------------------------------
// The rows of the printed report (VB group headers / footers):
//   Income                     <- heading
//     3000000  REVENUE         <- every level down to the Account Level when "Print A/c Group" is Yes
//     ...
//   Income Total :             <- the sum of the rows AT the Account Level
//   Expense
//     ...
//   Expense Total :
//   Net Profit / (Loss) :      <- income - expense
//   monthly: the amounts are "For the Month" and "Upto the Month"; period: "Opening", "Current Period", "Closing"
// ------------------------------------------------------------
export const buildLines = (
  rows: PLAccountRow[],
  accountLevel: number,
  monthly: boolean,
): PLLine[] => {
  const amountsOf = (r: PLAccountRow) =>
    monthly ? [r.current, r.closing] : [r.opening, r.current, r.closing];
  const count = monthly ? 2 : 3;
  const zero = () => Array<number>(count).fill(0);

  const lines: PLLine[] = [];
  const net = zero();

  for (const [groupBy, name] of [[1, "Income"], [2, "Expense"]] as const) {
    const group = rows.filter((r) => r.groupBy === groupBy);
    if (group.length === 0) continue;

    lines.push({ kind: "group", level: 0, accountId: "", text: name, amounts: [] });

    const total = zero();
    for (const r of group) {
      const amounts = amountsOf(r);
      lines.push({ kind: "line", level: r.level, accountId: r.accountId, text: r.accountName, amounts });
      // only the rows at the Account Level are added (the levels above them repeat the same money)
      if (r.level === accountLevel) {
        amounts.forEach((v, i) => {
          total[i] += v;
          net[i] += groupBy === 1 ? v : -v;
        });
      }
    }

    lines.push({ kind: "groupTotal", level: 0, accountId: "", text: `${name} Total :`, amounts: total.map(round2) });
  }

  lines.push({ kind: "net", level: 0, accountId: "", text: "Net Profit / (Loss) :", amounts: net.map(round2) });

  return lines;
};
