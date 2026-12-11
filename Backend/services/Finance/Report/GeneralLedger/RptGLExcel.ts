// services/Finance/Report/RptGLExcel.ts
// The General Ledger as an Excel file (same columns, account groups and totals
// as the printed report). Needs:  npm i exceljs
import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter, thin } from "../../../../utils/reportStyle.js";
import type { GLAccount } from "./RptGLService.js";

export type GLReport = {
  coName: string;
  heading: string;
  branch: string;
  reportInfo: string;
  accounts: GLAccount[];
};

const AMOUNT = "#,##0.00";
const LAST_COL = "H";

// the Document No.: the document type and number together ("BR JD-26000003"; the opening balance has only "OP")
const documentNo = (docType: string, docNo: string) =>
  [docType, docNo].filter((t) => t && t.trim() !== "").join(" ");

export const buildGLWorkbook = async (report: GLReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("General Ledger", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = [
    { width: 12 }, // Date
    { width: 8 }, // Br. ID
    { width: 20 }, // Document No. (type and number)
    { width: 56 }, // Description
    { width: 10 }, // C.C ID
    { width: 16 }, // Debit
    { width: 16 }, // Credit
    { width: 20 }, // Balance
  ];

  // ---- company / heading / branch: at the top of every account (each account is a page of its own, as in the PDF) ----
  const addTitle = () => {
    const title = (text: string, font: ReturnType<typeof levelFont>, center: boolean) => {
      const row = ws.addRow([text]);
      ws.mergeCells(`A${row.number}:${LAST_COL}${row.number}`);
      row.getCell(1).font = font;
      if (center) row.getCell(1).alignment = { horizontal: "center" };
      return row;
    };
    title(report.coName, levelFont("company", false), true);
    title(report.heading, levelFont("heading", false), true);
    title(report.branch, levelFont("group", false), false); // the branch name not bold
  };

  // the user and the time: bottom right of every printed page
  setPrintedFooter(ws, report.reportInfo);

  const labels = [
    "Date", "Br. ID", "Document No.", "Description",
    "C.C ID", "Debit", "Credit", "Balance",
  ];

  report.accounts.forEach((acc, index) => {
    // each account starts on a new printed page, with the company / heading / branch again
    if (index > 0) ws.lastRow?.addPageBreak();
    addTitle();
    ws.addRow([]).height = 6; // a small blank row before the account line (a smaller gap under the branch line)

    // ---- account (VB group header) ----
    const accRow = ws.addRow([`Account :  ${acc.accountId}        ${acc.accountName}`]);
    ws.mergeCells(`A${accRow.number}:${LAST_COL}${accRow.number}`);
    accRow.getCell(1).font = levelFont("group", false); // plain, one string

    // ---- column labels ----
    const head = ws.addRow(labels);
    head.eachCell((c, col) => {
      c.font = levelFont("columnHead", true);
      c.border = thin;
      c.alignment = { horizontal: col >= 6 ? "right" : "left" };
    });

    // ---- detail ----
    for (const r of acc.rows) {
      const row = ws.addRow([
        r.date, r.brId, documentNo(r.docType, r.docNo), r.description,
        r.ccId, r.debit, r.credit, r.balance,
      ]);
      row.eachCell({ includeEmpty: true }, (c, col) => {
        c.border = thin;
        if (col === 6 || col === 7) {
          c.numFmt = AMOUNT;
          c.alignment = { horizontal: "right" };
        }
        if (col === 8) c.alignment = { horizontal: "right" };
      });
    }

    // ---- account total (VB group footer) ----
    const total = ws.addRow([
      "", "", "", "", "Total :", acc.totalDebit, acc.totalCredit, acc.balance,
    ]);
    total.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = { bold: true };
      c.border = thin;
      if (col === 5) c.alignment = { horizontal: "right" };
      if (col === 6 || col === 7) {
        c.numFmt = AMOUNT;
        c.alignment = { horizontal: "right" };
      }
      if (col === 8) c.alignment = { horizontal: "right" };
    });
  });

  // the whole sheet in the report font (a cell keeps its own size and bold)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};