// RptItemHistoryPdf.ts
// The Item History as a PDF (returned as a Blob; saveFile.ts saves it):
// A4 portrait, company name, heading, branch, then per item a header block,
// the transactions (Date, Type, Document No., Account ID, Qty. In, Qty. Out,
// Unit Cost, Unit Price) and a "Total :" row. "Page x of y" on a line of its own under the heading and "Printed By : ..." at the
// bottom right of every page (the stock look, common/reportPdf.ts).
//
// The header block of an item is laid out exactly like the printed page (RptItemHistoryRpt.ts): label | colon |
// value, the labels at the left edge of the table, the colon right after the longest label of its side, the right-hand
// pair starting at the Unit Cost column and its value ending at the right edge of the Unit Price column. The font and
// the sizes come from the shared look.
// Needs:  npm i jspdf jspdf-autotable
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
  type PdfLook,
  type PdfMargin,
} from "../../../common/reportPdf";
import { REPORT_STYLE } from "../../../common/reportStyle";
import {
  dmy,
  fixed,
  whole,
  raw,
  type PrintReport,
  type HistoryGroup,
} from "./RptItemHistoryRpt";

// same column proportions as the printed page
const COL_PCT = [12, 15.5, 14.5, 12.5, 12.5, 16.5, 16.5]; // Date, Document No., Account ID, Qty. In, Qty. Out, Unit Cost, Unit Price

const PAGE_W = 210; // A4 portrait, mm
const PAGE_H = 297;

// ---- the header block of an item: the same positions as the printed page (percent of the table width) ----
const X = {
  label: 0, // the left-hand label: the left edge of the table
  rightLabel: 67, // the right-hand label: the Unit Cost column starts here
  rightValueEnd: 100, // the right-hand value ends at the right edge of the Unit Price column
};
const COLON_GAP = 0.8; // between the longest label and its colon, mm
const VALUE_GAP_PCT = 2; // between the colon and the value: 2% of the table width
const LEFT_LABELS = ["Item", "Item Name", "Last Purchase Date", "Last Purchase Unit Price", "Last Purchase Unit Cost"];
const RIGHT_LABELS = ["Last Sale Date", "Last Sale Unit Price", "Current Stock"];
const LINE_H = 5.3; // the height of one line of the block, mm
const BLOCK_LINES = 5;
const BLOCK_GAP = 1.6; // between the block and the column labels

