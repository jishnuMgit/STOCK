// services/SecurityServices/userLoginExcel.ts
// The User Login list as an Excel file (the same columns as the print: User ID, User Name, User Type, User Status, Created By).
import ExcelJS from "exceljs";
import { REPORT_FONT_SIZE, applyReportFont, font, setPrintedFooter, thin } from "../../utils/reportStyle.js";

import type { UserLoginPrintRow } from "./userLoginService.js";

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
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:3",
    },
  });

  ws.columns = [
    { width: 18.7 }, // User ID
    { width: 41.7 }, // User Name
    { width: 16.25 }, // User Type
    { width: 12.65 }, // User Status
    { width: 18.7 }, // Created By
  ];

  // ---- company / heading (rows 1-2) ----
  ws.mergeCells("A1:E1");
  ws.getCell("A1").value = companyName;
  ws.getCell("A1").font = font(REPORT_FONT_SIZE.company, true);
  ws.getCell("A1").alignment = { horizontal: "center" };

  ws.mergeCells("A2:E2");
  ws.getCell("A2").value = "User Login";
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
    const line = ws.addRow([row.txtUserID, row.txtUserName, row.txtUserTypeName, row.txtUserStatusName, row.txtCreatedBy]);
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
