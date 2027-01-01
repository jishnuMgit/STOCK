// RptVATSubmissionPdf.ts
// The VAT Submission as a PDF (returned as a Blob). A4 portrait, the same lines and colours as the print
// (RptVATSubmissionRpt.ts).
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
  SUBMISSION_LABELS,
  SUBMISSION_WEIGHTS,
  formatOptional,
  type SubmissionReport,
} from "./RptVATSubmissionRpt";

export const buildVATSubmissionPdf = async (report: SubmissionReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter");

  const pageW = 210;
  const margin = pdfMargin(12);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);
  const right = { halign: "right" as const };

  const columnStyles: Record<number, { cellWidth: number; halign?: "right" }> = Object.fromEntries(
    SUBMISSION_WEIGHTS.map((w, i) => [i, { cellWidth: w * usable, ...(i > 0 ? right : {}) }])
  );

  const head: CellDef[][] = [
    SUBMISSION_LABELS.map((label, i) => ({ content: label, styles: { halign: i > 0 ? ("right" as const) : ("left" as const) } })),
  ];

  const body: CellDef[][] = report.rows.map((row) => {
    // the old report's colours: totals blue on grey, differences red on grey
    const colour =
      row.txtRowType === "TOTAL" || row.txtRowType === "DIFF"
        ? {
            fillColor: [220, 220, 220] as [number, number, number],
            textColor: (row.txtRowType === "DIFF" ? [255, 0, 0] : [0, 0, 255]) as [number, number, number],
          }
        : {};

    return [row.txtDescription, formatOptional(row.txtAmtExVat), formatOptional(row.txtVatAmt)].map(
      (content, i): CellDef => ({ content: content || " ", styles: { ...colour, ...(i > 0 ? right : {}) } })
    );
  });

  const drawTitle = () => drawStockReportTitle(doc, pageW, margin, report, report.txtBranch, look, false);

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
    didDrawPage: drawTitle,
  });

  addStockDocumentPageNumbers(doc, look, {
    right: pageW - margin.right,
    pageRight: pageW - margin.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: margin.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: margin.bottom - 6,
    footer: `Printed By : ${report.txtReportInfo}`,
  });

  return doc.output("blob");
};
