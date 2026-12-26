// services/Finance/Transaction/csBeginningBalanceExcel.ts
// The Customer/Supplier Beginning Balance report as an Excel file (the same columns as the
// printed report: Branch, Doc. No., Date, Debit, Credit, Description, and a Total row).
import ExcelJS from "exceljs";
import { REPORT_FONT_SIZE, applyReportFont, font, levelFont, setPrintedFooter, thin } from "../../../../utils/reportStyle.js";

import type { CSBeginningBalancePrint } from "./csBeginningBalanceService.js";

const HEAD_FILL = {
  type: "pattern" as const,
  pattern: "solid" as const,
  fgColor: { argb: "FFEFF3FA" },
};

const AMOUNT_FORMAT = "#,##0.00";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// DD-MMM-YYYY of a yyyy-mm-dd date
const showDate = (value: string | null): string => {
  const [year, month, day] = String(value ?? "").slice(0, 10).split("-");
  const monthName = MONTHS[Number(month) - 1];

  return monthName ? `${day}-${monthName}-${year}` : "";
};

export const buildCSBeginningBalanceWorkbook = async (
  { header, lines }: CSBeginningBalancePrint,
  reportInfo: string,
): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Beginning Balance", {
    views: [{ state: "frozen", ySplit: 4 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:4",
    },
  });

  ws.columns = [
    { width: 20 }, // Branch
    { width: 20 }, // Doc. No.
    { width: 14 }, // Date
    { width: 16 }, // Debit
    { width: 16 }, // Credit
    { width: 34 }, // Description
  ];

  // ---- company / heading (rows 1-2) ----
  ws.mergeCells("A1:F1");
  ws.getCell("A1").value = header.fconame;
  ws.getCell("A1").font = font(REPORT_FONT_SIZE.company, true);
  ws.getCell("A1").alignment = { horizontal: "center" };

  ws.mergeCells("A2:F2");
  ws.getCell("A2").value = "Customer/Supplier Beginning Balance";
  ws.getCell("A2").font = font(REPORT_FONT_SIZE.heading);
  ws.getCell("A2").alignment = { horizontal: "center" };

  // ---- the customer/supplier (row 3) ----
  ws.mergeCells("A3:F3");
  ws.getCell("A3").value = {
    richText: [{ text: `${header.fcsname}  :  ${header.fcsaccountid}        ${header.fcsaccountname}${header.fdivision ? `        Division  :  ${header.fdivision}` : ""}`, font: levelFont("body", false) }],
  };
  ws.getCell("A3").alignment = { horizontal: "left" };

  // the user and the time of the save ("Created By"), else of the print: bottom right of every printed page
  if (header.fsavedby) setPrintedFooter(ws, header.fsavedby, "classic", "Created By");
  else setPrintedFooter(ws, reportInfo);

  // ---- column labels (row 4) ----
  const head = ws.getRow(4);
  head.values = ["Branch", "Document No.", "Date", "Debit Amt.", "Credit Amt.", "Description"];
  head.eachCell((cell, col) => {
    cell.font = { bold: true };
    cell.fill = HEAD_FILL;
    cell.border = thin;
    cell.alignment = { horizontal: col === 4 || col === 5 ? "right" : "left" };
  });

  // ---- the lines ----
  let totalDebit = 0;
  let totalCredit = 0;

  for (const line of lines) {
    const debit = Number(line.fdebit);
    const credit = Number(line.fcredit);
    totalDebit += debit;
    totalCredit += credit;

    const row = ws.addRow([line.fbrname, line.fdoctypeno ?? "", showDate(line.fdate), debit, credit, line.fdescription ?? ""]);

    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = thin;
      cell.alignment = { horizontal: col === 4 || col === 5 ? "right" : "left", vertical: "top", wrapText: col === 6 };
      if (col === 4 || col === 5) cell.numFmt = AMOUNT_FORMAT;
    });
  }

  // ---- the shaded Total row ----
  // Balance : Credit minus Debit, no sign - Cr when positive, Dr when negative (as on the screen and the print)
  const balance = Math.round((totalCredit - totalDebit) * 100) / 100 || 0;
  const balanceNote = `Balance : ${Math.abs(balance).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${balance > 0 ? " Cr" : balance < 0 ? " Dr" : ""}`;
  const total = ws.addRow(["Total", "", "", totalDebit, totalCredit, balanceNote]);
  ws.mergeCells(total.number, 1, total.number, 3);
  total.eachCell({ includeEmpty: true }, (cell, col) => {
    cell.border = thin;
    cell.fill = HEAD_FILL;
    cell.font = { bold: true };
    cell.alignment = { horizontal: col === 6 ? "left" : "right" };
    if (col === 4 || col === 5) cell.numFmt = AMOUNT_FORMAT;
  });

  // the whole sheet in the report font (the table too, not only the title)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
