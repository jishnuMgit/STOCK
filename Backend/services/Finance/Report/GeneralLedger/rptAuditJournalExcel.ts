// services/Finance/Report/GeneralLedger/rptAuditJournalExcel.ts
// The Audit Journal as an Excel file: the same columns as the printed report, A4 landscape, a Total row at the end.
import ExcelJS from "exceljs";
import { addReportTitle, applyReportFont, levelFont, thin } from "../../../../utils/reportStyle.js";

import type { AuditJournalLine } from "./rptAuditJournalService.js";

export type AuditJournalReport = {
  txtCoName: string;
  txtHeading: string;
  // "Branch : X" ("" for all branches)
  txtBranch: string;
  // "<user>  dd/mm/yyyy hh:mm"
  txtReportInfo: string;
  lines: AuditJournalLine[];
  txtTotalDebit: number;
  txtTotalCredit: number;
};

// 2 decimals, a negative in brackets (the same as the other reports)
const AMOUNT_FORMAT = "#,##0.00;(#,##0.00);0.00";

const LABELS = ["Date", "Document No.", "Line", "Account ID", "Account Name", "Description", "Div. ID", "CC. ID", "Debit", "Credit"];

// the columns that hold amounts (right aligned, 2 decimals)
const AMOUNT_COLUMNS = [9, 10];
// the Line column: in the middle, as on the printed report
const LINE_COLUMN = 3;

export const buildAuditJournalWorkbook = async (report: AuditJournalReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Audit Journal", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // Debit and Credit are about 12% of the sheet each (22.7 of 183.4 characters), the same share as in the preview and the PDF (COLUMN_MM in RptAuditJournalRpt.ts)
  ws.columns = [11, 20, 6, 16, 32, 36, 8, 9, 22.7, 22.7].map((width) => ({ width }));

  // ---- company / heading / branch (rows 1-3) ----
  addReportTitle(ws, report, report.txtBranch, LABELS.length, 4, undefined, false);

  // ---- column labels (row 4) ----
  const head = ws.getRow(4);
  head.values = LABELS;

  head.eachCell((cell, col) => {
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: AMOUNT_COLUMNS.includes(col) ? "right" : col === LINE_COLUMN ? "center" : "left" };
  });

  ws.views = [{ state: "frozen", ySplit: 4 }];
  ws.pageSetup.printTitlesRow = "1:4";

  // ---- one row per line ----
  for (const l of report.lines) {
    const row = ws.addRow([
      l.txtDate,
      l.txtDocNo,
      l.txtLine,
      l.txtAccountID,
      l.txtAccountName,
      l.txtDescription,
      l.txtDivID,
      l.txtCCID,
      l.txtDebit,
      l.txtCredit,
    ]);

    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = thin;
      // every cell starts at the top of the row; a long Description wraps to more lines
      cell.alignment = {
        horizontal: AMOUNT_COLUMNS.includes(col) ? "right" : col === LINE_COLUMN ? "center" : "left",
        vertical: "top",
        wrapText: col === 5 || col === 6, // Account Name and Description
      };
      if (AMOUNT_COLUMNS.includes(col)) cell.numFmt = AMOUNT_FORMAT;
    });
  }

  // ---- the Total row ----
  const total = ws.addRow(["Total :", "", "", "", "", "", "", "", report.txtTotalDebit, report.txtTotalCredit]);

  ws.mergeCells(total.number, 1, total.number, 8);

  total.eachCell({ includeEmpty: true }, (cell, col) => {
    cell.border = thin;
    cell.font = { bold: true };
    cell.alignment = { horizontal: col === 1 || AMOUNT_COLUMNS.includes(col) ? "right" : "left" };
    if (AMOUNT_COLUMNS.includes(col)) cell.numFmt = AMOUNT_FORMAT;
  });

  // the whole sheet in the report font (the table too, not only the title)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
