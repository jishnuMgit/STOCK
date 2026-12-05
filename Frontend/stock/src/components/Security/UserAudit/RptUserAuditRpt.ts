// RptUserAuditRpt.ts
// The printed User Audit report (the old rptUserAuditRpt): A4 landscape, company name, "User Audit
// For The Period dd-MMM-yyyy To dd-MMM-yyyy", then by user: "User ID : X" and that
// user's rows - Line / Year / Br. ID / Doc. Type / Doc. No. / Screen / Action / Audit
// Note / Audit Date (the Line number restarts for each user).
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
  // yyyy-mm-dd
  dtpFromDate: string;
  dtpToDate: string;
  rows: AuditLine[];
};

export const REPORT_HEADING = "User Audit";

// the heading line under the company name
export const periodHeading = (r: PrintReport) =>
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
      <td>${esc(row.txtBranchID)}</td>
      <td>${esc(row.txtDocType)}</td>
      <td>${esc(row.txtDocNo)}</td>
      <td>${esc(row.txtScreenName)}</td>
      <td>${esc(row.txtAction)}</td>
      <td class="note">${esc(row.txtAuditNote)}</td>
      <td>${esc(row.txtAuditDate)}</td>
    </tr>`;

export const buildHtml = (r: PrintReport) => {
  const body = groupByUser(r.rows)
    .map(
      (group) => `<tr><td colspan="9" class="user">User ID&nbsp; : &nbsp;<b>${esc(group.txtUserID)}</b></td></tr>
    ${group.items.map((row, index) => lineHtml(row, index + 1)).join("\n    ")}`
    )
    .join("\n    ");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(REPORT_HEADING)}</title>
<style>${reportPrintCss({ reportInfo: r.txtReportInfo, look: "inter", stockLook: true, orientation: "landscape", marginLeft: "15mm", groupSelector: "td.user",
  extra: `
  td.user { font-size: 11px; height: 24px; padding-top: 6px; } /* the user line is 11 px too, as the rows */
  td { vertical-align: top; }
  td.note { white-space: pre-wrap; }
  .head { height: 32px; vertical-align: top; }` })}
</style>
</head>
<body>
<table>
  <colgroup>
    <col style="width:4%" /><col style="width:5%" /><col style="width:5%" />
    <col style="width:7%" /><col style="width:11%" /><col style="width:15%" />
    <col style="width:6%" /><col style="width:32%" /><col style="width:15%" />
  </colgroup>
  <thead>
    <tr><td colspan="9" class="co"   style="border:0">${esc(r.txtCompanyName)}</td></tr>
    <tr><td colspan="9" class="head" style="border:0">${esc(periodHeading(r))}</td></tr>
    <tr><td colspan="9" class="pagerow" style="border:0"></td></tr>
    <tr>
      <th class="c">Line</th><th>Year</th><th>Br. ID</th><th>Doc. Type</th><th>Doc. No.</th>
      <th>Screen</th><th>Action</th><th>Audit Note</th><th>Audit Date</th>
    </tr>
  </thead>
  <tbody>
    ${body}
  </tbody>
</table>
</body>
</html>`;
};

export const printUserAuditReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
