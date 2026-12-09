// RptGLGroupPdf.ts
// The General Ledger - Group report as a PDF (returned as a Blob): the same layout as the printed report (RptGLGroupRpt.ts) -
// A4 portrait, company name, heading, branch, account group line, column labels (repeated on every page), a "Total :" row at the
// end. "Page x of y" on a line of its own under the heading; "Printed By : ..." at the bottom right (the stock look,
// common/reportPdf.ts).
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

import { amount, colWidths, drCr, type GLGroupRow, type PrintReport } from "./RptGLGroupRpt";

const PAGE_W = 210; // A4 portrait, mm

export const buildGLGroupPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look
  const margin = pdfMargin(15);
  const usable = PAGE_W - margin.left - margin.right;
  // the account group line is under the branch line: the table starts a line lower (as the General Ledger PDF)
  const ACCOUNT_LINE = 7;
  const tableTop = stockReportTableTop(margin) + ACCOUNT_LINE;

  const period = report.period;
  const widths = colWidths(period);

  const bodyRow = (r: GLGroupRow): CellDef[] => [
    { content: r.accountId },
    { content: r.accountName },
    ...(period ? [{ content: drCr(r.opening) }] : []),
    { content: amount(r.debit) },
    { content: amount(r.credit) },
    { content: drCr(r.balance) },
  ];

  const t = report.totals;
  const totalStyle = {
    fontStyle: "bold" as const,
    textColor: [0, 0, 0] as [number, number, number],
    halign: "right" as const,
  };
  const totalRow: CellDef[] = [
    { content: "Total :", colSpan: 2, styles: totalStyle },
    ...(period ? [{ content: drCr(t.opening), styles: totalStyle }] : []),
    { content: amount(t.debit), styles: totalStyle },
    { content: amount(t.credit), styles: totalStyle },
    { content: drCr(t.balance), styles: totalStyle },
  ];

  const columnStyles: Record<number, { cellWidth: number; halign?: "right" }> = {};
  widths.forEach((w, i) => {
    columnStyles[i] = i < 2 ? { cellWidth: w * usable } : { cellWidth: w * usable, halign: "right" };
  });

  const labels = period
    ? ["Account ID", "Account Name", "Opening", "Debit", "Credit", "Balance"]
    : ["Account ID", "Account Name", "Debit", "Credit", "Balance"];

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    // the stock look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
    ...(() => {
      const s = stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX);
      return { ...s, headStyles: { ...s.headStyles, valign: "bottom" as const } };
    })(),
    columnStyles,
    // the column labels - repeated on every page
    head: [labels.map((content, i) => ({ content, styles: { halign: i < 2 ? ("left" as const) : ("right" as const) } }))],
    body: [...report.rows.map(bodyRow), totalRow],
    // company / heading / branch / account group - drawn on every page
    didDrawPage: () => {
      drawStockReportTitle(doc, PAGE_W, margin, { txtCoName: report.coName, txtHeading: report.heading }, report.branch, look, false); // the branch name not bold

      // "Account Group :  1100000  CURRENT ASSETS": one plain string (drawn as it is, so the spaces stay), under the branch line
      const y = margin.top + 22 + STOCK_DOCUMENT_PDF.spaceAfterHeading + REPORT_STYLE.pdf.titleGap + ACCOUNT_LINE - 1;
      doc.setFontSize(look.size.pdfBody);
      doc.setFont(look.font, "normal");
      doc.text(report.group, margin.left, y);
    },
  });

  // "Page x of y" on a line of its own under the heading, and "Printed By : ..." at the bottom right of every page
  addStockDocumentPageNumbers(doc, look, {
    right: PAGE_W - margin.right,
    pageRight: PAGE_W - margin.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: margin.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: margin.bottom - 6,
    footer: `Printed By : ${report.reportInfo}`,
  });

  return doc.output("blob");
};
