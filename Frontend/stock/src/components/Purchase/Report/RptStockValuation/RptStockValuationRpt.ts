// RptStockValuationRpt.ts
// The printed Stock Valuation report (the old rptStockValuerpt).
//
//   A4 portrait: Item ID / Item Name / Unit / Stock / Unit Cost / Stock Value, by item group (as on the
//   Stock Verification report):
//       Item Group : 01  Tiles <- the item group
//       ... its items ...
//       Total :                <- the Stock and the Stock Value of the item group
//   With more than one branch the report has one section per branch:
//       Branch : Jeddah        <- the branch
//       ... its item groups ...
//       Branch Total :         <- the Stock and the Stock Value of the branch
//       Branch : Meccah        <- the next branch ... and so on
//   A Grand Total row (the Stock and the Stock Value) closes the report.
//   The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the stock documents - "Page x of y" on a line of its
//   own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The company, the heading
//   and the branch repeat at the top of every page.
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type StockValuationLine = {
  lkpBranch: string;
  lkpItemID: string;
  txtItemName: string;
  lkpItemGroupID: string;
  txtItemGroupName: string;
  txtUnit: string;
  txtStock: number;
  txtUnitCost: number;
  txtStockValue: number;
};

export type StockValuationBranch = {
  lkpBranch: string;
  txtBranchName: string;
  lines: StockValuationLine[];
  totals: { txtStock: number; txtStockValue: number };
};

export type PrintReport = {
  txtCoName: string;
  txtHeading: string;
  txtBranch: string;
  txtReportInfo: string;
  branches: StockValuationBranch[];
  totals: { txtStock: number; txtStockValue: number };
};

// the Stock: always 3 decimals
export const formatStock = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

// the Unit Cost and the Stock Value show 4 decimals (the old #,#0.0000 and n4)
export const formatAmount = (value: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  });


// the branch sections (with their Total) only when the report holds more than one branch
export const hasBranchSections = (r: PrintReport) => r.branches.length > 1;

// the column weights: Item ID | Item Name | Unit | Stock | Unit Cost | Stock Value
// (a wide Stock Value, so a value like 2,468,986,421.0000 stays on one line)
export const COLUMN_WEIGHTS = [0.16, 0.35, 0.07, 0.12, 0.12, 0.18];

// the lines of a branch by item group (the server sends them in item group, item order), with the group totals
export const groupsOf = (lines: StockValuationLine[]) => {
  const groups: {
    lkpItemGroupID: string;
    txtItemGroupName: string;
    lines: StockValuationLine[];
    totals: { txtStock: number; txtStockValue: number };
  }[] = [];

  for (const line of lines) {
    let group = groups[groups.length - 1];

    if (!group || group.lkpItemGroupID !== line.lkpItemGroupID) {
      group = {
        lkpItemGroupID: line.lkpItemGroupID,
        txtItemGroupName: line.txtItemGroupName,
        lines: [],
        totals: { txtStock: 0, txtStockValue: 0 },
      };
      groups.push(group);
    }

    group.lines.push(line);
    group.totals.txtStock += line.txtStock;
    group.totals.txtStockValue += line.txtStockValue;
  }

  return groups;
};

// a Total row: the label over the text columns, the Stock and the Stock Value
const totalHtml = (label: string, t: { txtStock: number; txtStockValue: number }) => `<tr class="tot">
      <td colspan="3" class="r"><b>${label}</b></td>
      <td class="r"><b>${formatStock(t.txtStock)}</b></td>
      <td></td>
      <td class="r"><b>${formatAmount(t.txtStockValue)}</b></td>
    </tr>`;

const groupHtml = (g: ReturnType<typeof groupsOf>[number]) => `<tr><td colspan="6" class="group">Item Group&nbsp; : &nbsp;<b>${esc(g.lkpItemGroupID)}</b>&nbsp;&nbsp;${esc(g.txtItemGroupName)}</td></tr>
    ${g.lines
      .map(
        (l, index) => `<tr${index === 0 ? ' class="first"' : ""}>
      <td>${esc(l.lkpItemID)}</td>
      <td>${esc(l.txtItemName)}</td>
      <td>${esc(l.txtUnit)}</td>
      <td class="r">${formatStock(l.txtStock)}</td>
      <td class="r">${formatAmount(l.txtUnitCost)}</td>
      <td class="r">${formatAmount(l.txtStockValue)}</td>
    </tr>`
      )
      .join("\n    ")}
    ${totalHtml("Total :", g.totals)}`;

const branchHtml = (b: StockValuationBranch, sections: boolean) => `${
  sections
    ? `<tr><td colspan="6" class="branch">Branch&nbsp; : &nbsp;${esc(b.txtBranchName)}</td></tr>
    `
    : ""
}${groupsOf(b.lines).map(groupHtml).join("\n    ")}${
  sections
    ? `
    ${totalHtml("Branch Total :", b.totals)}`
    : ""
}`;

export const buildHtml = (r: PrintReport) => {
  const t = r.totals;
  const sections = hasBranchSections(r);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Stock Valuation</title>
<style>${reportPrintCss({ reportInfo: r.txtReportInfo, look: "inter", stockLook: true, orientation: "portrait", marginLeft: "15mm", groupSelector: "td.branch, td.group",
  extra: `
  td.branch, td.group { font-size: 11px; } /* the heading lines are 11 px too, as the rows and the totals */
  td.branch { font-weight: 400; } /* the Branch line is not bold */` })}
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
      <th>Item ID</th><th>Item Name</th><th>Unit</th>
      <th class="r">Stock</th><th class="r">Unit Cost</th><th class="r">Stock Value</th>
    </tr>
  </thead>
  <tbody>
    ${r.branches.map((b) => branchHtml(b, sections)).join("\n    ")}
    ${totalHtml("Grand Total :", t)}
  </tbody>
</table>
</body>
</html>`;
};

export const printStockValuationReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
