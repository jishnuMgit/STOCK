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
  dates: [string, string, string]; // the labels of the three amount columns: dd-MMM-yyyy, one year back, two years back
  lines: BSLine[];
};

// the group is green, the sub-group blue, the accounts dark slate (as the Trial Balance)
const GROUP_COLOR = "FF00A63E";
const SUB_COLOR = "FF155DFC";
const LINE_COLOR = "FF314158";

const NUM_FMT = "#,##0.00;(#,##0.00);0.00";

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

  ws.columns = [{ width: 52 }, { width: 18 }, { width: 18 }, { width: 18 }];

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

  // ---- column labels (row 4): the three dates ----
  const head = ws.getRow(4);
  ["Account Name", ...report.dates].forEach((label, i) => {
    const cell = head.getCell(i + 1);
    cell.value = label;
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: i === 0 ? "left" : "right", vertical: "bottom" };
  });

  // ---- detail ----
  for (const l of report.lines) {
    const isHeading = l.kind === "group" || l.kind === "sub";
    const row = ws.addRow([
      l.text,
      isHeading ? null : l.current,
      isHeading ? null : l.previous,
      isHeading ? null : l.yearBefore,
    ]);

    const argb = l.kind === "group" || l.kind === "groupTotal" ? GROUP_COLOR : l.kind === "line" ? LINE_COLOR : SUB_COLOR;
    const bold = l.kind !== "line";

    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = { color: { argb }, bold };
      c.border = thin;
      if (col === 1 && (l.kind === "subTotal" || l.kind === "groupTotal")) c.alignment = { horizontal: "right" };
      if (col >= 2) {
        c.numFmt = NUM_FMT;
        c.alignment = { horizontal: "right" };
      }
    });
  }

  // the whole sheet in the report font (a cell keeps its own size, bold and colour)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
