// services/Purchase/Report/rptStockReportExcel.ts
// The Stock report as an Excel file - the same columns as the printed report.
//   Detailed: by item ("Item : id name"), Date / Document No. / Txn.# / Unit Cost /
//             Qty. In / Qty. Out / Balance, and a Total row for each item.
//   Summary:  Item ID / Item Name / Unit / Opening / Qty. In / Qty. Out / Closing, and a
//             Total row at the end.
// With more than one branch the report has one section per branch ("Branch : Jeddah", its items,
// then the next branch ...); the Summary gives each branch its own Total row.
import ExcelJS from "exceljs";
import { addReportTitle, applyReportFont, levelFont, thin } from "../../../utils/reportStyle.js";

import type {
  DetailBranch,
  SummaryBranch,
  SummaryTotals,
} from "./rptStockReportService.js";

export type StockReport = {
  txtMode: "D" | "S";
  txtCoName: string;
  txtHeading: string;
  // "Branch : X" for one branch, "" for all branches
  txtBranch: string;
  // "<user>  dd/mm/yyyy hh:mm"
  txtReportInfo: string;
  // the Detailed report: one entry per branch
  detail: DetailBranch[];
  // the Summary report: one entry per branch, and the Total of the report
  summary: { branches: SummaryBranch[]; totals: SummaryTotals };
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// dd-MMM-yy of a yyyy-mm-dd text
const ddmmmyy = (value: string | null): string => {
  if (!value) return "";

  const [year, month, day] = value.slice(0, 10).split("-");
  const monthName = MONTHS[Number(month) - 1];

  return monthName ? `${day}-${monthName}-${year.slice(2)}` : value;
};

// quantities: whole numbers show without decimals, a fraction shows up to 3 decimals
const QTY_FORMAT = "#,##0.###";
// the Balance (the last column), and the Opening and the Closing of the Summary: always 3 decimals
const BALANCE_FORMAT = "#,##0.000";
const COST_FORMAT = "#,##0.0000";

export const buildStockReportWorkbook = async (report: StockReport): Promise<Buffer> => {
  const detailed = report.txtMode === "D";

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(detailed ? "Stock Detail" : "Stock Summary", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: detailed ? "portrait" : "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const columns = 7; // both reports
  const last = String.fromCharCode(64 + columns); // G

  ws.columns = detailed
    ? [
        { width: 12 }, // Date
        { width: 18 }, // Document No. (type and number)
        { width: 18 }, // Txn.#
        { width: 14 }, // Unit Cost
        { width: 14 }, // Qty. In
        { width: 14 }, // Qty. Out
        { width: 14 }, // Balance
      ]
    : [
        { width: 18 }, // Item ID
        { width: 44 }, // Item Name
        { width: 10 }, // Unit
        { width: 14 }, // Opening
        { width: 14 }, // Qty. In
        { width: 14 }, // Qty. Out
        { width: 14 }, // Closing
      ];

  // ---- company / heading / branch + report info (rows 1-3): the same on every report ----
  addReportTitle(ws, report, report.txtBranch, columns, undefined, undefined, false);

  // ---- column labels (row 4) ----
  const labels = detailed
    ? ["Date", "Document No.", "Txn.#", "Unit Cost", "Qty. In", "Qty. Out", "Balance"]
    : ["Item ID", "Item Name", "Unit", "Opening", "Qty. In", "Qty. Out", "Closing"];

  const rightFrom = 4; // the number columns (both reports)

  const head = ws.getRow(4);
  head.values = labels;
  head.eachCell((cell, col) => {
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: col >= rightFrom ? "right" : "left" };
  });

  ws.views = [{ state: "frozen", ySplit: 4 }];
  ws.pageSetup.printTitlesRow = "1:4";

  // "Branch : Jeddah" (one row over the whole width)
  const addBranchRow = (name: string) => {
    const row = ws.addRow([`Branch : ${name}`]);
    ws.mergeCells(row.number, 1, row.number, columns);
    row.getCell(1).font = levelFont("group", false);
    row.getCell(1).alignment = { horizontal: "left" };
  };

  if (detailed) {
    // the branch sections only when there is more than one branch
    const sections = report.detail.length > 1;

    for (const branch of report.detail) {
      if (sections) addBranchRow(branch.txtBranchName);

      // ---- by item ----
      for (const item of branch.items) {
        const itemRow = ws.addRow([`Item : ${item.lkpItemID}   ${item.txtItemName}`]);
        ws.mergeCells(itemRow.number, 1, itemRow.number, columns);
        itemRow.getCell(1).font = levelFont("group", true);
        itemRow.getCell(1).alignment = { horizontal: "left" };

        for (const line of item.lines) {
          const row = ws.addRow([
            ddmmmyy(line.txtDate),
            line.txtDocTypeNo,
            line.txtTxnNo,
            line.txtUnitCost === null ? "" : line.txtUnitCost,
            line.txtQtyIn,
            line.txtQtyOut,
            line.txtBalance,
          ]);

          row.eachCell({ includeEmpty: true }, (cell, col) => {
            cell.border = thin;
            cell.alignment = { horizontal: col >= rightFrom ? "right" : "left" };
            if (col === 4) cell.numFmt = COST_FORMAT;
            if (col >= 5) cell.numFmt = QTY_FORMAT;
            if (col === 7) cell.numFmt = BALANCE_FORMAT;
          });
        }

        // the Total row of the item: Qty. In, Qty. Out and the final balance
        const total = ws.addRow([
          "Total :",
          "",
          "",
          "",
          item.txtTotalIn,
          item.txtTotalOut,
          item.txtTotalBalance,
        ]);
        ws.mergeCells(total.number, 1, total.number, 4);

        total.eachCell({ includeEmpty: true }, (cell, col) => {
          cell.border = thin;
          cell.font = { bold: true };
          cell.alignment = { horizontal: "right" };
          if (col >= 5) cell.numFmt = QTY_FORMAT;
          if (col === 7) cell.numFmt = BALANCE_FORMAT;
        });
      }
    }
  } else {
    // the branch sections only when there is more than one branch
    const sections = report.summary.branches.length > 1;

    // a Total row: the label over the first 3 columns, then the 4 quantities
    const addTotal = (label: string, t: SummaryTotals) => {
      const total = ws.addRow([label, "", "", t.txtQtyOpening, t.txtQtyIn, t.txtQtyOut, t.txtQtyClosing]);
      ws.mergeCells(total.number, 1, total.number, 3);

      total.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.border = thin;
        cell.font = { bold: true };
        cell.alignment = { horizontal: "right" };
        if (col >= 4) cell.numFmt = QTY_FORMAT;
        if (col === 4 || col === 7) cell.numFmt = BALANCE_FORMAT;
      });
    };

    for (const branch of report.summary.branches) {
      if (sections) addBranchRow(branch.txtBranchName);

      // ---- one row per item ----
      for (const line of branch.lines) {
        const row = ws.addRow([
          line.lkpItemID,
          line.txtItemName,
          line.txtUnit,
          line.txtQtyOpening,
          line.txtQtyIn,
          line.txtQtyOut,
          line.txtQtyClosing,
        ]);

        row.eachCell({ includeEmpty: true }, (cell, col) => {
          cell.border = thin;
          cell.alignment = { horizontal: col >= rightFrom ? "right" : "left" };
          if (col >= 4) cell.numFmt = QTY_FORMAT;
          if (col === 4 || col === 7) cell.numFmt = BALANCE_FORMAT;
        });
      }

      // ---- the Total row of the branch ----
      if (sections) addTotal("Total :", branch.totals);
    }

    // ---- the Total row of the report ----
    addTotal(sections ? "Grand Total :" : "Total :", report.summary.totals);
  }

  // the whole sheet in the report font (the table too, not only the title)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
