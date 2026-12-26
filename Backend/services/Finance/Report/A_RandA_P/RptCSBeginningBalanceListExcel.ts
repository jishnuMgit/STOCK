// The C/S Beginning Balance List as an Excel file: the same columns as the printed report.
import ExcelJS from "exceljs";
import { REPORT_FONT_SIZE, applyReportFont, font, setPrintedFooter, thin } from "../../../../utils/reportStyle.js";

import type { CSBeginningBalanceListReport } from "./RptCSBeginningBalanceListService.js";

const HEAD_FILL = {
  type: "pattern" as const,
  pattern: "solid" as const,
  fgColor: { argb: "FFEFF3FA" },
};

// the sign is shown as Cr (positive) or Dr (negative), the cell stays a number
const BALANCE_FORMAT = '#,##0.00" Cr";#,##0.00" Dr";0.00';

export const buildCSBeginningBalanceListWorkbook = async (
  { header, lines }: CSBeginningBalanceListReport,
  reportInfo: string,
): Promise<Buffer> => {
  const party = header.fcs === "S" ? "Supplier" : "Customer";
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Beginning Balance List", {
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
    { width: 13 }, // ID
    { width: 57 }, // Name
    { width: 12 }, // Div. ID
    { width: 16 }, // Balance
  ];

  // ---- company / heading (rows 1-2) ----
  ws.mergeCells("A1:D1");
  ws.getCell("A1").value = header.fconame;
  ws.getCell("A1").font = font(REPORT_FONT_SIZE.company, true);
  ws.getCell("A1").alignment = { horizontal: "center" };

  ws.mergeCells("A2:D2");
  ws.getCell("A2").value = "C/S Beginning Balance List";
  ws.getCell("A2").font = font(REPORT_FONT_SIZE.heading);
  ws.getCell("A2").alignment = { horizontal: "center" };

  setPrintedFooter(ws, reportInfo);

  // ---- column labels (row 3) ----
  const head = ws.getRow(3);
  head.values = [`${party} ID`, `${party} Name`, "Div. ID", "Balance"];
  head.eachCell((cell, col) => {
    cell.font = { bold: true };
    cell.fill = HEAD_FILL;
    cell.border = thin;
    cell.alignment = { horizontal: col === 4 ? "right" : "left" };
  });

  // ---- the lines ----
  for (const line of lines) {
    const row = ws.addRow([line.fcsaccountid, line.fcsaccountname, line.fdivid, Number(line.fbalance)]);

    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = thin;
      cell.alignment = { horizontal: col === 4 ? "right" : "left", vertical: "top", wrapText: col === 2 };
      if (col === 4) cell.numFmt = BALANCE_FORMAT;
    });
  }

  // the whole sheet in the report font
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
