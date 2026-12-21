// services/Finance/Report/rptFinDocListExcel.ts
// The Document List as an Excel file: one row per line of a document, the document's own details on every row (so the
// sheet can be filtered by Document No.), A4 landscape. A Total row closes the sheet.
import ExcelJS from "exceljs";
import { addReportTitle, applyReportFont, levelFont, thin } from "../../../../utils/reportStyle.js";

import type { FinDocListDocument } from "./rptFinDocListService.js";

export type FinDocListReport = {
  txtCoName: string;
  txtHeading: string;
  // "Branch : X"
  txtBranch: string;
  // "<user>  dd/mm/yyyy hh:mm"
  txtReportInfo: string;
  documents: FinDocListDocument[];
};

// 2 decimals, a negative in brackets (the same as the other reports)
const AMOUNT_FORMAT = "#,##0.00;(#,##0.00);0.00";

const LABELS = [
  "Document No.",
  "Date",
  "Cash/Bank Account",
  "Received From / Paid To",
  "Reference",
  "Account ID",
  "Account Name",
  "Div. ID",
  "CC. ID",
  "Description",
  "Debit",
  "Credit",
  "Taxable Amt.",
  "VAT Per",
  "VAT Amt.",
  "Note",
];

// the columns that hold amounts (right aligned, 2 decimals)
const AMOUNT_COLUMNS = [11, 12, 13, 14, 15];

export const buildFinDocListWorkbook = async (report: FinDocListReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Document List", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = [16, 12, 24, 24, 14, 12, 28, 8, 9, 30, 14, 14, 14, 9, 12, 28].map((width) => ({ width }));

  // ---- company / heading / branch (rows 1-3) ----
  addReportTitle(ws, report, report.txtBranch, LABELS.length, 4, undefined, false);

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

  let totalDebit = 0;
  let totalCredit = 0;

  // ---- one row per line ----
  for (const d of report.documents) {
    for (const l of d.lines) {
      totalDebit += l.txtDebit;
      totalCredit += l.txtCredit;

      const row = ws.addRow([
        d.txtDocNo,
        d.txtDate,
        d.txtCashBankName,
        d.txtPartyName,
        d.txtReference,
        l.txtAccountID,
        l.txtAccountName,
        l.txtDivID,
        l.txtCCID,
        l.txtDescription,
        l.txtDebit,
        l.txtCredit,
        l.txtTaxableAmount,
        l.txtVatPer,
        l.txtVatAmount,
        d.txtNote,
      ]);

      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.border = thin;
        cell.alignment = { horizontal: AMOUNT_COLUMNS.includes(col) ? "right" : "left" };
        if (AMOUNT_COLUMNS.includes(col)) cell.numFmt = AMOUNT_FORMAT;
      });
    }
  }

  // ---- the Total row ----
  const total = ws.addRow(["Total :", "", "", "", "", "", "", "", "", "", totalDebit, totalCredit, "", "", "", ""]);

  ws.mergeCells(total.number, 1, total.number, 10);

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
