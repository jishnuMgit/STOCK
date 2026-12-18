// RptUserLoginRpt.ts
// The printed User Login list: A4 landscape (a 30 character User ID / Created By fits on one line), company name,
// "User Login List", then User ID / User Name / User Type / User Status / Created By (the user ID, and the date and time it was created). The same look as the other reports (common/reportStyle.ts, STOCK_REPORT_CSS): "Page x of y" on a line
// of its own under the heading, the 11 px text, the light thin lines, "Printed By : ..." at the bottom right.
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../common/printHtml";
import { reportPrintCss } from "../../common/reportStyle";

// one report row, as the server sends it (names = the server's response keys)
export type UserLoginLine = {
  txtUserID: string;
  txtUserName: string;
  txtUserTypeName: string;
  txtUserStatusName: string;
  txtCreatedBy: string;
  // "dd/mm/yyyy hh:mm" (empty for a user added before it was recorded); printed in the Created By cell
  txtCreatedDate: string;
};

// the Created By cell: the user ID, then the date and time it was created
export const createdByText = (row: UserLoginLine): string =>
  [row.txtCreatedBy, row.txtCreatedDate].filter((part) => part !== "").join("  ");

export type PrintReport = {
  txtCoName: string;
  // "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
  txtReportInfo: string;
  rows: UserLoginLine[];
};

export const REPORT_HEADING = "User Login List";

export const COL_LABELS = ["User ID", "User Name", "User Type", "User Status", "Created By"];
// percent of the width (Created By holds the user ID, the date and the time)
export const COL_PCT = [20, 36, 11, 9, 24];

const rowHtml = (row: UserLoginLine) => `<tr>
      <td>${esc(row.txtUserID)}</td>
      <td>${esc(row.txtUserName)}</td>
      <td>${esc(row.txtUserTypeName)}</td>
      <td>${esc(row.txtUserStatusName)}</td>
      <td style="white-space:pre-wrap">${esc(createdByText(row))}</td>
    </tr>`;

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(REPORT_HEADING)}</title>
<style>${reportPrintCss({ reportInfo: r.txtReportInfo, look: "inter", stockLook: true, orientation: "landscape", marginLeft: "15mm", groupSelector: "td.group",
  extra: `
  .head { height: 32px; vertical-align: top; }` })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${COL_PCT.map((p) => `<col style="width:${p}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="5" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="5" class="head" style="border:0">${esc(REPORT_HEADING)}</td></tr>
    <tr><td colspan="5" class="pagerow" style="border:0"></td></tr>
    <tr>${COL_LABELS.map((label) => `<th>${label}</th>`).join("")}</tr>
  </thead>
  <tbody>
    ${r.rows.map(rowHtml).join("\n    ")}
  </tbody>
</table>
</body>
</html>`;

export const printUserLoginReport = (report: PrintReport): void =>
  printHtmlDocument(buildHtml(report));
