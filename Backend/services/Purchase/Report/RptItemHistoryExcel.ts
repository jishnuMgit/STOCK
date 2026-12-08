// services/Purchase/Report/RptItemHistoryExcel.ts
// The Item History as an Excel file (same blocks as the printed report: per
// item a header block, the transactions and a "Total :" row).
// Needs:  npm i exceljs
import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter } from "../../../utils/reportStyle.js";
import type { HistoryGroup } from "./RptItemHistoryService.js";

export type ItemHistoryReport = {
  coName: string;
  heading: string;
  branch: string;
  reportInfo: string;
  groups: HistoryGroup[];
};

const BORDER_COLOR = { argb: "FFC7D1E4" };
const thin = {
  top: { style: "thin" as const, color: BORDER_COLOR },
  left: { style: "thin" as const, color: BORDER_COLOR },
  bottom: { style: "thin" as const, color: BORDER_COLOR },
  right: { style: "thin" as const, color: BORDER_COLOR },
};

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// "YYYY-MM-DD" -> dd-MMM-yyyy / dd-MMM-yy ; empty stays empty
const dmy = (iso: string | null, longYear: boolean) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return "";
  return `${m[3]}-${MONTHS[Number(m[2]) - 1]}-${longYear ? m[1] : m[1].slice(2)}`;
};

const MONEY = "#,##0.00";
const COST4 = "#,##0.0000";
const QTY3 = "#,##0.000"; // Current Stock, Qty. In, Qty. Out

export const buildItemHistoryWorkbook = async (
  report: ItemHistoryReport,
): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Item History", {
    views: [{ state: "frozen", ySplit: 3 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:3",
    },
  });

  ws.columns = [
    { width: 13 }, // Date
    { width: 15 }, // Document No.
    { width: 15 }, // Account ID
    { width: 12 }, // Qty. In
    { width: 12 }, // Qty. Out
    { width: 16 }, // Unit Cost
    { width: 17 }, // Unit Price
  ];

  // ---- company / heading / branch (rows 1-3) ----
  ws.mergeCells("A1:G1");
  ws.getCell("A1").value = report.coName;
  ws.getCell("A1").font = levelFont("company", true);
  ws.getCell("A1").alignment = { horizontal: "center" };

  ws.mergeCells("A2:G2");
  ws.getCell("A2").value = report.heading;
  ws.getCell("A2").font = levelFont("heading", false);
  ws.getCell("A2").alignment = { horizontal: "center" };

  ws.mergeCells("A3:G3");
  ws.getCell("A3").value = report.branch;
  setPrintedFooter(ws, report.reportInfo); // the user and the time: bottom right of every printed page

  // one header-block line: "label :" value | "label :" value. The colon is part of the label, so it follows the label
  // closely; the right-hand pair starts at the Qty. Out column and its value is left aligned in G
  const infoRow = (
    l1: string,
    v1: string | number | null,
    fmt1?: string,
    l2?: string,
    v2?: string | number | null,
    fmt2?: string,
  ) => {
    const row = ws.addRow([`${l1} :`, "", v1 ?? "", "", l2 ? `${l2} :` : "", "", l2 ? (v2 ?? "") : ""]);
    const n = row.number;
    ws.mergeCells(n, 1, n, 2); // label
    ws.mergeCells(n, 3, n, 4); // value
    ws.mergeCells(n, 5, n, 6); // label of the right-hand pair
    row.getCell(1).alignment = { horizontal: "left" };
    row.getCell(3).alignment = { horizontal: "left" };
    if (fmt1) row.getCell(3).numFmt = fmt1;
    if (l2) {
      row.getCell(5).alignment = { horizontal: "left" };
      row.getCell(7).alignment = { horizontal: "left" }; // the value starts after its label, as the left-hand pair
      if (fmt2) row.getCell(7).numFmt = fmt2;
    }
    return row;
  };

  for (const g of report.groups) {
    // ---- header block ----
    infoRow("Item", g.itemId);

    // Last Sale Date is on the Item Name line; a long name shrinks to fit its cell
    const nameRow = infoRow("Item Name", g.itemName, undefined, "Last Sale Date", dmy(g.lastSaleDate, true));
    nameRow.getCell(3).alignment = { horizontal: "left", shrinkToFit: true };

    infoRow("Last Purchase Date", dmy(g.lastPurDate, true), undefined, "Last Sale Unit Price", g.lastSaleUnitPrice, MONEY);
    infoRow("Last Purchase Unit Price", g.lastPurUnitPrice, COST4, "Current Stock", g.stock, QTY3);
    infoRow("Last Purchase Unit Cost", g.lastPurUnitCost, COST4);

    // ---- column labels ----
    const head = ws.addRow([
      "Date", "Document No.", "Account ID",
      "Qty. In", "Qty. Out", "Unit Cost", "Unit Price",
    ]);
    head.eachCell((c, col) => {
      c.font = levelFont("columnHead", true);
      c.border = thin;
      c.alignment = { horizontal: col >= 4 ? "right" : "left" };
    });

    // ---- transactions ----
    for (const r of g.rows) {
      const row = ws.addRow([
        dmy(r.date, false), r.docNo, r.accountId,
        r.qtyIn, r.qtyOut, r.unitCost, r.unitPrice,
      ]);
      row.eachCell({ includeEmpty: true }, (c, col) => {
        c.border = thin;
        if (col >= 4) c.alignment = { horizontal: "right" };
      });
      row.getCell(4).numFmt = QTY3;
      row.getCell(5).numFmt = QTY3;
      row.getCell(6).numFmt = MONEY;
      row.getCell(7).numFmt = MONEY;
    }

    // ---- total (VB group footer) ----
    const sum = (pick: (r: (typeof g.rows)[number]) => number | null) =>
      Number(g.rows.reduce((t, r) => t + (pick(r) ?? 0), 0).toFixed(4));

    const total = ws.addRow([
      "Total :", "", "", sum((r) => r.qtyIn), sum((r) => r.qtyOut), "", "",
    ]);
    ws.mergeCells(total.number, 1, total.number, 3);
    total.getCell(4).numFmt = QTY3;
    total.getCell(5).numFmt = QTY3;
    total.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = { bold: true };
      c.border = thin;
      if (col === 1 || col >= 4) c.alignment = { horizontal: "right" };
    });

    ws.addRow([]); // space before the next item
  }

  // the whole sheet in the font of the shared look (the table too, not only the title)
  applyReportFont(ws);

  // the branch line (A3) is not bold: keep the font of the look, only the weight is normal
  ws.getCell("A3").font = { ...(ws.getCell("A3").font ?? {}), bold: false };

  return Buffer.from(await wb.xlsx.writeBuffer());
};
