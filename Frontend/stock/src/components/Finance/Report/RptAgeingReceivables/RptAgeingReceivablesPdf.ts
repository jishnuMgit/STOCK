// RptAgeingReceivablesPdf.ts
// The Ageing of Receivables as a PDF (returned as a Blob; saveFile.ts saves it): same layout as RptAgeingReceivablesRpt.ts.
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

import { amount, COL_WIDTHS, type PrintReport } from "./RptAgeingReceivablesRpt";

export const buildAgeingReceivablesPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter");

  const pageW = 297;
  const margin = pdfMargin(12);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  const right = { halign: "right" as const };
  const tot = { halign: "right" as const, fontStyle: "bold" as const };

  const grouped = !report.branch; // all-accounts mode: one block per GL account

  const headCells = (): CellDef[] =>
    report.head.map((content, i) => ({
      content,
      styles: {
        halign: i >= 2 ? ("right" as const) : ("left" as const),
        valign: "bottom" as const,
        ...(grouped ? { fontStyle: "bold" as const } : {}),
      },
    }));

  const head: CellDef[][] = grouped ? [] : [headCells()];
  const body: CellDef[][] = [];

  const totalRow = (label: string, totals: number[]): CellDef[] => [
    { content: label, colSpan: 2, styles: tot },
    ...totals.map((v) => ({ content: amount(v), styles: tot })),
  ];

  for (const s of report.sections) {
    if (grouped) {
      body.push([{ content: s.title, colSpan: 11, styles: { halign: "left" as const, fontStyle: "bold" as const } }]);
      body.push(headCells());
    }
    s.rows.forEach((r) =>
      body.push([
        { content: r.accountId },
        { content: r.accountName },
        ...r.amounts.map((v: number) => ({ content: amount(v), styles: right })),
      ]),
    );
    body.push(totalRow("Total :", s.totals));
  }
  if (grouped && report.sections.length > 1) body.push(totalRow("Grand Total :", report.totals));

  const columnStyles: Record<number, { cellWidth: number }> = {};
  COL_WIDTHS.forEach((w, i) => {
    columnStyles[i] = { cellWidth: w * usable };
  });

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
    columnStyles,
    head,
    body,
    didDrawPage: () =>
      drawStockReportTitle(doc, pageW, margin, { txtCoName: report.coName, txtHeading: report.heading }, report.branch, look, false),
  });

  addStockDocumentPageNumbers(doc, look, {
    right: pageW - margin.right,
    pageRight: pageW - margin.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: margin.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: margin.bottom - 6,
    footer: `Printed By : ${report.reportInfo}`,
  });

  return doc.output("blob");
};