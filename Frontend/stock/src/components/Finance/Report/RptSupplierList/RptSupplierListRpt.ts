// RptSupplierListRpt.ts
// The Supplier List preview and the printed page. Format 1 and Format 2 are each ONE table;
// Format 2 has many columns, so its table is wide and scrolls sideways in the preview.
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

export type PrintColumn = {
  key: string;
  label: string;
  type: "text" | "money" | "whole";
  width: number;
};

export type PrintReport = {
  coName: string;
  heading: string;
  reportInfo: string;
  format: 1 | 2;
  columns: PrintColumn[];
  rows: (string | number | null)[][];
};

export const money = (v: number | null) =>
  v == null
    ? ""
    : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const whole = (v: number | null) =>
  v == null ? "" : v.toLocaleString("en-US", { maximumFractionDigits: 0 });

// the text shown in a cell
export const formatCell = (col: PrintColumn, v: string | number | null): string => {
  if (col.type === "money") return money(v == null || v === "" ? null : Number(v));
  if (col.type === "whole") return whole(v == null || v === "" ? null : Number(v));
  return v == null ? "" : String(v);
};

const PX_PER_CHAR = 7; // Format 2: column width in px = characters x this

// a VAT number is never split over two lines
const NO_WRAP_KEYS = ["VATNo", "fvatno", "fvatno_ar"];
const cellClass = (c: PrintColumn) =>
  c.type !== "text" ? " class=\"r\"" : NO_WRAP_KEYS.includes(c.key) ? " class=\"nw\"" : "";

const tableHtml = (r: PrintReport) => {
  const cols = r.columns;
  const wide = r.format === 2;
  const total = cols.reduce((s, c) => s + c.width, 0);
  const span = cols.length;
  const colWidth = (c: PrintColumn) =>
    wide ? `${Math.round(c.width * PX_PER_CHAR)}px` : `${((c.width / total) * 100).toFixed(2)}%`;
  return `<table class="chunk"${wide ? ` style="width:${Math.round(total * PX_PER_CHAR)}px"` : ""}>
  <colgroup>${cols.map((c) => `<col style="width:${colWidth(c)}" />`).join("")}</colgroup>
  <thead>
    <tr><td colspan="${span}" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="${span}" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="${span}" class="pagerow" style="border:0"></td></tr>
    <tr>${cols.map((c) => `<th${c.type === "text" ? "" : ' class="r"'}>${esc(c.label)}</th>`).join("")}</tr>
  </thead>
  <tbody>
    ${r.rows
      .map(
        (row) =>
          `<tr>${cols
            .map((c, i) => `<td${cellClass(c)}>${esc(formatCell(c, row[i]))}</td>`)
            .join("")}</tr>`,
      )
      .join("\n")}
  </tbody>
</table>`;
};

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "landscape", marginLeft: "15mm", groupSelector: "td.group",
  extra: `
  .head { height: 32px; vertical-align: top; }
  table.chunk { table-layout: fixed; }
  td.nw { white-space: nowrap; }
  /* Format 2: the one wide row is scaled down to the width of the paper when printed */
  ${r.format === 2 ? `@media print { table.chunk { zoom: ${Math.min(1, 1000 / (r.columns.reduce((s, c) => s + c.width, 0) * PX_PER_CHAR)).toFixed(3)}; } }` : ""}
  ${r.format === 2 ? ".co, .head { text-align: left !important; }" : ""}` })}
</style>
</head>
<body>
${tableHtml(r)}
</body>
</html>`;

export const printSupplierListReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
