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

import { amount, branchGroups, isPeriodHead, trimEmptyColumns, type PrintReport } from "./RptAgeingReceivablesRpt";

export const buildAgeingReceivablesPdf = async (original: PrintReport): Promise<Blob> => {
  const { report, widths } = trimEmptyColumns(original);
  const cols = report.head.length;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter");

  const pageW = 297;
  const margin = pdfMargin(12);
  const usable = pageW - margin.left - margin.right;
  const ACCOUNT_LINE = 6.6; // mm (= 25 px, as in the preview): the "GL Account : Y" line under the Branch line (one account)

  const right = { halign: "right" as const };
  const tot = { halign: "right" as const, fontStyle: "bold" as const };

  const grouped = report.grouped ?? !report.branch; // all-accounts mode: one block per GL account

  // All Accounts (one branch): the first "GL Account" line is the first row of the table, so the table starts higher than for one
  // account - the line then stands 25 px (6.6 mm) under the Branch line, as in the preview
  const GROUPED_LIFT = 3.1;
  const tableTop =
    stockReportTableTop(margin) + (report.account ? ACCOUNT_LINE : 0) - (grouped && !report.byBranch && report.branch ? GROUPED_LIFT : 0);

  const headCells = (): CellDef[] =>
    report.head.map((content, i) => ({
      content,
      styles: {
        // the Months headings (0 - 3 ... 24 +) are centred
        halign: isPeriodHead(content) ? ("center" as const) : i >= 2 ? ("right" as const) : ("left" as const),
        valign: "bottom" as const,
        // the two-line column headings ("Months / 0 - 3") need room
        cellPadding: {
          top: REPORT_STYLE.pdf.cellPadding + 1,
          bottom: REPORT_STYLE.pdf.cellPadding + 1,
          left: STOCK_DOCUMENT_PDF.cellPaddingX,
          right: STOCK_DOCUMENT_PDF.cellPaddingX,
        },
        // the lines of a heading, named here for two reasons: the heading of a GL account is a row of the body, which gets
        // no top line by itself; and a cell that names its line width keeps its padding, so that "Customer ID" (the first
        // column) stands level with the other headings
        lineWidth: {
          top: STOCK_DOCUMENT_PDF.lineWidth,
          right: STOCK_DOCUMENT_PDF.lineWidth,
          bottom: STOCK_DOCUMENT_PDF.lineWidth,
          left: i === 0 ? STOCK_DOCUMENT_PDF.lineWidth : 0,
        },
      },
    }));

  const head: CellDef[][] = grouped ? [] : [headCells()];

  const totalRow = (label: string, totals: number[]): CellDef[] => [
    { content: label, colSpan: 2, styles: tot },
    ...totals.map((v) => ({ content: amount(v), styles: tot })),
  ];

  // gapAbove / bottom: the space over and under the line, as the preview (12 px = 3 mm under it; the next GL account 14 px over it)
  const titleRow = (content: string, gapAbove = 1.5): CellDef[] => [
    // no box and no left padding: the line starts at the same left edge as the Branch line
    {
      content,
      colSpan: cols,
      styles: {
        halign: "left" as const,
        fontStyle: "normal" as const,
        lineWidth: 0,
        cellPadding: { top: gapAbove, right: 0, bottom: 3, left: 0 },
      },
    },
  ];

  // the blocks of rows; each one is a table of its own, and starts on a new page (All Branches: one block for each branch, then one for
  // the Grand Total of all branches; otherwise a single block)
  const blocks: CellDef[][][] = [];

  branchGroups(report).forEach((g) => {
    const body: CellDef[][] = [];
    if (report.byBranch) body.push(titleRow(`Branch : ${g.sections[0].branch ?? ""}`));
    for (const [si, s] of g.sections.entries()) {
      if (grouped) {
        body.push(titleRow(s.title, si > 0 ? 4.2 : 1.5)); // the next GL account: a gap after the Total row above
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
    if (g.total) body.push(totalRow("Branch Total :", g.total));
    blocks.push(body);
  });

  // All Branches: each branch has its own total, no Grand Total of all branches
  if (grouped && !report.byBranch && report.sections.length > 1) {
    blocks[blocks.length - 1].push(totalRow("Grand Total :", report.totals));
  }

  const columnStyles: Record<number, { cellWidth: number }> = {};
  widths.forEach((w, i) => {
    columnStyles[i] = { cellWidth: w * usable };
  });

  blocks.forEach((body, bi) => {
    if (bi > 0) doc.addPage();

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
      // a block that runs on to the next page starts there with rows only: close them at the top
      didDrawCell: (hook) => {
        const textRow = (hook.cell.raw as { styles?: { lineWidth?: unknown } } | null)?.styles?.lineWidth === 0;
        if (hook.section !== "body" || textRow || Math.abs(hook.cell.y - tableTop) > 0.01) return;
        doc.setDrawColor(...(hook.cell.styles.lineColor as [number, number, number]));
        doc.setLineWidth(STOCK_DOCUMENT_PDF.lineWidth);
        doc.line(hook.cell.x, hook.cell.y, hook.cell.x + hook.cell.width, hook.cell.y);
      },
      didDrawPage: () => {
        drawStockReportTitle(doc, pageW, margin, { txtCoName: report.coName, txtHeading: report.heading }, report.branch, look, false);
        if (report.account) {
          doc.setFontSize(STOCK_DOCUMENT_PDF.infoSize);
          doc.text(report.account, margin.left, margin.top + 22 + STOCK_DOCUMENT_PDF.spaceAfterHeading + REPORT_STYLE.pdf.titleGap + ACCOUNT_LINE);
        }
      },
    });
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