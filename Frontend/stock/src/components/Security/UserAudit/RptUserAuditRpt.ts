// RptUserAuditRpt.ts
// The printed User Audit report (the old rptUserAuditRpt): A4 landscape, company name, "User Audit
// For The Period dd-MMM-yyyy To dd-MMM-yyyy", then by user: "User ID : X" and that
// user's rows - Line / Year / Document No. / Screen / Action / Date / Note
// (the Line number restarts for each user).
// The stock look (common/reportStyle.ts, STOCK_REPORT_CSS): the same design as the stock documents (Stock Transfer ...) - "Page x of y"
// on a line of its own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right (9 px). The
// company and the heading repeat at the top of every page (this report has no branch line).
// Printed through components/common/printHtml (a hidden iframe).
import dayjs from "dayjs";

import { esc, printHtmlDocument } from "../../common/printHtml";
import { reportPrintCss } from "../../common/reportStyle";

// one report row, as the server sends it (names = the server's response keys)
export type AuditLine = {
  txtYear: string | null;
  txtBranchID: string | null;
  txtBranchName: string | null;
  txtDocType: string | null;
  txtDocNo: string | null;
  txtScreenName: string | null;
  txtAction: string | null;
  txtAuditNote: string | null;
  txtUserID: string;
  txtAuditDate: string;
};

export type PrintReport = {
  txtCompanyName: string;
  // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  txtReportInfo: string;
  // the line under the company name, when it is not the User Audit period (User Transaction Audit)
  txtHeading?: string;
  // yyyy-mm-dd
  dtpFromDate: string;
  dtpToDate: string;
  rows: AuditLine[];
};

export const REPORT_HEADING = "User Audit";

// the heading line under the company name
export const periodHeading = (r: PrintReport) =>
  r.txtHeading ??
  `${REPORT_HEADING} For The Period ${dayjs(r.dtpFromDate).format("DD-MMM-YYYY")} To ${dayjs(r.dtpToDate).format("DD-MMM-YYYY")}`;

// the report by user, in the order the server sent it
export type AuditGroup = { txtUserID: string; items: AuditLine[] };

export const groupByUser = (rows: AuditLine[]): AuditGroup[] => {
  const groups: AuditGroup[] = [];

  for (const row of rows) {
    const last = groups[groups.length - 1];

    if (last && last.txtUserID === row.txtUserID) {
      last.items.push(row);
    } else {
      groups.push({ txtUserID: row.txtUserID, items: [row] });
    }
  }

  return groups;
};

const lineHtml = (row: AuditLine, slNo: number) => `<tr${slNo === 1 ? ' class="first"' : ""}>
      <td class="c">${slNo}</td>
      <td>${esc(row.txtYear)}</td>
      <td>${esc(row.txtDocNo)}</td>
      <td>${esc(row.txtScreenName)}</td>
      <td>${esc(row.txtAction)}</td>
      <td class="date">${esc(row.txtAuditDate)}</td>
      <td class="note">${esc(row.txtAuditNote)}</td>
    </tr>`;

// the width of each column in mm: Line | Year | Document No. | Screen | Action | Date | Note. To make a column wider or narrower
// change ONLY its mm: the others keep theirs, and the print and the PDF shrink the table to fit the paper (PRINT_SCALE).
export const COLUMN_MM = [10, 14, 37, 55, 11, 34, 138];

// the room for the table on the paper: A4 landscape (297 mm) with the 15 mm left and 10 mm right margin of this report
const PAGE_MM = 272;
export const TABLE_MM = COLUMN_MM.reduce((sum, mm) => sum + mm, 0);
export const PRINT_SCALE = Math.min(1, PAGE_MM / TABLE_MM);

const COLUMN_LABELS = `<tr>
      <th class="c">Line</th><th>Year</th><th>Document No./Key ID</th>
      <th>Screen</th><th class="narrow">Action</th><th class="narrow">Date</th><th>Note</th>
    </tr>`;

