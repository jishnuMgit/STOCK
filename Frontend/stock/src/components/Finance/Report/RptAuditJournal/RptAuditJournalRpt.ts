// RptAuditJournalRpt.ts
// The printed Audit Journal (the old rptAuditJournalRpt), A4 landscape: the company, the heading, "Page x of y" and the Branch
// line (when one branch is chosen) at the top of every page, then Date | Document No. | Line | Account ID | Account Name |
// Description | Div. ID | CC. ID | Debit | Credit, and a Total row at the end. "Printed By : ..." at the bottom right of every
// page (the stock look, common/reportStyle.ts, STOCK_REPORT_CSS).
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type AuditJournalLine = {
  txtDate: string;
  txtDocNo: string;
  txtLine: string;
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

// the columns of the table: label, the width in mm and the side the text is on. To make a column wider or narrower change ONLY its mm:
// the other columns keep their width, and the print and the PDF shrink the table to fit the paper (PRINT_SCALE below).
// Account ID, Div. ID and CC. ID are as wide as in the Document List.
const COLUMN_MM: { label: string; mm: number; align?: "right" | "center" }[] = [
  { label: "Date", mm: 19.25 },
  { label: "Document No.", mm: 33 },
  { label: "Line", mm: 11, align: "center" }, // narrow and in the middle, as the Line column of the Stock Transfer print (3.6%)
  { label: "Account ID", mm: 27.75 },
  { label: "Account Name", mm: 56.4 },
  { label: "Description", mm: 41.25 },
  { label: "Div. ID", mm: 19.8 },
  { label: "CC. ID", mm: 19.8 },
  { label: "Debit", mm: 36, align: "right" },
  { label: "Credit", mm: 36, align: "right" },
];

// the room for the table on the paper: A4 landscape (297 mm) with the 20 mm left and 10 mm right margin of this report
const PAGE_MM = 267;
const TABLE_MM = COLUMN_MM.reduce((sum, c) => sum + c.mm, 0);

// the table is wider than the paper: on paper its text and spaces are this much smaller (0.92 = 8% smaller), so everything fits as it does
// in the preview (the Print Preview window of this report is the wide one, and the table fills it).
export const PRINT_SCALE = Math.min(1, PAGE_MM / TABLE_MM);

// weight: the share of the table width
export const COLUMNS: { label: string; weight: number; align?: "right" | "center" }[] = COLUMN_MM.map(({ label, mm, align }) => ({
  label,
  weight: mm / TABLE_MM,
  align,
}));

const lineHtml = (l: AuditJournalLine) => `<tr>
      <td style="white-space:nowrap">${esc(l.txtDate)}</td>
      <td>${esc(l.txtDocNo)}</td>
      <td class="c">${esc(l.txtLine)}</td>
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
    marginLeft: "20mm", // a wider left margin than the right one, as the Document List
    groupSelector: "td.group",
  })}
  /* the wider left margin in the Print Preview too */
  @media screen { html body { padding-left: 60px; padding-right: 20px; } }
  /* a line with a long Description: every cell starts at the top (not in the middle). The space above and below puts a
     one-line row in the middle of its 27 px, as on the General Ledger */
  tbody td { vertical-align: top; padding-top: 6px; padding-bottom: 6px; }
  tbody td.c { padding-top: 6px; padding-bottom: 6px; } /* the line numbers: level with the rest of their row */
  /* on paper: the labels and the lines a little smaller, so the wider table fits */
  @media print {
    tr.labels th, tbody td { font-size: ${(11 * PRINT_SCALE).toFixed(2)}px; padding: 6px ${(4 * PRINT_SCALE).toFixed(2)}px; }
    tr.labels th { padding-top: 0; padding-bottom: 0; }
  }
</style>
</head>
<body>
<table>
  <colgroup>
    ${COLUMNS.map((c) => `<col style="width:${(c.weight * 100).toFixed(2)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="${columns}" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="${columns}" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="${columns}" class="pagerow" style="border:0"></td></tr>
    ${r.txtBranch ? `<tr class="info"><td colspan="${columns}" style="border:0;height:25px">${esc(r.txtBranch)}</td></tr>` : ""}
    <tr class="labels">${COLUMNS.map((c) => `<th${c.align ? ` class="${c.align === "right" ? "r" : "c"}"` : ""}>${esc(c.label)}</th>`).join("")}</tr>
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
