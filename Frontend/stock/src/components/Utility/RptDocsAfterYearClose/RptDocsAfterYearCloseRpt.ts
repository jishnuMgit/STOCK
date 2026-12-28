// RptDocsAfterYearCloseRpt.ts
// The printed Documents After Year Close (the old rptDocAfterYearCloseRpt), A4 portrait: the company, the heading and
// "Page x of y" at the top of every page, then for every branch a "Branch : X" line, its documents and a Total row.
//     Type | Document No. | Date | Debit | Credit | User ID | User Date
// "Printed By : ..." at the bottom right of every page (the stock look, common/reportStyle.ts, STOCK_REPORT_CSS).
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../common/printHtml";
import { reportPrintCss } from "../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type DocsAfterYearCloseLine = {
  txtDocType: string;
  txtDocNo: string;
  txtDate: string;
  txtDebit: number;
  txtCredit: number;
  txtUserID: string;
  txtUserDate: string;
};

export type DocsAfterYearCloseBranch = {
  lkpBranch: string;
  txtBranchName: string;
  lines: DocsAfterYearCloseLine[];
  txtTotalDebit: number;
  txtTotalCredit: number;
};

export type PrintReport = {
  txtCoName: string;
  txtHeading: string;
  txtReportInfo: string;
  branches: DocsAfterYearCloseBranch[];
};

// the amounts: 2 decimals, a negative in brackets, 0 as 0.00
export const formatAmount = (value = 0) => {
  const text = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return value < 0 ? `(${text})` : text;
};

// the columns, widths out of 675. The date columns have less space inside their cells, so they can be narrow
export const COLUMNS: { label: string; width: number; amount?: boolean; date?: boolean }[] = [
  { label: "Type", width: 45 },
  { label: "Document No.", width: 105 },
  { label: "Date", width: 55, date: true },
  { label: "Debit", width: 132, amount: true },
  { label: "Credit", width: 132, amount: true },
  { label: "User ID", width: 147 },
  { label: "User Date", width: 59, date: true },
];

export const lineCells = (line: DocsAfterYearCloseLine) => [
  line.txtDocType,
  line.txtDocNo,
  line.txtDate,
  formatAmount(line.txtDebit),
  formatAmount(line.txtCredit),
  line.txtUserID,
  line.txtUserDate,
];

export const buildHtml = (r: PrintReport) => {
  const count = COLUMNS.length;
  const tableWidth = COLUMNS.reduce((sum, c) => sum + c.width, 0);
  const cellClass = (c: (typeof COLUMNS)[number]) => (c.amount ? ' class="r"' : c.date ? ' class="d"' : "");

  const branchHtml = (b: DocsAfterYearCloseBranch) => `<tr><td colspan="${count}" class="group">Branch : ${esc(b.txtBranchName)}</td></tr>
    ${b.lines
      .map(
        (line, row) =>
          `<tr${row === 0 ? ' class="first"' : ""}>${lineCells(line)
            .map((cell, i) => `<td${cellClass(COLUMNS[i])}>${esc(cell)}</td>`)
            .join("")}</tr>`
      )
      .join("\n    ")}
    <tr class="tot">
      <td colspan="3" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatAmount(b.txtTotalDebit)}</b></td>
      <td class="r"><b>${formatAmount(b.txtTotalCredit)}</b></td>
      <td colspan="2"></td>
    </tr>`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Documents After Year Close</title>
<style>${reportPrintCss({
    look: "inter",
    stockLook: true,
    reportInfo: r.txtReportInfo,
    orientation: "portrait",
    marginLeft: "20mm",
    groupSelector: "td.group",
  })}
  td.d, th.d { padding: 0 2px; white-space: nowrap; }
  @media screen { html body { padding-left: 60px; padding-right: 20px; } }
</style>
</head>
<body>
<table>
  <colgroup>
    ${COLUMNS.map((c) => `<col style="width:${((c.width / tableWidth) * 100).toFixed(2)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="${count}" class="co" style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="${count}" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="${count}" class="pagerow" style="border:0"></td></tr>
    <tr class="labels">${COLUMNS.map((c) => `<th${cellClass(c)}>${esc(c.label)}</th>`).join("")}</tr>
  </thead>
  <tbody>
    ${r.branches.map(branchHtml).join("\n    ")}
  </tbody>
</table>
</body>
</html>`;
};

export const printDocsAfterYearCloseReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
