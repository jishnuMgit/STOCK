// RptVATReturnRpt.ts
// The printed VAT Return report, A4 landscape - the old "VAT Submission" Sales and Purchase reports.
//
//   Sales:    Invoice Date / Type / Invoice No. / Customer ID / Customer Name / VAT No. / Inv. Amt. Excl. VAT / VAT Amt.
//   Purchase: ... / Supplier ID / Supplier Name / VAT No. / Supplier Amt. Excl. VAT / P. VAT
//   a heading and a "Total :" for each group, then the grand total, and on the Summary the lines by VAT rate.
//   The amounts have 2 decimals, a negative with a minus (as the old report).
//   The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the company, the heading and the branch repeat at the top
//   of every page.
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type VATReturnLine = {
  // dd/mm/yyyy
  txtDate: string;
  txtDocType: string;
  txtDocNo: string;
  txtAccountID: string;
  txtAccountName: string;
  txtVatNo: string;
  txtAmtExVat: number;
  txtVatAmt: number;
};

export type VATReturnAmounts = {
  txtAmtExVat: number;
  txtVatAmt: number;
};

export type PrintReport = {
  txtCoName: string;
  txtHeading: string;
  // "Branch : X" (one branch), "" for All Branch
  txtBranch: string;
  txtReportInfo: string;
  // 0 Sales, 1 Purchase
  rdgSOrP: 0 | 1;
  // 0 Detail, 1 Summary
  rdgDetOrSum: 0 | 1;
  // one per heading, with its total
  groups: (VATReturnAmounts & { txtGroupName: string; lines: VATReturnLine[] })[];
  // Summary only: the lines under the Net Total
  breakdown: { txtVatName: string; txtAmtExVat: number }[];
  totals: VATReturnAmounts;
};

// the amounts: 2 decimals, a minus for a negative, 0 as 0.00
export const formatAmount = (value: number) =>
  value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type Column = {
  label: string;
  // share of the page width
  weight: number;
  right?: boolean;
  value: (l: VATReturnLine) => string;
};

// the columns of the report - the print and the PDF both use this list. The two amounts are always the last two.
export const getColumns = (r: PrintReport): Column[] => {
  const isSales = r.rdgSOrP === 0;
  const party = isSales ? "Customer" : "Supplier";

  return [
    { label: "Invoice Date", weight: 0.09, value: (l) => l.txtDate },
    { label: "Type", weight: 0.055, value: (l) => l.txtDocType },
    { label: "Invoice No.", weight: 0.11, value: (l) => l.txtDocNo },
    { label: `${party} ID`, weight: 0.09, value: (l) => l.txtAccountID },
    { label: `${party} Name`, weight: 0.26, value: (l) => l.txtAccountName },
    { label: "VAT No.", weight: 0.14, value: (l) => l.txtVatNo },
    {
      label: isSales ? "Inv. Amt. Excl. VAT" : "Supplier Amt. Excl. VAT",
      weight: 0.155,
      right: true,
      value: (l) => formatAmount(l.txtAmtExVat),
    },
    { label: isSales ? "VAT Amt." : "P. VAT", weight: 0.1, right: true, value: (l) => formatAmount(l.txtVatAmt) },
  ];
};

// the Purchase Detail calls its grand total "Total :" (as the old report), the others "Net Total :"
export const getTotalLabel = (r: PrintReport) => (r.rdgSOrP === 1 && r.rdgDetOrSum === 0 ? "Total :" : "Net Total :");

export const buildHtml = (r: PrintReport) => {
  const columns = getColumns(r);
  const span = columns.length;
  const cls = (c: Column) => (c.right ? ' class="r"' : "");

  const totalRow = (label: string, a: VATReturnAmounts) => `<tr class="tot">
      <td colspan="${span - 2}" class="r"><b>${esc(label)}</b></td>
      <td class="r"><b>${formatAmount(a.txtAmtExVat)}</b></td>
      <td class="r"><b>${formatAmount(a.txtVatAmt)}</b></td>
    </tr>`;

  const groups = r.groups
    .map(
      (g) => `<tr><td colspan="${span}" class="group">${esc(g.txtGroupName)}</td></tr>
    ${g.lines
      // the heading row has no lines, so the first row under it draws its own top line ("first")
      .map(
        (l, i) =>
          `<tr${i === 0 ? ' class="first"' : ""}>${columns.map((c) => `<td${cls(c)}>${esc(c.value(l))}</td>`).join("")}</tr>`,
      )
      .join("\n    ")}
    ${totalRow("Total :", g)}`,
    )
    .join("\n    ");

  // Summary: the lines by VAT rate, at the left under the Net Total
  const breakdown = r.breakdown
    .map(
      (line) => `<tr>
      <td colspan="3">${esc(line.txtVatName)} :</td>
      <td class="r">${formatAmount(line.txtAmtExVat)}</td>
      <td colspan="${span - 4}" style="border:0"></td>
    </tr>`,
    )
    .join("\n    ");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>VAT Return</title>
<style>${reportPrintCss({ look: "inter", stockLook: true, reportInfo: r.txtReportInfo, orientation: "landscape", marginLeft: "12mm", groupSelector: "td.group", extra: "td.group { padding-bottom: 7px; }" })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${columns.map((c) => `<col style="width:${(c.weight * 100).toFixed(1)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="${span}" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="${span}" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="${span}" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="${span}" class="sub"  style="border:0">${esc(r.txtBranch)}</td></tr>
    <tr>${columns.map((c) => `<th${cls(c)}>${esc(c.label)}</th>`).join("")}</tr>
  </thead>
  <tbody>
    ${groups}
    ${totalRow(getTotalLabel(r), r.totals)}
    ${breakdown}
  </tbody>
</table>
</body>
</html>`;
};

export const printVATReturnReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
