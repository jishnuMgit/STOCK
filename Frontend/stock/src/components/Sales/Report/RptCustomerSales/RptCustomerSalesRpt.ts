// RptCustomerSalesRpt.ts
// The printed Customer Sales report - the five layouts of the old reports, chosen by the report the server sends:
//
//   Detailed (rptCustomerSalesDetRpt), A4 landscape: a block per customer
//       Customer : 60006   ALRAJHI TRAVELS            (a cash customer: Customer :  RAM)
//       Date / Document No. / Item ID / Item Name / Unit / Qty. / Unit Price / Disc. Amt. / Total Price
//       Total :                                        Qty.                       Total Price
//   Summary1 Cash (rptCustomerSalesCashSumRpt), A4 portrait: Phone / Customer Name / Amount, a block per account
//       with its Total, then the Report Total
//   Summary1 Credit (rptCustomerSalesCreditSumRpt), A4 portrait: Customer ID / Customer Name / Amount, then the Report Total
//   Summary2 (rptCustomerSalesRpt), A4 portrait: Date / Document No. / Amount, a block per customer with
//       its Total; Order By Amount (rptCustomerSalesOrderByAmtRpt): the biggest customer first, the phone on the heading
//
//   The stock look (common/reportStyle.ts), as every other report: the company and the heading repeat at the top of
//   every page, "Page x of y" under the heading, "Printed By : ..." at the bottom right.
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type CustomerSalesLine = {
  txtDate: string;
  txtDocNo: string; // fdoctypeno ('SI JD-2600001'), else the type + the number
  lkpItemID: string;
  txtItemName: string;
  txtUnit: string;
  txtQty: number;
  txtUnitPrice: number;
  txtDiscAmt: number;
  txtAmount: number;
  txtPhone: string;
  lkpCustomerID: string;
  txtCustomerName: string;
};

export type CustomerSalesGroup = {
  blnCash: boolean;
  lkpCustomerID: string;
  txtCustomerName: string;
  txtPhone: string;
  lines: CustomerSalesLine[];
  totals: { txtQty: number; txtAmount: number };
};

export type PrintReport = {
  rdgDetOrSum: "D" | "S1" | "S2";
  rdgCash: 0 | 1;
  chkOrderByAmount: boolean;
  txtCoName: string;
  txtHeading: string;
  txtBranch: string;
  txtReportInfo: string;
  groups: CustomerSalesGroup[];
  txtReportTotal: number;
};

// ---- the number formats ----

const fixed = (value: number, decimals: number) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

export const formatAmount = (value: number) => fixed(value, 2); // n2
export const formatQty = (value: number) => fixed(value, 3); // the quantity is saved with 3 decimals

// ---- the layouts: the column labels, their weights (the old reports' cell weights) and the first numeric column ----

export type Layout = { labels: string[]; weights: number[]; firstNumber: number; blocks: boolean };

export const layoutOf = (r: PrintReport): Layout => {
  if (r.rdgDetOrSum === "D") {
    return {
      labels: ["Date", "Document No.", "Item ID", "Item Name", "Unit", "Qty.", "Unit Price", "Disc. Amt.", "Total Price"],
      weights: [0.083, 0.125, 0.134, 0.291, 0.05, 0.067, 0.083, 0.075, 0.092],
      firstNumber: 5,
      blocks: true,
    };
  }

  if (r.rdgDetOrSum === "S1") {
    return r.rdgCash === 0
      ? { labels: ["Phone", "Customer Name", "Amount"], weights: [0.215, 0.6, 0.185], firstNumber: 2, blocks: true }
      : { labels: ["Customer ID", "Customer Name", "Amount"], weights: [0.129, 0.686, 0.185], firstNumber: 2, blocks: false };
  }

  return {
    labels: ["Date", "Document No.", "Amount"],
    weights: [0.26, 0.451, 0.289],
    firstNumber: 2,
    blocks: true,
  };
};

// the heading of a block: Summary1 Cash shows the account; the others the customer (a cash customer is its name)
export const groupHeading = (r: PrintReport, g: CustomerSalesGroup): string => {
  if (r.rdgDetOrSum === "S1") return `Customer : ${g.lkpCustomerID}   ${g.txtCustomerName}`;

  const who = g.blnCash ? `Customer :  ${g.txtCustomerName}` : `Customer : ${g.lkpCustomerID}   ${g.txtCustomerName}`;

  return r.rdgDetOrSum === "S2" && r.chkOrderByAmount ? `${who}       Phone : ${g.txtPhone}` : who;
};

