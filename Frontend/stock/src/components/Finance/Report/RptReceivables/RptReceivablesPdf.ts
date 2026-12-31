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

import { amount, balanceText, COLS, COL_WIDTHS, type PrintReport, type ReceivableRow } from "./RptReceivablesRpt";

const HEAD_LABELS = ["Account ID", "Account Name", "Opening", "Debit", "Credit", "Balance"];

export const buildReceivablesPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = 210;
  const margin = pdfMargin(25.4);
  const usable = pageW - margin.left - margin.right;
  const grouped = !!(report.grouped && report.sections);
  // All GL Accounts: the first GL Account line is the first row of the table, so it starts higher (as Ageing of Receivables)
  const ACCOUNT_LINE = 6.6; // mm: the "GL Account : Y" line under the Branch line (one account)
  const GROUPED_LIFT = 3.1;
  const tableTop = stockReportTableTop(margin) + (report.account ? ACCOUNT_LINE : 0) - (grouped && report.branch ? GROUPED_LIFT : 0);

  const tot = { halign: "right" as const, fontStyle: "bold" as const };

  const rowCells = (r: ReceivableRow): CellDef[] => [
    { content: r.accountId },
    { content: r.accountName },
    { content: amount(r.opening), styles: { halign: "right" as const } },
    { content: amount(r.debit), styles: { halign: "right" as const } },
    { content: amount(r.credit), styles: { halign: "right" as const } },
    { content: balanceText(r.balance), styles: { halign: "right" as const } },
  ];
  const totalRow = (label: string, t: { opening: number; debit: number; credit: number; balance: number }): CellDef[] => [
    { content: label, colSpan: 2, styles: tot },
    { content: amount(t.opening), styles: tot },
    { content: amount(t.debit), styles: tot },
    { content: amount(t.credit), styles: tot },
    { content: balanceText(t.balance), styles: tot },
  ];
  // the GL Account line: no box, no left padding (the same left edge as the Branch line), 3 mm under it; the next GL account has a gap over it
  const lineRow = (text: string, gapAbove = 1.5): CellDef[] => [
    { content: text, colSpan: COLS, styles: { halign: "left" as const, fontStyle: "normal" as const, lineWidth: 0, cellPadding: { top: gapAbove, right: 0, bottom: 3, left: 0 } } },
  ];
  // column labels, as the headings of Ageing of Receivables (also as a row of the body: it gets its lines named here)
  const labelCells = (): CellDef[] =>
    HEAD_LABELS.map((content, i) => ({
      content,
      styles: {
        halign: i >= 2 ? ("right" as const) : ("left" as const),
        valign: "bottom" as const,
        cellPadding: {
          top: REPORT_STYLE.pdf.cellPadding + 1,
          bottom: REPORT_STYLE.pdf.cellPadding + 1,
          left: STOCK_DOCUMENT_PDF.cellPaddingX,
          right: STOCK_DOCUMENT_PDF.cellPaddingX,
        },
        lineWidth: {
          top: STOCK_DOCUMENT_PDF.lineWidth,
          right: STOCK_DOCUMENT_PDF.lineWidth,
          bottom: STOCK_DOCUMENT_PDF.lineWidth,
          left: i === 0 ? STOCK_DOCUMENT_PDF.lineWidth : 0,
        },
      },
    }));

  const body: CellDef[][] = [];
  if (grouped) {
    report.sections!.forEach((s, i) => {
      body.push(lineRow(s.title, i > 0 ? 4.2 : 1.5), labelCells());
      s.rows.forEach((r) => body.push(rowCells(r)));
      body.push(totalRow("Total :", { opening: s.totalOpening, debit: s.totalDebit, credit: s.totalCredit, balance: s.totalBalance }));
    });
    if (report.sections!.length > 1) body.push(totalRow("Grand Total :", { opening: report.totalOpening, debit: report.totalDebit, credit: report.totalCredit, balance: report.totalBalance }));
  } else {
    report.rows.forEach((r) => body.push(rowCells(r)));
    body.push(totalRow("Total :", { opening: report.totalOpening, debit: report.totalDebit, credit: report.totalCredit, balance: report.totalBalance }));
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
          head: [labelCells()],
        }),
    body,
    // company / heading / branch - drawn on every page
    // a block that runs on to the next page starts there with rows only: close them at the top
    didDrawCell: (hook) => {
      const textRow = (hook.cell.raw as { styles?: { lineWidth?: unknown } } | null)?.styles?.lineWidth === 0;
      if (hook.section !== "body" || textRow || Math.abs(hook.cell.y - tableTop) > 0.01) return;
      doc.setDrawColor(...(hook.cell.styles.lineColor as [number, number, number]));
      doc.setLineWidth(STOCK_DOCUMENT_PDF.lineWidth);
      doc.line(hook.cell.x, hook.cell.y, hook.cell.x + hook.cell.width, hook.cell.y);
    },
    didDrawPage: () => {
      drawStockReportTitle(doc, pageW, margin, { txtCoName: report.coName, txtHeading: report.heading }, report.branch, look, false); // the branch name not bold
      if (report.account) {
        doc.setFontSize(STOCK_DOCUMENT_PDF.infoSize);
        doc.text(report.account, margin.left, margin.top + 22 + STOCK_DOCUMENT_PDF.spaceAfterHeading + REPORT_STYLE.pdf.titleGap + ACCOUNT_LINE);
      }
    },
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