// one printed page: company, heading, "Page x of y", the column labels and its lines. "Page x of y" (pg-no) and "Printed By : ..."
// (pg-foot) are only for the screen (the Print Preview): a print has them in the page margin boxes.
const pageHtml = (r: PrintReport, lines: string[], page: number, pages: number) => `<div class="pg">
<table>
  <colgroup>
    ${COLUMN_MM.map((mm) => `<col style="width:${((mm / TABLE_MM) * 100).toFixed(2)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="7" class="co"   style="border:0">${esc(r.txtCompanyName)}</td></tr>
    <tr><td colspan="7" class="head" style="border:0">${esc(periodHeading(r))}</td></tr>
    <tr><td colspan="7" class="pagerow" style="border:0"><span class="pg-no">Page ${page} of ${pages}</span></td></tr>
    ${COLUMN_LABELS}
  </thead>
  <tbody>
    ${lines.join("\n    ")}
  </tbody>
</table>
<div class="pg-foot">Printed By : ${esc(r.txtReportInfo)}</div>
</div>`;

// THE PRINT PREVIEW SHOWS FULL PAGES (on screen only): every page is a sheet of the A4 landscape shape (210 / 297 of the width),
// also when its lines do not fill it, with "Printed By : ..." at its bottom and a band where the next page begins.
const PAGE_CSS = `
  .pg-no, .pg-foot { display: none; }
  @media screen {
    .preview-page, .preview-printed { display: none !important; }
    div.pg { display: flex; flex-direction: column; min-height: 70.7vw; }
    .pg-no { display: block; text-align: right; font-size: 11px; padding-right: 12px; }
    .pg-foot { display: block; margin-top: auto; padding-top: 12px; text-align: right; font-size: 9px; }
    div.pg + div.pg::before { content: ""; display: block; height: 14px; margin: 28px -20px 20px -40px; background: #eef1f6;
      border-top: 1px dashed #8a97b0; border-bottom: 1px dashed #8a97b0; }
  }`;

// pageStarts (the Print Preview): the lines a new printed page starts at, from userAuditPageStarts (RptUserAuditPdf.ts)
export const buildHtml = (r: PrintReport, pageStarts: number[] = []) => {
  const lines = groupByUser(r.rows).flatMap((group) => [
    `<tr><td colspan="7" class="user">User ID&nbsp; : &nbsp;<b>${esc(group.txtUserID)}</b></td></tr>`,
    ...group.items.map((row, index) => lineHtml(row, index + 1)),
  ]);
  const starts = [0, ...pageStarts, lines.length];
  const sheets = starts
    .slice(0, -1)
    .map((from, index) => pageHtml(r, lines.slice(from, starts[index + 1]), index + 1, starts.length - 1))
    .join("\n");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.txtHeading ?? REPORT_HEADING)}</title>
<style>${reportPrintCss({ reportInfo: r.txtReportInfo, look: "inter", stockLook: true, orientation: "landscape", marginLeft: "15mm", groupSelector: "td.user",
  extra: `
  td.user { font-size: 11px; height: 24px; padding-top: 6px; } /* the user line is 11 px too, as the rows */
  td { vertical-align: top; }
  /* the space above and below puts a one-line row in the middle of its 27 px, as on the General Ledger */
  tbody td:not(.user) { padding-top: 6px; padding-bottom: 6px; }
  td.note { white-space: pre-wrap; }
  .head { height: 32px; vertical-align: top; }
  /* the narrow Action and Date columns: one line each. The space at the left is the same as in the other columns */
  th.narrow, td.date { padding-right: 2px; white-space: nowrap; }
  /* on paper: the labels and the lines a little smaller, so the wider table fits */
  @media print {
    tbody td { font-size: ${(11 * PRINT_SCALE).toFixed(2)}px; }
    th { font-size: ${(11 * PRINT_SCALE).toFixed(2)}px; }
  }${PAGE_CSS}` })}
</style>
</head>
<body>
${sheets}
</body>
</html>`;
};

export const printUserAuditReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
