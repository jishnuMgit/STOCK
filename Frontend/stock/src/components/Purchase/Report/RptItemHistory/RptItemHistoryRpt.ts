// RptItemHistoryRpt.ts
// The printed Item History report (port of rptItemHistoryRpt): A4 portrait, company name,
// heading, branch, then per item a header block (item, supplier, last sale /
// purchase, stock ...), the transactions (Date, Type, Document No., Account ID,
// Qty. In, Qty. Out, Unit Cost, Unit Price) and a "Total :" row.
// The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the stock documents - "Page x of y" on a line of its
// own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The company, the heading
// and the branch repeat at the top of every page.
// buildHtml is used by the print preview; printItemHistoryReport sends the
// report to the printer (browser print dialog, hidden iframe - no pop-up).
// The formatters are shared with the PDF file.
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

export type HistoryRow = {
  date: string | null; // YYYY-MM-DD
  docType: string;
  docNo: string;
  accountId: string;
  qtyIn: number | null;
  qtyOut: number | null;
  unitCost: number | null;
  unitPrice: number | null;
};

export type HistoryGroup = {
  itemId: string;
  itemName: string;
  supplier: string;
  lastSaleDate: string | null;
  lastPurDate: string | null;
  lastSaleUnitPrice: number | null;
  lastPurUnitPriceFC: number | null;
  lastPurUnitPrice: number | null;
  lastPurUnitCost: number | null;
  stock: number | null;
  rows: HistoryRow[];
};

export type PrintReport = {
  coName: string;
  heading: string;
  branch: string;
  reportInfo: string; // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page, "Printed By : ..."
  groups: HistoryGroup[];
};

// ---- VB number / date formats ----
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// "YYYY-MM-DD" -> dd-MMM-yyyy / dd-MMM-yy ; empty stays empty
export const dmy = (iso: string | null, longYear: boolean) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return "";
  const year = longYear ? m[1] : m[1].slice(2);
  return `${m[3]}-${MONTHS[Number(m[2]) - 1]}-${year}`;
};

export const fixed = (v: number | null, decimals: number) =>
  v == null
    ? ""
    : v.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });

export const whole = (v: number | null) =>
  v == null ? "" : v.toLocaleString("en-US", { maximumFractionDigits: 0 });

// {0} (no format): the number as it is
export const raw = (v: number | null) => (v == null ? "" : String(v));

// header block: two grids side by side. The left one (label | : | value) is 67% wide, so the right one (label | : | value)
// starts at the Unit Cost column. In each grid the label column is as wide as its longest label (max-content): the colon sits
// right after it, at any page width. The labels start at the very left edge of the table.
const lcell = (v: string) => `<div class="l">${esc(v)}</div>`;
// a label of the right-hand grid: the same, with the cell space of the table text
const rlcell = (v: string) => `<div class="l rl">${esc(v)}</div>`;
// a value: in bold, as the values of the stock documents
const vcell = (v: string) => `<div class="v"><b>${esc(v)}</b></div>`;
// the value of the right-hand grid: bold and right aligned, so it ends at the right edge of the Unit Price column
const rcell = (v: string) => `<div class="rv"><b>${esc(v)}</b></div>`;
// a date value of the right-hand pair: right aligned, not bold (the left one is a plain cell)
const rdate = (v: string) => `<div class="rv">${esc(v)}</div>`;
const colon = `<div class="c">:</div>`;
const blankRow = `<div class="blank"></div>`; // an empty line of the right-hand grid

const headerBlock = (g: HistoryGroup) => `
<div class="hdr">
  <div class="hl">
    ${lcell("Item")}${colon}${vcell(g.itemId)}
    ${lcell("Item Name")}${colon}${vcell(g.itemName)}
    ${lcell("Last Purchase Date")}${colon}${vcell(dmy(g.lastPurDate, true))}
    ${lcell("Last Purchase Unit Price")}${colon}${vcell(fixed(g.lastPurUnitPrice, 4))}
    ${lcell("Last Purchase Unit Cost")}${colon}${vcell(fixed(g.lastPurUnitCost, 4))}
  </div>
<<<<<<< HEAD
  <div class="hr">
    ${blankRow}
    ${rlcell("Last Sale Date")}${colon}${rcell(dmy(g.lastSaleDate, true))}
    ${rlcell("Last Sale Unit Price")}${colon}${rcell(fixed(g.lastSaleUnitPrice, 2))}
    ${rlcell("Current Stock")}${colon}${rcell(fixed(g.stock, 3))}
    ${blankRow}
=======
  <div class="g" style="grid-template-columns:${COLS_PAIR}">
    ${cell("Supplier")}${colon}${vcell(g.supplier)}
    ${cell("Last Sale Date")}${colon}${rdate(dmy(g.lastSaleDate, true))}
  </div>
  <div class="g" style="grid-template-columns:${COLS_PAIR}">
    ${cell("Last Purchase Date")}${colon}${cell(dmy(g.lastPurDate, true))}
    ${cell("Last Sale Unit Price")}${colon}${rcell(fixed(g.lastSaleUnitPrice, 2))}
  </div>
  <div class="g" style="grid-template-columns:${COLS_PAIR}">
    ${cell("Last Purchase Unit Price")}${colon}${vcell(fixed(g.lastPurUnitPrice, 4))}
    ${cell("Current Stock")}${colon}${rcell(whole(g.stock))}
  </div>
  
  <div class="g" style="grid-template-columns:${COLS_PAIR}">
    ${cell("Last Purchase Unit Cost")}${colon}${vcell(fixed(g.lastPurUnitCost, 4))}
    <div></div><div></div><div></div>
>>>>>>> 80b8975b8a5b0b89f1581c9104b0698197351b88
  </div>
</div>`;

