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
import { nameScreenPx as plNameScreenPx } from "../RptPL/RptPLRpt";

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

// the column weights (used by the PDF and the printed HTML): the As On Date and the year before (the year before that is not shown).
// The same proportions as the Print Preview on the screen: Account Name is as wide as on the Profit & Loss preview (about 48 % of the
// 998 px preview), the two amounts share the rest - so the print matches what the preview shows
const PREVIEW_WIDTH = 998;
const NAME_WEIGHT = plNameScreenPx(3) / PREVIEW_WIDTH;
export const COL_WIDTHS = [NAME_WEIGHT, (1 - NAME_WEIGHT) / 2, (1 - NAME_WEIGHT) / 2];

// on the screen (the print preview) the same: Account Name as many px as on the Profit & Loss, the amounts share the rest
const SCREEN_CSS = `
  @media screen {
    col:nth-child(1) { width: ${plNameScreenPx(3)}px !important; }
    col:nth-child(n+2) { width: auto !important; }
  }`;

// CURRENT ASSETS and the accounts are moved 2 px more to the right
const SHIFT_PX = 2;

// the names step in with their level: the group (ASSETS) at the left, its sub-group (CURRENT ASSETS) one step in, the accounts one more
// (when the sub-groups are not printed, the accounts step in once, under the group)
export const hasSubGroups = (lines: BSLine[]) => lines.some((l) => l.kind === "sub");
export const indentOf = (l: BSLine, subGroups: boolean) => {
  if (l.kind === "sub") return 1;
  if (l.kind === "line") return subGroups ? 2 : 1;
  return 0;
};

const rowHtml = (subGroups: boolean) => (l: BSLine) => {
  const indent = indentOf(l, subGroups);
  return `<tr style="color:${KIND_COLOR[l.kind]};${isBold(l.kind) ? "font-weight:bold" : ""}">
  <td class="name${isTotal(l.kind) ? " r" : ""}"${indent ? ` style="padding-left:${4 + SHIFT_PX + indent * 12}px"` : ""}>${esc(l.text)}</td>
  <td class="r">${amount(l.current)}</td>
  <td class="r">${amount(l.previous)}</td>
</tr>`;
};

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "portrait", marginLeft: "15mm", groupSelector: "td.group",
  extra: `
  th { vertical-align: middle; }
  /* the This Year / Previous Year heading: a taller row, the label centred, a thin line between the label and the date */
  tr.colhead th { height: 46px; }
  th.yr { text-align: right; padding: 0; }
  /* the same line as the table lines (1 px, #e2e8f2), from one side of the cell to the other */
  th.yr hr { border: 0; border-top: 1px solid #e2e8f2; margin: 4px 0; }
  /* the date stays where it was: at the right of the column */
  th.yr .d { text-align: right; padding-right: 4px; }
  td.name { white-space: pre-wrap; }${SCREEN_CSS}` })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${COL_WIDTHS.map((w) => `<col style="width:${(w * 100).toFixed(2)}%" />`).join("\n    ")}
  </colgroup>
  <thead>
    <tr><td colspan="3" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="3" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="3" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="3" class="sub"  style="border:0">${esc(r.branch)}</td></tr>
    <tr class="colhead">
      <th>Account Name</th>
      <th class="yr"><div class="d">This Year</div><hr /><div class="d">${esc(r.dates[0])}</div></th><th class="yr"><div class="d">Previous Year</div><hr /><div class="d">${esc(r.dates[1])}</div></th>
    </tr>
  </thead>
  <tbody>
    ${r.lines.map(rowHtml(hasSubGroups(r.lines))).join("\n")}
  </tbody>
</table>
</body>
</html>`;

export const printBalanceSheetReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
