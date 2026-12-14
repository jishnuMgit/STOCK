// RptPLPdf.ts
// The Profit & Loss as a PDF (returned as a Blob): the same layout as the printed report (RptPLRpt.ts) - A4 portrait, company name,
// heading, branch / cost center, the column labels (repeated on every page) and the same colours. "Page x of y" on a line of its own
// under the heading; "Printed By : ..." at the bottom right (the stock look, common/reportPdf.ts).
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
  amount,
  colWidths,
  colorOf,
  deepestLevel,
  indentOf,
  isBold,
  isTotal,
  shallowestLevel,
  type PLLine,
  type PrintReport,
} from "./RptPLRpt";

type RGB = [number, number, number];

const hexToRgb = (hex: string): RGB => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const PAGE_W = 210; // A4 portrait, mm
const SECOND_LINE = 5; // mm - the Cost Center line under the Branch line
const INDENT = 3; // mm per account level

export const buildProfitLossPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look
  const margin = pdfMargin(15);
  const usable = PAGE_W - margin.left - margin.right;
  const info = [report.branch, report.costCenter].filter(Boolean);
  const tableTop = stockReportTableTop(margin) + (info.length > 1 ? SECOND_LINE : 0);
  const widths = colWidths(report.columns.length);
  const deepest = deepestLevel(report.lines);
  const shallowest = shallowestLevel(report.lines);

  const padding = STOCK_DOCUMENT_PDF.cellPaddingX;

  const bodyRow = (l: PLLine): CellDef[] => {
    const base = {
      textColor: hexToRgb(colorOf(l)),
      fontStyle: isBold(l, deepest) ? ("bold" as const) : ("normal" as const),
    };
    const money: CellDef[] =
      l.kind === "group"
        ? report.columns.map(() => ({ content: "", styles: base }))
        : l.amounts.map((v) => ({ content: amount(v), styles: base }));

    // a heading / total takes the two text columns
    if (l.kind !== "line") {
      return [
        { content: l.text, colSpan: 2, styles: { ...base, halign: isTotal(l) ? ("right" as const) : ("left" as const) } },
        ...money,
      ];
    }

    const indent = indentOf(l, shallowest) * INDENT;
    return [
      { content: l.accountId, styles: base },
      {
        content: l.text,
        styles: indent
          ? { ...base, cellPadding: { top: 1, bottom: 1, right: padding, left: padding + indent } }
          : base,
      },
      ...money,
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
      return { ...s, headStyles: { ...s.headStyles, valign: "middle" as const } };
    })(),
    columnStyles: Object.fromEntries(
      widths.map((w, i) => [i, { cellWidth: w * usable, halign: i < 2 ? ("left" as const) : ("right" as const) }]),
    ),
    // the column labels - repeated on every page
    head: [
      [
        { content: "Account ID", styles: { halign: "left" } },
        { content: "Account Name", styles: { halign: "left" } },
        ...report.columns.map((c) => ({ content: c, styles: { halign: "right" as const } })),
      ],
    ],
    body: report.lines.map(bodyRow),
    // company / heading / branch / cost center - drawn on every page
    didDrawPage: () => {
      drawStockReportTitle(doc, PAGE_W, margin, { txtCoName: report.coName, txtHeading: report.heading }, info[0] ?? "", look, false);
      if (info.length > 1) {
        const y = margin.top + 22 + STOCK_DOCUMENT_PDF.spaceAfterHeading + REPORT_STYLE.pdf.titleGap;
        doc.setFontSize(STOCK_DOCUMENT_PDF.infoSize);
        doc.text(info[1], margin.left, y + SECOND_LINE);
      }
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
