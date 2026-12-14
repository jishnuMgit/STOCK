// services/Purchase/Report/RptTBExcel.ts
// The Trial Balance as an Excel file (same columns, colours and totals as the
// printed report). Needs:  npm i exceljs
import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter, thin } from "../../../../utils/reportStyle.js";
import type { TBRow, TBTotals } from "./RptTBService.js";

export type TBReport = {
  coName: string;
  heading: string;
  branch: string;
  reportInfo: string;
  accountLevel: number;
  rows: TBRow[];
  totals: TBTotals;
};

// same colours as the account tree: level 1 green, 2 blue, 3 magenta,
// level 4 (the accounts) dark slate. Levels 1-3 (the groups) are bold.
const LEVEL_COLOR: Record<number, string> = {
  1: "FF00A63E",
  2: "FF155DFC",
  3: "FFC800DE",
};
const DETAIL_COLOR = "FF314158";

const NUM_FMT = "#,##0.00;(#,##0.00);0.00";

export const buildTrialBalanceWorkbook = async (
  report: TBReport,
): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Trial Balance", {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = [
    { width: 14 }, // Account ID
    { width: 50 }, // Account Name
    { width: 18 }, // Opening
    { width: 18 }, // Debit
    { width: 18 }, // Credit
    { width: 18 }, // Movement
    { width: 18 }, // Closing
  ];

  // ---- company / heading / branch (rows 1-3) ----
  ws.mergeCells("A1:G1");
  ws.getCell("A1").value = report.coName;
  ws.getCell("A1").font = levelFont("company", false);
  ws.getCell("A1").alignment = { horizontal: "center" };

  ws.mergeCells("A2:G2");
  ws.getCell("A2").value = report.heading;
  ws.getCell("A2").font = levelFont("heading", false);
  ws.getCell("A2").alignment = { horizontal: "center" };

  ws.mergeCells("A3:G3");
  ws.getCell("A3").value = report.branch;
  ws.getCell("A3").font = levelFont("group", false);

  // the user and the time: bottom right of every printed page
  setPrintedFooter(ws, report.reportInfo);

  // ---- two-line grouped column labels (rows 4-5) ----
  //   blank | blank | Opening | Transactions            | Closing
  //   Account ID | Account Name | Debit/(Credit) | Debit | Credit | Movement | Debit/(Credit)
  ws.mergeCells("D4:F4");
  ws.getRow(4).height = (ws.getRow(4).height ?? 15) * 1.03;

  // the same look on every cell of the header block (merged cells included)
  for (let r = 4; r <= 5; r++) {
    for (let c = 1; c <= 7; c++) {
      const cell = ws.getCell(r, c);
      cell.font = levelFont("columnHead", true);
      cell.border = thin;
      cell.alignment = { horizontal: "right", vertical: "middle" };
    }
  }

  const label = (
    addr: string,
    value: string,
    horizontal: "left" | "center" | "right",
    vertical: "top" | "middle" | "bottom" = "middle",
  ) => {
    const cell = ws.getCell(addr);
    cell.value = value;
    cell.alignment = { horizontal, vertical };
  };

  label("C4", "Opening", "center", "middle");
  label("D4", "Transactions", "center", "middle");
  label("G4", "Closing", "center", "middle");
  label("A5", "Account ID", "left");
  label("B5", "Account Name", "left");
  label("C5", "Debit/(Credit)", "right");
  label("D5", "Debit", "right");
  label("E5", "Credit", "right");
  label("F5", "Movement", "right");
  label("G5", "Debit/(Credit)", "right");

  // ---- detail ----
  for (const r of report.rows) {
    const row = ws.addRow([
      r.accountId,
      r.accountName, // leading spaces (A/C group indent) are kept
      r.opening,
      r.currentDr,
      r.currentCr,
      r.movement,
      r.closing,
    ]);
    const color = { argb: LEVEL_COLOR[r.level] ?? DETAIL_COLOR };
    const bold = r.level >= 1 && r.level <= 3;

    row.eachCell((c, col) => {
      c.font = { color, bold };
      c.border = thin;
      if (col >= 3) {
        c.numFmt = NUM_FMT;
        c.alignment = { horizontal: "right" };
      }
    });
  }

  // ---- totals (VB report footer) ----
  const t = report.totals;
  const total = ws.addRow([
    "",
    "Total :",
    t.opening,
    t.currentDr,
    t.currentCr,
    t.movement,
    t.closing,
  ]);
  total.eachCell((c, col) => {
    c.font = { bold: true };
    c.border = thin;
    if (col === 2) c.alignment = { horizontal: "right" };
    if (col >= 3) {
      c.numFmt = NUM_FMT;
      c.alignment = { horizontal: "right" };
    }
  });

  // the whole sheet in the report font (a cell keeps its own size, bold and colour)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};