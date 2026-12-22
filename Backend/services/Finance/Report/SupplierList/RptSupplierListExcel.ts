// services/Finance/Report/SupplierList/RptSupplierListExcel.ts
// The Supplier List as an Excel file (Format 1 or Format 2).
// Needs:  npm i exceljs
import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter, thin } from "../../../../utils/reportStyle.js";
import type {
  SupplierListFormat,
  ReportCell,
  ReportColumn,
} from "./RptSupplierListService.js";

export type SupplierListReport = {
  coName: string;
  heading: string;
  reportInfo: string;
  format: SupplierListFormat;
  columns: ReportColumn[];
  rows: ReportCell[][];
};

const MONEY = "#,##0.00";
const WHOLE = "#,##0";

export const buildSupplierListWorkbook = async (
  report: SupplierListReport,
): Promise<Buffer> => {
  const wide = report.format === 2; // all the columns in one row
  const n = report.columns.length;

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Supplier List", {
    views: [{ state: "frozen", xSplit: wide ? 2 : 0, ySplit: 4 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      // Format 1 fits one page wide; Format 2 keeps all the columns in one row (not split)
      fitToPage: !wide,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:4",
    },
  });

  ws.columns = report.columns.map((c) => ({ width: c.width }));

  ws.mergeCells(1, 1, 1, n);
  ws.getCell("A1").value = report.coName;
  ws.getCell("A1").font = levelFont("company", false);
  ws.getCell("A1").alignment = { horizontal: "center" };

  ws.mergeCells(2, 1, 2, n);
  ws.getCell("A2").value = report.heading;
  ws.getCell("A2").font = levelFont("heading", false);
  ws.getCell("A2").alignment = { horizontal: "center" };

  // the user and the time: bottom right of every printed page
  setPrintedFooter(ws, report.reportInfo);

  const head = ws.getRow(4);
  head.values = report.columns.map((c) => c.label);
  head.eachCell((cell, col) => {
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = {
      horizontal: report.columns[col - 1].type === "text" ? "left" : "right",
    };
  });

  for (const r of report.rows) {
    const row = ws.addRow(r);
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      const type = report.columns[col - 1]?.type;
      cell.border = thin;
      cell.alignment = {
        horizontal: type === "text" ? "left" : "right",
        vertical: "middle",
      };
      if (type === "money") cell.numFmt = MONEY;
      if (type === "whole") cell.numFmt = WHOLE;
    });
  }

  applyReportFont(ws);
  return Buffer.from(await wb.xlsx.writeBuffer());
};
