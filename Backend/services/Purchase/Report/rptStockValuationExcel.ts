// services/Purchase/Report/rptStockValuationExcel.ts
// The Stock Valuation report as an Excel file - the same layout as the printed report:
// Item ID / Item Name / Unit / Stock / Unit Cost / Stock Value, by item group ("Item Group : 01  Tiles",
// its items and their Total). With more than one branch the report has one section per branch ("Branch : Jeddah",
// its item groups and its Branch Total, then the next branch ...); a Grand Total row closes it.
import ExcelJS from "exceljs";
import { addReportTitle, applyReportFont, levelFont, thin } from "../../../utils/reportStyle.js";

import type { StockValuationBranch } from "./rptStockValuationService.js";

export type StockValuationReport = {
  txtCoName: string;
  txtHeading: string;
  // "Branch : X" (one branch), "Branch : X, Y" (selected branches), "" (all branches)
  txtBranch: string;
  // "<user>  dd/mm/yyyy hh:mm"
  txtReportInfo: string;
  // one entry per branch, in the order of the Branch screen
  branches: StockValuationBranch[];
  totals: { txtStock: number; txtStockValue: number };
};

// the stock shows whole numbers without decimals and a fraction up to 3 decimals;
// the Unit Cost and the Stock Value show 4 decimals (the old #,#0.0000 and n4)
const QTY_FORMAT = "#,##0.000";
const AMOUNT_FORMAT = "#,##0.0000";

const COLUMNS = 6;

export const buildStockValuationWorkbook = async (
  report: StockValuationReport
): Promise<Buffer> => {
  // the branch sections (with their Total) only when there is more than one branch
  const sections = report.branches.length > 1;

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Stock Valuation", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = [
    { width: 18 }, // Item ID
    { width: 40 }, // Item Name
    { width: 8 }, // Unit
    { width: 14 }, // Stock
    { width: 16 }, // Unit Cost
    { width: 18 }, // Stock Value
  ];

  // ---- company / heading / branch + report info (rows 1-3): the same on every report ----
  addReportTitle(ws, report, report.txtBranch, COLUMNS, undefined, undefined, false);

  // ---- column labels (row 4) ----
  const head = ws.getRow(4);
  head.values = ["Item ID", "Item Name", "Unit", "Stock", "Unit Cost", "Stock Value"];
  head.eachCell((cell, col) => {
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: col >= 4 ? "right" : "left" };
  });

  ws.views = [{ state: "frozen", ySplit: 4 }];
  ws.pageSetup.printTitlesRow = "1:4";

  // a Total row: the label over the text columns, then the Stock and the Stock Value
  const addTotal = (label: string, stock: number, value: number) => {
    const total = ws.addRow([label, "", "", stock, "", value]);
    ws.mergeCells(total.number, 1, total.number, 3);

    total.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = thin;
      cell.font = { bold: true };
      cell.alignment = { horizontal: "right" };
      if (col === 4) cell.numFmt = QTY_FORMAT;
      if (col === COLUMNS) cell.numFmt = AMOUNT_FORMAT;
    });
  };

  for (const branch of report.branches) {
    // ---- "Branch : Jeddah" ----
    if (sections) {
      const branchRow = ws.addRow([`Branch : ${branch.txtBranchName}`]);
      ws.mergeCells(branchRow.number, 1, branchRow.number, COLUMNS);
      branchRow.getCell(1).font = levelFont("group", false);
      branchRow.getCell(1).alignment = { horizontal: "left" };
    }

    // the items come in item group order: a heading when the group changes, its Total after its last item
    let stock = 0;
    let value = 0;

    for (const [index, line] of branch.lines.entries()) {
      if (index === 0 || branch.lines[index - 1].lkpItemGroupID !== line.lkpItemGroupID) {
        // ---- "Item Group : 01   Tiles" ----
        const groupRow = ws.addRow([`Item Group : ${line.lkpItemGroupID}   ${line.txtItemGroupName}`]);
        ws.mergeCells(groupRow.number, 1, groupRow.number, COLUMNS);
        groupRow.getCell(1).font = levelFont("group", true);
        groupRow.getCell(1).alignment = { horizontal: "left" };
        stock = 0;
        value = 0;
      }

      // ---- one row per item ----
      const row = ws.addRow([
        line.lkpItemID,
        line.txtItemName,
        line.txtUnit,
        line.txtStock,
        line.txtUnitCost,
        line.txtStockValue,
      ]);

      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.border = thin;
        cell.alignment = { horizontal: col >= 4 ? "right" : "left" };
        if (col === 4) cell.numFmt = QTY_FORMAT;
        if (col >= 5) cell.numFmt = AMOUNT_FORMAT;
      });

      stock += line.txtStock;
      value += line.txtStockValue;

      // ---- the Total of the item group ----
      if (branch.lines[index + 1]?.lkpItemGroupID !== line.lkpItemGroupID) addTotal("Total :", stock, value);
    }

    // ---- the Total of the branch ----
    if (sections) addTotal("Branch Total :", branch.totals.txtStock, branch.totals.txtStockValue);
  }

  // ---- the Grand Total row ----
  addTotal("Grand Total :", report.totals.txtStock, report.totals.txtStockValue);

  // the whole sheet in the report font (the table too, not only the title)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
