// RptVerifyDocAccuracyPdf.ts
// The Verify Document Accuracy as a PDF (returned as a Blob; saveFile.ts saves it). A4 portrait, drawn from the same columns as the
// preview (RptVerifyDocAccuracyRpt.ts). The company and the heading at the top of every page with "Page x of y" under the
// heading, the column labels repeat on every page, "Printed By : ..." at the bottom right (the stock look, common/reportPdf.ts).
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

import { TOP_LABELS, columnsOf, formatAmount, lineCells, type PrintReport } from "./RptVerifyDocAccuracyRpt";

export const buildVerifyDocAccuracyPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = 210;
  const margin = pdfMargin(12);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  const columns = columnsOf(report);
  const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
  const columnStyles = Object.fromEntries(
    columns.map((c, i) => [
      i,
      { cellWidth: (c.width / tableWidth) * usable, ...(c.amount ? { halign: "right" as const } : {}) },
    ])
  );

  const bold = { halign: "right" as const, fontStyle: "bold" as const };
  const body: CellDef[][] = [];

  for (const branch of report.branches) {
    // "Branch : X": a line of its own with no lines around it
    body.push([
      {
        content: `Branch : ${branch.txtBranchName}`,
        colSpan: columns.length,
        styles: { lineWidth: 0, minCellHeight: 8, valign: "bottom" },
      },
    ]);

    branch.lines.forEach((line, row) => {
      body.push(
        lineCells(columns, line).map((content, i): CellDef => ({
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
      { content: "Total :", colSpan: 3, styles: bold },
      ...columns.slice(3).map((c): CellDef => ({ content: formatAmount(branch.totals[c.amount!]), styles: bold })),
    ]);
  }

  const table = stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX);

  const drawTitle = () => drawStockReportTitle(doc, pageW, margin, report, "", look, false);

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    ...table,
    columnStyles,
    head: [
      TOP_LABELS[report.rdgAccuracy].map((t): CellDef => ({ content: t.label, colSpan: t.span, styles: { halign: "center" } })),
      columns.map((c): CellDef => ({ content: c.label, styles: { halign: c.amount ? "right" : "left" } })),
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
