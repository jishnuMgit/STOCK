// services/SecurityServices/userLoginExcel.ts
// The User Login list as an Excel file (the same columns as the print: User ID, User Name, User Type, User Status, Created By -
// the user ID, and the date and time it was created).
import ExcelJS from "exceljs";
import { REPORT_FONT_SIZE, applyReportFont, font, setPrintedFooter, thin } from "../../utils/reportStyle.js";

import { createdByText, type UserLoginPrintRow } from "./userLoginService.js";

export type UserLoginExcelReport = {
  companyName: string;
  reportInfo: string;
  rows: UserLoginPrintRow[];
};

export const buildUserLoginWorkbook = async ({ companyName, reportInfo, rows }: UserLoginExcelReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("User Login", {
    views: [{ state: "frozen", ySplit: 3 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:3",
    },
  });

  ws.columns = [
    { width: 33 }, // User ID (a 30 character ID fits on one line)
    { width: 43.1 }, // User Name
    { width: 15.55 }, // User Type
    { width: 11.95 }, // User Status
    { width: 52 }, // Created By (a 30 character ID, then the date and time)
  ];

  // ---- company / heading (rows 1-2) ----
  ws.mergeCells("A1:E1");
  ws.getCell("A1").value = companyName;
  ws.getCell("A1").font = font(REPORT_FONT_SIZE.company, true);
  ws.getCell("A1").alignment = { horizontal: "center" };

  ws.mergeCells("A2:E2");
  ws.getCell("A2").value = "User Login List";
  ws.getCell("A2").font = font(REPORT_FONT_SIZE.heading);
  ws.getCell("A2").alignment = { horizontal: "center" };

  // ---- column labels (row 3) ----
  const head = ws.getRow(3);
  head.values = ["User ID", "User Name", "User Type", "User Status", "Created By"];
  head.eachCell((cell) => {
    cell.font = { bold: true };
    cell.border = thin;
    cell.alignment = { horizontal: "left" };
  });

  for (const row of rows) {
    const line = ws.addRow([row.txtUserID, row.txtUserName, row.txtUserTypeName, row.txtUserStatusName, createdByText(row)]);
    line.eachCell({ includeEmpty: true }, (cell) => {
      cell.border = thin;
      cell.alignment = { horizontal: "left" };
    });
  }

  // "Printed By" at the bottom right of every printed page
  setPrintedFooter(ws, reportInfo);

  // the whole sheet in the report font (the table too, not only the title)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
