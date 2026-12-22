// RptAuditJournalRpt.ts
// The printed Audit Journal (the old rptAuditJournalRpt), A4 landscape: the company, the heading, "Page x of y" and the Branch
// line (when one branch is chosen) at the top of every page, then Date | Document No. | Account ID | Account Name |
// Description | Div. ID | CC. ID | Debit | Credit, and a Total row at the end. "Printed By : ..." at the bottom right of every
// page (the stock look, common/reportStyle.ts, STOCK_REPORT_CSS).
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type AuditJournalLine = {
  txtDate: string;
  txtDocNo: string;
  txtAccountID: string;
  txtAccountName: string;
  txtDescription: string;
  txtDivID: string;
  txtCCID: string;
  txtDebit: number;
  txtCredit: number;
};

export type PrintReport = {
  txtCoName: string;
  txtHeading: string;
  // "Branch : X" ("" for all branches)
  txtBranch: string;
  txtReportInfo: string;
  lines: AuditJournalLine[];
  txtTotalDebit: number;
  txtTotalCredit: number;
};

// the amounts: 2 decimals, a negative in brackets, 0 as 0.00
export const formatAmount = (value: number) => {
  const text = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return value < 0 ? `(${text})` : text;
};

// Account ID, Div. ID and CC. ID are as wide as in the Document List (its 185 mm table: Account ID 27.75 mm, Div. ID and CC. ID 19.8 mm each);
// this table is 275 mm (A4 landscape, 12 mm left and 10 mm right margin)
const PAGE_MM = 275;
const ACCOUNT_ID_MM = 27.75;
const ID_MM = 19.8;

// the columns of the table: label, the share of the page width and the side the text is on (the old report's widths)
export const COLUMNS: { label: string; weight: number; align?: "right" }[] = [
  { label: "Date", weight: 0.09 },
  { label: "Document No.", weight: 0.12 },
  { label: "Account ID", weight: ACCOUNT_ID_MM / PAGE_MM },
  { label: "Account Name", weight: 0.245 },
  { label: "Description", weight: 0.15 },
  { label: "Div. ID", weight: ID_MM / PAGE_MM },
  { label: "CC. ID", weight: ID_MM / PAGE_MM },
  { label: "Debit", weight: 0.075, align: "right" },
  { label: "Credit", weight: 0.075, align: "right" },
];

const lineHtml = (l: AuditJournalLine) => `<tr>
      <td style="white-space:nowrap">${esc(l.txtDate)}</td>
      <td>${esc(l.txtDocNo)}</td>
      <td>${esc(l.txtAccountID)}</td>
      <td>${esc(l.txtAccountName)}</td>
      <td>${esc(l.txtDescription)}</td>
      <td>${esc(l.txtDivID)}</td>
      <td>${esc(l.txtCCID)}</td>
      <td class="r">${formatAmount(l.txtDebit)}</td>
      <td class="r">${formatAmount(l.txtCredit)}</td>
    </tr>`;

export const buildHtml = (r: PrintReport) => {
  const columns = COLUMNS.length;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Audit Journal</title>
<style>${reportPrintCss({
    look: "inter",
    stockLook: true,
    reportInfo: r.txtReportInfo,
    orientation: "landscape",
    marginLeft: "12mm",
    groupSelector: "td.group",
  })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${COLUMNS.map((c) => `<col style="width:${(c.weight * 100).toFixed(1)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="${columns}" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="${columns}" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="${columns}" class="pagerow" style="border:0"></td></tr>
    ${r.txtBranch ? `<tr class="info"><td colspan="${columns}" style="border:0;height:25px">${esc(r.txtBranch)}</td></tr>` : ""}
    <tr class="labels">${COLUMNS.map((c) => `<th${c.align === "right" ? ' class="r"' : ""}>${esc(c.label)}</th>`).join("")}</tr>
  </thead>
  <tbody>
    ${r.lines.map(lineHtml).join("\n    ")}
    <tr class="tot">
      <td colspan="${columns - 2}" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatAmount(r.txtTotalDebit)}</b></td>
      <td class="r"><b>${formatAmount(r.txtTotalCredit)}</b></td>
    </tr>
  </tbody>
</table>
</body>
</html>`;
};

export const printAuditJournalReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
