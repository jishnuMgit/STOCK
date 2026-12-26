// RptFinDocListPdf.ts
// The Document List as a PDF (returned as a Blob; saveFile.ts saves it). A4 portrait, drawn from the same layout as the
// preview (buildLayout in RptFinDocListRpt.ts): every document is a block that is not split over two pages.
// The company, the heading and "Page x of y" at the top of every page; "Printed By : ..." at the bottom right (the stock
// look, common/reportPdf.ts).
import { jsPDF } from "jspdf";
import type { CellDef } from "jspdf-autotable";

import {
  STOCK_DOCUMENT_PDF,
  addStockDocumentPageNumbers,
  autoTableKeepBlocks,
  drawStockReportTitle,
  pdfMargin,
  registerReportPdfFont,
  stockDocumentTable,
  stockReportTableTop,
} from "../../../common/reportPdf";
import { REPORT_STYLE } from "../../../common/reportStyle";

import { buildLayout, type Cell, type PrintReport, type Row } from "./RptFinDocListRpt";

export const buildFinDocListPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = 210;
  const margin = pdfMargin(10);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  const layout = buildLayout(report);
  const { lineWidth } = STOCK_DOCUMENT_PDF;

  const columnStyles = Object.fromEntries(layout.weights.map((w, i) => [i, { cellWidth: w * usable }]));

  // the cells of a row; the rows of text (no table lines) name their own line width, which stockDocumentTable keeps
  const toCells = (row: Row): CellDef[] =>
    row.cells.map((cell: Cell): CellDef => {
      const styles: Record<string, unknown> = {};

      if (cell.align) styles.halign = cell.align;
      if (cell.bold || row.type === "total") styles.fontStyle = "bold";

      if (row.type === "info" || row.type === "note") {
        styles.lineWidth = 0;
        styles.overflow = "linebreak"; // a long value wraps in its cell (the table's default cuts it with ...)
      } else if (row.type === "gap") {
        styles.lineWidth = 0;
        styles.minCellHeight = 5;
        styles.cellPadding = 0;
      } else if (row.type === "space") {
        styles.lineWidth = 0;
        styles.minCellHeight = 3;
        styles.cellPadding = 0;
      } else if (row.type === "line") {
        // room round the account name and its description (a line with a description is taller)
        styles.minCellHeight = row.cells.some((c) => c.sub) ? 12 : 9; // as the print (49px / 35px)
        styles.valign = "top"; // every cell starts on the line of the Account Name
      } else if (row.type === "labels") {
        // the column labels have all four sides
        styles.lineWidth = lineWidth;
      }

      return {
        content: cell.sub ? `${cell.text}\n${cell.sub}` : cell.text,
        colSpan: cell.span,
        styles,
        parts: cell.parts, // drawn in didDrawCell below: the parts of the cell
        partWeights: cell.partWeights,
      } as CellDef;
    });

  const blocks: CellDef[][][] = layout.blocks.map((block) => block.map(toCells));

  // company / heading - drawn on every page
  const drawTitle = () => drawStockReportTitle(doc, pageW, margin, report, "", look, false);

  autoTableKeepBlocks(
    doc,
    blocks,
    {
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
      // the stock look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
      ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
      columnStyles,
      // a cell with `parts` (Prepared By | Checked By | Approved By; Branch | Type): each text at the start of its share of the cell
      didDrawCell: (hook) => {
        const raw = hook.cell.raw as { parts?: string[]; partWeights?: number[] } | null | undefined;
        const parts = raw?.parts;
        if (!parts || hook.section !== "body") return;

        const padding = hook.cell.padding("left");
        const weights = parts.map((_, i) => raw?.partWeights?.[i] ?? 1);
        const total = weights.reduce((a, b) => a + b, 0);

        doc.setFontSize(hook.cell.styles.fontSize);
        doc.setTextColor(0);
        let start = 0;

        parts.forEach((part, i) => {
          doc.text(part, hook.cell.x + (start / total) * hook.cell.width + padding, hook.cell.y + hook.cell.height / 2, { baseline: "middle" });
          start += weights[i];
        });
      },
    },
    drawTitle
  );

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
