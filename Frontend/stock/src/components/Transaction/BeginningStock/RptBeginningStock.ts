// RptBeginningStock.ts
// The printed page (the old Beginning Stock report): A4 landscape, company name,
// heading, then Branch / Date, then Line / Item ID / Item Name / Unit / Qty. / Unit
// Cost / Total Cost, and a Total row at the end. "Page x of y" top right and the
// report info bottom right of every page.
// Printed through components/common/printHtml (a hidden iframe).
import dayjs from "dayjs";

import { cssStr, esc, printHtmlDocument } from "../../common/printHtml";
import { documentPrintCss } from "../../common/reportStyle";

// the heading (names = the server's response keys)
export type PrintHeader = {
  txtCoName: string;
  txtBranchName: string;
  dtpDate: string | null;
  txtNote?: string | null;
  // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  txtReportInfo: string;
  // "<user>  dd/mm/yyyy hh:mm" of the save - bottom right of every page, after "Created By :" (the print's own user and time are used when empty)
  txtSavedBy?: string;
};

// one line of the report
export type PrintLine = {
  txtSlNo: number;
  lkpItemID: string;
  lkpItemName: string | null;
  txtUnit: string | null;
  txtQty: string;
  txtUnitCost: string;
  txtTotalCost: string;
};

export type PrintReport = PrintHeader & { rows: PrintLine[] };

export const REPORT_HEADING = "Beginning Stock";

// Qty with 3 decimals, Unit Cost and Total Cost with 4 (the columns)
export const formatQty = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

export const formatCost = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });

export const formatDate = (value: string | null) =>
  value ? dayjs(value).format("DD-MMM-YYYY") : "";

export const totalsOf = (rows: PrintLine[]) => ({
  qty: rows.reduce((sum, row) => sum + Number(row.txtQty), 0),
  cost: rows.reduce((sum, row) => sum + Number(row.txtTotalCost), 0),
});

const rowHtml = (row: PrintLine) => `<tr>
      <td class="c">${esc(row.txtSlNo)}</td>
      <td>${esc(row.lkpItemID)}</td>
      <td>${esc(row.lkpItemName)}</td>
      <td class="u">${esc(row.txtUnit)}</td>
      <td class="r">${formatQty(Number(row.txtQty))}</td>
      <td class="r">${formatCost(Number(row.txtUnitCost))}</td>
      <td class="r">${formatCost(Number(row.txtTotalCost))}</td>
    </tr>`;

export const buildHtml = (r: PrintReport) => {
  const totals = totalsOf(r.rows);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(REPORT_HEADING)}</title>
<style>${documentPrintCss({
  look: "inter",
  orientation: "landscape",
  margin: "12mm 10mm 14mm 15mm",
  // the bottom right of every page: "Created By : <user> <time of the save>" (the print's own user and time when none is saved)
  reportInfo: cssStr(r.txtSavedBy || r.txtReportInfo),
  infoLabel: r.txtSavedBy ? "Created By" : "Printed By",
  // the stock document look (common/reportStyle.ts, STOCK_DOCUMENT_CSS): the 11 px text, the line colour and the row spaces
  stockLook: true,
  // a quantity or an amount is never split over two lines
  extra: "td.r { white-space: nowrap; } td.co { height: 28px; } /* a smaller gap between the company name and the heading (the usual row is 36 px) */",
})}
</style>
</head>
<body>
<table>
  <!-- Item ID and Item Name as wide as in the Stock Transfer print -->
  <colgroup>
    <col style="width:3.6%" /><col style="width:15%" /><col style="width:39.4%" />
    <col style="width:6%" /><col style="width:11.5%" /><col style="width:13%" />
    <col style="width:11.5%" />
  </colgroup>
  <thead>
    <tr><td colspan="7" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="7" class="head" style="border:0">${esc(REPORT_HEADING)}</td></tr>
    <tr><td colspan="7" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="7" class="info" style="border:0"><div style="display:flex;justify-content:space-between">
      <!-- Branch at the left, Date at the right end (a Beginning Stock has no Entry No.) -->
      <span>Branch : ${esc(r.txtBranchName)}</span>
      <span class="date">Date : ${esc(formatDate(r.dtpDate))}</span>
    </div></td></tr>
    <tr>
      <th>Line</th><th>Item ID</th><th>Item Name</th><th>Unit</th>
      <th class="r">Qty.</th><th class="r">Unit Cost</th><th class="r">Total Cost</th>
    </tr>
  </thead>
  <tbody>
    ${r.rows.map(rowHtml).join("\n    ")}
    <tr class="tot">
      <td colspan="4" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatQty(totals.qty)}</b></td>
      <td></td>
      <td class="r"><b>${formatCost(totals.cost)}</b></td>
    </tr>
    <tr class="note"><td colspan="7" style="border:0">Note : <b>${esc(r.txtNote)}</b></td></tr>
  </tbody>
</table>
</body>
</html>`;
};

export const printBeginningStockReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
