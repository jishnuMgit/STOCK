// RptSupplierListPdf.ts
// The Supplier List as a PDF (returned as a Blob; saveFile.ts saves it).
// Format 1 fills an A4 landscape page. Format 2 keeps ALL columns in one row: the page is made as wide as
// the columns need (not split), 210 mm high, so rows continue on the next pages downwards.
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

import { formatCell, type PrintReport } from "./RptSupplierListRpt";

const A4_W = 297; // A4 landscape, mm
const MM_PER_CHAR = 1.6; // Format 2: column width = characters x this
const MAX_PAGE_W = 5000; // mm, stays inside the PDF page size limit

export const buildSupplierListPdf = async (report: PrintReport): Promise<Blob> => {
  const wide = report.format === 2;
  const margin = pdfMargin(15);

  const colMm = (w: number) => Math.max(16, w * MM_PER_CHAR);
  const tableW = report.columns.reduce((s, c) => s + colMm(c.width), 0);
  const PAGE_W = wide ? Math.min(MAX_PAGE_W, Math.max(A4_W, tableW + margin.left + margin.right)) : A4_W;

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: [PAGE_W, 210] });
  const look = await registerReportPdfFont(doc, "inter");

  const usable = PAGE_W - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin) - 4;

  const totalChars = report.columns.reduce((s, c) => s + c.width, 0);
  const columnStyles: Record<number, { cellWidth: number; halign?: "right" }> = {};
  report.columns.forEach((c, i) => {
    columnStyles[i] = {
      cellWidth: wide ? colMm(c.width) : (c.width / totalChars) * usable,
      ...(c.type !== "text" ? { halign: "right" as const } : {}),
    };
  });

  const body: CellDef[][] = report.rows.map((r) =>
    report.columns.map((c, i) => ({
      content: formatCell(c, r[i]),
      styles: c.type !== "text" ? { halign: "right" as const } : {},
    })),
  );

  const head = [
    report.columns.map((c) => ({
      content: c.label,
      styles: { halign: c.type !== "text" ? ("right" as const) : ("left" as const) },
    })),
  ] as CellDef[][];

  const look2 = stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX);

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
    tableWidth: wide ? "auto" : usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    ...look2,
    styles: { ...look2.styles, overflow: "linebreak" as const },
    columnStyles,
    head,
    body,
    didDrawPage: () => drawStockReportTitle(doc, PAGE_W, margin, { txtCoName: report.coName, txtHeading: report.heading }, "", look),
  });

  addStockDocumentPageNumbers(doc, look, {
    right: PAGE_W - margin.right,
    pageRight: PAGE_W - margin.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: margin.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: margin.bottom - 6,
    footer: `Printed By : ${report.reportInfo}`,
  });

  return doc.output("blob");
};
