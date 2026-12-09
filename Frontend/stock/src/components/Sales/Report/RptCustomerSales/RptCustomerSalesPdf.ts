// RptCustomerSalesPdf.ts
// The Customer Sales report as a PDF (returned as a Blob; saveFile.ts saves it). The same layouts as the printed
// report (RptCustomerSalesRpt.ts): Detailed on A4 landscape, Summary1 / Summary2 on A4 portrait.
// "Page x of y" under the heading; the company, the heading and the report info at the top of every page.
import { jsPDF } from "jspdf";
import autoTable, { type CellDef } from "jspdf-autotable";

import {
  STOCK_DOCUMENT_PDF,
  addStockDocumentPageNumbers,
  drawStockReportTitle,
  pdfGroupStyles,
  pdfMargin,
  registerReportPdfFont,
  stockDocumentTable,
  stockReportTableTop,
} from "../../../common/reportPdf";
import { REPORT_STYLE } from "../../../common/reportStyle";

import {
  formatAmount,
  groupHeading,
  layoutOf,
  lineCells,
  totalCells,
  type PrintReport,
} from "./RptCustomerSalesRpt";

const right = { halign: "right" as const };
const bold = { fontStyle: "bold" as const };

// the sides of the first row under a block heading: the top, the right and the bottom - and the left on the first column
const sides = (firstColumn: boolean) => ({
  lineWidth: {
    top: STOCK_DOCUMENT_PDF.lineWidth,
    right: STOCK_DOCUMENT_PDF.lineWidth,
    bottom: STOCK_DOCUMENT_PDF.lineWidth,
    left: firstColumn ? STOCK_DOCUMENT_PDF.lineWidth : 0,
  },
});

export const buildCustomerSalesPdf = async (report: PrintReport): Promise<Blob> => {
  const landscape = report.rdgDetOrSum === "D";
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = landscape ? 297 : 210;
  const margin = pdfMargin(landscape ? 12 : 20);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  const { labels, weights, firstNumber, blocks } = layoutOf(report);
  const span = labels.length;

  const head: CellDef[][] = [
    labels.map((content, i) => ({
      content,
      styles: { halign: i >= firstNumber ? ("right" as const) : ("left" as const) },
    })),
  ];

  const body: CellDef[][] = [];

  const totalRow = (label: string, cells: string[]) =>
    body.push([
      { content: label, colSpan: firstNumber, styles: { ...bold, ...right } },
      ...cells.map((content) => ({ content, styles: { ...bold, ...right } })),
    ]);

  for (const g of report.groups) {
    if (blocks) {
      body.push([
        {
          content: groupHeading(report, g),
          colSpan: span,
          styles: {
            ...pdfGroupStyles(look),
            fontSize: look.size.pdfBody, // the customer line is 11 px too, as the rows and the totals
            lineWidth: 0,
            minCellHeight: 9,
            valign: "bottom" as const,
          },
        },
      ]);
    }

    g.lines.forEach((l, index) => {
      // the first line under the block heading has the line above it (the heading row has no lines)
      const top = (first: boolean) => (blocks && index === 0 ? sides(first) : {});
      body.push(
        lineCells(report, l).map((content, i) => ({
          content,
          styles: { ...(i >= firstNumber ? right : {}), ...top(i === 0) },
        }))
      );
    });

    if (blocks) totalRow("Total :", totalCells(report, g));
  }

  // Summary1 ends with the Report Total
  if (report.rdgDetOrSum === "S1") totalRow("Report Total :", [formatAmount(report.txtReportTotal)]);

  const columnStyles = Object.fromEntries(
    weights.map((w, i) => [i, { cellWidth: w * usable, ...(i >= firstNumber ? right : {}) }])
  );

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    // the stock look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
    ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
    columnStyles,
    head,
    body,
    // company / heading / branch + report info - drawn on every page
    didDrawPage: () => drawStockReportTitle(doc, pageW, margin, report, report.txtBranch, look, false),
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