// draws the header block of one item at y; returns where the block ends
const drawHeaderBlock = (doc: jsPDF, look: PdfLook, margin: PdfMargin, usable: number, g: HistoryGroup, y: number): number => {
  const x = (percent: number) => margin.left + (percent / 100) * usable;

  doc.setTextColor(0, 0, 0);
  doc.setFont(look.font, "normal");
  doc.setFontSize(look.size.pdfBody);

  // the colon follows the longest label of its side closely (the labels are measured in the normal weight)
  const widest = (labels: string[]) => Math.max(...labels.map((t) => doc.getTextWidth(t)));
  const colonLeft = x(X.label) + widest(LEFT_LABELS) + COLON_GAP;
  const valueLeft = colonLeft + doc.getTextWidth(":") + (VALUE_GAP_PCT / 100) * usable;
  const colonRight = x(X.rightLabel) + widest(RIGHT_LABELS) + COLON_GAP;

  let line = 0;
  const baseline = () => y + line * LINE_H + LINE_H * 0.72;

  // the values are in bold, as the values of the stock documents (the dates are not)
  const bold = (on: boolean) => doc.setFont(look.font, on ? "bold" : "normal");

<<<<<<< HEAD
  const left = (label: string, value: string) => {
    doc.text(label, x(X.label), baseline());
    doc.text(":", colonLeft, baseline());
    bold(true);
    doc.text(value, valueLeft, baseline());
=======
  const left = (label: string, value: string, valueX = X.value, boldValue = true) => {
    doc.text(label, x(X.label), baseline());
    doc.text(":", x(X.colon), baseline(), { align: "center" });
    bold(boldValue);
    doc.text(value, x(valueX), baseline());
>>>>>>> 80b8975b8a5b0b89f1581c9104b0698197351b88
    bold(false);
  };

  const right = (label: string, value: string, boldValue = true) => {
    doc.text(label, x(X.rightLabel), baseline());
<<<<<<< HEAD
    doc.text(":", colonRight, baseline());
    bold(true);
=======
    doc.text(":", x(X.rightColon), baseline(), { align: "center" });
    bold(boldValue);
>>>>>>> 80b8975b8a5b0b89f1581c9104b0698197351b88
    doc.text(value, x(X.rightValueEnd), baseline(), { align: "right" });
    bold(false);
  };

  line = 0;
  left("Item", g.itemId);

  line = 1;
<<<<<<< HEAD
  left("Item Name", g.itemName);
  right("Last Sale Date", dmy(g.lastSaleDate, true));
=======
  left("Supplier", g.supplier);
  right("Last Sale Date", dmy(g.lastSaleDate, true), false);
>>>>>>> 80b8975b8a5b0b89f1581c9104b0698197351b88

  line = 2;
  left("Last Purchase Date", dmy(g.lastPurDate, true), X.value, false);
  right("Last Sale Unit Price", fixed(g.lastSaleUnitPrice, 2));

  line = 3;
  left("Last Purchase Unit Price", fixed(g.lastPurUnitPrice, 4));
  right("Current Stock", fixed(g.stock, 3));

  line = 4;
  left("Last Purchase Unit Cost", fixed(g.lastPurUnitCost, 4));

  return y + BLOCK_LINES * LINE_H + BLOCK_GAP;
};

// the column labels of an item: a row with its own lines (the top, the right and the bottom - and the left on the first column)
const labelsRow = (look: PdfLook): CellDef[] =>
  ["Date", "Document No.", "Account ID", "Qty. In", "Qty. Out", "Unit Cost", "Unit Price"].map(
    (t, i) => ({
      content: t,
      styles: {
        fontSize: look.size.pdfBody, // the column labels are 11 px, the same as the rows
        halign: i >= 3 ? ("right" as const) : ("left" as const),
        lineWidth: {
          top: STOCK_DOCUMENT_PDF.lineWidth,
          right: STOCK_DOCUMENT_PDF.lineWidth,
          bottom: STOCK_DOCUMENT_PDF.lineWidth,
          left: i === 0 ? STOCK_DOCUMENT_PDF.lineWidth : 0,
        },
      },
    }),
  );

export const buildItemHistoryPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look
  const margin = pdfMargin(12);
  const usable = PAGE_W - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  // company / heading / branch - drawn once on every page
  const titled = new Set<number>();
  const drawTitle = () => {
    const page = doc.getCurrentPageInfo().pageNumber;
    if (titled.has(page)) return;
    titled.add(page);

<<<<<<< HEAD
    // the branch line is drawn by the shared title code: while it runs, the text of the branch (the value, or the whole
    // line) is written in the normal weight, so the branch value is not bold. The company and the heading are not touched.
    const branchValue = report.branch.replace(/^[^:]*:/, "").trim();
    const notBold = new Set([report.branch.trim(), branchValue].filter((t) => t !== ""));
    const original = doc.text;
    const draw = original as unknown as (...a: unknown[]) => jsPDF;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (doc as any).text = function (this: jsPDF, text: any, ...args: any[]) {
      if (typeof text === "string" && notBold.has(text.trim())) {
        const font = doc.getFont();
        doc.setFont(font.fontName, "normal");
        const result = draw.call(doc, text, ...args);
        doc.setFont(font.fontName, font.fontStyle);
        return result;
      }
      return draw.call(doc, text, ...args);
    };
    try {
      drawStockReportTitle(doc, PAGE_W, margin, { txtCoName: report.coName, txtHeading: report.heading }, report.branch, look);
    } finally {
      doc.text = original;
    }
=======
    drawStockReportTitle(doc, PAGE_W, margin, { txtCoName: report.coName, txtHeading: report.heading }, report.branch, look, false);
>>>>>>> 80b8975b8a5b0b89f1581c9104b0698197351b88
  };

  const columnStyles: Record<number, { cellWidth: number }> = {};
  COL_PCT.forEach((p, i) => {
    columnStyles[i] = { cellWidth: (p / 100) * usable };
  });

  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  drawTitle();
  let y = tableTop;

  for (const g of report.groups) {
    // the block and the first lines of its table must stay together: otherwise the item starts on a new page
    const needed = BLOCK_LINES * LINE_H + BLOCK_GAP + 3 * 6.5;
    if (y + needed > PAGE_H - margin.bottom) {
      doc.addPage();
      drawTitle();
      y = tableTop;
    }

    y = drawHeaderBlock(doc, look, margin, usable, g, y);

    const body: CellDef[][] = [labelsRow(look)];

    for (const r of g.rows) {
      const right = { halign: "right" as const };
      body.push([
        { content: dmy(r.date, false) },
        { content: r.docNo },
        { content: r.accountId },
        { content: whole(r.qtyIn), styles: right },
        { content: raw(r.qtyOut), styles: right },
        { content: fixed(r.unitCost, 2), styles: right },
        { content: fixed(r.unitPrice, 2), styles: right },
      ]);
    }

    // VB group footer: Sum of Qty. In / Qty. Out
    const sum = (pick: (r: (typeof g.rows)[number]) => number | null) =>
      Number(g.rows.reduce((t, r) => t + (pick(r) ?? 0), 0).toFixed(4));
    const tot = { halign: "right" as const, fontStyle: "bold" as const };
    body.push([
      { content: "Total :", colSpan: 3, styles: tot },
      { content: raw(sum((r) => r.qtyIn)), styles: tot },
      { content: raw(sum((r) => r.qtyOut)), styles: tot },
      { content: "" },
      { content: "" },
    ]);

    autoTable(doc, {
      theme: "plain",
      startY: y,
      margin: { top: tableTop, right: margin.right, bottom: margin.bottom, left: margin.left },
      tableWidth: usable,
      rowPageBreak: "avoid",
      showHead: "never",
      // the stock look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
      ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
      columnStyles,
      body,
      didDrawPage: drawTitle,
    });

    // space before the next item
    y = lastY() + 4;
  }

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
