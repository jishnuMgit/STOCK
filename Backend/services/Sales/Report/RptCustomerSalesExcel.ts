// services/Sales/Report/RptCustomerSalesExcel.ts
// The Customer Sales report as an Excel file - the same layouts as the printed report (the old five reports):
//   Detailed         : Date / Doc. Type / Doc. No. / Item ID / Item Name / Unit / Qty. / Unit Price / Disc. Amt. /
//                      Total Price, a block per customer with its Total (Qty. and Total Price);
//   Summary1 Cash    : Phone / Customer Name / Amount, a block per account with its Total, then the Report Total;
//   Summary1 Credit  : Customer ID / Customer Name / Amount, then the Report Total;
//   Summary2         : Date / Document No. / Amount, a block per customer with its Total
//                      (Order By Amount: the biggest customer first, the phone on the block heading).
import ExcelJS from "exceljs";
import { addReportTitle, applyReportFont, levelFont, thin } from "../../../utils/reportStyle.js";

import type { CustomerSalesGroup, DetOrSum } from "./RptCustomerSalesService.js";

export type CustomerSalesReport = {
  rdgDetOrSum: DetOrSum;
  rdgCash: 0 | 1; // Summary1: 0 Cash, 1 Credit
  chkOrderByAmount: boolean; // Summary2: the biggest customer first, with the phone
  txtCoName: string;
  txtHeading: string;
  // "Branch : X" (Summary2, one branch), else ""
  txtBranch: string;
  // "<user>  dd/mm/yyyy hh:mm"
  txtReportInfo: string;
  groups: CustomerSalesGroup[];
  txtReportTotal: number;
};

const AMOUNT_FORMAT = "#,##0.00";
const QTY_FORMAT = "#,##0.000";

// the heading of a customer block: a cash customer is its name, a credit customer its ID and name
export const customerHeading = (g: CustomerSalesGroup, withPhone: boolean): string => {
  const who = g.blnCash ? `Customer :  ${g.txtCustomerName}` : `Customer : ${g.lkpCustomerID}   ${g.txtCustomerName}`;
  return withPhone ? `${who}       Phone : ${g.txtPhone}` : who;
};

const boxed = (row: ExcelJS.Row, numberFrom: number, formats: Record<number, string> = {}) => {
  row.eachCell({ includeEmpty: true }, (cell, col) => {
    cell.border = thin;
    cell.alignment = { horizontal: col >= numberFrom ? "right" : "left" };
    if (formats[col]) cell.numFmt = formats[col];
  });
};

const boldRight = (row: ExcelJS.Row) =>
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true };
    cell.alignment = { horizontal: "right" };
  });

export const buildCustomerSalesWorkbook = async (report: CustomerSalesReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const detailed = report.rdgDetOrSum === "D";

  const ws = wb.addWorksheet("Customer Sales", {
    pageSetup: {
      paperSize: 9,
      orientation: detailed ? "landscape" : "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // ---- the columns of the layout ----
  let labels: string[];
  let widths: number[];
  let firstNumber: number; // the first right-aligned column (1-based)

  if (detailed) {
    labels = ["Date", "Document No.", "Item ID", "Item Name", "Unit", "Qty.", "Unit Price", "Disc. Amt.", "Total Price"];
    widths = [12, 16, 20, 36, 8, 10, 12, 12, 14];
    firstNumber = 6;
  } else if (report.rdgDetOrSum === "S1") {
    labels = report.rdgCash === 0 ? ["Phone", "Customer Name", "Amount"] : ["Customer ID", "Customer Name", "Amount"];
    widths = [16, 44, 16];
    firstNumber = 3;
  } else {
    labels = ["Date", "Document No.", "Amount"];
    widths = [14, 30, 16];
    firstNumber = 3;
  }

  const columns = labels.length;
  ws.columns = widths.map((width) => ({ width }));

  addReportTitle(ws, report, report.txtBranch, columns, undefined, undefined, false);

  const head = ws.getRow(4);
  head.values = labels;
  head.eachCell((cell, col) => {
    cell.font = levelFont("columnHead", true);
    cell.border = thin;
    cell.alignment = { horizontal: col >= firstNumber ? "right" : "left" };
  });

  ws.views = [{ state: "frozen", ySplit: 4 }];
  ws.pageSetup.printTitlesRow = "1:4";

  const groupHeading = (value: string) => {
    const row = ws.addRow([value]);
    ws.mergeCells(row.number, 1, row.number, columns);
    row.getCell(1).font = levelFont("group", true);
    row.getCell(1).alignment = { horizontal: "left" };
  };

  const totalRow = (label: string, values: Record<number, number>, formats: Record<number, string>) => {
    const cells: (string | number)[] = Array(columns).fill("");
    cells[0] = label;
    for (const [col, value] of Object.entries(values)) cells[Number(col) - 1] = value;
    const row = ws.addRow(cells);
    ws.mergeCells(row.number, 1, row.number, firstNumber - 1);
    boxed(row, firstNumber, formats);
    boldRight(row);
  };

  // Summary1 Credit: one list, no customer blocks
  const blocks = !(report.rdgDetOrSum === "S1" && report.rdgCash === 1);

  for (const g of report.groups) {
    if (blocks) {
      groupHeading(
        report.rdgDetOrSum === "S1"
          ? `Customer : ${g.lkpCustomerID}   ${g.txtCustomerName}` // Summary1 Cash: the account
          : customerHeading(g, report.rdgDetOrSum === "S2" && report.chkOrderByAmount)
      );
    }

    for (const l of g.lines) {
      if (detailed) {
        const row = ws.addRow([
          l.txtDate, l.txtDocNo, l.lkpItemID, l.txtItemName, l.txtUnit,
          l.txtQty, l.txtUnitPrice, l.txtDiscAmt, l.txtAmount,
        ]);
        boxed(row, firstNumber, { 6: QTY_FORMAT, 7: AMOUNT_FORMAT, 8: AMOUNT_FORMAT, 9: AMOUNT_FORMAT });
      } else if (report.rdgDetOrSum === "S1") {
        const row = ws.addRow(
          report.rdgCash === 0
            ? [l.txtPhone, l.txtCustomerName, l.txtAmount]
            : [l.lkpCustomerID, l.txtCustomerName, l.txtAmount]
        );
        boxed(row, firstNumber, { 3: AMOUNT_FORMAT });
      } else {
        const row = ws.addRow([l.txtDate, l.txtDocNo, l.txtAmount]);
        boxed(row, firstNumber, { 3: AMOUNT_FORMAT });
      }
    }

    // ---- the Total of the block ----
    if (detailed) {
      totalRow("Total :", { 6: g.totals.txtQty, 9: g.totals.txtAmount }, { 6: QTY_FORMAT, 9: AMOUNT_FORMAT });
    } else if (blocks) {
      totalRow("Total :", { [columns]: g.totals.txtAmount }, { [columns]: AMOUNT_FORMAT });
    }
  }

  // ---- Summary1: the Report Total ----
  if (report.rdgDetOrSum === "S1") {
    totalRow("Report Total :", { [columns]: report.txtReportTotal }, { [columns]: AMOUNT_FORMAT });
  }

  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
