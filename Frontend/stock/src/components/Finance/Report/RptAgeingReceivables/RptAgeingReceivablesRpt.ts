// RptAgeingReceivablesRpt.ts
// The printed Ageing of Receivables (port of rptAgeingDrRpt): A4 landscape, company name, heading, branch,
// one column-label row and a "Total :" row at the end of every section.
// buildHtml is used by the print preview; printAgeingReceivablesReport sends the report to the printer.

import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

export type AgeingRow = { accountId: string; accountName: string; amounts: number[] };

export type AgeingSection = { title: string; rows: AgeingRow[]; totals: number[] };

export type PrintReport = {
  coName: string;
  heading: string;
  branch: string; // "" when the report is split into GL account sections
  reportInfo: string; // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  head: string[]; // one header row, "\n" = line break inside the cell
  sections: AgeingSection[];
  totals: number[]; // grand total
};

// VB {0:#,#;(#,#);0}
export const amount = (v: number) => {
  const rounded = Math.round(Math.abs(v));
  if (rounded === 0) return "0";
  const value = rounded.toLocaleString("en-US");
  return v < 0 ? `(${value})` : value;
};

// Customer ID, Customer Name, Balance, 6 periods, Before, Collection
export const COL_WIDTHS = [0.079, 0.201, 0.079, 0.079, 0.079, 0.079, 0.079, 0.079, 0.079, 0.085, 0.082];

const headHtml = (labels: string[]) =>
  `<tr>${labels
    .map((label, i) => `<th${i >= 2 ? ' class="r"' : ""}>${esc(label).replace(/\n/g, "<br>")}</th>`)
    .join("")}</tr>`;

const rowHtml = (r: AgeingRow) => `<tr>
  <td>${esc(r.accountId)}</td>
  <td>${esc(r.accountName)}</td>
  ${r.amounts.map((v) => `<td class="r">${amount(v)}</td>`).join("")}
</tr>`;

const totalHtml = (label: string, totals: number[]) => `<tr class="tot">
  <td colspan="2" class="r"><b>${label}</b></td>
  ${totals.map((v) => `<td class="r"><b>${amount(v)}</b></td>`).join("")}
</tr>`;

const sectionHtml = (s: AgeingSection, grouped: boolean, head: string[]) => `
  ${grouped ? `<tr><td colspan="11" class="group" style="text-align:left;font-weight:bold;border:0">${esc(s.title)}</td></tr>` : ""}
  ${grouped ? headHtml(head) : ""}
  ${s.rows.map(rowHtml).join("\n")}
  ${totalHtml("Total :", s.totals)}`;

export const buildHtml = (r: PrintReport) => {
  const grouped = !r.branch; // all-accounts mode: one block per GL account
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "landscape", marginLeft: "12mm", groupSelector: "td.group" })}
</style>

</head>
<body>
<table>
  <colgroup>
    ${COL_WIDTHS.map((w) => `<col style="width:${(w * 100).toFixed(2)}%" />`).join("\n    ")}
  </colgroup> 
  <thead>
    <tr><td colspan="11" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="11" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="11" class="pagerow" style="border:0"></td></tr>
    ${!grouped ? `<tr><td colspan="11" class="sub" style="border:0">${esc(r.branch)}</td></tr>` : ""}
    ${!grouped ? headHtml(r.head) : ""}
  </thead>
  <tbody>
    ${r.sections.map((s) => sectionHtml(s, grouped, r.head)).join("\n")}
    ${grouped && r.sections.length > 1 ? totalHtml("Grand Total :", r.totals) : ""}
  </tbody>
</table>
</body>
</html>`;
};

export const printAgeingReceivablesReport = (report: PrintReport): void => {
  console.log("printAgeingReceivablesReport called", report);
  printHtmlDocument(buildHtml(report));
};