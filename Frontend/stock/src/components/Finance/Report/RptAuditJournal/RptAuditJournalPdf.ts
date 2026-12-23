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

export const buildAuditJournalPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = 297;
  const margin = pdfMargin(12);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  // the table is wider than the paper (COLUMN_MM in RptAuditJournalRpt.ts): its text and spaces are a little smaller, so it fits
  const tableLook = { ...look, size: { ...look.size, pdfBody: look.size.pdfBody * PRINT_SCALE } };
  const cellPaddingX = STOCK_DOCUMENT_PDF.cellPaddingX * PRINT_SCALE;

  const columnStyles = Object.fromEntries(
    COLUMNS.map((c, i) => [i, { cellWidth: c.weight * usable, ...(c.align ? { halign: c.align } : {}) }])
  );

  // every cell starts at the top of the row (a long Description wraps to more lines)
  const cell = (content: string): CellDef => ({ content, styles: { valign: "top" } });

  const body: CellDef[][] = report.lines.map((l): CellDef[] =>
    [
      l.txtDate,
      l.txtDocNo,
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
    ...stockDocumentTable(tableLook, cellPaddingX, cellPaddingX),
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
