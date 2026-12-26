// RptVerifyDocAccuracyRpt.ts
// The printed Verify Document Accuracy (the old rptVerifyDocAccuracyGLRpt and rptVerifyDocAccuracyARAPRpt), A4 portrait: the company,
// the heading and "Page x of y" at the top of every page, then for every branch a "Branch : X" line, its documents and a Total row.
//     Arithmetic   Type | Document No. | Date | Debit | Credit | Dr- Cr
//     Posting      Type | Document No. | Date | A/R & A/P in tblFinTrans (Debit, Credit) | A/R & A/P in tblARAP (Debit, Credit)
// "Printed By : ..." at the bottom right of every page (the stock look, common/reportStyle.ts, STOCK_REPORT_CSS).
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../common/printHtml";
import { reportPrintCss } from "../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type VerifyDocAccuracyAmount =
  | "txtDebit"
  | "txtCredit"
  | "txtDrCr"
  | "txtFinDebit"
  | "txtFinCredit"
  | "txtARAPDebit"
  | "txtARAPCredit";

export type VerifyDocAccuracyLine = {
  txtDocType: string;
  txtDocNo: string;
  txtDate: string;
} & Partial<Record<VerifyDocAccuracyAmount, number>>;

export type VerifyDocAccuracyBranch = {
  lkpBranch: string;
  txtBranchName: string;
  lines: VerifyDocAccuracyLine[];
  totals: Partial<Record<VerifyDocAccuracyAmount, number>>;
};

export type PrintReport = {
  txtCoName: string;
  txtHeading: string;
  txtReportInfo: string;
  rdgAccuracy: "Posting" | "Arithmetic";
  branches: VerifyDocAccuracyBranch[];
};

// the amounts: 2 decimals, a negative in brackets, 0 as 0.00
export const formatAmount = (value = 0) => {
  const text = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return value < 0 ? `(${text})` : text;
};

// the columns, widths out of 675: Document No. and Date only as wide as their text, the rest goes to the amounts
type Column = { label: string; width: number; amount?: VerifyDocAccuracyAmount };

const DOCUMENT_COLUMNS: Column[] = [
  { label: "Type", width: 55 },
  { label: "Document No.", width: 105 },
  { label: "Date", width: 59 }, // the least that shows dd-mm-yy on the paper
];

const COLUMNS: Record<PrintReport["rdgAccuracy"], Column[]> = {
  Arithmetic: [
    ...DOCUMENT_COLUMNS,
    { label: "Debit", width: 152, amount: "txtDebit" },
    { label: "Credit", width: 152, amount: "txtCredit" },
    { label: "Dr- Cr", width: 152, amount: "txtDrCr" },
  ],
  Posting: [
    ...DOCUMENT_COLUMNS,
    { label: "Debit", width: 114, amount: "txtFinDebit" },
    { label: "Credit", width: 114, amount: "txtFinCredit" },
    { label: "Debit", width: 114, amount: "txtARAPDebit" },
    { label: "Credit", width: 114, amount: "txtARAPCredit" },
  ],
};

// the first row of column labels: what stands above the amounts
export const TOP_LABELS: Record<PrintReport["rdgAccuracy"], { label: string; span: number }[]> = {
  Arithmetic: [
    { label: "", span: 3 },
    { label: "Documents", span: 3 },
  ],
  Posting: [
    { label: "", span: 3 },
    { label: "A/R & A/P in tblFinTrans", span: 2 },
    { label: "A/R & A/P in tblARAP", span: 2 },
  ],
};

export const columnsOf = (report: PrintReport) => COLUMNS[report.rdgAccuracy];

export const lineCells = (columns: Column[], line: VerifyDocAccuracyLine) => {
  const text = [line.txtDocType, line.txtDocNo, line.txtDate];
  return columns.map((c, i) => (c.amount ? formatAmount(line[c.amount]) : text[i]));
};

export const buildHtml = (r: PrintReport) => {
  const columns = columnsOf(r);
  const count = columns.length;
  const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  const right = (c: Column) => (c.amount ? ' class="r"' : "");

  const branchHtml = (b: VerifyDocAccuracyBranch) => `<tr><td colspan="${count}" class="group">Branch : ${esc(b.txtBranchName)}</td></tr>
    ${b.lines
      .map(
        (line, row) =>
          `<tr${row === 0 ? ' class="first"' : ""}>${lineCells(columns, line)
            .map((cell, i) => `<td${right(columns[i])}>${esc(cell)}</td>`)
            .join("")}</tr>`
      )
      .join("\n    ")}
    <tr class="tot">
      <td colspan="3" class="r"><b>Total :</b></td>
      ${columns
        .slice(3)
        .map((c) => `<td class="r"><b>${formatAmount(b.totals[c.amount!])}</b></td>`)
        .join("")}
    </tr>`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Verify Document Accuracy</title>
<style>${reportPrintCss({
    look: "inter",
    stockLook: true,
    reportInfo: r.txtReportInfo,
    orientation: "portrait",
    marginLeft: "12mm",
    groupSelector: "td.group",
  })}
  th.top { text-align: center; }
</style>
</head>
<body>
<table>
  <colgroup>
    ${columns.map((c) => `<col style="width:${((c.width / tableWidth) * 100).toFixed(2)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="${count}" class="co" style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="${count}" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="${count}" class="pagerow" style="border:0"></td></tr>
    <tr class="labels">${TOP_LABELS[r.rdgAccuracy].map((t) => `<th colspan="${t.span}" class="top">${esc(t.label)}</th>`).join("")}</tr>
    <tr class="labels">${columns.map((c) => `<th${right(c)}>${esc(c.label)}</th>`).join("")}</tr>
  </thead>
  <tbody>
    ${r.branches.map(branchHtml).join("\n    ")}
  </tbody>
</table>
</body>
</html>`;
};

export const printVerifyDocAccuracyReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
