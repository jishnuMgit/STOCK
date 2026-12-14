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

import { amount, branchGroups, trimEmptyColumns, type PrintReport } from "./RptAgeingReceivablesRpt";

export const buildAgeingReceivablesPdf = async (original: PrintReport): Promise<Blob> => {
  const { report, widths } = trimEmptyColumns(original);
  const cols = report.head.length;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter");

  const pageW = 297;
  const margin = pdfMargin(12);
  const usable = pageW - margin.left - margin.right;
  const ACCOUNT_LINE = 4.5; // mm: the "GL Account : Y" line under the branch (one account)
  const tableTop = stockReportTableTop(margin) + (report.account ? ACCOUNT_LINE : 0);

  const right = { halign: "right" as const };
  const tot = { halign: "right" as const, fontStyle: "bold" as const };

  const grouped = report.grouped ?? !report.branch; // all-accounts mode: one block per GL account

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

  const totalRow = (label: string, totals: number[]): CellDef[] => [
    { content: label, colSpan: 2, styles: tot },
    ...totals.map((v) => ({ content: amount(v), styles: tot })),
  ];

  const titleRow = (content: string): CellDef[] => [
    { content, colSpan: cols, styles: { halign: "left" as const, fontStyle: "bold" as const } },
  ];

  // the blocks of rows; each one is a table of its own, and starts on a new page (All Branches: one block for each branch, then one for
  // the Grand Total of all branches; otherwise a single block)
  const blocks: CellDef[][][] = [];

  branchGroups(report).forEach((g) => {
    const body: CellDef[][] = [];
    if (report.byBranch) body.push(titleRow(`Branch : ${g.sections[0].branch ?? ""}`));
    for (const s of g.sections) {
      if (grouped) {
        body.push(titleRow(s.title));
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

  if (grouped && report.byBranch && report.allAccounts) {
    // All Branches, all GL accounts: each branch has its own total, no page for the Grand Total
  } else if (grouped && report.byBranch) {
    blocks.push([titleRow("All Branches"), headCells(), totalRow("Grand Total :", report.totals)]);
  } else if (grouped && report.sections.length > 1) {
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