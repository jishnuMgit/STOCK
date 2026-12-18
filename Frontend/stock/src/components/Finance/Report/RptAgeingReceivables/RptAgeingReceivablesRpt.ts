// RptAgeingReceivablesRpt.ts
// The printed Ageing of Receivables (port of rptAgeingDrRpt): A4 landscape, company name, heading, branch,
// one column-label row and a "Total :" row at the end of every section.
// buildHtml is used by the print preview; printAgeingReceivablesReport sends the report to the printer.

import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

export type AgeingRow = { accountId: string; accountName: string; amounts: number[] };

// branch: set on every section when the report is run for All Branches (each branch starts on a new page)
export type AgeingSection = { title: string; rows: AgeingRow[]; totals: number[]; branch?: string };

export type PrintReport = {
  coName: string;
  heading: string;
  branch: string; // "" when the report is split into GL account sections
  reportInfo: string; // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  head: string[]; // one header row, "\n" = line break inside the cell
  account?: string; // "GL Account : Y" - the line under the branch (one account)
  grouped?: boolean; // a block (title, column labels, rows, Total) for each GL account; "" branch means the same (older reports)
  byBranch?: boolean; // All Branches: a page (or more) per branch (no Grand Total of all branches)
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

// Customer ID, Customer Name, Balance, 6 periods, Before, Collection (the preview, the print and the PDF)
// Customer Name is wider by NAME_EXTRA; that is taken equally from the nine amount columns
const BASE_WIDTHS = [0.079, 0.201, 0.079, 0.079, 0.079, 0.079, 0.079, 0.079, 0.079, 0.085, 0.082];
// 340 px of the 1,213 px wide preview table = 28 % (the PDF and the print use the same share)
const NAME_EXTRA = 0.28 - 0.201;
export const COL_WIDTHS = BASE_WIDTHS.map((w, i) =>
  i === 1 ? w + NAME_EXTRA : i > 1 ? w - NAME_EXTRA / (BASE_WIDTHS.length - 2) : w,
);

// A period column that has no label (fewer than six periods are set up) is not shown: not in the preview, the print or the PDF.
// Returns the report without those columns and the widths of the columns left (the Customer Name keeps its width; the amount columns
// share the width of the hidden ones).
export const trimEmptyColumns = (r: PrintReport): { report: PrintReport; widths: number[] } => {
  const keep = r.head.map((_, i) => i < 3 || i > 8 || r.head[i].trim() !== "").map((k, i) => (k ? i : -1)).filter((i) => i >= 0);
  const amountKeep = keep.filter((i) => i >= 2).map((i) => i - 2);
  const pick = <T,>(list: T[]) => amountKeep.map((i) => list[i]);

  const freed = COL_WIDTHS.reduce((t, w, i) => (keep.includes(i) ? t : t + w), 0);
  const amountCols = keep.filter((i) => i >= 2).length;
  const widths = keep.map((i) => COL_WIDTHS[i] + (i >= 2 && amountCols ? freed / amountCols : 0));

  return {
    report: {
      ...r,
      head: keep.map((i) => r.head[i]),
      sections: r.sections.map((s) => ({
        ...s,
        rows: s.rows.map((row) => ({ ...row, amounts: pick(row.amounts) })),
        totals: pick(s.totals),
      })),
      totals: pick(r.totals),
    },
    widths,
  };
};

// All Branches: the sections of one branch together (each group starts on a new page), with the Branch Total when it has several
export type BranchGroup = { sections: AgeingSection[]; total: number[] | null };

export const branchGroups = (r: PrintReport): BranchGroup[] => {
  if (!r.byBranch) return [{ sections: r.sections, total: null }];

  const groups: BranchGroup[] = [];
  for (const s of r.sections) {
    const last = groups[groups.length - 1];
    if (last && (last.sections[0].branch ?? "") === (s.branch ?? "")) last.sections.push(s);
    else groups.push({ sections: [s], total: null });
  }
  for (const g of groups) {
    if (g.sections.length > 1) {
      g.total = Array.from({ length: g.sections[0].totals.length }, (_, i) => Number(g.sections.reduce((t, s) => t + (s.totals[i] ?? 0), 0).toFixed(2)));
    }
  }
  return groups;
};

// the period headings ("Months / 0 - 3", "Days / 180 +") are centred; the empty period columns are trimmed, so it is the text that
// tells them, not the position
export const isPeriodHead = (label: string) => /^(Months|Days)\n/.test(label);

const headHtml = (labels: string[]) =>
  `<tr>${labels
    .map((label, i) => `<th${isPeriodHead(label) ? ' class="m"' : i >= 2 ? ' class="r"' : ""}>${esc(label).replace(/\n/g, "<br>")}</th>`)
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

const PAGE_BREAK = "break-before:page;page-break-before:always;";

const sectionHtml = (s: AgeingSection, grouped: boolean, head: string[], cols: number, newPage = false) => `
  ${grouped ? `<tr${newPage ? ` style="${PAGE_BREAK}"` : ""}><td colspan="${cols}" class="group" style="text-align:left;font-weight:normal;border:0">${esc(s.title)}</td></tr>` : ""}
  ${grouped ? headHtml(head) : ""}
  ${s.rows.map(rowHtml).join("\n")}
  ${totalHtml("Total :", s.totals)}`;

export const buildHtml = (original: PrintReport) => {
  const { report: r, widths } = trimEmptyColumns(original);
  const cols = r.head.length;
  const grouped = r.grouped ?? !r.branch; // all-accounts mode: one block per GL account
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${reportPrintCss({ reportInfo: r.reportInfo, look: "inter", stockLook: true, orientation: "landscape", marginLeft: "12mm", groupSelector: "td.group",
  extra: `
  td.co { height: 28px; } /* as the General Ledger: a smaller gap between the company name and the heading */
  /* the GL Account line, as the Account line of the General Ledger: the same left edge as the Branch line, 11 px, 12 px under it */
  td.group { font-size: 11px; height: auto; vertical-align: top; padding: 0 0 12px 0; white-space: pre-wrap; }
  tr.tot + tr td.group { padding-top: 14px; } /* the next GL account: a gap after the Total row above */
  th.m { text-align: center; } /* the Months headings (0 - 3 ... 24 +) are centred */
  th { padding-top: 5px; padding-bottom: 5px; line-height: 15px; } /* the two-line column headings ("Months / 0 - 3") need room */` })}
</style>

</head>
<body>
<table>
  <colgroup>
    ${widths.map((w) => `<col style="width:${(w * 100).toFixed(2)}%" />`).join("\n    ")}
  </colgroup> 
  <thead>
    <tr><td colspan="${cols}" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="${cols}" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr><td colspan="${cols}" class="pagerow" style="border:0"></td></tr>
    ${r.branch ? `<tr><td colspan="${cols}" class="sub" style="border:0">${esc(r.branch)}</td></tr>` : ""}
    ${r.account ? `<tr><td colspan="${cols}" class="group" style="text-align:left;font-weight:normal;border:0">${esc(r.account)}</td></tr>` : ""}
    ${!grouped ? headHtml(r.head) : ""}
  </thead>
  <tbody>
    ${branchGroups(r)
      .map((g, gi) =>
        (r.byBranch
          ? `<tr${gi > 0 ? ` style="${PAGE_BREAK}"` : ""}><td colspan="${cols}" class="group" style="text-align:left;font-weight:normal;border:0">Branch : ${esc(g.sections[0].branch ?? "")}</td></tr>`
          : "") +
        g.sections.map((s) => sectionHtml(s, grouped, r.head, cols)).join("\n") +
        (g.total ? totalHtml("Branch Total :", g.total) : ""),
      )
      .join("\n")}
    ${grouped && !r.byBranch && r.sections.length > 1 ? totalHtml("Grand Total :", r.totals) : ""}
  </tbody>
</table>
</body>
</html>`;
};

export const printAgeingReceivablesReport = (report: PrintReport): void => {
  console.log("printAgeingReceivablesReport called", report);
  printHtmlDocument(buildHtml(report));
};