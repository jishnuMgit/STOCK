// services/Finance/Report/RptAgeingReceivablesExcel.ts
// The Ageing of Receivables as an Excel file (same columns and total as the printed report).  Needs:  npm i exceljs
import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter, thin } from "../../../utils/reportStyle.js";
import type { AgeingRow } from "./RptAgeingReceivablesService.js";

export type AgeingReport = {
  coName: string;
  heading: string;
  branch: string;
  reportInfo: string;
  headTop: string[]; // 11 column labels, first line
  headBottom: string[]; // 11 column labels, second line
  rows: AgeingRow[];
  totals: number[];
};

const AMOUNT = "#,##0;(#,##0);0"; // VB {0:#,#;(#,#);0}

export const buildAgeingWorkbook = async (report: AgeingReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Ageing of Receivables", {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:5",
    },
  });

  ws.columns = [{ width: 16 }, { width: 40 }, ...Array.from({ length: 9 }, () => ({ width: 15 }))];

  // ---- company / heading / branch (rows 1-3) ----
  const title = (row: number, value: string, level: "company" | "heading" | "group", center: boolean) => {
    ws.mergeCells(`A${row}:K${row}`);
    const cell = ws.getCell(`A${row}`);
    cell.value = value;
    cell.font = levelFont(level, false);
    if (center) cell.alignment = { horizontal: "center" };
  };
  title(1, report.coName, "company", true);
  title(2, report.heading, "heading", true);
  title(3, report.branch, "group", false);

  setPrintedFooter(ws, report.reportInfo);

  // ---- column labels (rows 4-5) ----
  [report.headTop, report.headBottom].forEach((labels, index) => {
    const row = ws.getRow(4 + index);
    row.values = labels;
    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = levelFont("columnHead", true);
      c.border = thin;
      c.alignment = { horizontal: col >= 3 ? "right" : "left" };
    });
  });

  // ---- detail ----
  for (const r of report.rows) {
    const row = ws.addRow([r.accountId, r.accountName, ...r.amounts]);
    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.border = thin;
      if (col >= 3) {
        c.numFmt = AMOUNT;
        c.alignment = { horizontal: "right" };
      }
    });
  }

  // ---- total ----
  const total = ws.addRow(["", "Total :", ...report.totals]);
  total.eachCell({ includeEmpty: true }, (c, col) => {
    c.font = { bold: true };
    c.border = thin;
    if (col >= 2) c.alignment = { horizontal: "right" };
    if (col >= 3) c.numFmt = AMOUNT;
  });

  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
