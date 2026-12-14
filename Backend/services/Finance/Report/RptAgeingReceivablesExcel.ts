import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter, thin } from "../../../utils/reportStyle.js";
import type { AgeingRow } from "./RptAgeingReceivablesService.js";

export type AgeingSection = { title: string; rows: AgeingRow[]; totals: number[] };

export type AgeingReport = {
  coName: string;
  heading: string;
  branch: string; // "" when the report is split into sections
  reportInfo: string;
  head: string[]; // 11 column labels, one row ("\n" = line break inside the cell)
  sections: AgeingSection[];
  totals: number[]; // grand total
};

const AMOUNT = "#,##0;(#,##0);0";

export const buildAgeingWorkbook = async (report: AgeingReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Ageing of Receivables", {
    views: [{ state: "frozen", ySplit: 4 }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:4",
    },
  });

  ws.columns = [{ width: 16 }, { width: 40 }, ...Array.from({ length: 9 }, () => ({ width: 15 }))];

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

  // ---- column labels (row 4, two lines in one cell) ----
  const headRow = ws.getRow(4);
  headRow.values = report.head;
  headRow.height = 32;
  headRow.eachCell({ includeEmpty: true }, (c, col) => {
    c.font = levelFont("columnHead", true);
    c.border = thin;
    c.alignment = { horizontal: col >= 3 ? "right" : "left", vertical: "bottom", wrapText: true };
  });

  const addTotal = (label: string, totals: number[]) => {
    const total = ws.addRow(["", label, ...totals]);
    total.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = { bold: true };
      c.border = thin;
      if (col >= 2) c.alignment = { horizontal: "right" };
      if (col >= 3) c.numFmt = AMOUNT;
    });
  };

  const multi = report.sections.length > 1;

  for (const s of report.sections) {
    if (multi) {
      const g = ws.addRow([s.title]);
      ws.mergeCells(`A${g.number}:K${g.number}`);
      g.getCell(1).font = levelFont("group", false);
    }
    for (const r of s.rows) {
      const row = ws.addRow([r.accountId, r.accountName, ...r.amounts]);
      row.eachCell({ includeEmpty: true }, (c, col) => {
        c.border = thin;
        if (col >= 3) {
          c.numFmt = AMOUNT;
          c.alignment = { horizontal: "right" };
        }
      });
    }
    addTotal("Total :", s.totals);
  }

  if (multi) addTotal("Grand Total :", report.totals);

  applyReportFont(ws);
  return Buffer.from(await wb.xlsx.writeBuffer());
};