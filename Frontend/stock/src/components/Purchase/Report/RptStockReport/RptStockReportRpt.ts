// RptStockReportRpt.ts
// The printed Stock report (the old rptStockDetRpt and rptStockSumRpt).
//
//   Detailed - A4 portrait, by item: "Item : id name", then Date / Document No. (type and
//              number) / Txn.# / Unit Cost / Qty. In / Qty. Out / Balance (a running balance that starts
//              again for each item; the first row of an item is its opening stock, type OP),
//              and a Total row for the item (the In and Out and the final balance).
//   Summary  - A4 landscape, one row per item: Item ID / Item Name / Unit / Opening / Qty. In /
//              Qty. Out / Closing, and a Total row at the end.
//
// The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the stock documents - "Page x of y" on a line of its
// own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The company, the heading
// and the branch repeat at the top of every page.
// Printed through components/common/printHtml (a hidden iframe).
import dayjs from "dayjs";

import { esc, printHtmlDocument } from "../../../common/printHtml";
import { REPORT_STYLE, reportPrintCss } from "../../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type DetailLine = {
  txtDate: string | null;
  txtDocTypeNo: string;
  txtTxnNo: string;
  txtUnitCost: number | null;
  txtQtyIn: number;
  txtQtyOut: number;
  txtBalance: number;
};

export type DetailItem = {
  lkpItemID: string;
  txtItemName: string;
  lines: DetailLine[];
  txtTotalIn: number;
  txtTotalOut: number;
  txtTotalBalance: number;
};

export type SummaryLine = {
  lkpItemID: string;
  txtItemName: string;
  txtUnit: string;
  txtQtyOpening: number;
  txtQtyIn: number;
  txtQtyOut: number;
  txtQtyClosing: number;
};

export type SummaryTotals = {
  txtQtyOpening: number;
  txtQtyIn: number;
  txtQtyOut: number;
  txtQtyClosing: number;
};

// one branch of the report: its name and its items (Detailed) or its rows and its Total (Summary)
export type DetailBranch = {
  lkpBranch: string;
  txtBranchName: string;
  items: DetailItem[];
};

export type SummaryBranch = {
  lkpBranch: string;
  txtBranchName: string;
  lines: SummaryLine[];
  totals: SummaryTotals;
};

export type PrintReport = {
  txtMode: "D" | "S";
  txtCoName: string;
  txtHeading: string;
  txtBranch: string;
  txtReportInfo: string;
  detail: DetailBranch[];
  summary: { branches: SummaryBranch[]; totals: SummaryTotals };
};

// quantities: a whole number shows without decimals (the old #,#0), a fraction up to 3
export const formatQty = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });

// the Balance (and the Opening and the Closing of the Summary): always 3 decimals
export const formatBalance = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

// Unit Cost with 4 decimals (the old #,#0.0000); blank for the opening row
export const formatCost = (value: number | null) =>
  value === null
    ? ""
    : value.toLocaleString("en-US", {
        minimumFractionDigits: 4,
        maximumFractionDigits: 4,
      });

// dd-MMM-yy (the old Date column)
export const formatDate = (value: string | null) =>
  value ? dayjs(value).format("DD-MMM-YY") : "";

// the colour of the lines of the two reports
export const COLORS = {
  D: { line: REPORT_STYLE.lineColor },
  S: { line: REPORT_STYLE.lineColor },
} as const;

/* =========================================================
   DETAILED
========================================================= */

const detailItemHtml = (item: DetailItem) => `<tr><td colspan="7" class="item">Item&nbsp; : &nbsp;<b>${esc(item.lkpItemID)}</b>&nbsp;&nbsp;${esc(item.txtItemName)}</td></tr>
    ${item.lines
      .map(
        (l, index) => `<tr${index === 0 ? ' class="first"' : ""}>
      <td>${esc(formatDate(l.txtDate))}</td>
      <td>${esc(l.txtDocTypeNo)}</td>
      <td>${esc(l.txtTxnNo)}</td>
      <td class="r">${formatCost(l.txtUnitCost)}</td>
      <td class="r">${formatQty(l.txtQtyIn)}</td>
      <td class="r">${formatQty(l.txtQtyOut)}</td>
      <td class="r">${formatBalance(l.txtBalance)}</td>
    </tr>`
      )
      .join("\n    ")}
    <tr class="tot">
      <td colspan="4" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatQty(item.txtTotalIn)}</b></td>
      <td class="r"><b>${formatQty(item.txtTotalOut)}</b></td>
      <td class="r"><b>${formatBalance(item.txtTotalBalance)}</b></td>
    </tr>`;

// "Branch : Jeddah" and its items (the heading only when the report holds more than one branch)
const detailBranchHtml = (b: DetailBranch, sections: boolean) => `${
  sections
    ? `<tr><td colspan="7" class="branch">Branch&nbsp; : &nbsp;${esc(b.txtBranchName)}</td></tr>
    `
    : ""
}${b.items.map(detailItemHtml).join("\n    ")}`;

