// RptCSBeginningBalanceListRpt.ts
// The printed page of the C/S Beginning Balance List: A4 portrait, company name, heading, then
// ID / Name / Div. ID / Balance - one row for each customer or supplier. "Page x of y" top right
// and "Printed By : ..." bottom right of every page. Printed through components/common/printHtml.

import { cssStr, esc, printHtmlDocument } from "../../../common/printHtml";
import { documentPrintCss } from "../../../common/reportStyle";

// one line of the report (names = the server's response keys)
export type PrintRow = {
  lkpCSAccountID: string;
  lkpCSAccountName: string;
  lkpDivID: string;
  // credit minus debit: positive = Cr, negative = Dr
  txtBalance: string;
};

export type PrintReport = {
  txtCoName: string;
  rdgCS: "C" | "S";
  // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  txtReportInfo: string;
  rows: PrintRow[];
};

export const REPORT_HEADING = "C/S Beginning Balance List";

export const columnLabels = (r: PrintReport) => {
  const party = r.rdgCS === "S" ? "Supplier" : "Customer";

  return [`${party} ID`, `${party} Name`, "Div. ID", "Balance"];
};

// no sign: "1.00 Dr" / "1.00 Cr" (the same as the Balance of the C/S Beginning Balance screen)
export const balanceText = (txtBalance: string) => {
  const balance = Number(txtBalance) || 0;
  const amount = Math.abs(balance).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return `${amount}${balance > 0 ? " Cr" : balance < 0 ? " Dr" : ""}`;
};

const rowHtml = (row: PrintRow) => `<tr>
      <td>${esc(row.lkpCSAccountID)}</td>
      <td class="wrap">${esc(row.lkpCSAccountName)}</td>
      <td>${esc(row.lkpDivID)}</td>
      <td class="r">${balanceText(row.txtBalance)}</td>
    </tr>`;

export const buildHtml = (r: PrintReport) => {
  const [id, name, division, balance] = columnLabels(r);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(REPORT_HEADING)}</title>
<style>${documentPrintCss({
  look: "inter",
  orientation: "portrait",
  margin: "12mm 10mm 14mm 20mm", // a wider left margin than the right one, as the Document List
  reportInfo: cssStr(r.txtReportInfo),
  infoLabel: "Printed By",
  // the stock document look (common/reportStyle.ts, STOCK_DOCUMENT_CSS): the 11 px text, the line colour and the row spaces
  stockLook: true,
  extra: `
  @media screen { html body { padding-left: 60px; padding-right: 20px; } } /* the wider left margin in the Print Preview too */
  .wrap { overflow-wrap: anywhere; }
  th:first-child { text-align: left; padding: 0 4px; } /* the first column here is the ID (text), not a centred Line column */
  th.desc { text-align: left; }
  `,
})}
</style>
</head>
<body>
<table>
  <colgroup>
    <col style="width:12%" /><col style="width:62%" /><col style="width:12%" /><col style="width:14%" />
  </colgroup>
  <thead>
    <tr><td colspan="4" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="4" class="head" style="border:0">${esc(REPORT_HEADING)}</td></tr>
    <tr><td colspan="4" class="pagerow" style="border:0"></td></tr>
    <tr>
      <th>${id}</th><th class="desc">${name}</th><th class="desc">${division}</th><th class="r">${balance}</th>
    </tr>
  </thead>
  <tbody>
    ${r.rows.map(rowHtml).join("\n    ")}
  </tbody>
</table>
</body>
</html>`;
};

export const printCSBeginningBalanceListReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
