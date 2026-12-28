// services/Tools/RptDocsAfterYearCloseExcel.ts
// Documents After Year Close as an Excel file: the same columns as the printed report, A4 portrait, for every branch a
// "Branch : X" row, its documents and a Total row.
import ExcelJS from "exceljs";
import { addReportSheet, addReportTitle, applyReportFont, levelFont, thin } from "../../utils/reportStyle.js";

import type { DocsAfterYearCloseBranch } from "./RptDocsAfterYearCloseService.js";

export type DocsAfterYearCloseReport = {
  txtCoName: string;
  txtHeading: string;
  // "<user>  dd/mm/yyyy hh:mm"
  txtReportInfo: string;
  branches: DocsAfterYearCloseBranch[];
};

// 2 decimals, a negative in brackets (the same as the other reports)
const AMOUNT_FORMAT = "#,##0.00;(#,##0.00);0.00";

const LABELS = ["Type", "Document No.", "Date", "Debit", "Credit", "User ID", "User Date"];

// the columns that hold amounts (right aligned, 2 decimals)
const AMOUNT_COLUMNS = [4, 5];

export const buildDocsAfterYearCloseWorkbook = async (report: DocsAfterYearCloseReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = addReportSheet(wb, "Documents After Year Close", "portrait");

  ws.columns = [8, 19, 9, 15, 15, 25, 10].map((width) => ({ width }));

  // ---- company / heading (rows 1-3) ----
  addReportTitle(ws, report, "", LABELS.length);

  // ---- column labels (row 4) ----
  const head = ws.getRow(4);
  head.values = LABELS;

  head.eachCell((cell, col) => {
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: AMOUNT_COLUMNS.includes(col) ? "right" : "left" };
  });

  ws.views = [{ state: "frozen", ySplit: 4 }];
  ws.pageSetup.printTitlesRow = "1:4";

  for (const branch of report.branches) {
    const group = ws.addRow([`Branch : ${branch.txtBranchName}`]);
    ws.mergeCells(group.number, 1, group.number, LABELS.length);

    // ---- one row per document ----
    for (const l of branch.lines) {
      const row = ws.addRow([l.txtDocType, l.txtDocNo, l.txtDate, l.txtDebit, l.txtCredit, l.txtUserID, l.txtUserDate]);

      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.border = thin;
        cell.alignment = { horizontal: AMOUNT_COLUMNS.includes(col) ? "right" : "left", vertical: "top" };
        if (AMOUNT_COLUMNS.includes(col)) cell.numFmt = AMOUNT_FORMAT;
      });
    }

    // ---- the Total row of the branch ----
    const total = ws.addRow(["Total :", "", "", branch.txtTotalDebit, branch.txtTotalCredit, "", ""]);

    ws.mergeCells(total.number, 1, total.number, 3);

    total.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = thin;
      cell.font = { bold: true };
      cell.alignment = { horizontal: col === 1 || AMOUNT_COLUMNS.includes(col) ? "right" : "left" };
      if (AMOUNT_COLUMNS.includes(col)) cell.numFmt = AMOUNT_FORMAT;
    });
  }

  // the whole sheet in the report font (the table too, not only the title)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
