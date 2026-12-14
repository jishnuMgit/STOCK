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

import { amount, COL_WIDTHS, hasSubGroups, indentOf, isBold, isTotal, KIND_COLOR, type BSLine, type PrintReport } from "./RptBSRpt";

type RGB = [number, number, number];

const hexToRgb = (hex: string): RGB => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const PAGE_W = 210; // A4 portrait, mm
const INDENT = 3; // mm per step (the sub-group, then its accounts)
const SHIFT = 0.5; // mm - CURRENT ASSETS and the accounts are moved a little to the right (2 px on the screen)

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
    const base = {
      textColor: hexToRgb(KIND_COLOR[l.kind]),
      fontStyle: isBold(l.kind) ? ("bold" as const) : ("normal" as const),
    };
    return [
      {
        content: l.text,
        styles: {
          ...base,
          halign: isTotal(l.kind) ? ("right" as const) : ("left" as const),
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
        },
      };
    })(),
    columnStyles: {
      0: { cellWidth: COL_WIDTHS[0] * usable },
      1: { cellWidth: COL_WIDTHS[1] * usable, halign: "right" },
      2: { cellWidth: COL_WIDTHS[2] * usable, halign: "right" },
    },
    // the column labels - repeated on every page
    head: [
      [
        { content: "Account Name", styles: { halign: "left" } },
        { content: `This Year\n${report.dates[0]}`, styles: { halign: "right" } },
        { content: `Previous Year\n${report.dates[1]}`, styles: { halign: "right" } },
      ],
    ],
    body: report.lines.map(bodyRow),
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
