// RptCSBeginningBalance.ts
// The printed page (port of rptCustBeginningBalancePrint): A4 portrait, company name,
// heading, the customer/supplier, then Branch / Doc. No. / Date / Debit / Credit /
// Description and a Total row at the end. "Page x of y" top right and the report info
// bottom right of every page - the same look as the Beginning Balance print.
// Printed through components/common/printHtml (a hidden iframe).

import dayjs from "dayjs";

import { cssStr, esc, printHtmlDocument } from "../../common/printHtml";
import { documentPrintCss } from "../../common/reportStyle";

// one line of the report (names = the server's response keys)
export type PrintRow = {
  txtBranchName: string;
  txtDocNo: string;
  dtpDate: string | null;
  txtDebit: string;
  txtCredit: string;
  txtDescription: string | null;
};

export type PrintReport = {
  txtCoName: string;
  lkpCSAccountID: string;
  lkpCSAccountName: string;
  // "Customer" or "Supplier": the word before the ID ("Customer/Supplier" when the server sends none)
  txtCSName?: string;
  // "<Division ID>  <Division Name>": each division has its own balance ("" = without a division)
  txtDivision?: string;
  // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  txtReportInfo: string;
  // "<user>  dd/mm/yyyy hh:mm" of the save - bottom right of every page, after "Created By :" (the print's own user and time are used when empty)
  txtSavedBy?: string;
  rows: PrintRow[];
};

// "Customer Beginning Balance" or "Supplier Beginning Balance", by the account's type
export const reportHeading = (r: { txtCSName?: string }) => `${r.txtCSName || "Customer/Supplier"} Beginning Balance`;

// 1,234.50 (the old {0:#,#0.00})
export const formatAmount = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// the date as 25-Nov-2026
export const formatDate = (value: string | null | undefined) =>
  value ? dayjs(value).format("DD-MMM-YYYY") : "";

// spaced as the "Account" line of the General Ledger: two spaces each side of the colon, eight before the name
export const accountLine = (r: PrintReport) =>
  `${r.txtCSName || "Customer/Supplier"}  :  ${r.lkpCSAccountID}        ${r.lkpCSAccountName}${r.txtDivision ? `        Division  :  ${r.txtDivision}` : ""}`;

// the same for the HTML page, where plain spaces would close up (the name can still go on to a second line)
const accountLineHtml = (r: PrintReport) =>
  `${esc(r.txtCSName || "Customer/Supplier")}&nbsp; : &nbsp;${esc(r.lkpCSAccountID)}${"&nbsp;".repeat(8)}${esc(r.lkpCSAccountName)}${r.txtDivision ? `${"&nbsp;".repeat(8)}Division&nbsp; : &nbsp;${esc(r.txtDivision)}` : ""}`;

export const totalsOf = (rows: PrintRow[]) => ({
  debit: rows.reduce((sum, row) => sum + Number(row.txtDebit), 0),
  credit: rows.reduce((sum, row) => sum + Number(row.txtCredit), 0),
});

// Balance : Credit minus Debit, no sign - Cr when it is positive, Dr when negative (the same as the screen)
export const balanceText = (totals: { debit: number; credit: number }) => {
  const balance = Math.round((totals.credit - totals.debit) * 100) / 100 || 0;
  return `Balance : ${formatAmount(Math.abs(balance))}${balance > 0 ? " Cr" : balance < 0 ? " Dr" : ""}`;
};

const rowHtml = (row: PrintRow) => `<tr>
      <td>${esc(row.txtBranchName)}</td>
      <td class="wrap">${esc(row.txtDocNo)}</td>
      <td>${esc(formatDate(row.dtpDate))}</td>
      <td class="r">${formatAmount(Number(row.txtDebit))}</td>
      <td class="r">${formatAmount(Number(row.txtCredit))}</td>
      <td class="wrap">${esc(row.txtDescription)}</td>
    </tr>`;

export const buildHtml = (r: PrintReport) => {
  const totals = totalsOf(r.rows);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(reportHeading(r))}</title>
<style>${documentPrintCss({
  look: "inter",
  orientation: "portrait",
  margin: "12mm 10mm 14mm 12mm",
  // the bottom right of every page: "Created By : <user> <time of the save>" (the print's own user and time when none is saved)
  reportInfo: cssStr(r.txtSavedBy || r.txtReportInfo),
  infoLabel: r.txtSavedBy ? "Created By" : "Printed By",
  // the stock document look (common/reportStyle.ts, STOCK_DOCUMENT_CSS): the 11 px text, the line colour and the row spaces
  stockLook: true,
  extra: `
  .wrap { overflow-wrap: anywhere; }
  th:first-child { text-align: left; padding: 0 4px; } /* the first column here is the Branch (text), not a centred Line column */
  th.desc { text-align: left; }
  `,
})}
</style>
</head>
<body>
<table>
  <colgroup>
    <col style="width:17%" /><col style="width:16%" /><col style="width:12%" />
    <col style="width:13%" /><col style="width:13%" /><col style="width:29%" />
  </colgroup>
  <thead>
    <tr><td colspan="6" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="6" class="head" style="border:0">${esc(reportHeading(r))}</td></tr>
    <tr><td colspan="6" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="6" class="info" style="border:0">${accountLineHtml(r)}</td></tr>
    <tr>
      <th>Branch</th><th>Document No.</th><th>Date</th>
      <th class="r">Debit Amt.</th><th class="r">Credit Amt.</th><th class="desc">Description</th>
    </tr>
  </thead>
  <tbody>
    ${r.rows.map(rowHtml).join("\n    ")}
    <tr class="tot">
      <td colspan="3" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatAmount(totals.debit)}</b></td>
      <td class="r"><b>${formatAmount(totals.credit)}</b></td>
      <td class="wrap"><b>${balanceText(totals)}</b></td>
    </tr>
  </tbody>
</table>
</body>
</html>`;
};

export const printCSBeginningBalanceReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
