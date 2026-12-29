// services/Finance/Report/FinalAccounts/RptPLExcel.ts
// The Profit & Loss as an Excel file (same rows, colours and amounts as the printed report).
// Needs:  npm i exceljs
import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter, thin } from "../../../../utils/reportStyle.js";
import type { PLLine } from "./RptPLService.js";

export type PLReport = {
  coName: string;
  heading: string;
  branch: string; // "Branch : X", "" for all branches
  costCenter: string; // "Cost Center : X", "" for all cost centers
  reportInfo: string;
  columns: string[]; // the labels of the amount columns
  lines: PLLine[];
};

// levels 1 and 2 are green, level 3 blue, the accounts dark slate (as the Trial Balance and the Balance Sheet)
const GROUP_COLOR = "FF00A63E";
const SUB_COLOR = "FF155DFC";
const LINE_COLOR = "FF314158";

const NUM_FMT = "#,##0.00;(#,##0.00);0.00";

const colorOf = (l: PLLine) => {
  if (l.kind === "group" || l.kind === "groupTotal") return GROUP_COLOR;
  if (l.kind === "net") return LINE_COLOR;
  if (l.level <= 2) return GROUP_COLOR;
  return l.level === 3 ? SUB_COLOR : LINE_COLOR;
};

export const buildProfitLossWorkbook = async (report: PLReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Profit & (Loss)", {
    views: [{ state: "frozen", ySplit: 5 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const colCount = 2 + report.columns.length;
  ws.columns = [{ width: 14 }, { width: 48 }, ...report.columns.map(() => ({ width: 18 }))];

  // ---- company / heading / branch / cost center (rows 1-4) ----
  const wide = (row: number, value: string, font: Partial<ExcelJS.Font>, center: boolean) => {
    ws.mergeCells(row, 1, row, colCount);
    const cell = ws.getCell(row, 1);
    cell.value = value;
    cell.font = font;
    if (center) cell.alignment = { horizontal: "center" };
  };
  wide(1, report.coName, levelFont("company", false), true);
  wide(2, report.heading, levelFont("heading", false), true);
  wide(3, report.branch, levelFont("group", false), false);
  wide(4, report.costCenter, levelFont("group", false), false);

  // the user and the time: bottom right of every printed page
  setPrintedFooter(ws, report.reportInfo);

  // ---- column labels (row 5) ----
  const head = ws.getRow(5);
  ["Account ID", "Account Name", ...report.columns].forEach((label, i) => {
    const cell = head.getCell(i + 1);
    cell.value = label;
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: i < 2 ? "left" : "right", vertical: "middle" };
  });

  // ---- detail ----
  for (const l of report.lines) {
    const isLine = l.kind === "line";
    const values: (string | number | null)[] = isLine
      ? [l.accountId, l.text, ...l.amounts]
      : [l.text, null, ...(l.kind === "group" ? report.columns.map(() => null) : l.amounts)];
    const row = ws.addRow(values);
    // a heading / total takes the two text columns
    if (!isLine) ws.mergeCells(row.number, 1, row.number, 2);

    const argb = colorOf(l);
    const bold = !isLine || l.level < Math.max(...report.lines.map((x) => x.level));

    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = { color: { argb }, bold };
      c.border = thin;
      if (col === 1 && (l.kind === "groupTotal" || l.kind === "net")) c.alignment = { horizontal: "right" };
      // the account name steps in with its level
      if (col === 2 && isLine) c.alignment = { indent: Math.max(l.level - 1, 0) };
      if (col >= 3) {
        c.numFmt = NUM_FMT;
        c.alignment = { horizontal: "right" };
      }
    });
  }

  // the whole sheet in the report font (a cell keeps its own size, bold and colour)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