const groupHtml = (g: HistoryGroup) => {
  // VB group footer: Sum of Qty. In / Qty. Out (rounded to avoid 0.30000000000000004)
  const sum = (pick: (r: HistoryRow) => number | null) =>
    Number(g.rows.reduce((t, r) => t + (pick(r) ?? 0), 0).toFixed(4));

  return `
<tr class="hd"><td colspan="7">${headerBlock(g)}</td></tr>
<tr class="labels">
  <th>Date</th><th>Document No.</th><th>Account ID</th>
  <th class="r">Qty. In</th><th class="r">Qty. Out</th>
  <th class="r">Unit Cost</th><th class="r">Unit Price</th>
</tr>
${g.rows
  .map(
    (r, index) => `<tr${index === 0 ? ' class="first"' : ""}>
  <td>${esc(dmy(r.date, false))}</td>
  <td>${esc(r.docNo)}</td>
  <td>${esc(r.accountId)}</td>
  <td class="r">${esc(whole(r.qtyIn))}</td>
  <td class="r">${esc(raw(r.qtyOut))}</td>
  <td class="r">${esc(fixed(r.unitCost, 2))}</td>
  <td class="r">${esc(fixed(r.unitPrice, 2))}</td>
</tr>`,
  )
  .join("\n")}
<tr class="tot">
  <td colspan="3" class="r"><b>Total :</b></td>
  <td class="r"><b>${esc(raw(sum((r) => r.qtyIn)))}</b></td>
  <td class="r"><b>${esc(raw(sum((r) => r.qtyOut)))}</b></td>
  <td></td><td></td>
</tr>`;
};

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "portrait", marginLeft: "12mm", groupSelector: "td.group",
  extra: `
  th.r { text-align: right; }
  .hdr { margin-bottom: 6px; font-size: 11px; display: grid; grid-template-columns: 67% minmax(0, 1fr); }
  .hdr .hl, .hdr .hr { display: grid; grid-template-columns: max-content max-content minmax(0, 1fr); grid-auto-rows: 20px; align-items: center; }
  .hdr .hl > div, .hdr .hr > div { padding-top: 1px; padding-bottom: 1px; white-space: nowrap; }  /* only top / bottom here: the sides are set below */
  .hdr .hl > .l { padding-left: 0; }                   /* the labels start at the left edge of the table */
  .hdr .hr > .rl { padding-left: 4px; }                /* the right-hand labels: the cell space of the table text */
  .hdr .hl > .c, .hdr .hr > .c { padding-left: 3px; padding-right: 0; }   /* the colon follows the longest label closely */
  .hdr .hl > .v { padding-left: 3.7mm; }               /* 2% of the page width between the colon and the value */
  .hdr .hr > .rv { text-align: right; padding-left: 3.7mm; padding-right: 4px; }
  .hdr .blank { grid-column: 1 / -1; }
  td.sub, td.sub * { font-weight: 400 !important; }   /* the branch line is not bold */
  tr.hd td { padding: 0; border: 0; }
  tr.labels th { border-top: 1px solid #e2e8f2; }` })}
</style>
</head>
<body>
<table>
  <colgroup>
    <col style="width:12%" />    <!-- Date -->
    <col style="width:15.5%" />  <!-- Document No. -->
    <col style="width:14.5%" />  <!-- Account ID -->
    <col style="width:12.5%" />  <!-- Qty. In -->
    <col style="width:12.5%" />  <!-- Qty. Out -->
    <col style="width:16.5%" />  <!-- Unit Cost (the right-hand block starts here: 67%) -->
    <col style="width:16.5%" />  <!-- Unit Price -->
  </colgroup>
  <thead>
<<<<<<< HEAD
    <tr><td colspan="7" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="7" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="7" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="7" class="sub"  style="border:0">${esc(r.branch)}</td></tr>
=======
    <tr><td colspan="8" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="8" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="8" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="8" class="sub"  style="border:0">${esc(r.branch)}</td></tr>
>>>>>>> 80b8975b8a5b0b89f1581c9104b0698197351b88
  </thead>
  <tbody>
    ${r.groups.map(groupHtml).join("\n")}
  </tbody>
</table>
</body>
</html>`;

export const printItemHistoryReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report)); // waits for the Inter font before the print dialog opens
