// RptFinYearCloseBalRpt.ts
// The printed Beginning / Year Close Balance report (port of rptYearCloseBalRpt): A4 portrait, company name, heading,
// the branch (One Branch only) and the date, then Account ID / Account Name / C.C. ID / Debit / Credit coloured by the
// account level, and a Total row at the end (only the accounts of the chosen level). The same look as the GL Beginning
// Balance print. Printed through components/common/printHtml (a hidden iframe).

import { cssStr, esc, printHtmlDocument } from "../../../common/printHtml";
import { documentPrintCss } from "../../../common/reportStyle";
import {
  formatAmount,
  formatTotal,
} from "../../../Transaction/GLBeginningBalance/RptGLBeginningBalance";
import { LEVEL_COLOR } from "../RptTB/RptTBRpt";

// one row of the report (names = the server's response keys)
export type PrintRow = {
  lkpAccountID: string;
  txtAccountName: string;
  txtAccountLevel: number;
  lkpCCID: string;
  txtDebit: number;
  txtCredit: number;
};

export type PrintReport = {
  txtCoName: string;
  // "Beginning Balance" or "Year Close Balance for the Year 2026"
  txtHeading: string;
  // "Branch : X" for One Branch, "" for All Branch
  txtBranch: string;
  // dd-Mmm-yyyy of the first document
  dtpDate: string;
  // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  txtReportInfo: string;
  // the Account Level of the report: the Total adds up only the rows of this level
  txtAccountLevel: number;
  lines: PrintRow[];
  totals: { txtDebit: number; txtCredit: number };
};

export { formatAmount, formatTotal };

// the account level colours of the Trial Balance: 1 green, 2 blue, 3 magenta, the accounts dark slate; levels 1-3 are bold
export const levelColor = (level: number) => LEVEL_COLOR[level] ?? "#314158";
export const levelBold = (level: number) => level >= 1 && level <= 3;

const rowHtml = (row: PrintRow) => `<tr style="color:${levelColor(row.txtAccountLevel)};${levelBold(row.txtAccountLevel) ? "font-weight:bold" : ""}">
      <td>${esc(row.lkpAccountID)}</td>
      <td class="name">${esc(row.txtAccountName)}</td>
      <td>${esc(row.lkpCCID)}</td>
      <td class="r">${formatAmount(row.txtDebit)}</td>
      <td class="r">${formatAmount(row.txtCredit)}</td>
    </tr>`;

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.txtHeading)}</title>
<style>${documentPrintCss({
  look: "inter",
  orientation: "portrait",
  margin: "12mm 10mm 14mm 12mm",
  // the bottom right of every page: "Printed By : <user> <time>"
  reportInfo: cssStr(r.txtReportInfo),
  infoLabel: "Printed By",
  // the stock document look (common/reportStyle.ts, STOCK_DOCUMENT_CSS): the 11 px text, the line colour and the row spaces
  stockLook: true,
  extra: `
  .name { white-space: pre; } /* keeps the level indent */
  th:first-child { text-align: left; padding: 0 4px; } /* the first column here is the Account ID (text), not a centred Line column */
  `,
})}
</style>
</head>
<body>
<table>
  <colgroup>
    <col style="width:13%" /><col style="width:51%" /><col style="width:10%" />
    <col style="width:13%" /><col style="width:13%" />
  </colgroup>
  <thead>
    <tr><td colspan="5" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="5" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="5" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="5" class="info" style="border:0"><div style="display:flex;justify-content:space-between">
      <!-- Branch at the left (One Branch only), Date at the right end -->
      <span>${esc(r.txtBranch)}</span>
      <span class="date">Date : ${esc(r.dtpDate)}</span>
    </div></td></tr>
    <tr>
      <th>Account ID</th><th>Account Name</th><th>C.C. ID</th>
      <th class="r">Debit</th><th class="r">Credit</th>
    </tr>
  </thead>
  <tbody>
    ${r.lines.map(rowHtml).join("\n    ")}
    <tr class="tot">
      <td colspan="3" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatTotal(r.totals.txtDebit)}</b></td>
      <td class="r"><b>${formatTotal(r.totals.txtCredit)}</b></td>
    </tr>
  </tbody>
</table>
</body>
</html>`;

export const printYearCloseBalReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
