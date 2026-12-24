// RptUserAuditPdf.ts
// The User Audit report as a PDF (returned as a Blob; saveFile.ts saves it): the same layout as the printed report
// (RptUserAuditRpt.ts) - A4 landscape, company name, the period heading, then by user "User ID : X" and that user's rows
// (Line / Year / Document No. / Screen / Action / Date / Note). Column labels repeat on every page;
// "Page x of y" on a line of its own under the heading; "Printed By : ..." at the bottom right (the stock look, common/reportPdf.ts).
import { jsPDF } from "jspdf";
import autoTable, { type CellDef } from "jspdf-autotable";

import {
  STOCK_DOCUMENT_PDF,
  addStockDocumentPageNumbers,
  drawStockReportTitle,
  pdfGroupStyles,
  pdfMargin,
  registerReportPdfFont,
  stockDocumentTable,
  stockReportTableTop,
} from "../../common/reportPdf";
import { REPORT_STYLE } from "../../common/reportStyle";

import { groupByUser, periodHeading, type PrintReport } from "./RptUserAuditRpt";

const PAGE_W = 297; // A4 landscape, mm

export const buildUserAuditPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const margin = pdfMargin(15);
  const usable = PAGE_W - margin.left - margin.right;
  // this report has no branch line: the table starts higher
  const tableTop = stockReportTableTop(margin) - 4;

  // Line | Year | Document No. | Screen | Action | Date | Note (the rest)
  const widths = [10, 14, 30, 40, 16, 38, 0];
  widths[6] = usable - widths.reduce((sum, width) => sum + width, 0);

  const columnStyles = Object.fromEntries(
    widths.map((width, index) => [index, { cellWidth: width, ...(index === 0 ? { halign: "center" as const } : {}) }])
  );

  // the sides of a cell that is drawn with its own lines (the first row under a user line): the top, the right and the bottom -
  // and the left on the first column. A cell takes its sides from stockDocumentTable() unless it names them.
  const sides = (firstColumn: boolean) => {
    const w = STOCK_DOCUMENT_PDF.lineWidth;
    return { lineWidth: { top: w, right: w, bottom: w, left: firstColumn ? w : 0 } };
  };

  const body: CellDef[][] = [];

  for (const group of groupByUser(report.rows)) {
    // the "User ID : X" line of the group
    body.push([
      {
        content: `User ID : ${group.txtUserID}`,
        colSpan: 7,
        styles: { ...pdfGroupStyles(look), fontSize: look.size.pdfBody, lineWidth: 0, minCellHeight: 9, valign: "bottom" as const },
      },
    ]);

    group.items.forEach((row, index) => {
      const top = (first: boolean) => (index === 0 ? sides(first) : {});
      body.push([
        { content: String(index + 1), styles: { halign: "center" as const, ...top(true) } },
        { content: row.txtYear ?? "", styles: top(false) },
        { content: row.txtDocNo ?? "", styles: top(false) },
        { content: row.txtScreenName ?? "", styles: top(false) },
        { content: row.txtAction ?? "", styles: top(false) },
        { content: row.txtAuditDate ?? "", styles: top(false) },
        { content: row.txtAuditNote ?? "", styles: top(false) },
      ]);
    });
  }

  const table = stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX);

  // space above and below the text of the rows: a one-line row has it in the middle of the row (as on the General Ledger),
  // though its cells start at the top
  const lineHeight = (look.size.pdfBody * doc.getLineHeightFactor() * 25.4) / 72;
  const padY = Math.max(REPORT_STYLE.pdf.cellPadding, (REPORT_STYLE.pdf.minCellHeight - lineHeight) / 2);
  const padX = STOCK_DOCUMENT_PDF.cellPaddingX;

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    ...table,
    didParseCell: (hook) => {
      table.didParseCell(hook);
      // not the "User ID : X" line (one cell across the table)
      if (hook.section === "body" && hook.cell.colSpan === 1) {
        hook.cell.styles.cellPadding = { top: padY, bottom: padY, left: padX, right: padX };
      }
    },
    // a long audit note goes on to the next lines; the text starts at the top of a cell
    styles: { ...table.styles, overflow: "linebreak" as const, valign: "top" as const },
    columnStyles,
    head: [
      ["Line", "Year", "Document No.", "Screen", "Action", "Date", "Note"].map((content, index) => ({
        content,
        styles: { halign: index === 0 ? ("center" as const) : ("left" as const) },
      })),
    ],
    body,
    // company / heading - drawn on every page
    didDrawPage: () =>
      drawStockReportTitle(doc, PAGE_W, margin, { txtCoName: report.txtCompanyName, txtHeading: periodHeading(report) }, "", look),
  });

  // "Page x of y" on a line of its own under the heading, and "Printed By : ..." at the bottom right of every page
  addStockDocumentPageNumbers(doc, look, {
    right: PAGE_W - margin.right,
    pageRight: PAGE_W - margin.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: margin.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: margin.bottom - 6,
    footer: `Printed By : ${report.txtReportInfo}`,
  });

  return doc.output("blob");
};
