// printChartOfAccountReport.ts
// The printed page (port of rptChartofAccountRpt: company name, heading, report
// info, Account ID / Account Name / C.C / Level, coloured by level).
// Opens the browser print dialog from a hidden iframe (no pop-up to be blocked).
// The font, the sizes and the line colour are the "inter" look of components/common/reportStyle.ts.
import { cssStr, esc, printHtmlDocument } from "../../../../components/common/printHtml";
import { REPORT_STYLE, reportLook } from "../../../../components/common/reportStyle";

export type PrintRow = {
  accountId: string;
  accountName: string;
  accountLevel: number;
  haveCC: boolean;
};

export type PrintReport = {
  coName: string;
  heading: string;
  reportInfo: string;
  userId?: string;
  rows: PrintRow[];
};

// level colours as on the tree: 1 green, 2 blue, 3 purple, else dark slate
const levelClass = (level: number) =>
  level === 1 ? "l1" : level === 2 ? "l2" : level === 3 ? "l3" : "l4";

export const buildHtml = (r: PrintReport) => {
  // the font and the sizes come from the shared look (components/common/reportStyle.ts)
  const { css, size } = reportLook("inter");
  const font = css.family;
  const { lineColor, html } = REPORT_STYLE;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading)}</title>
<style>${css.importCss}
  @page {
    size: A4;
    margin: 12mm 10mm 14mm 12mm;
    @top-right    { content: "Page " counter(page) " of " counter(pages); font: ${size.small}pt ${font}; }
    @bottom-right { content: "Printed By : ${cssStr(r.reportInfo)}"; font: ${size.small}pt ${font}; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: ${size.body}pt ${font}; color: #000;
         -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed;
          margin-left: 0; margin-right: 0; }
  thead { display: table-header-group; }            /* header repeats on every page */
  tr { page-break-inside: avoid; }
  .co   { font-size: ${size.company}pt; text-align: center; height: ${html.companyHeight}px; vertical-align: top; }
  .head { font-size: ${size.heading}pt; text-align: center; height: ${html.headingHeight + html.tableGap}px; vertical-align: top; }
  th { border: ${REPORT_STYLE.html.lineWidth}px solid ${lineColor}; height: ${html.rowHeight}px; font-size: ${size.body}pt; /* the column headings are the size of the rows (11 px), as on the other reports */
       padding: 0 ${html.cellPaddingX}px; font-weight: normal; text-align: left; }
  td { border: ${REPORT_STYLE.html.lineWidth}px solid ${lineColor}; border-top: 0; height: ${html.rowHeight}px; padding: 0 ${html.cellPaddingX}px; }
  .name { white-space: pre; }                       /* keeps the level indent */
  .c-id { width: 112px; } .c-cc { width: 58px; } .c-lv { width: 66px; text-align: right; }
  .l1 { color: #00a63e; } .l2 { color: #155dfc; } .l3 { color: #c800de; } .l4 { color: #314158; }
</style>
</head>
<body>
<table>
  <colgroup><col class="c-id" /><col /><col class="c-cc" /><col class="c-lv" /></colgroup>
  <thead>
    <tr><td colspan="4" class="co"   style="border:0">${esc(r.coName)}</td></tr>
    <tr><td colspan="4" class="head" style="border:0">${esc(r.heading)}</td></tr>
    <tr>
      <th>Account ID</th><th>Account Name</th><th>C.C</th>
      <th style="text-align:right">Level</th>
    </tr>
  </thead>
  <tbody>
    ${r.rows
      .map(
        (row) => `<tr class="${levelClass(row.accountLevel)}">
      <td>${esc(row.accountId)}</td>
      <td class="name">${esc(row.accountName)}</td>
      <td>${row.haveCC ? "Yes" : ""}</td>
      <td style="text-align:right">${esc(row.accountLevel)}</td>
    </tr>`,
      )
      .join("\n")}
  </tbody>
</table>
</body>
</html>`;
};

export const printChartOfAccountReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
