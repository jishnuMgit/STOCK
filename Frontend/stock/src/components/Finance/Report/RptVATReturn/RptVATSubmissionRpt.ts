// RptVATSubmissionRpt.ts
// The printed VAT Submission (the Submission button), A4 portrait - the old rptVATSubmissionRpt.
//
//   Description / Amount Excl. VAT / VAT Amt.
//   Sales by document and VAT %, their totals, the Trial Balance and the difference; an empty line; the same for Purchases.
//   As the old report: a total line is blue on grey, a difference red on grey.
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";
import { formatAmount } from "./RptVATReturnRpt";

// ---- what the server sends (names = the server's response keys) ----
export type SubmissionReport = {
  txtCoName: string;
  txtHeading: string;
  // "Branch : X" (one branch), "" for All Branch
  txtBranch: string;
  txtReportInfo: string;
  rows: {
    // ROW, TOTAL, DIFF, BLANK (the empty line between Sales and Purchases: no amounts)
    txtRowType: string;
    txtDescription: string;
    txtAmtExVat: number | null;
    txtVatAmt: number | null;
  }[];
};

export const SUBMISSION_LABELS = ["Description", "Amount Excl. VAT", "VAT Amt."];
export const SUBMISSION_WEIGHTS = [0.62, 0.21, 0.17];

export const formatOptional = (value: number | null) => (value === null ? "" : formatAmount(value));

const ROW_CSS = `
  tr.total td, tr.diff td { background: #dcdcdc; color: #0000ff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  tr.diff td { color: #ff0000; }`;

export const buildSubmissionHtml = (r: SubmissionReport) => {
  const cls = (i: number) => (i > 0 ? ' class="r"' : "");

  const rows = r.rows
    .map((row) => {
      const cells = [row.txtDescription, formatOptional(row.txtAmtExVat), formatOptional(row.txtVatAmt)];
      const rowClass = row.txtRowType === "TOTAL" ? ' class="total"' : row.txtRowType === "DIFF" ? ' class="diff"' : "";

      return `<tr${rowClass}>${cells.map((value, i) => `<td${cls(i)}>${esc(value) || "&nbsp;"}</td>`).join("")}</tr>`;
    })
    .join("\n    ");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>VAT Submission</title>
<style>${reportPrintCss({ look: "inter", stockLook: true, reportInfo: r.txtReportInfo, orientation: "portrait", marginLeft: "12mm", groupSelector: "td.group", extra: ROW_CSS })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${SUBMISSION_WEIGHTS.map((w) => `<col style="width:${(w * 100).toFixed(1)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="3" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="3" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="3" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="3" class="sub"  style="border:0">${esc(r.txtBranch)}</td></tr>
    <tr>${SUBMISSION_LABELS.map((label, i) => `<th${cls(i)}>${esc(label)}</th>`).join("")}</tr>
  </thead>
  <tbody>
    ${rows}
  </tbody>
</table>
</body>
</html>`;
};

export const printVATSubmissionReport = (report: SubmissionReport): void =>
  printHtmlDocument(buildSubmissionHtml(report));
