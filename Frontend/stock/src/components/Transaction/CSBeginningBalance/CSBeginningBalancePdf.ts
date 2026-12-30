// CSBeginningBalancePdf.ts
// The Customer/Supplier Beginning Balance report as a PDF (returned as a Blob; saveFile.ts
// saves it): the same page as RptCSBeginningBalance.ts. Column labels repeat on every page,
// page number top right, report info bottom right.
import { jsPDF } from "jspdf";
import autoTable, { type CellDef } from "jspdf-autotable";

import {
  STOCK_DOCUMENT_PDF,
  addStockDocumentPageNumbers,
  registerReportPdfFont,
  stockDocumentTable,
} from "../../common/reportPdf";
import { REPORT_STYLE } from "../../common/reportStyle";

import {
  reportHeading,
  accountLine,
  formatAmount,
  formatDate,
  totalsOf,
  balanceText,
  type PrintReport,
} from "./RptCSBeginningBalance";

const PAGE_W = 210; // A4 portrait, mm
const MARGIN = { top: 12, right: 10, bottom: 14, left: 12 };
// SPACE_AFTER_HEADING: the room under "Beginning Balance" for the line of "Page x of y" (the info line and the table move down with it)
const SPACE_AFTER_HEADING = 3;
// below company / heading / the info line - the same as the Beginning Balance PDF
const TABLE_TOP = MARGIN.top + 30 + SPACE_AFTER_HEADING + REPORT_STYLE.pdf.titleGap + REPORT_STYLE.pdf.tableGap - 4.5;

export const buildCSBeginningBalancePdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look
  const usable = PAGE_W - MARGIN.left - MARGIN.right;

  // Branch | Doc. No. | Date | Debit | Credit | Description (the rest)
  const branchW = 32;
  const docW = 30;
  const dateW = 22;
  const amountW = 26;
  // long text goes on to the next line (the stock document look cuts it short)
  const wrap = { overflow: "linebreak" as const };
  const columnStyles = {
    0: { cellWidth: branchW, ...wrap },
    1: { cellWidth: docW, ...wrap },
    2: { cellWidth: dateW },
    3: { cellWidth: amountW, halign: "right" as const },
    4: { cellWidth: amountW, halign: "right" as const },
    5: { cellWidth: usable - branchW - docW - dateW - amountW * 2, ...wrap },
  };

  const right = { halign: "right" as const };
  const body: CellDef[][] = report.rows.map((r) => [
    { content: r.txtBranchName },
    { content: r.txtDocNo },
    { content: formatDate(r.dtpDate) },
    { content: formatAmount(Number(r.txtDebit)), styles: right },
    { content: formatAmount(Number(r.txtCredit)), styles: right },
    { content: r.txtDescription ?? "" },
  ]);

  // the Total row at the end
  const totals = totalsOf(report.rows);
  const totalStyles = { halign: "right" as const, fontStyle: "bold" as const };
  body.push([
    { content: "Total :", colSpan: 3, styles: totalStyles },
    { content: formatAmount(totals.debit), styles: totalStyles },
    { content: formatAmount(totals.credit), styles: totalStyles },
    { content: balanceText(totals), styles: { halign: "left" as const, fontStyle: "bold" as const } },
  ]);

  // company / heading / the customer - drawn on every page
  const drawTitle = () => {
    doc.setTextColor(0, 0, 0);
    doc.setFont(look.font, "normal");
    doc.setFontSize(look.size.company);
    doc.text(report.txtCoName, PAGE_W / 2, MARGIN.top + 8, { align: "center" });

    doc.setFontSize(look.size.heading);
    doc.text(reportHeading(report), PAGE_W / 2, MARGIN.top + 15 + REPORT_STYLE.pdf.titleGap, { align: "center" });

    doc.setFontSize(STOCK_DOCUMENT_PDF.infoSize);
    doc.text(accountLine(report), MARGIN.left, MARGIN.top + 23 + SPACE_AFTER_HEADING + REPORT_STYLE.pdf.titleGap);
  };

  autoTable(doc, {
    theme: "plain",
    startY: TABLE_TOP,
    margin: {
      top: TABLE_TOP,
      right: MARGIN.right,
      bottom: MARGIN.bottom,
      left: MARGIN.left,
    },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    // the stock document look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
    ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
    columnStyles,
    head: [
      [
        { content: "Branch", styles: { halign: "left" as const } },
        { content: "Document No.", styles: { halign: "left" as const } },
        { content: "Date", styles: { halign: "left" as const } },
        { content: "Debit Amt.", styles: { halign: "right" as const } },
        { content: "Credit Amt.", styles: { halign: "right" as const } },
        { content: "Description", styles: { halign: "left" as const } },
      ],
    ],
    body,
    didDrawPage: drawTitle,
  });

  // "Page x of y" (on a line of its own under the heading) and the "Created By" line at the bottom right of every page (common/reportPdf.ts)
  addStockDocumentPageNumbers(doc, look, {
    right: PAGE_W - MARGIN.right,
    pageRight: PAGE_W - MARGIN.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: MARGIN.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: MARGIN.bottom - 6,
    footer: `${report.txtSavedBy ? "Created By" : "Printed By"} : ${report.txtSavedBy || report.txtReportInfo}`,
  });

  return doc.output("blob");
};
