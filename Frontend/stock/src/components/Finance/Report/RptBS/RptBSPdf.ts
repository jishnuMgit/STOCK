// RptBSPdf.ts
// The Balance Sheet as a PDF (returned as a Blob): the same layout as the printed report (RptBSRpt.ts) - A4 portrait, company name,
// heading, branch, the column labels (repeated on every page), the rows coloured as the printed report (group green, sub-group blue,
// accounts slate; headings and totals bold). "Page x of y" on a line of its own under the heading; "Printed By : ..." at the bottom
// right (the stock look, common/reportPdf.ts).
import { jsPDF } from "jspdf";
import autoTable, { type CellDef, type CellHookData } from "jspdf-autotable";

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

import { amount, COL_WIDTHS, colorOf, hasSubGroups, indentOf, isBold, isTotal, type BSLine, type PrintReport } from "./RptBSRpt";

type RGB = [number, number, number];

const hexToRgb = (hex: string): RGB => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const PAGE_W = 210; // A4 portrait, mm
const INDENT = 3; // mm per step (the sub-group, then its accounts)
const HEAD_HEIGHT = 14; // mm - the column label row (taller than a body row): the label, a blank line (where the thin line is drawn), the date
const SHIFT = 0.5; // mm - CURRENT ASSETS and the accounts are moved a little to the right (2 px on the screen)
const TOTAL_FILL: RGB = [234, 241, 250];

export const buildBalanceSheetPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look
  const margin = pdfMargin(15);
  const usable = PAGE_W - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  const subGroups = hasSubGroups(report.lines);
  const padding = STOCK_DOCUMENT_PDF.cellPaddingX;

  const bodyRow = (l: BSLine): CellDef[] => {
    const indent = indentOf(l, subGroups) ? indentOf(l, subGroups) * INDENT + SHIFT : 0;
    const total = isTotal(l.kind);
    const base = {
      textColor: hexToRgb(colorOf(l.accountLevel)),
      fontStyle: isBold(l.kind) ? ("bold" as const) : ("normal" as const),
      ...(total ? { fillColor: TOTAL_FILL } : {}),
    };
    return [
      { content: l.accountId, styles: base },
      {
        content: l.text,
        styles: {
          ...base,
          halign: total ? ("right" as const) : ("left" as const),
          ...(indent ? { cellPadding: { top: 1, bottom: 1, right: padding, left: padding + indent } } : {}),
        },
      },
      { content: amount(l.current), styles: base },
      { content: amount(l.previous), styles: base },
    ];
  };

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
      return {
        ...s,
        headStyles: { ...s.headStyles, valign: "middle" as const },
        // the common hook gives the FIRST column its own cell space - which would undo the step-in of the account names (they are in the
        // first column here), so a body cell that names its own cell space gets it back
        didParseCell: (hook: CellHookData) => {
          s.didParseCell(hook);
          const own = (hook.cell.raw as { styles?: { cellPadding?: unknown } } | null | undefined)?.styles?.cellPadding;
          if (hook.section === "body" && own !== undefined) hook.cell.styles.cellPadding = own as never;
          // the column label row is taller than a body row
          if (hook.section === "head") hook.cell.styles.minCellHeight = HEAD_HEIGHT;
        },
      };
    })(),
    columnStyles: {
      0: { cellWidth: COL_WIDTHS[0] * usable },
      1: { cellWidth: COL_WIDTHS[1] * usable },
      2: { cellWidth: COL_WIDTHS[2] * usable, halign: "right" },
      3: { cellWidth: COL_WIDTHS[3] * usable, halign: "right" },
    },
    // the column labels - repeated on every page
    head: [
      [
        { content: "Account ID", styles: { halign: "left" } },
        { content: "Account Name", styles: { halign: "left" } },
        { content: "This Year\n\n ", styles: { halign: "right", minCellHeight: HEAD_HEIGHT } },
        { content: "Previous Year\n\n ", styles: { halign: "right", minCellHeight: HEAD_HEIGHT } },
      ],
    ],
    body: report.lines.map(bodyRow),
    // a thin line between the label (This Year) and its date, across the cell
    didDrawCell: (hook: CellHookData) => {
      if (hook.section !== "head" || hook.column.index < 2) return;
      const y = hook.cell.y + hook.cell.height / 2;
      // the same line as the table lines (colour and thickness), from one side of the cell to the other
      doc.setDrawColor(...STOCK_DOCUMENT_PDF.lineColor);
      doc.setLineWidth(STOCK_DOCUMENT_PDF.lineWidth);
      doc.line(hook.cell.x, y, hook.cell.x + hook.cell.width, y);

      // the date stays where it was: at the right of the column, on the line under the thin line
      const st = hook.cell.styles;
      const lineH = (st.fontSize / doc.internal.scaleFactor) * 1.15;
      doc.setFont(st.font, st.fontStyle);
      doc.setFontSize(st.fontSize);
      doc.setTextColor(0, 0, 0);
      doc.text(report.dates[hook.column.index - 2], hook.cell.x + hook.cell.width - STOCK_DOCUMENT_PDF.cellPaddingX, y + lineH, {
        align: "right",
        baseline: "middle",
      });
    },
    // company / heading / branch - drawn on every page
    didDrawPage: () =>
      drawStockReportTitle(doc, PAGE_W, margin, { txtCoName: report.coName, txtHeading: report.heading }, report.branch, look, false), // the branch name not bold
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
