import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter, thin } from "../../../utils/reportStyle.js";
import type { AgeingRow } from "./RptAgeingReceivablesService.js";

// branch: set on every section when the report is run for All Branches (each branch is a page / a sheet of its own)
export type AgeingSection = { title: string; rows: AgeingRow[]; totals: number[]; branch?: string };

export type AgeingReport = {
  coName: string;
  heading: string;
  branch: string; // "" when the report is split into sections
  reportInfo: string;
  head: string[]; // 11 column labels, one row ("\n" = line break inside the cell)
  account?: string; // "GL Account : Y" - the line under the branch (one account)
  grouped?: boolean; // a block (title + rows + Total) for each GL account
  allAccounts?: boolean; // all GL accounts (All Branches then has no Grand Total sheet)
  byBranch?: boolean; // All Branches: one block (sheet) per branch, then the Grand Total of all branches
  sections: AgeingSection[];
  totals: number[]; // grand total
};

const AMOUNT = "#,##0;(#,##0);0";

// the sheet name: at most 31 characters, none of \ / ? * [ ] :
const sheetName = (name: string, used: Set<string>) => {
  const base = (name.replace(/[\\/?*[\]:]/g, " ").trim() || "Sheet").slice(0, 31);
  let n = base;
  for (let k = 2; used.has(n.toLowerCase()); k++) n = `${base.slice(0, 31 - String(k).length - 1)} ${k}`;
  used.add(n.toLowerCase());
  return n;
};

// one sheet: the titles, the column labels, then the blocks (a title + the rows + "Total :" for each GL account)
const addSheet = (
  wb: ExcelJS.Workbook,
  name: string,
  report: AgeingReport,
  sections: AgeingSection[],
  subTitle: string,
  showTitles: boolean,
  grand: { label: string; totals: number[] } | null,
) => {
  const ws = wb.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: 4 }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:4",
    },
  });

  ws.columns = [{ width: 16 }, { width: 40 }, ...Array.from({ length: 9 }, () => ({ width: 15 }))];

  const title = (row: number, value: string, level: "company" | "heading" | "group", center: boolean) => {
    ws.mergeCells(`A${row}:K${row}`);
    const cell = ws.getCell(`A${row}`);
    cell.value = value;
    cell.font = levelFont(level, false);
    if (center) cell.alignment = { horizontal: "center" };
  };
  title(1, report.coName, "company", true);
  title(2, report.heading, "heading", true);
  title(3, subTitle, "group", false);
  if (subTitle.includes("\n")) {
    ws.getRow(3).height = 30;
    ws.getCell("A3").alignment = { wrapText: true, vertical: "top" };
  }

  setPrintedFooter(ws, report.reportInfo);

  // ---- column labels (row 4, two lines in one cell) ----
  const headRow = ws.getRow(4);
  headRow.values = report.head;
  headRow.height = 32;
  headRow.eachCell({ includeEmpty: true }, (c, col) => {
    c.font = levelFont("columnHead", true);
    c.border = thin;
    c.alignment = { horizontal: col >= 3 ? "right" : "left", vertical: "bottom", wrapText: true };
  });

  const addTotal = (label: string, totals: number[]) => {
    const total = ws.addRow(["", label, ...totals]);
    total.eachCell({ includeEmpty: true }, (c, col) => {
      c.font = { bold: true };
      c.border = thin;
      if (col >= 2) c.alignment = { horizontal: "right" };
      if (col >= 3) c.numFmt = AMOUNT;
    });
  };

  for (const s of sections) {
    if (showTitles) {
      const g = ws.addRow([s.title]);
      ws.mergeCells(`A${g.number}:K${g.number}`);
      g.getCell(1).font = levelFont("group", false);
    }
    for (const r of s.rows) {
      const row = ws.addRow([r.accountId, r.accountName, ...r.amounts]);
      row.eachCell({ includeEmpty: true }, (c, col) => {
        c.border = thin;
        if (col >= 3) {
          c.numFmt = AMOUNT;
          c.alignment = { horizontal: "right" };
        }
      });
    }
    addTotal("Total :", s.totals);
  }

  if (grand) addTotal(grand.label, grand.totals);

  applyReportFont(ws);
};

const sumTotals = (list: number[][]) =>
  Array.from({ length: 9 }, (_, i) => Number(list.reduce((t, x) => t + (x[i] ?? 0), 0).toFixed(2)));

export const buildAgeingWorkbook = async (report: AgeingReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();

  if (report.byBranch) {
    // All Branches: a sheet for each branch (its GL account blocks, and a Branch Total when there are several), then one for all branches
    const used = new Set<string>();
    const order: string[] = [];
    for (const s of report.sections) if (!order.includes(s.branch ?? "")) order.push(s.branch ?? "");

    for (const b of order) {
      const own = report.sections.filter((s) => (s.branch ?? "") === b);
      addSheet(wb, sheetName(b, used), report, own, `Branch : ${b}`, true, own.length > 1 ? { label: "Branch Total :", totals: sumTotals(own.map((s) => s.totals)) } : null);
    }
    if (!report.allAccounts) {
      addSheet(wb, sheetName("Grand Total", used), report, [], "All Branches", false, { label: "Grand Total :", totals: report.totals });
    }
  } else {
    addSheet(
      wb,
      "Ageing of Receivables",
      report,
      report.sections,
      report.account ? `${report.branch}\n${report.account}` : report.branch,
      report.sections.length > 1 || !!report.grouped,
      report.sections.length > 1 ? { label: "Grand Total :", totals: report.totals } : null,
    );
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
};
