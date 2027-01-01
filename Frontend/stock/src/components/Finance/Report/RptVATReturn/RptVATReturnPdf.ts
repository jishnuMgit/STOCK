// RptVATReturnPdf.ts
// The VAT Return (Sales or Purchase) report as a PDF (returned as a Blob; saveFile.ts saves it). A4 landscape, the same columns,
// groups and total rows as the print (RptVATReturnRpt.ts).
// Column labels repeat on every page; "Page x of y" on a line of its own under the heading; the company, the heading
// and the branch at the top of every page; "Printed By : ..." at the bottom right (the stock look, common/reportPdf.ts).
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
  formatAmount,
  getColumns,
  getTotalLabel,
  type PrintReport,
  type VATReturnAmounts,
} from "./RptVATReturnRpt";

export const buildVATReturnPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const pageW = 297;
  const margin = pdfMargin(12);
  const usable = pageW - margin.left - margin.right;
  const tableTop = stockReportTableTop(margin);

  const columns = getColumns(report);
  const span = columns.length;
  const right = { halign: "right" as const };
  const bold = { fontStyle: "bold" as const };

  const columnStyles: Record<number, { cellWidth: number; halign?: "right" }> = Object.fromEntries(
    columns.map((c, i) => [i, { cellWidth: c.weight * usable, ...(c.right ? right : {}) }])
  );

  const head: CellDef[][] = [
    columns.map((c) => ({
      content: c.label,
      styles: { halign: c.right ? ("right" as const) : ("left" as const) },
    })),
  ];

  // a total row: the label over the text columns, then the two amounts
  const totalRow = (label: string, amounts: VATReturnAmounts): CellDef[] => [
    { content: label, colSpan: span - 2, styles: { ...right, ...bold } },
    { content: formatAmount(amounts.txtAmtExVat), styles: { ...right, ...bold } },
    { content: formatAmount(amounts.txtVatAmt), styles: { ...right, ...bold } },
  ];

  const body: CellDef[][] = [];

  for (const group of report.groups) {
    body.push([{ content: group.txtGroupName, colSpan: span }]);

    for (const l of group.lines) {
      body.push(columns.map((c): CellDef => ({ content: c.value(l), ...(c.right ? { styles: right } : {}) })));
    }

    body.push(totalRow("Total :", group));
  }

  body.push(totalRow(getTotalLabel(report), report.totals));

  // Summary: the lines by VAT rate, at the left under the Net Total
  for (const line of report.breakdown) {
    body.push([
      { content: `${line.txtVatName} :`, colSpan: 3 },
      { content: formatAmount(line.txtAmtExVat), styles: right },
      { content: "", colSpan: span - 4, styles: { lineWidth: 0 } },
    ]);
  }

  // company / heading / branch + report info - drawn on every page
  const drawTitle = () => drawStockReportTitle(doc, pageW, margin, report, report.txtBranch, look, false); // the branch name not bold

  autoTable(doc, {
    theme: "plain",
    startY: tableTop,
    margin: {
      top: tableTop,
      right: margin.right,
      bottom: margin.bottom,
      left: margin.left,
    },
    tableWidth: usable,
    rowPageBreak: "avoid",
    showHead: "everyPage",
    // the stock look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
    ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
    columnStyles,
    head,
    body,
    didDrawPage: drawTitle,
  });

  // "Page x of y" on a line of its own under the heading, and "Printed By : ..." at the bottom right of every page
  addStockDocumentPageNumbers(doc, look, {
    right: pageW - margin.right,
    pageRight: pageW - margin.right - STOCK_DOCUMENT_PDF.shiftLeft,
    pageY: margin.top + 20 + REPORT_STYLE.pdf.titleGap,
    bottomY: margin.bottom - 6,
    footer: `Printed By : ${report.txtReportInfo}`,
  });

  return doc.output("blob");
};
