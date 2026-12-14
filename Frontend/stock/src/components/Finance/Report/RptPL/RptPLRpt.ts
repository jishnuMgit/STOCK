// RptPLRpt.ts
// The printed Profit & Loss (port of rptPL_PRpt / rptPL_MRpt): A4 portrait, company name, heading, branch / cost center, then the column
// labels - Account ID, Account Name and the amounts (For a Period: Opening, Current Period, Closing; For a Month: For the Month, Upto the
// Month). Income and its total, Expense and its total, then Net Profit / (Loss). Levels 1 and 2 are green, level 3 blue, the accounts dark
// slate (the colours of the Balance Sheet and the Trial Balance).
// Opens the browser print dialog from a hidden iframe (no pop-up to block).
// The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): "Page x of y" on a line of its own under the heading, the 11 px text, the
// light thin lines, "Printed By : ..." at the bottom right (9 px). The title rows repeat at the top of every page.
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";
import { COL_WIDTHS as TB_WIDTHS } from "../RptTB/RptTBRpt";

export type PLLine = {
  kind: "group" | "line" | "groupTotal" | "net";
  level: number; // the account level of a line (colour and indent), 0 on the other rows
  accountId: string;
  text: string;
  amounts: number[]; // one per amount column; none on a heading row
};

export type PrintReport = {
  coName: string;
  heading: string;
  branch: string; // "Branch : X", "" for all branches
  costCenter: string; // "Cost Center : X", "" for all cost centers
  reportInfo: string; // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  columns: string[]; // the labels of the amount columns
  lines: PLLine[];
};

// VB {0:#,#.00;(#,#.00);0.00}: 1,234.50 / (1,234.50) / 0.00
export const amount = (v: number) => {
  if (!v) return "0.00";
  const s = Math.abs(v).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return v < 0 ? `(${s})` : s;
};

export const GREEN = "#00a63e";
export const BLUE = "#155dfc";
export const SLATE = "#314158";

export const colorOf = (l: PLLine) => {
  if (l.kind === "group" || l.kind === "groupTotal") return GREEN;
  if (l.kind === "net") return SLATE;
  if (l.level <= 2) return GREEN;
  return l.level === 3 ? BLUE : SLATE;
};

// headings, totals and the parent accounts are bold; the deepest level printed is normal
export const deepestLevel = (lines: PLLine[]) => Math.max(0, ...lines.map((l) => l.level));
export const isBold = (l: PLLine, deepest: number) => l.kind !== "line" || l.level < deepest;
export const isTotal = (l: PLLine) => l.kind === "groupTotal" || l.kind === "net";

// the account name steps in with its level (only when the levels above are printed too)
export const indentOf = (l: PLLine, shallowest: number) => (l.kind === "line" ? Math.max(l.level - shallowest, 0) : 0);
export const shallowestLevel = (lines: PLLine[]) => {
  const levels = lines.filter((l) => l.kind === "line").map((l) => l.level);
  return levels.length ? Math.min(...levels) : 0;
};

// Account Name is 20 % narrower than the rest-of-the-page it used to get; that 20 % is shared equally by the amount columns
export const NAME_SHRINK = 0.2;

// the column weights on paper (print and PDF): Account ID, Account Name, then the amounts - the same proportions as the Print Preview
// on the screen (below), so the print matches what the preview shows. Account Name is the same width For a Period (3 amounts) and For
// a Month (2 amounts); the amounts share the rest equally
export const colWidths = (count: number) => {
  // Account ID needs 12 % on paper to hold its heading (9 % on the screen); the 3 % comes from Account Name
  const id = 0.12;
  const name = nameScreenPx() / PREVIEW_WIDTH - (id - TB_WIDTHS[0]);
  const money = (1 - id - name) / count;
  return [id, name, ...Array<number>(count).fill(money)];
};

// on the screen (the print preview, 998 px wide) the table is as wide as the Trial Balance: Account ID as wide as there, each amount
// column 105 px plus its share of the 20 % taken from Account Name (which takes the rest)
const PREVIEW_WIDTH = 998;
const MONEY_PX = 105;

// the Account Name width on the screen (px): the same For a Period and For a Month (the Balance Sheet uses it too)
export const nameScreenPx = (count = 3) =>
  Math.round((PREVIEW_WIDTH * (1 - TB_WIDTHS[0]) - MONEY_PX * count) * (1 - NAME_SHRINK));

// Account ID as wide as on the Trial Balance, Account Name a fixed width, the amount columns share the rest equally
const screenCss = () => `
  @media screen {
    col:nth-child(1) { width: ${TB_WIDTHS[0] * 100}% !important; }
    col:nth-child(2) { width: ${nameScreenPx()}px !important; }
    col:nth-child(n+3) { width: auto !important; }
  }`;

export const buildHtml = (r: PrintReport) => {
  const count = r.columns.length;
  const span = count + 2;
  const deepest = deepestLevel(r.lines);
  const shallowest = shallowestLevel(r.lines);

  const rowHtml = (l: PLLine) => {
    const style = `color:${colorOf(l)};${isBold(l, deepest) ? "font-weight:bold" : ""}`;
    const money = l.kind === "group"
      ? r.columns.map(() => `<td></td>`).join("")
      : l.amounts.map((v) => `<td class="r">${amount(v)}</td>`).join("");
    if (l.kind !== "line") {
      return `<tr style="${style}"><td colspan="2" class="name${isTotal(l) ? " r" : ""}">${esc(l.text)}</td>${money}</tr>`;
    }
    const indent = indentOf(l, shallowest);
    return `<tr style="${style}"><td>${esc(l.accountId)}</td><td class="name"${indent ? ` style="padding-left:${4 + indent * 12}px"` : ""}>${esc(l.text)}</td>${money}</tr>`;
  };

  const info = [r.branch, r.costCenter].filter(Boolean).map(esc).join("<br />");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "portrait", marginLeft: "15mm", groupSelector: "td.group",
  extra: `
  th { vertical-align: middle; }
  td.name { white-space: pre-wrap; }
  td.sub.two { padding-bottom: 8px; }${screenCss()}` })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${colWidths(count).map((w) => `<col style="width:${(w * 100).toFixed(2)}%" />`).join("\n    ")}
  </colgroup>
  <thead>
    <tr><td colspan="${span}" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="${span}" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="${span}" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="${span}" class="sub${r.branch && r.costCenter ? " two" : ""}"  style="border:0">${info}</td></tr>
    <tr>
      <th>Account ID</th><th>Account Name</th>
      ${r.columns.map((c) => `<th class="r">${esc(c)}</th>`).join("")}
    </tr>
  </thead>
  <tbody>
    ${r.lines.map(rowHtml).join("\n")}
  </tbody>
</table>
</body>
</html>`;
};

export const printProfitLossReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
