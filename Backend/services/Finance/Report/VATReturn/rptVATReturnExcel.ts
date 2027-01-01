// services/Finance/Report/VATReturn/rptVATReturnExcel.ts
// The VAT Return (Sales or Purchase) report as an Excel file - the same layout as the printed report, A4 landscape:
// Sales:    Invoice Date / Type / Invoice No. / Customer ID / Customer Name / VAT No. / Inv. Amt. Excl. VAT / VAT Amt.
// Purchase: ... / Supplier ID / Supplier Name / VAT No. / Supplier Amt. Excl. VAT / P. VAT
// a heading and a "Total :" for each group, the grand total, and on the Summary the lines by VAT rate.
import ExcelJS from "exceljs";
import { addReportTitle, applyReportFont, levelFont, thin } from "../../../../utils/reportStyle.js";

import type {
  VATReturnAmounts,
  VATReturnBreakdown,
  VATReturnGroup,
  VATSubmissionRow,
} from "./rptVATReturnService.js";

export type VATReturnReport = {
  txtCoName: string;
  txtHeading: string;
  // "Branch : X" (one branch); "" for All Branch
  txtBranch: string;
  // "<user>  dd/mm/yyyy hh:mm"
  txtReportInfo: string;
  rdgSOrP: 0 | 1; // 0 Sales, 1 Purchase
  rdgDetOrSum: 0 | 1; // 0 Detail, 1 Summary
  groups: VATReturnGroup[];
  // Summary only
  breakdown: VATReturnBreakdown[];
  totals: VATReturnAmounts;
};

// 2 decimals, a minus for a negative (as the old report)
const AMOUNT_FORMAT = "#,##0.00;-#,##0.00;0.00";

const LABELS = [
  // Sales
  ["Invoice Date", "Type", "Invoice No.", "Customer ID", "Customer Name", "VAT No.", "Inv. Amt. Excl. VAT", "VAT Amt."],
  // Purchase
  ["Invoice Date", "Type", "Invoice No.", "Supplier ID", "Supplier Name", "VAT No.", "Supplier Amt. Excl. VAT", "P. VAT"],
];

const WIDTHS = [13, 8, 16, 14, 40, 19, 24, 14];

export const buildVATReturnWorkbook = async (report: VATReturnReport): Promise<Buffer> => {
  const labels = LABELS[report.rdgSOrP];
  const columns = labels.length;
  const textColumns = columns - 2; // everything before the two amounts

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("VAT Return", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = WIDTHS.map((width) => ({ width }));

  // ---- company / heading / branch + report info (rows 1-3): the same on every report ----
  addReportTitle(ws, report, report.txtBranch, columns, 3, undefined, false); // the branch name not bold

  // ---- column labels (row 4) ----
  const head = ws.getRow(4);
  head.values = labels;

  head.eachCell((cell, col) => {
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: col > textColumns ? "right" : "left" };
  });

  ws.views = [{ state: "frozen", ySplit: 4 }];
  ws.pageSetup.printTitlesRow = "1:4";

  // a total row: the label over the text columns, then the two amounts
  const addTotalRow = (label: string, amounts: VATReturnAmounts) => {
    const row = ws.addRow([label, ...Array(textColumns - 1).fill(""), amounts.txtAmtExVat, amounts.txtVatAmt]);

    ws.mergeCells(row.number, 1, row.number, textColumns);

    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = thin;
      cell.font = { bold: true };
      cell.alignment = { horizontal: "right" };
      if (col > textColumns) cell.numFmt = AMOUNT_FORMAT;
    });
  };

  // ---- one heading (not bold), its lines and its total for each group ----
  for (const group of report.groups) {
    const heading = ws.addRow([group.txtGroupName]);

    ws.mergeCells(heading.number, 1, heading.number, columns);
    heading.getCell(1).border = thin;

    for (const line of group.lines) {
      const row = ws.addRow([
        line.txtDate,
        line.txtDocType,
        line.txtDocNo,
        line.txtAccountID,
        line.txtAccountName,
        line.txtVatNo,
        line.txtAmtExVat,
        line.txtVatAmt,
      ]);

      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.border = thin;
        cell.alignment = { horizontal: col > textColumns ? "right" : "left" };
        if (col > textColumns) cell.numFmt = AMOUNT_FORMAT;
      });
    }

    addTotalRow("Total :", group);
  }

  // the Purchase Detail calls it "Total :" (as the old report), the others "Net Total :"
  addTotalRow(report.rdgSOrP === 1 && report.rdgDetOrSum === 0 ? "Total :" : "Net Total :", report.totals);

  // ---- Summary: the lines by VAT rate, at the left ----
  if (report.breakdown.length > 0) ws.addRow([]);

  for (const line of report.breakdown) {
    const row = ws.addRow([`${line.txtVatName} :`, "", "", line.txtAmtExVat]);

    ws.mergeCells(row.number, 1, row.number, 3);

    for (let col = 1; col <= 4; col += 1) row.getCell(col).border = thin;

    row.getCell(4).numFmt = AMOUNT_FORMAT;
    row.getCell(4).alignment = { horizontal: "right" };
  }

  // the whole sheet in the report font (the table too, not only the title)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};

/* ---- the Submission: Description / Amount Excl. VAT / VAT Amt., A4 portrait (the old rptVATSubmissionRpt) ---- */

export type VATSubmissionReport = {
  txtCoName: string;
  txtHeading: string;
  txtBranch: string;
  txtReportInfo: string;
  rows: VATSubmissionRow[];
};

export const buildVATSubmissionWorkbook = async (report: VATSubmissionReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("VAT Submission", {
    pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  ws.columns = [62, 20, 16].map((width) => ({ width }));

  addReportTitle(ws, report, report.txtBranch, 3, 2, undefined, false);

  const head = ws.getRow(4);
  head.values = ["Description", "Amount Excl. VAT", "VAT Amt."];

  head.eachCell((cell, col) => {
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: col > 1 ? "right" : "left" };
  });

  ws.views = [{ state: "frozen", ySplit: 4 }];
  ws.pageSetup.printTitlesRow = "1:4";

  // the whole sheet in the report font first, so the colours below are not written over
  const lines = report.rows.map((r) => ({
    type: r.txtRowType,
    row: ws.addRow([r.txtDescription, r.txtAmtExVat, r.txtVatAmt]),
  }));

  for (const { row } of lines) {
    for (let col = 1; col <= 3; col += 1) {
      const cell = row.getCell(col);
      cell.border = thin;
      cell.alignment = { horizontal: col > 1 ? "right" : "left" };
      if (col > 1) cell.numFmt = AMOUNT_FORMAT;
    }
  }

  applyReportFont(ws);

  // the old report's colours: totals blue on grey, differences red on grey
  for (const { type, row } of lines) {
    if (type !== "TOTAL" && type !== "DIFF") continue;

    for (let col = 1; col <= 3; col += 1) {
      const cell = row.getCell(col);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCDCDC" } };
      cell.font = { ...cell.font, color: { argb: type === "DIFF" ? "FFFF0000" : "FF0000FF" } };
    }
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
};
