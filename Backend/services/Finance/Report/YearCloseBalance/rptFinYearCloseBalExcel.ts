// services/Finance/Report/YearCloseBalance/rptFinYearCloseBalExcel.ts
// The Beginning / Year Close Balance report as an Excel file - the same layout as the printed report (the old
// rptYearCloseBalRpt), A4 portrait: Account ID / Account Name / C.C. ID / Debit / Credit, and a Total row.
import ExcelJS from "exceljs";
import { addReportTitle, applyReportFont, levelFont, thin } from "../../../../utils/reportStyle.js";

import type { YearCloseBalLine } from "./rptFinYearCloseBalService.js";

export type YearCloseBalReport = {
  txtCoName: string;
  // "Beginning Balance" or "Year Close Balance for the Year 2026"
  txtHeading: string;
  // "Branch : X" (one branch); "" for All Branch
  txtBranch: string;
  // dd-Mmm-yyyy ("" when there is no document)
  dtpDate: string;
  // "<user>  dd/mm/yyyy hh:mm"
  txtReportInfo: string;
  lines: YearCloseBalLine[];
  totals: { txtDebit: number; txtCredit: number };
};

// the old report: #,#.00 with the negative in brackets
const AMOUNT_FORMAT = "#,##0.00;(#,##0.00);0.00";

// account level colours as the print (and the Trial Balance): 1 green, 2 blue, 3 magenta, the accounts dark slate; levels 1-3 bold
const LEVEL_COLOR: Record<number, string> = { 1: "FF00A63E", 2: "FF155DFC", 3: "FFC800DE" };
const DETAIL_COLOR = "FF314158";

export const buildYearCloseBalWorkbook = async (report: YearCloseBalReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Year Close Balance", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = [{ width: 14 }, { width: 46 }, { width: 12 }, { width: 16 }, { width: 16 }];

  // ---- company / heading / branch (rows 1-3) + report info (the page footer): the same on every report ----
  addReportTitle(ws, report, report.txtBranch, 5, 2, undefined, false); // the branch name not bold

  // ---- the date at the right end (row 4) ----
  ws.mergeCells("A4:E4");
  ws.getCell("A4").value = report.dtpDate ? `Date : ${report.dtpDate}` : "";
  ws.getCell("A4").alignment = { horizontal: "right" };

  // ---- column labels (row 5) ----
  const head = ws.getRow(5);
  head.values = ["Account ID", "Account Name", "C.C. ID", "Debit", "Credit"];

  head.eachCell((cell, col) => {
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: col >= 4 ? "right" : "left" };
  });

  ws.views = [{ state: "frozen", ySplit: 5 }];
  ws.pageSetup.printTitlesRow = "1:5";

  // ---- one row per account (the name keeps its indent) ----
  for (const line of report.lines) {
    const row = ws.addRow([line.lkpAccountID, line.txtAccountName, line.lkpCCID, line.txtDebit, line.txtCredit]);
    const color = LEVEL_COLOR[line.txtAccountLevel] ?? DETAIL_COLOR;
    const bold = line.txtAccountLevel >= 1 && line.txtAccountLevel <= 3;

    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = thin;
      cell.alignment = { horizontal: col >= 4 ? "right" : "left" };
      cell.font = { color: { argb: color }, bold };
      if (col >= 4) cell.numFmt = AMOUNT_FORMAT;
    });

  }

  // ---- the Total row ----
  const total = ws.addRow(["Total :", "", "", report.totals.txtDebit, report.totals.txtCredit]);

  ws.mergeCells(total.number, 1, total.number, 3);

  total.eachCell({ includeEmpty: true }, (cell, col) => {
    cell.border = thin;
    cell.font = { bold: true };
    cell.alignment = { horizontal: "right" };
    if (col >= 4) cell.numFmt = AMOUNT_FORMAT;
  });

  // the whole sheet in the report font (the table too, not only the title)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
