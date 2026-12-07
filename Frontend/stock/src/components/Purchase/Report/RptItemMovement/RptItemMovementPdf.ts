// RptItemMovementPdf.ts
// The Item Movement report as a PDF (returned as a Blob; saveFile.ts saves it).
//   A4 portrait. Fast / Slow Moving: Item ID / Item Name / Item Group Name / Moved Qty. / Moved Value / Stock and a
//   Total row. Non Moving: Item ID / Item Name / Item Group / Stock (no total) - the old rptItemMovementrpt and
//   rptItemNonMovingrpt.
// Column labels repeat on every page; "Page x of y" on a line of its own under the heading; the company, the heading
// and the branch at the top of every page; "Printed By : ..." at the bottom right (the stock look, common/reportPdf.ts).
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

import {
  FIRST_NUMBER_COLUMN,
  columnWeights,
  formatQty,
  formatStock,
  formatValue,
  isNonMoving,
  type PrintReport,
} from "./RptItemMovementRpt";

export const buildItemMovementPdf = async (report: PrintReport): Promise<Blob> => {
  const nonMoving = isNonMoving(report);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = 210;
  const margin = pdfMargin(15);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  const right = { halign: "right" as const };
  const bold = { fontStyle: "bold" as const };

  const weights = columnWeights(report);

  const columnStyles: Record<number, { cellWidth: number; halign?: "right" }> = Object.fromEntries(
    weights.map((w, i) => [i, { cellWidth: w * usable, ...(i >= FIRST_NUMBER_COLUMN ? right : {}) }])
  );

  const labels = nonMoving
    ? ["Item ID", "Item Name", "Item Group", "Stock"]
    : ["Item ID", "Item Name", "Item Group Name", "Moved Qty.", "Moved Value", "Stock"];

  const head: CellDef[][] = [
    labels.map((content, i) => ({
      content,
      styles: { halign: i >= FIRST_NUMBER_COLUMN ? ("right" as const) : ("left" as const) },
    })),
  ];

  const body: CellDef[][] = report.lines.map((l) =>
    nonMoving
      ? [
          { content: l.lkpItemID },
          { content: l.txtItemName },
          { content: l.txtItemGroupName },
          { content: formatStock(l.txtStock), styles: right },
        ]
      : [
          { content: l.lkpItemID },
          { content: l.txtItemName },
          { content: l.txtItemGroupName },
          { content: formatQty(l.txtMovedQty), styles: right },
          { content: formatValue(l.txtMovedValue), styles: right },
          { content: formatStock(l.txtStock), styles: right },
        ]
  );

  // the Total row (Fast / Slow Moving only): the label over the three text columns
  if (!nonMoving) {
    const t = report.totals;

    body.push([
      { content: "Total :", colSpan: 3, styles: { ...bold, ...right } },
      { content: formatQty(t.txtMovedQty), styles: { ...bold, ...right } },
      { content: formatValue(t.txtMovedValue), styles: { ...bold, ...right } },
      { content: formatStock(t.txtStock), styles: { ...bold, ...right } },
    ]);
  }

  // company / heading / branch + report info - drawn on every page
  const drawTitle = () => drawStockReportTitle(doc, pageW, margin, report, report.txtBranch, look, false);

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: {
      top: tableTop,
      right: margin.right,
      bottom: margin.bottom,
      left: margin.left,
    },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    // the stock look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
    ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
    columnStyles,
    head,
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