const detailedHtml = (r: PrintReport) => `<table>
  <colgroup>
    <col style="width:13.6%" /><col style="width:22.6%" /><col style="width:10.7%" />
    <col style="width:12.1%" /><col style="width:13%" /><col style="width:13%" />
    <col style="width:15%" />
  </colgroup>
  <thead>
    <tr><td colspan="7" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="7" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="7" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="7" class="sub"  style="border:0">${esc(r.txtBranch)}</td></tr>
    <tr>
      <th>Date</th><th>Document No.</th><th>Txn.#</th>
      <th class="r">Unit Cost</th><th class="r">Qty. In</th><th class="r">Qty. Out</th><th class="r">Balance</th>
    </tr>
  </thead>
  <tbody>
    ${r.detail.map((b) => detailBranchHtml(b, r.detail.length > 1)).join("\n    ")}
  </tbody>
</table>`;

/* =========================================================
   SUMMARY
========================================================= */

// "Branch : Jeddah", its rows and its Total (heading and Total only when the report holds more than one
// branch)
const summaryBranchHtml = (b: SummaryBranch, sections: boolean) => `${
  sections
    ? `<tr><td colspan="7" class="branch">Branch&nbsp; : &nbsp;${esc(b.txtBranchName)}</td></tr>
    `
    : ""
}${b.lines
  .map(
    (l, index) => `<tr${sections && index === 0 ? ' class="first"' : ""}>
      <td>${esc(l.lkpItemID)}</td>
      <td>${esc(l.txtItemName)}</td>
      <td>${esc(l.txtUnit)}</td>
      <td class="r">${formatBalance(l.txtQtyOpening)}</td>
      <td class="r">${formatQty(l.txtQtyIn)}</td>
      <td class="r">${formatQty(l.txtQtyOut)}</td>
      <td class="r">${formatBalance(l.txtQtyClosing)}</td>
    </tr>`
  )
  .join("\n    ")}${
  sections
    ? `
    <tr class="tot">
      <td colspan="3" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatBalance(b.totals.txtQtyOpening)}</b></td>
      <td class="r"><b>${formatQty(b.totals.txtQtyIn)}</b></td>
      <td class="r"><b>${formatQty(b.totals.txtQtyOut)}</b></td>
      <td class="r"><b>${formatBalance(b.totals.txtQtyClosing)}</b></td>
    </tr>`
    : ""
}`;

const summaryHtml = (r: PrintReport) => {
  const t = r.summary.totals;
  const sections = r.summary.branches.length > 1;

  return `<table>
  <colgroup>
    <col style="width:17.4%" /><col style="width:36.9%" /><col style="width:4.8%" />
    <col style="width:10.5%" /><col style="width:9.3%" /><col style="width:9.3%" />
    <col style="width:11.8%" />
  </colgroup>
  <thead>
    <tr><td colspan="7" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="7" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="7" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="7" class="sub"  style="border:0">${esc(r.txtBranch)}</td></tr>
    <tr>
      <th>Item ID</th><th>Item Name</th><th>Unit</th>
      <th class="r">Opening</th><th class="r">Qty. In</th><th class="r">Qty. Out</th><th class="r">Closing</th>
    </tr>
  </thead>
  <tbody>
    ${r.summary.branches.map((b) => summaryBranchHtml(b, sections)).join("\n    ")}
    <tr class="tot">
      <td colspan="3" class="r"><b>${sections ? "Grand Total :" : "Total :"}</b></td>
      <td class="r"><b>${formatBalance(t.txtQtyOpening)}</b></td>
      <td class="r"><b>${formatQty(t.txtQtyIn)}</b></td>
      <td class="r"><b>${formatQty(t.txtQtyOut)}</b></td>
      <td class="r"><b>${formatBalance(t.txtQtyClosing)}</b></td>
    </tr>
  </tbody>
</table>`;
};

/* =========================================================
   THE PAGE
========================================================= */

export const buildHtml = (r: PrintReport) => {
  const detailed = r.txtMode === "D";
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Stock</title>
<style>${reportPrintCss({ reportInfo: r.txtReportInfo,
  look: "inter",
  stockLook: true,
  orientation: detailed ? "portrait" : "landscape",
  marginLeft: detailed ? "22.9mm" : "25.4mm",
  groupSelector: "td.item, td.branch",
  extra: `
  td.item, td.branch { font-size: 11px; } /* the branch and the item lines are 11 px too, as the rows and the totals */
  td.branch { font-weight: 400; } /* the Branch line is not bold */`,
})}
</style>
</head>
<body>
${detailed ? detailedHtml(r) : summaryHtml(r)}
</body>
</html>`;
};

// the report info sits in the heading row of the table (it repeats on every page)
export const printStockReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
