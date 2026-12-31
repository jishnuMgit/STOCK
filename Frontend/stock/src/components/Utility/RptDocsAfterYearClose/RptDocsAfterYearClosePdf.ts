// RptDocsAfterYearClosePdf.ts
// Documents After Year Close as a PDF (returned as a Blob; saveFile.ts saves it). A4 portrait, drawn from the same columns as
// the preview (RptDocsAfterYearCloseRpt.ts). The company and the heading at the top of every page with "Page x of y" under the
// heading, the column labels repeat on every page, "Printed By : ..." at the bottom right (the stock look, common/reportPdf.ts).
// Every branch starts on a new page.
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
} from "../../common/reportPdf";
import { REPORT_STYLE } from "../../common/reportStyle";

import { COLUMNS, formatAmount, lineCells, type PrintReport } from "./RptDocsAfterYearCloseRpt";

// the print / PDF only (the Print Preview keeps its widths): mm added to a column on the paper. Date and Document No. get a little
// from User ID and User Date. The mm add up to 0, so the table still fits the paper.
const PRINT_EXTRA_MM: Record<string, number> = { "Document No.": 3, Date: 2.5, "User ID": -4, "User Date": -1.5 };

export const buildDocsAfterYearClosePdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = 210;
  const margin = pdfMargin(20);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  const tableWidth = COLUMNS.reduce((sum, c) => sum + c.width, 0);
  // less space (mm) inside the date cells, so the two date columns can be narrow
  const datePaddingX = 0.6;
  const { cellPadding: padding } = REPORT_STYLE.pdf;
  const dateStyles = {
    cellPadding: { top: padding, bottom: padding, left: datePaddingX, right: datePaddingX },
  };
  const columnStyles = Object.fromEntries(
    COLUMNS.map((c, i) => [
      i,
      { cellWidth: (c.width / tableWidth) * usable + (PRINT_EXTRA_MM[c.label] ?? 0), ...(c.amount ? { halign: "right" as const } : {}), ...(c.date ? dateStyles : {}) },
    ])
  );

  const bold = { halign: "right" as const, fontStyle: "bold" as const };
  // one table for each branch
  const bodies = report.branches.map((branch) => {
    const body: CellDef[][] = [];

    // "Branch : X": a line of its own with no lines around it
    body.push([
      {
        content: `Branch : ${branch.txtBranchName}`,
        colSpan: COLUMNS.length,
        styles: { lineWidth: 0, minCellHeight: 8, valign: "bottom" },
      },
    ]);

    branch.lines.forEach((line, row) => {
      body.push(
        lineCells(line).map((content, i): CellDef => ({
          content,
          // the first line of a branch has the top line the heading row above it does not give
          ...(row === 0
            ? {
                styles: {
                  lineWidth: {
                    top: STOCK_DOCUMENT_PDF.lineWidth,
                    right: STOCK_DOCUMENT_PDF.lineWidth,
                    bottom: STOCK_DOCUMENT_PDF.lineWidth,
                    left: i === 0 ? STOCK_DOCUMENT_PDF.lineWidth : 0,
                  },
                },
              }
            : {}),
        }))
      );
    });

    body.push([
      { content: "Total :", colSpan: 2, styles: bold },
      { content: formatAmount(branch.txtTotalDebit), styles: bold },
      { content: formatAmount(branch.txtTotalCredit), styles: bold },
      { content: "", colSpan: 2 },
    ]);

    return body;
  });

  const table = stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX);

  const drawTitle = () => drawStockReportTitle(doc, pageW, margin, report, "", look, false);

  bodies.forEach((body, index) => {
    if (index > 0) doc.addPage();

    autoTable(doc, {
      theme: "plain",
      startY: tableTop,
      margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
      tableWidth: usable,
      rowPageBreak: "avoid",
      showHead: "everyPage",
      ...table,
      columnStyles,
      head: [COLUMNS.map((c): CellDef => ({ content: c.label, styles: { halign: c.amount ? "right" : "left", ...(c.date ? dateStyles : {}) } }))],
      body,
      didDrawPage: drawTitle,
    });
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
