// services/Finance/Report/GeneralLedger/RptGLGroupExcel.ts
// The General Ledger - Group report as an Excel file (same columns and totals as the printed report).
// Needs:  npm i exceljs
import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter, thin } from "../../../../utils/reportStyle.js";

export type GLGroupReportRow = {
  accountId: string;
  accountName: string;
  opening: number;
  debit: number;
  credit: number;
  balance: number; // the running Dr (+) / Cr (-) balance down the list
};

export type GLGroupTotals = {
  opening: number;
  debit: number;
  credit: number;
  balance: number;
};

export type GLGroupReport = {
  coName: string;
  heading: string;
  branch: string;
  group: string; // "Account Group : <id>  <name>"
  reportInfo: string;
  period: boolean; // false: As On Date (no Opening column)
  rows: GLGroupReportRow[];
  totals: GLGroupTotals;
};

// VB {0:#,#.00 Dr;#,#.00 Cr;0.00 Dr}: the sign shown as Dr / Cr
// (Excel keeps the number: 1,234.50 "Dr" / 1,234.50 "Cr")
const DRCR_FMT = '#,##0.00" Dr";#,##0.00" Cr";0.00" Dr"';
const NUM_FMT = "#,##0.00";

export const buildGLGroupWorkbook = async (
  report: GLGroupReport,
): Promise<Buffer> => {
  const withOpening = report.period;
  const cols = withOpening ? 6 : 5;
  const lastCol = String.fromCharCode(64 + cols); // F or E

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("General Ledger - Group", {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = withOpening
    ? [{ width: 14 }, { width: 44 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 20 }]
    : [{ width: 14 }, { width: 50 }, { width: 18 }, { width: 18 }, { width: 20 }];

  // ---- company / heading / branch / group (rows 1-4) ----
  ws.mergeCells(`A1:${lastCol}1`);
  ws.getCell("A1").value = report.coName;
  ws.getCell("A1").font = levelFont("company", false);
  ws.getCell("A1").alignment = { horizontal: "center" };

  ws.mergeCells(`A2:${lastCol}2`);
  ws.getCell("A2").value = report.heading;
  ws.getCell("A2").font = levelFont("heading", false);
  ws.getCell("A2").alignment = { horizontal: "center" };

  ws.mergeCells(`A3:${lastCol}3`);
  ws.getCell("A3").value = report.branch;
  ws.getCell("A3").font = levelFont("group", false);

  ws.mergeCells(`A4:${lastCol}4`);
  ws.getCell("A4").value = report.group;
  ws.getCell("A4").font = levelFont("group", false);

  // the user and the time: bottom right of every printed page
  setPrintedFooter(ws, report.reportInfo);

  // ---- column labels (row 5) ----
  const labels = withOpening
    ? ["Account ID", "Account Name", "Opening", "Debit", "Credit", "Balance"]
    : ["Account ID", "Account Name", "Debit", "Credit", "Balance"];
  const head = ws.getRow(5);
  labels.forEach((label, i) => {
    const cell = head.getCell(i + 1);
    cell.value = label;
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: i < 2 ? "left" : "right", vertical: "bottom" };
  });

  // ---- detail ----
  const numbers = (r: { opening: number; debit: number; credit: number; balance: number }) =>
    withOpening ? [r.opening, r.debit, r.credit, r.balance] : [r.debit, r.credit, r.balance];

  const style = (row: ExcelJS.Row, bold: boolean) =>
    row.eachCell((c, col) => {
      c.border = thin;
      if (bold) c.font = { bold: true };
      if (col >= 3) {
        const drCr = col === 3 && withOpening ? true : col === cols; // Opening and Balance show Dr / Cr
        c.numFmt = drCr ? DRCR_FMT : NUM_FMT;
        c.alignment = { horizontal: "right" };
      }
    });

  for (const r of report.rows) {
    style(ws.addRow([r.accountId, r.accountName, ...numbers(r)]), false);
  }

  // ---- totals (VB group footer) ----
  const total = ws.addRow(["", "Total :", ...numbers(report.totals)]);
  style(total, true);
  total.getCell(2).alignment = { horizontal: "right" };

  // the whole sheet in the report font (a cell keeps its own size, bold and colour)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
