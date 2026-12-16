// services/Finance/Report/FinalAccounts/RptBSExcel.ts
// The Balance Sheet as an Excel file (same rows, colours and amounts as the printed report).
// Needs:  npm i exceljs
import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter, thin } from "../../../../utils/reportStyle.js";
import type { BSLine } from "./RptBSService.js";

export type BSReport = {
  coName: string;
  heading: string;
  branch: string;
  reportInfo: string;
  dates: [string, string]; // This Year and Previous Year labels
  lines: BSLine[];
};

const levelColor = (level: number) =>
  level === 1 ? "FF00A63E" : level === 2 ? "FF155DFC" : level === 3 ? "FFC800DE" : "FF314158";
const NUM_FMT = "#,##0.00;(#,##0.00);0.00";
const TOTAL_FILL = "FFEAF1FA";

export const buildBalanceSheetWorkbook = async (report: BSReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Balance Sheet", {
    views: [{ state: "frozen", ySplit: 4 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = [{ width: 16 }, { width: 48 }, { width: 18 }, { width: 18 }];

  // ---- company / heading / branch (rows 1-3) ----
  ws.mergeCells("A1:D1");
  ws.getCell("A1").value = report.coName;
  ws.getCell("A1").font = levelFont("company", false);
  ws.getCell("A1").alignment = { horizontal: "center" };

  ws.mergeCells("A2:D2");
  ws.getCell("A2").value = report.heading;
  ws.getCell("A2").font = levelFont("heading", false);
  ws.getCell("A2").alignment = { horizontal: "center" };

  ws.mergeCells("A3:D3");
  ws.getCell("A3").value = report.branch;
  ws.getCell("A3").font = levelFont("group", false);

  // the user and the time: bottom right of every printed page
  setPrintedFooter(ws, report.reportInfo);

  // ---- column labels (row 4): the two dates ----
  const head = ws.getRow(4);
  ["Account ID", "Account Name", ...report.dates].forEach((label, i) => {
    const cell = head.getCell(i + 1);
    cell.value = label;
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: i < 2 ? "left" : "right", vertical: "middle" };
  });

  // ---- detail ----
  for (const l of report.lines) {
    const isHeading = l.kind === "group" || l.kind === "sub";
    const row = ws.addRow([
      l.accountId,
      l.text,
      isHeading ? null : l.current,
      isHeading ? null : l.previous,
    ]);

    const bold = l.kind !== "line";

    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = { color: { argb: levelColor(l.accountLevel) }, bold };
      c.border = thin;
      if (l.kind === "subTotal" || l.kind === "groupTotal") {
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_FILL } };
      }
      if (col === 1) c.alignment = { horizontal: "left" };
      if (col === 2) {
        c.alignment = {
          horizontal: l.kind === "subTotal" || l.kind === "groupTotal" ? "right" : "left",
          indent: l.indent,
        };
      }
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
