// RptReceivablesPdf.ts
// The Receivables report as a PDF (returned as a Blob; saveFile.ts saves it): the same layout as the printed report (RptReceivablesRpt.ts) -
// A4 portrait, company name, heading, branch, column labels repeated on every page and a "Total :" row at the end.
// "Page x of y" on a line of its own under the heading; "Printed By : ..." at the bottom right (the stock look, common/reportPdf.ts).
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

import { amount, COL_WIDTHS, type PrintReport, type ReceivableRow } from "./RptReceivablesRpt";

const HEAD_LABELS = ["Account ID", "Account Name", "Debit", "Credit"];

export const buildReceivablesPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = 210;
  const margin = pdfMargin(25.4);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  const tot = { halign: "right" as const, fontStyle: "bold" as const };

  const rowCells = (r: ReceivableRow): CellDef[] => [
    { content: r.accountId },
    { content: r.accountName },
    { content: amount(r.debit), styles: { halign: "right" as const } },
    { content: amount(r.credit), styles: { halign: "right" as const } },
  ];
  const totalRow = (label: string, d: number, c: number): CellDef[] => [
    { content: label, colSpan: 2, styles: tot },
    { content: amount(d), styles: tot },
    { content: amount(c), styles: tot },
  ];
  const lineRow = (text: string, gapAbove = 1.5): CellDef[] => [
    { content: text, colSpan: 4, styles: { halign: "left" as const, cellPadding: { top: gapAbove, bottom: 1.5, left: 0, right: 0 }, lineWidth: 0 } },
  ];
  const labelRow = (): CellDef[] => HEAD_LABELS.map((t, i) => ({ content: t, styles: { halign: i >= 2 ? ("right" as const) : ("left" as const), fontStyle: "bold" as const } }));

  const grouped = !!(report.grouped && report.sections);
  const body: CellDef[][] = [];
  if (grouped) {
    report.sections!.forEach((s, i) => {
      body.push(lineRow(s.title, i > 0 ? 4.2 : 1.5), labelRow());
      s.rows.forEach((r) => body.push(rowCells(r)));
      body.push(totalRow("Total :", s.totalDebit, s.totalCredit));
    });
    if (report.sections!.length > 1) body.push(totalRow("Grand Total :", report.totalDebit, report.totalCredit));
  } else {
    if (report.account) body.push(lineRow(report.account));
    report.rows.forEach((r) => body.push(rowCells(r)));
    body.push(totalRow("Total :", report.totalDebit, report.totalCredit));
  }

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
    // the stock look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
    ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
    columnStyles,
    // grouped: every block carries its own column labels (a row of the body), so no table head
    ...(grouped
      ? {}
      : {
          head: [
            [
              { content: "Account ID", styles: { halign: "left" as const } },
              { content: "Account Name", styles: { halign: "left" as const } },
              { content: "Debit", styles: { halign: "right" as const } },
              { content: "Credit", styles: { halign: "right" as const } },
            ],
          ],
        }),
    body,
    // company / heading / branch - drawn on every page
    didDrawPage: () => drawStockReportTitle(doc, pageW, margin, { txtCoName: report.coName, txtHeading: report.heading }, report.branch, look, false), // the branch name not bold
  });

  // "Page x of y" on a line of its own under the heading, and "Printed By : ..." at the bottom right of every page
  addStockDocumentPageNumbers(doc, look, {
    right: pageW - margin.right,
    pageRight: pageW - margin.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: margin.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: margin.bottom - 6,
    footer: `Printed By : ${report.reportInfo}`,
  });

  return doc.output("blob");
};
