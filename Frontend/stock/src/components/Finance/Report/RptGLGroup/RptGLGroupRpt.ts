// RptGLGroupRpt.ts
// The printed General Ledger - Group report (port of rptGLGroupRpt "As On Date" / rptGLGroupPRpt "For A Period"): A4 portrait,
// company name, heading, branch, "Account Group : ID Name", then the column labels - Account ID, Account Name, [Opening,] Debit,
// Credit, Balance - and a "Total :" row at the end. Opening and Balance show "Dr" / "Cr"; Balance is a running balance down the list.
// Opens the browser print dialog from a hidden iframe (no pop-up to block).
// The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the Trial Balance and the stock documents - "Page x of y"
// on a line of its own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The
// company, the heading, the branch and the group repeat at the top of every page.
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

export type GLGroupRow = {
  accountId: string;
  accountName: string;
  opening: number; // Dr (+) / Cr (-)
  debit: number;
  credit: number;
  balance: number; // running Dr (+) / Cr (-)
};

export type GLGroupTotals = {
  opening: number;
  debit: number;
  credit: number;
  balance: number;
};

export type PrintReport = {
  coName: string;
  heading: string;
  branch: string;
  group: string; // "Account Group : <id>  <name>"
  reportInfo: string; // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  period: boolean; // false: As On Date (no Opening column)
  rows: GLGroupRow[];
  totals: GLGroupTotals;
};

// VB {0:#,#0.00}: 1,234.50
export const amount = (v: number) =>
  Math.abs(v).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// VB {0:#,#.00 Dr;#,#.00 Cr;0.00 Dr}: 1,234.50 Dr / 1,234.50 Cr / 0.00 Dr
export const drCr = (v: number) => `${amount(v)} ${v < 0 ? "Cr" : "Dr"}`;

// the column weights (Account Name gets the rest)
export const colWidths = (period: boolean) =>
  period ? [0.12, 0.3, 0.14, 0.14, 0.14, 0.16] : [0.13, 0.39, 0.16, 0.16, 0.16];

const rowHtml = (r: GLGroupRow, period: boolean) => `<tr>
  <td>${esc(r.accountId)}</td>
  <td class="name">${esc(r.accountName)}</td>
  ${period ? `<td class="r">${drCr(r.opening)}</td>` : ""}
  <td class="r">${amount(r.debit)}</td>
  <td class="r">${amount(r.credit)}</td>
  <td class="r">${drCr(r.balance)}</td>
</tr>`;

export const buildHtml = (r: PrintReport) => {
  const cols = r.period ? 6 : 5;
  const t = r.totals;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "portrait", marginLeft: "15mm", groupSelector: "td.group",
  extra: `
  th { vertical-align: bottom; }
  td.name { white-space: pre-wrap; }` })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${colWidths(r.period).map((w) => `<col style="width:${(w * 100).toFixed(2)}%" />`).join("\n    ")}
  </colgroup>
  <thead>
    <tr><td colspan="${cols}" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="${cols}" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="${cols}" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="${cols}" class="sub"  style="border:0">${esc(r.branch)}</td></tr>
    <tr><td colspan="${cols}" class="sub"  style="border:0;white-space:pre">${esc(r.group)}</td></tr>
    <tr>
      <th>Account ID</th><th>Account Name</th>
      ${r.period ? `<th class="r">Opening</th>` : ""}
      <th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th>
    </tr>
  </thead>
  <tbody>
    ${r.rows.map((row) => rowHtml(row, r.period)).join("\n")}
    <tr class="tot">
      <td colspan="2" class="r"><b>Total :</b></td>
      ${r.period ? `<td class="r"><b>${drCr(t.opening)}</b></td>` : ""}
      <td class="r"><b>${amount(t.debit)}</b></td>
      <td class="r"><b>${amount(t.credit)}</b></td>
      <td class="r"><b>${drCr(t.balance)}</b></td>
    </tr>
  </tbody>
</table>
</body>
</html>`;
};

export const printGLGroupReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
