// RptBSRpt.ts
// The printed Balance Sheet (port of rptBSRpt): A4 portrait, company name, heading, branch, then the column labels - Account Name and
// three dates (the As On Date, one year back, two years back). The ASSETS / LIABILITIES group is green, its sub-groups (CURRENT ASSETS ...)
// blue, the accounts dark slate; each sub-group and group ends with a "... TOTAL :" row.
// Opens the browser print dialog from a hidden iframe (no pop-up to block).
// The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the Trial Balance and the stock documents - "Page x of y"
// on a line of its own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The
// company, the heading and the branch repeat at the top of every page.
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

export type BSLine = {
  kind: "group" | "sub" | "line" | "subTotal" | "groupTotal";
  text: string;
  current: number | null; // null on a heading row
  previous: number | null;
  yearBefore: number | null;
};

export type PrintReport = {
  coName: string;
  heading: string;
  branch: string;
  reportInfo: string; // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  dates: [string, string, string]; // the three column labels
  lines: BSLine[];
};

// VB {0:#,#.00;(#,#.00);0.00}: 1,234.50 / (1,234.50) / 0.00
export const amount = (v: number | null) => {
  if (v === null) return "";
  if (!v) return "0.00";
  const s = Math.abs(v).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return v < 0 ? `(${s})` : s;
};

// the group is green, the sub-group blue, the accounts dark slate (as the Trial Balance)
export const KIND_COLOR: Record<BSLine["kind"], string> = {
  group: "#00a63e",
  groupTotal: "#00a63e",
  sub: "#155dfc",
  subTotal: "#155dfc",
  line: "#314158",
};

// headings and totals are bold
export const isBold = (kind: BSLine["kind"]) => kind !== "line";
export const isTotal = (kind: BSLine["kind"]) => kind === "subTotal" || kind === "groupTotal";

// the column weights (Account Name gets the most)
export const COL_WIDTHS = [0.46, 0.18, 0.18, 0.18];

const rowHtml = (l: BSLine) => `<tr style="color:${KIND_COLOR[l.kind]};${isBold(l.kind) ? "font-weight:bold" : ""}">
  <td class="name${isTotal(l.kind) ? " r" : ""}">${esc(l.text)}</td>
  <td class="r">${amount(l.current)}</td>
  <td class="r">${amount(l.previous)}</td>
  <td class="r">${amount(l.yearBefore)}</td>
</tr>`;

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "portrait", marginLeft: "15mm", groupSelector: "td.group",
  extra: `
  th { vertical-align: middle; }
  td.name { white-space: pre-wrap; }` })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${COL_WIDTHS.map((w) => `<col style="width:${(w * 100).toFixed(2)}%" />`).join("\n    ")}
  </colgroup>
  <thead>
    <tr><td colspan="4" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="4" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="4" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="4" class="sub"  style="border:0">${esc(r.branch)}</td></tr>
    <tr>
      <th>Account Name</th>
      <th class="r">${esc(r.dates[0])}</th><th class="r">${esc(r.dates[1])}</th><th class="r">${esc(r.dates[2])}</th>
    </tr>
  </thead>
  <tbody>
    ${r.lines.map(rowHtml).join("\n")}
  </tbody>
</table>
</body>
</html>`;

export const printBalanceSheetReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