// the cells of a line, as text, in the order of the labels
export const lineCells = (r: PrintReport, l: CustomerSalesLine): string[] => {
  if (r.rdgDetOrSum === "D") {
    return [
      l.txtDate, l.txtDocNo, l.lkpItemID, l.txtItemName, l.txtUnit,
      formatQty(l.txtQty), formatAmount(l.txtUnitPrice), formatAmount(l.txtDiscAmt), formatAmount(l.txtAmount),
    ];
  }

  if (r.rdgDetOrSum === "S1") {
    return r.rdgCash === 0
      ? [l.txtPhone, l.txtCustomerName, formatAmount(l.txtAmount)]
      : [l.lkpCustomerID, l.txtCustomerName, formatAmount(l.txtAmount)];
  }

  return [l.txtDate, l.txtDocNo, formatAmount(l.txtAmount)];
};

// the cells of the Total of a block after "Total :" (which spans the columns before the first number)
export const totalCells = (r: PrintReport, g: CustomerSalesGroup): string[] =>
  r.rdgDetOrSum === "D"
    ? [formatQty(g.totals.txtQty), "", "", formatAmount(g.totals.txtAmount)]
    : [formatAmount(g.totals.txtAmount)];

/* ---------------------------------------------------------
   The page
--------------------------------------------------------- */

const tableHtml = (r: PrintReport) => {
  const { labels, weights, firstNumber, blocks } = layoutOf(r);
  const span = labels.length;

  const totalRow = (label: string, cells: string[]) => `<tr class="tot">
      <td colspan="${firstNumber}" class="r"><b>${esc(label)}</b></td>
      ${cells.map((c) => `<td class="r"><b>${esc(c)}</b></td>`).join("")}
    </tr>`;

  const body = r.groups
    .map((g) => {
      const heading = blocks ? `<tr><td colspan="${span}" class="group">${esc(groupHeading(r, g))}</td></tr>` : "";
      const lines = g.lines
        .map(
          (l, index) => `<tr${index === 0 && blocks ? ' class="first"' : ""}>
      ${lineCells(r, l).map((c, i) => `<td${i >= firstNumber ? ' class="r"' : ""}${i === 0 ? ' style="white-space:nowrap"' : ""}>${esc(c)}</td>`).join("")}
    </tr>`
        )
        .join("\n    ");

      return `${heading}
    ${lines}
    ${blocks ? totalRow("Total :", totalCells(r, g)) : ""}`;
    })
    .join("\n    ");

  // Summary1 ends with the Report Total
  const reportTotal = r.rdgDetOrSum === "S1" ? totalRow("Report Total :", [formatAmount(r.txtReportTotal)]) : "";

  return `<table>
  <colgroup>
    ${weights.map((w) => `<col style="width:${(w * 100).toFixed(1)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="${span}" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="${span}" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="${span}" class="pagerow" style="border:0"></td></tr>
    <tr><td colspan="${span}" class="sub"  style="border:0">${esc(r.txtBranch)}</td></tr>
    <tr>
      ${labels.map((label, i) => `<th${i >= firstNumber ? ' class="r"' : ""} style="white-space:nowrap">${esc(label)}</th>`).join("")}
    </tr>
  </thead>
  <tbody>
    ${body}
    ${reportTotal}
  </tbody>
</table>`;
};

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Customer Sales</title>
<style>${reportPrintCss({
  reportInfo: r.txtReportInfo,
  look: "inter",
  // the stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the other reports
  stockLook: true,
  orientation: r.rdgDetOrSum === "D" ? "landscape" : "portrait",
  marginLeft: r.rdgDetOrSum === "D" ? "12mm" : "20mm",
  groupSelector: "td.group",
  extra: `
  td.group { font-size: 11px; } /* the customer line is 11 px too, as the rows and the totals */`,
})}
</style>
</head>
<body>
${tableHtml(r)}
</body>
</html>`;

export const printCustomerSalesReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
