// RptSupplierPurchaseRpt.ts
// The printed Supplier Purchase report - two layouts, chosen by the report the server sends (rdgDetOrSum):
//
//   Summary  (the old rptSupplierPurchaseRpt), A4 portrait:
//       Supplier : 70000   supplier1          <- a block per supplier
//       Date / Document No. (type and number: PI JD-2600001) / Amount, one line per document
//       Total :                               <- the Amount of the supplier
//
//   Detailed (the old rptPIprint / rptPRprint), A4 landscape: a block per document
//       Branch / Entry No. / Date, Supplier / P. Invoice No. (or P. Entry No.) / Supplier Amt.,
//       Currency / P.O. No. / Currency Rate
//       Sl. # / Item ID / Item Name / Unit / Qty. / Unit Price / Unit Cost /
//       Total Cost - one line per item, then Total :, Disc. Amt. and the Note
//
//   The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the stock documents - "Page x of y" on a line of its
//   own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The company and the
//   heading repeat at the top of every page.
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type SupplierPurchaseLine = {
  txtDate: string;
  txtDocNo: string; // the type and the number: PI JD-2600001
  txtAmountFC: number;
  txtAmount: number;
};

export type SupplierPurchaseSupplier = {
  lkpSupplierID: string;
  txtSupplierName: string;
  lines: SupplierPurchaseLine[];
  totals: { txtAmountFC: number; txtAmount: number };
};

export type SupplierPurchaseDetailLine = {
  txtSlNo: number;
  lkpItemID: string;
  txtItemName: string;
  txtUnit: string;
  txtQty: number;
  txtUnitPriceFC: number;
  txtTotalPriceFC: number;
  txtUnitPrice: number;
  txtUnitCost: number;
  txtTotalCost: number;
};

export type SupplierPurchaseDocument = {
  lkpBranch: string;
  txtBranchName: string;
  txtDocNo: string;
  txtDate: string;
  lkpSupplierID: string;
  txtSupplierName: string;
  txtPINo: string;
  txtPONo: string;
  txtCurrency: string;
  txtCurrencyRate: number;
  txtSupplierAmt: number;
  txtDiscAmtFC: number;
  txtDiscAmt: number;
  txtNote: string;
  lines: SupplierPurchaseDetailLine[];
  totals: { txtQty: number; txtTotalPriceFC: number; txtTotalCost: number };
};

type ReportCommon = {
  txtCoName: string;
  txtHeading: string;
  txtReportInfo: string;
};

// rdgDetOrSum 1 = Summary
export type SummaryReport = ReportCommon & {
  rdgDetOrSum: 1;
  txtBranch: string;
  suppliers: SupplierPurchaseSupplier[];
};

// rdgDetOrSum 0 = Detailed
export type DetailedReport = ReportCommon & {
  rdgDetOrSum: 0;
  rdgDocType: "PI" | "PR";
  txtPINoLabel: string;
  documents: SupplierPurchaseDocument[];
};

export type PrintReport = SummaryReport | DetailedReport;

// ---- the number formats of the old report ----

