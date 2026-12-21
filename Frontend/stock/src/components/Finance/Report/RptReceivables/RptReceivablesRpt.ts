// RptReceivablesRpt.ts
// The printed Receivables report (port of rptReceivablesRpt): A4 portrait, company name,
// heading, branch, columns Account ID, Account Name, Debit, Credit and a
// "Total :" row at the end.
// The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the stock documents - "Page x of y" on a line of its
// own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The company, the heading
// and the branch repeat at the top of every page.
// buildHtml is used by the print preview; printReceivablesReport sends the
// report to the printer (browser print dialog, hidden iframe - no pop-up).

import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

export type ReceivableRow = {
  accountId: string;
  accountName: string;
  opening: number; // as the procedure returns them: not worked out here
  debit: number;
  credit: number;
  balance: number;
};

export type ReceivableSection = { title: string; rows: ReceivableRow[]; totalOpening: number; totalDebit: number; totalCredit: number; totalBalance: number };

export type PrintReport = {
  coName: string;
  heading: string;
  branch: string;
  reportInfo: string; // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  rows: ReceivableRow[];
  totalOpening: number;
  totalDebit: number;
  totalCredit: number;
  totalBalance: number;
  grouped?: boolean; // All GL Accounts: a block (GL account line, column labels, rows, Total) for each GL account, then a Grand Total
  account?: string; // One GL Account: its line above the column labels
  sections?: ReceivableSection[];
};

// VB {0:#,#0.00}
export const amount = (v: number) =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// Balance column: the absolute amount and DR (zero or positive) / CR (negative); the value itself is not changed
export const balanceText = (v: number) => `${amount(Math.abs(v))} ${v < 0 ? "Cr" : "Dr"}`;

// Account ID, Account Name, Opening, Debit, Credit, Balance
export const COLS = 6;
export const COL_WIDTHS = [0.12, 0.28, 0.15, 0.15, 0.15, 0.15];

type Totals = { opening: number; debit: number; credit: number; balance: number };

const rowHtml = (r: ReceivableRow) => `<tr>
  <td>${esc(r.accountId)}</td>
  <td>${esc(r.accountName)}</td>
  <td class="r">${amount(r.opening)}</td>
  <td class="r">${amount(r.debit)}</td>
  <td class="r">${amount(r.credit)}</td>
  <td class="r">${balanceText(r.balance)}</td>
</tr>`;

const HEAD = `<tr>
  <th>Account ID</th><th>Account Name</th>
  <th class="r">Opening</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th>
</tr>`;

const lineHtml = (t: string) => `<tr><td colspan="${COLS}" class="group" style="text-align:left;font-weight:normal;border:0">${esc(t)}</td></tr>`;

const totalHtml = (label: string, t: Totals) => `<tr class="tot">
  <td colspan="2" class="r"><b>${label}</b></td>
  <td class="r"><b>${amount(t.opening)}</b></td>
  <td class="r"><b>${amount(t.debit)}</b></td>
  <td class="r"><b>${amount(t.credit)}</b></td>
  <td class="r"><b>${balanceText(t.balance)}</b></td>
</tr>`;

const grand = (r: PrintReport): Totals => ({ opening: r.totalOpening, debit: r.totalDebit, credit: r.totalCredit, balance: r.totalBalance });

const bodyHtml = (r: PrintReport) => {
  if (r.grouped && r.sections) {
    const blocks = r.sections.map(
      (s) => `${lineHtml(s.title)}\n${HEAD}\n${s.rows.map(rowHtml).join("\n")}\n${totalHtml("Total :", { opening: s.totalOpening, debit: s.totalDebit, credit: s.totalCredit, balance: s.totalBalance })}`,
    );
    if (r.sections.length > 1) blocks.push(totalHtml("Grand Total :", grand(r)));
    return blocks.join("\n");
  }
  return `${r.rows.map(rowHtml).join("\n")}\n${totalHtml("Total :", grand(r))}`;
};

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "portrait", marginLeft: "25.4mm", groupSelector: "td.group",
  // the same as Ageing of Receivables: the GL Account line (11 px, 12 px under it, a gap after the Total of the account above)
  extra: `
  td.co { height: 28px; }
  td.group { font-size: 11px; height: auto; vertical-align: top; padding: 0 0 12px 0; white-space: pre-wrap; }
  tr.tot + tr td.group { padding-top: 14px; }
  th { padding-top: 5px; padding-bottom: 5px; line-height: 15px; }` })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${COL_WIDTHS.map((w) => `<col style="width:${(w * 100).toFixed(2)}%" />`).join("\n    ")}
  </colgroup>
  <thead>
    <tr><td colspan="${COLS}" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="${COLS}" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="${COLS}" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="${COLS}" class="sub"  style="border:0">${esc(r.branch)}</td></tr>
    ${r.account ? lineHtml(r.account) : ""}
    ${r.grouped ? "" : HEAD}
  </thead>
  <tbody>
    ${bodyHtml(r)}
  </tbody>
</table>
</body>
</html>`;

export const printReceivablesReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
