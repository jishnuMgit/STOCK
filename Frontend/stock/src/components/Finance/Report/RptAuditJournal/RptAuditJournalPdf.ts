// RptAuditJournalPdf.ts
// The Audit Journal as a PDF (returned as a Blob; saveFile.ts saves it). A4 landscape, drawn from the same columns as the
// preview (COLUMNS in RptAuditJournalRpt.ts). The company, the heading and the Branch line at the top of every page with
// "Page x of y" under the heading, the column labels repeat on every page, "Printed By : ..." at the bottom right (the stock
// look, common/reportPdf.ts).
import { jsPDF } from "jspdf";
import autoTable, { type CellDef } from "jspdf-autotable";

import {
  STOCK_DOCUMENT_PDF,
  addStockDocumentPageNumbers,
  drawStockReportTitle,
  pdfMargin,
  registerReportPdfFont,
  stockDocumentTable,
  stockReportTableTop,
} from "../../../common/reportPdf";
import { REPORT_STYLE } from "../../../common/reportStyle";

import { COLUMNS, PRINT_SCALE, formatAmount, type PrintReport } from "./RptAuditJournalRpt";

// the print / PDF only (the Print Preview keeps its widths): mm added to a column on the paper. Date and Document No. are wider,
// the room is taken a little from Debit, Credit, Div. ID, CC. ID and Description. The mm add up to 0, so the table still fits the paper.
const PRINT_EXTRA_MM: Record<string, number> = { Date: 3, "Document No.": 4, Debit: -2, Credit: -2, "Div. ID": -1, "CC. ID": -1, Description: -1 };

export const buildAuditJournalPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = 297;
  const margin = pdfMargin(20);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  // the table is wider than the paper (COLUMN_MM in RptAuditJournalRpt.ts): its text and spaces are a little smaller, so it fits
  const tableLook = { ...look, size: { ...look.size, pdfBody: look.size.pdfBody * PRINT_SCALE } };
  const cellPaddingX = STOCK_DOCUMENT_PDF.cellPaddingX * PRINT_SCALE;

  const columnStyles = Object.fromEntries(
    COLUMNS.map((c, i) => [i, { cellWidth: c.weight * usable + (PRINT_EXTRA_MM[c.label] ?? 0), ...(c.align ? { halign: c.align } : {}) }])
  );

  // every cell starts at the top of the row (a long Description wraps to more lines)
  const cell = (content: string): CellDef => ({ content, styles: { valign: "top" } });

  const body: CellDef[][] = report.lines.map((l): CellDef[] =>
    [
      l.txtDate,
      l.txtDocNo,
      l.txtLine,
      l.txtAccountID,
      l.txtAccountName,
      l.txtDescription,
      l.txtDivID,
      l.txtCCID,
      formatAmount(l.txtDebit),
      formatAmount(l.txtCredit),
    ].map(cell)
  );

  // the Total row at the end
  const totalStyles = { halign: "right" as const, fontStyle: "bold" as const };
  body.push([
    { content: "Total :", colSpan: COLUMNS.length - 2, styles: totalStyles },
    { content: formatAmount(report.txtTotalDebit), styles: totalStyles },
    { content: formatAmount(report.txtTotalCredit), styles: totalStyles },
  ]);

  // the stock look, plus space above and below the text of the rows: a one-line row has it in the middle of the row
  // (as on the General Ledger), though its cells start at the top
  const table = stockDocumentTable(tableLook, cellPaddingX, cellPaddingX);
  const lineHeight = (tableLook.size.pdfBody * doc.getLineHeightFactor() * 25.4) / 72;
  const padY = Math.max(REPORT_STYLE.pdf.cellPadding, (REPORT_STYLE.pdf.minCellHeight - lineHeight) / 2);

  // company / heading / Branch line - drawn on every page
  const drawTitle = () => drawStockReportTitle(doc, pageW, margin, report, report.txtBranch, look, false);

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    // the stock look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
    ...table,
    didParseCell: (hook) => {
      table.didParseCell(hook);
      if (hook.section === "body") {
        hook.cell.styles.cellPadding = { top: padY, bottom: padY, left: cellPaddingX, right: cellPaddingX };
      }
    },
    columnStyles,
    head: [
      COLUMNS.map((c): CellDef => ({ content: c.label, styles: { halign: c.align ?? "left" } })),
    ],
    body,
    didDrawPage: drawTitle,
  });

  // "Page x of y" on a line of its own under the heading, and "Printed By : ..." at the bottom right of every page
  addStockDocumentPageNumbers(doc, look, {
    right: pageW - margin.right,
    pageRight: pageW - margin.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: margin.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: margin.bottom - 6,
    footer: `Printed By : ${report.txtReportInfo}`,
  });

  return doc.output("blob");
};
