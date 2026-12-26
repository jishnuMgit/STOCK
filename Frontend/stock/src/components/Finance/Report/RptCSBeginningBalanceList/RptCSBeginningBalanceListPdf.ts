// RptCSBeginningBalanceListPdf.ts
// The C/S Beginning Balance List as a PDF (returned as a Blob; saveFile.ts saves it): the same
// page as RptCSBeginningBalanceListRpt.ts.
import { jsPDF } from "jspdf";
import autoTable, { type CellDef } from "jspdf-autotable";

import {
  STOCK_DOCUMENT_PDF,
  addStockDocumentPageNumbers,
  registerReportPdfFont,
  stockDocumentTable,
} from "../../../common/reportPdf";
import { REPORT_STYLE } from "../../../common/reportStyle";

import { REPORT_HEADING, balanceText, columnLabels, type PrintReport } from "./RptCSBeginningBalanceListRpt";

const PAGE_W = 210; // A4 portrait, mm
const MARGIN = { top: 12, right: 10, bottom: 14, left: 12 };
// below company / heading / the line of "Page x of y"
const TABLE_TOP = MARGIN.top + 25 + REPORT_STYLE.pdf.titleGap + REPORT_STYLE.pdf.tableGap - 4.5;

export const buildCSBeginningBalanceListPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look
  const usable = PAGE_W - MARGIN.left - MARGIN.right;

  // ID | Name (the rest) | Div. ID | Balance
  const idW = 23; // 12% and 14% of the table, as in the preview
  const divW = 22;
  const balanceW = 27;
  // long text goes on to the next line (the stock document look cuts it short)
  const wrap = { overflow: "linebreak" as const };
  const columnStyles = {
    0: { cellWidth: idW, ...wrap },
    1: { cellWidth: usable - idW - divW - balanceW, ...wrap },
    2: { cellWidth: divW },
    3: { cellWidth: balanceW, halign: "right" as const },
  };

  const body: CellDef[][] = report.rows.map((r) => [
    { content: r.lkpCSAccountID },
    { content: r.lkpCSAccountName },
    { content: r.lkpDivID },
    { content: balanceText(r.txtBalance), styles: { halign: "right" as const } },
  ]);

  // company / heading - drawn on every page
  const drawTitle = () => {
    doc.setTextColor(0, 0, 0);
    doc.setFont(look.font, "normal");
    doc.setFontSize(look.size.company);
    doc.text(report.txtCoName, PAGE_W / 2, MARGIN.top + 8, { align: "center" });

    doc.setFontSize(look.size.heading);
    doc.text(REPORT_HEADING, PAGE_W / 2, MARGIN.top + 15 + REPORT_STYLE.pdf.titleGap, { align: "center" });
  };

  autoTable(doc, {
    theme: "plain",
    startY: TABLE_TOP,
    margin: { top: TABLE_TOP, right: MARGIN.right, bottom: MARGIN.bottom, left: MARGIN.left },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    // the stock document look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
    ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
    columnStyles,
    head: [
      columnLabels(report).map((content, index) => ({
        content,
        styles: { halign: index === 3 ? ("right" as const) : ("left" as const) },
      })),
    ],
    body,
    didDrawPage: drawTitle,
  });

  // "Page x of y" (on a line of its own under the heading) and the "Printed By" line at the bottom right of every page
  addStockDocumentPageNumbers(doc, look, {
    right: PAGE_W - MARGIN.right,
    pageRight: PAGE_W - MARGIN.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: MARGIN.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: MARGIN.bottom - 6,
    footer: `Printed By : ${report.txtReportInfo}`,
  });

  return doc.output("blob");
};
