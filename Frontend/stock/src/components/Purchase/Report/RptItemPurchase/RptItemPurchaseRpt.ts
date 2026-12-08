// RptItemPurchaseRpt.ts
// The printed Item Purchase report (the old rptItemPurchaseRpt) - every purchase of an item, line by line.
//
//   A4 portrait, a block per item:
//       Item : 0001   o1item1                  <- the item
//       Date / Document No. (type and number: PI JD-2600001) / P.I. No. / Qty. / Unit Price / Supplier, one line per purchase (PI) or return (PR)
//       Total :                                <- the Qty of the item (a return is minus)
//   The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the stock documents - "Page x of y" on a line of its
//   own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The company, the heading
//   and the branch repeat at the top of every page.
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type ItemPurchaseLine = {
  txtDate: string;
  txtDocNo: string; // the type and the number: PI JD-2600001
  txtPINo: string;
  txtQty: number;
  txtUnitPrice: number;
  txtSupplierName: string;
};

export type ItemPurchaseItem = {
  lkpItemID: string;
  txtItemName: string;
  lines: ItemPurchaseLine[];
  totals: { txtQty: number };
};

export type PrintReport = {
  txtCoName: string;
  txtHeading: string;
  txtBranch: string;
  txtReportInfo: string;
  items: ItemPurchaseItem[];
};

// the number formats of the old report: the Qty #,#0 (whole numbers), the Unit Price n2
const fixed = (value: number, decimals: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

export const formatQty = (value: number) => fixed(value, 0);
export const formatPrice = (value: number) => fixed(value, 2);


// the column weights, as the old report: Date | Document No. | P.I. No. | Qty. | Unit Price | Supplier (the old Type and Document No. widths joined)
// Document No. is half of what it was (0.2658); the space it gave goes to the Supplier
export const COLUMN_WEIGHTS = [0.1397, 0.1329, 0.1627, 0.1127, 0.1487, 0.3033];

export const COLUMN_COUNT = COLUMN_WEIGHTS.length;

// the first numeric column (Qty.)
export const FIRST_NUMBER_COLUMN = 3;

const itemHtml = (item: ItemPurchaseItem) => `<tr><td colspan="6" class="group">Item&nbsp; : &nbsp;<b>${esc(item.lkpItemID)}</b>&nbsp;&nbsp;${esc(item.txtItemName)}</td></tr>
    ${item.lines
      .map(
        (l, index) => `<tr${index === 0 ? ' class="first"' : ""}>
      <td>${esc(l.txtDate)}</td>
      <td>${esc(l.txtDocNo)}</td>
      <td>${esc(l.txtPINo)}</td>
      <td class="r">${formatQty(l.txtQty)}</td>
      <td class="r">${formatPrice(l.txtUnitPrice)}</td>
      <td>${esc(l.txtSupplierName)}</td>
    </tr>`
      )
      .join("\n    ")}
    <tr class="tot">
      <td colspan="3" class="r"><b>Total :</b></td>
      <td class="r"><b>${formatQty(item.totals.txtQty)}</b></td>
      <td></td>
      <td></td>
    </tr>`;

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Item Purchase</title>
<style>${reportPrintCss({ reportInfo: r.txtReportInfo, look: "inter", stockLook: true, orientation: "portrait", marginLeft: "12mm", groupSelector: "td.group",
  extra: `
  td.group { font-size: 11px; } /* the item line is 11 px too, as the rows and the totals */` })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${COLUMN_WEIGHTS.map((w) => `<col style="width:${(w * 100).toFixed(1)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="6" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="6" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="6" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="6" class="sub"  style="border:0">${esc(r.txtBranch)}</td></tr>
    <tr>
      <th>Date</th><th>Document No.</th><th>P.I. No.</th>
      <th class="r">Qty.</th><th class="r">Unit Price</th><th>Supplier</th>
    </tr>
  </thead>
  <tbody>
    ${r.items.map(itemHtml).join("\n    ")}
  </tbody>
</table>
</body>
</html>`;

export const printItemPurchaseReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
