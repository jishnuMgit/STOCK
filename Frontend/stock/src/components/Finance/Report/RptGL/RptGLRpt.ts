// RptGLRpt.ts
// The printed General Ledger (port of rptGLRpt): A4 LANDSCAPE, company name, heading,
// branch, then one block per account ("Account : id name", column labels,
// the lines with a running balance Dr / Cr and a "Total :" row). Every account
// starts on a new page and its header repeats on each page of the account.
// The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the stock documents - "Page x of y" on a line of its
// own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The company, the heading,
// the branch and the account repeat at the top of every page.
// buildHtml is used by the print preview; printGLReport sends the report to the
// printer (browser print dialog, hidden iframe - no pop-up).
//
// NOTE: the browser numbers the pages of the whole report ("Page 3 of 12").
// The PDF restarts the numbering for each account, like the VB report.

import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

export type GLLine = {
  date: string;
  brId: string;
  docType: string;
  docNo: string;
  description: string;
  ref: string;
  ccId: string;
  debit: number;
  credit: number;
  balance: string; // "1,234.00 Dr" / "1,234.00 Cr"
};

export type GLAccount = {
  accountId: string;
  accountName: string;
  rows: GLLine[];
  totalDebit: number;
  totalCredit: number;
  balance: string;
};

export type PrintReport = {
  coName: string;
  heading: string;
  branch: string;
  reportInfo: string; // "<user>  dd/mm/yyyy hh:mm" - "Printed By : ..." bottom right of every page
  accounts: GLAccount[];
};

// VB {0:#,#0.00}
export const amount = (v: number) =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// Date, Br. ID, Document No., Description, C.C ID, Debit, Credit, Balance (percent of the width; the labels are in the
// 14 px of the look, so the narrow columns are wide enough for them). The Document No. is the type and the number
// together ("BR JD-26000003", "OP"), as the Item History; it has the width of the old Type and Doc. No. columns.
const PERCENT = [8, 5.5, 14, 32, 6, 11, 11, 12.5];
export const COL_WIDTHS = PERCENT.map((p) => p / 100);

export const COL_LABELS = [
  "Date", "Br. ID", "Document No.", "Description",
  "C.C ID", "Debit", "Credit", "Balance",
];

// the first number column (Debit)
export const FIRST_AMOUNT_COL = 5;

// the Document No.: the document type and number ("BR JD-26000003"; the opening balance has only "OP")
export const documentNo = (r: GLLine) => [r.docType, r.docNo].filter((t) => t && t.trim() !== "").join(" ");

const rowHtml = (r: GLLine) => `<tr>
  <td>${esc(r.date)}</td>
  <td>${esc(r.brId)}</td>
  <td>${esc(documentNo(r))}</td>
  <td>${esc(r.description)}</td>
  <td>${esc(r.ccId)}</td>
  <td class="r">${amount(r.debit)}</td>
  <td class="r">${amount(r.credit)}</td>
  <td class="r">${esc(r.balance)}</td>
</tr>`;

// one account = one page: its own "Page x of y" (top right) and "Printed By : ..." (bottom right) are only for the screen
// (the print preview); a print has them in the page margin boxes, every account starting on a new page.
const accountHtml = (r: PrintReport, a: GLAccount, index: number, total: number) => `
<div class="pg${index === 0 ? "" : " pb"}">
<table class="g">
  <colgroup>
    ${COL_WIDTHS.map((w) => `<col style="width:${(w * 100).toFixed(2)}%" />`).join("\n    ")}
  </colgroup>
  <thead>
    <tr><td colspan="8" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="8" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="8" class="pagerow" style="border:0"><span class="pg-no">Page ${index + 1} of ${total}</span></td></tr>
    <tr><td colspan="8" class="sub"  style="border:0">${esc(r.branch)}</td></tr>
    <tr><td colspan="8" class="group">Account&nbsp; : &nbsp;${esc(a.accountId)}&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;${esc(a.accountName)}</td></tr>
    <tr>
      ${COL_LABELS.map((l, i) => `<th class="${i >= FIRST_AMOUNT_COL ? "r" : ""}">${l}</th>`).join("")}
    </tr>
  </thead>
  <tbody>
    ${a.rows.map(rowHtml).join("\n")}
    <tr class="tot">
      <td colspan="5" class="r"><b>Total :</b></td>
      <td class="r"><b>${amount(a.totalDebit)}</b></td>
      <td class="r"><b>${amount(a.totalCredit)}</b></td>
      <td class="r"><b>${esc(a.balance)}</b></td>
    </tr>
  </tbody>
</table>
<div class="pg-foot">Printed By : ${esc(r.reportInfo)}</div>
</div>`;

// THE PRINT PREVIEW SHOWS THE ACCOUNTS AS PAGES (on screen only): every account is a sheet of the A4 landscape shape, with its
// "Page x of y" at the top right and "Printed By : ..." at the bottom right, and a band where the next page begins - so the
// user sees, while scrolling, where a page ends and the next one starts. The preview's own single page label and Printed By
// line are not needed then.
const PAGE_CSS = `
  div.pg.pb { break-before: page; page-break-before: always; } /* each account on a new page */
  .pg-no, .pg-foot { display: none; }
  @media screen {
    .preview-page, .preview-printed { display: none !important; }
    div.pg { display: flex; flex-direction: column; min-height: 100vh; }
    .pg-no { display: block; text-align: right; font-size: 11px; font-weight: 400; }
    .pg-foot { display: block; margin-top: auto; padding-top: 12px; text-align: right; font-size: 9px; color: #000; }
    div.pg + div.pg::before { content: ""; display: block; height: 14px; margin: 28px -20px 20px -40px; background: #eef1f6;
      border-top: 1px dashed #8a97b0; border-bottom: 1px dashed #8a97b0; }
  }`;

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "landscape", marginLeft: "19mm", groupSelector: "td.group",
  extra: `
  td.co { height: 28px; } /* a smaller gap between the company name and the heading (the usual row is 36 px) */
  td.group { font-size: 11px; height: auto; vertical-align: top; padding-top: 0; padding-bottom: 12px; padding-left: 0; } /* the account line starts at the same left edge as the Branch line; it is 11 px too, as the rows; 12 px under it before the table - the same gap as under the Branch line */${PAGE_CSS}` })}
</style>
</head>
<body>
${r.accounts.map((a, i) => accountHtml(r, a, i, r.accounts.length)).join("\n")}
</body>
</html>`;

export const printGLReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