const fixed = (value: number, decimals: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

export const formatAmountFC = (value: number) => fixed(value, 4); // #,#0.0000
export const formatAmount = (value: number) => fixed(value, 2); // n2
export const formatQty = (value: number) => fixed(value, 3); // 3 decimals (10.000)
export const formatPrice = (value: number) => fixed(value, 2); // #,#0.00
export const formatCost = (value: number) => fixed(value, 4); // #,#0.0000


// the column weights, as the old reports
export const SUMMARY_WEIGHTS = [0.3, 0.45, 0.25]; // Date | Document No. | Amount (the old Type and Document No. widths joined)

// Line | Item ID | Item Name | Unit | Qty. | Unit Price | Unit Cost | Total Cost
// like the 8 columns of the Stock Adjustment print (3.6 / 14 / 44.1 / 4 / 6 / 6 / 6 / 14 %), but Unit Price (7.5 %) and Unit Cost (8.5 %) are wider so their headings stay on one line
export const DETAIL_WEIGHTS = [0.036, 0.14, 0.401, 0.04, 0.06, 0.075, 0.085, 0.14];

export const DETAIL_LABELS = [
  "Line",
  "Item ID",
  "Item Name",
  "Unit",
  "Qty.",
  "Unit Price",
  "Unit Cost",
  "Total Cost",
];

// the first numeric column of the Detailed layout (Qty.)
export const DETAIL_FIRST_NUMBER = 4;

/* ---------------------------------------------------------
   Summary
--------------------------------------------------------- */

const supplierHtml = (s: SupplierPurchaseSupplier) => `<tr><td colspan="3" class="group">Supplier&nbsp; : &nbsp;<b>${esc(s.lkpSupplierID)}</b>&nbsp;&nbsp;${esc(s.txtSupplierName)}</td></tr>
    ${s.lines
      .map(
        (l, index) => `<tr${index === 0 ? ' class="first"' : ""}>
      <td>${esc(l.txtDate)}</td>
      <td>${esc(l.txtDocNo)}</td>
      <td class="r">${formatAmount(l.txtAmount)}</td>
    </tr>`
      )
      .join("\n    ")}
    <tr class="tot">
      <td colspan="2" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatAmount(s.totals.txtAmount)}</b></td>
    </tr>`;

const summaryHtml = (r: SummaryReport) => `<table>
  <colgroup>
    ${SUMMARY_WEIGHTS.map((w) => `<col style="width:${(w * 100).toFixed(1)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="3" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="3" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="3" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="3" class="sub"  style="border:0">${esc(r.txtBranch)}</td></tr>
    <tr>
      <th>Date</th><th>Document No.</th>
      <th class="r">Amount</th>
    </tr>
  </thead>
  <tbody>
    ${r.suppliers.map(supplierHtml).join("\n    ")}
  </tbody>
</table>`;

/* ---------------------------------------------------------
   Detailed
--------------------------------------------------------- */

const detailLineHtml = (l: SupplierPurchaseDetailLine) => `<tr>
      <td class="c">${l.txtSlNo}</td>
      <td>${esc(l.lkpItemID)}</td>
      <td>${esc(l.txtItemName)}</td>
      <td class="u">${esc(l.txtUnit)}</td>
      <td class="r">${formatQty(l.txtQty)}</td>
      <td class="r">${formatPrice(l.txtUnitPrice)}</td>
      <td class="r">${formatCost(l.txtUnitCost)}</td>
      <td class="r">${formatCost(l.txtTotalCost)}</td>
    </tr>`;

const documentHtml = (d: SupplierPurchaseDocument, piLabel: string) => `<tr class="gap"><td colspan="8"></td></tr>
    <tr class="info">
      <td colspan="8"><div class="infogrid">
        <div>Branch : ${esc(d.txtBranchName)}</div>
        <div class="entry">Entry No. : <b>${esc(d.txtDocNo)}</b></div>
        <div class="date">Date : ${esc(d.txtDate)}</div>
        <div>Supplier : ${esc(d.lkpSupplierID)} ${esc(d.txtSupplierName)}</div>
        <div>${esc(piLabel)} : ${esc(d.txtPINo)}</div>
        <div class="date">Supplier Amt. : ${formatAmount(d.txtSupplierAmt)}</div>
        <div>Currency : ${esc(d.txtCurrency)}</div>
        <div>P.O. No. : ${esc(d.txtPONo)}</div>
        <div class="date">Currency Rate : ${d.txtCurrencyRate}</div>
      </div></td>
    </tr>
    <tr class="labels">
      ${DETAIL_LABELS.map((label, i) => `<th class="${i === 0 ? "c" : i >= DETAIL_FIRST_NUMBER ? "r" : ""}" style="white-space:nowrap">${esc(label)}</th>`).join("")}
    </tr>
    ${d.lines.map(detailLineHtml).join("\n    ")}
    <tr class="tot">
      <td colspan="4" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatQty(d.totals.txtQty)}</b></td>
      <td></td>
      <td></td>
      <td class="r"><b>${formatCost(d.totals.txtTotalCost)}</b></td>
    </tr>
    <tr class="foot">
      <td colspan="8">Disc. Amt. : <b>${formatPrice(d.txtDiscAmt)}</b></td>
    </tr>
    <tr class="foot">
      <td colspan="8">Note : ${esc(d.txtNote)}</td>
    </tr>`;

const detailedHtml = (r: DetailedReport) => `<table>
  <colgroup>
    ${DETAIL_WEIGHTS.map((w) => `<col style="width:${(w * 100).toFixed(1)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="8" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="8" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="8" class="pagerow" style="border:0"></td></tr>
  </thead>
  ${r.documents.map((d, index) => `<tbody class="keep${index > 0 ? " newpage" : ""}">${documentHtml(d, r.txtPINoLabel)}</tbody>`).join("\n  ")}
</table>`;

/* ---------------------------------------------------------
   The page
--------------------------------------------------------- */

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Supplier Purchase</title>
<style>${reportPrintCss({ reportInfo: r.txtReportInfo,
  look: "inter",
  // the stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the stock documents
  stockLook: true,
  orientation: r.rdgDetOrSum === 1 ? "portrait" : "landscape",
  marginLeft: r.rdgDetOrSum === 1 ? "20mm" : "12mm",
  groupSelector: "td.group",
  // the Detailed layout: the header of a document, its column labels and its footer
  extra: `
  tr.gap td { border: 0; height: 14px; }
  tr.info td { border: 0; height: 20px; }
  td.group { font-size: 11px; } /* the supplier line is 11 px too, as the rows and the totals */
  tr.info td.date { text-align: right; padding-right: 12px; white-space: nowrap; } /* the last text ends 12 px in from the right edge, as in the stock documents */
  /* the three lines of Branch / Entry No. / Date: the middle text is in the middle of the page, the same space on both sides of it */
  tr.info .infogrid { display: grid; grid-template-columns: 1fr auto 1fr; grid-auto-rows: 20px; align-items: center; white-space: nowrap; }
  tr.info .infogrid .date { text-align: right; padding-right: 12px; }
  tr.info .infogrid .entry b { font-size: 16px; } /* the Entry No. itself */
  tr.info td.entry { white-space: nowrap; } /* the Entry No. is never split over two lines */
  tr.foot td { border: 0; height: 20px; }`,
})}
</style>
</head>
<body>
${r.rdgDetOrSum === 1 ? summaryHtml(r) : detailedHtml(r)}
</body>
</html>`;

export const printSupplierPurchaseReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
