// RptUserLoginPdf.ts
// The User Login list as a PDF (returned as a Blob; saveFile.ts saves it): the same layout as the printed list
// (RptUserLoginRpt.ts) - A4 landscape, company name, heading, the five columns. Column labels repeat on every page;
// "Page x of y" on a line of its own under the heading; "Printed By : ..." at the bottom right.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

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

import { COL_LABELS, COL_PCT, REPORT_HEADING, createdByText, type PrintReport } from "./RptUserLoginRpt";

const PAGE_W = 297; // A4 landscape, mm

export const buildUserLoginPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const margin = pdfMargin(15);
  const usable = PAGE_W - margin.left - margin.right;
  // this report has no branch line: the table starts higher
  const tableTop = stockReportTableTop(margin) - 4;

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
    columnStyles: Object.fromEntries(COL_PCT.map((p, index) => [index, { cellWidth: (p / 100) * usable }])),
    head: [COL_LABELS.map((content) => ({ content, styles: { halign: "left" as const } }))],
    body: report.rows.map((r) => [r.txtUserID, r.txtUserName, r.txtUserTypeName, r.txtUserStatusName, createdByText(r)]),
    // company / heading - drawn on every page
    didDrawPage: () =>
      drawStockReportTitle(doc, PAGE_W, margin, { txtCoName: report.txtCoName, txtHeading: REPORT_HEADING }, "", look),
  });

  addStockDocumentPageNumbers(doc, look, {
    right: PAGE_W - margin.right,
    pageRight: PAGE_W - margin.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: margin.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: margin.bottom - 6,
    footer: `Printed By : ${report.txtReportInfo}`,
  });

  return doc.output("blob");
};
