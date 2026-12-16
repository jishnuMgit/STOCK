// services/Finance/Report/RptSOAExcel.ts
// The Statement Of Account as an Excel file (one block per account, same
// columns as the printed report).
// Needs:  npm i exceljs
import ExcelJS from "exceljs";
import { applyReportFont, levelFont, setPrintedFooter } from "../../../../utils/reportStyle.js";
import type { SoaReportData } from "./RptSOAService.js";

export type SoaReport = SoaReportData & {
  coName: string;
  reportInfo: string; // "<user>  dd/mm/yyyy hh:mm"
  userId: string;
};

const BORDER_COLOR = { argb: "FFC7D1E4" };
const thin = {
  top: { style: "thin" as const, color: BORDER_COLOR },
  left: { style: "thin" as const, color: BORDER_COLOR },
  bottom: { style: "thin" as const, color: BORDER_COLOR },
  right: { style: "thin" as const, color: BORDER_COLOR },
};

const MONEY = "#,##0.00;-#,##0.00";
const BALANCE = '#,##0.00" Dr";#,##0.00" Cr";#,##0.00';
const INFO_ROW_HEIGHT = 18;

// ---- images (Header_<CoID>.jpg / Footer.jpg arrive as data: URIs) ----
type Img = { b64: string; w: number; h: number };

// width / height of a JPEG (read from its SOF marker)
const jpegSize = (buf: Buffer): { w: number; h: number } | null => {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
};

const toImg = (uri: string): Img | null => {
  if (!uri) return null;
  const b64 = uri.slice(uri.indexOf(",") + 1);
  const size = jpegSize(Buffer.from(b64, "base64"));
  return size ? { b64, ...size } : null;
};

const ROW_PX = 20; // default row height (15 pt)

export const buildSoaWorkbook = async (report: SoaReport): Promise<Buffer> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Statement Of Account", {
    pageSetup: {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  ws.columns = [
    { width: 13 }, // Date   (also the left label column of the info block; 20 px narrower, given to Description)
    { width: 6.5 }, // Br. ID
    { width: 17.3 }, // Document No.
    { width: 51.2 }, // Description
    { width: 17 }, // Debit
    { width: 17 }, // Credit (also the right label column of the info block)
    { width: 18 }, // Balance (also the right value column: fits 2,147,483,647.00, the biggest Credit Limit)
  ];

  const merged = (text: string, font: Partial<ExcelJS.Font>, align: "center" | "right" | "left") => {
    const r = ws.addRow([text]);
    ws.mergeCells(r.number, 1, r.number, 7);
    r.getCell(1).font = font;
    r.getCell(1).alignment = { horizontal: align };
    return r;
  };

  const logo = toImg(report.logo);
  const footer = toImg(report.footerImage);
  const logoId = logo ? wb.addImage({ base64: logo.b64, extension: "jpeg" }) : null;
  const footerId = footer ? wb.addImage({ base64: footer.b64, extension: "jpeg" }) : null;

  report.accounts.forEach((a, idx) => {
    // every customer starts on a new printed page
    if (idx > 0) ws.addRow([]).addPageBreak();
    const headerRow0 = ws.rowCount; // 0-based index of the first header row

    // header: English on the left, Arabic on the right (like the VB header)
    const pair = (left: string, right: string, font: Partial<ExcelJS.Font>) => {
      const r = ws.addRow([left, "", "", "", right]);
      ws.mergeCells(r.number, 1, r.number, 4); // English (A:D, so a long company name shows fully; the logo sits in the right part of D)
      ws.mergeCells(r.number, 5, r.number, 7); // Arabic
      r.getCell(1).font = font;
      r.getCell(5).font = font;
      r.getCell(1).alignment = { horizontal: "left" };
      r.getCell(5).alignment = { horizontal: "right", readingOrder: "rtl" };
      return r;
    };
    pair(a.company.name || report.coName, a.company.nameAr, levelFont("company", true));
    const rows = Math.max(a.company.address.length, a.company.addressAr.length);
    for (let i = 0; i < rows; i++) {
      pair(a.company.address[i] ?? "", a.company.addressAr[i] ?? "", levelFont("group", false)).height = 17; // a little space between the address lines
    }
    if (a.company.telephone) pair(a.company.telephone, a.company.telephone, levelFont("group", false));

    // company logo in the middle column, fitted into the header rows
    if (logo && logoId !== null) {
      const rowsHigh = Math.max(ws.rowCount - headerRow0, 5);
      const scale = Math.min(200 / logo.w, (rowsHigh * ROW_PX - 6) / logo.h);
      ws.addImage(logoId, {
        // 150 px into column D, so the logo starts after the company name (a col 3.x fraction counts only 1/10 of the column)
        tl: { nativeCol: 3, nativeColOff: 150 * 9525, nativeRow: headerRow0, nativeRowOff: 3 * 9525 } as unknown as ExcelJS.Anchor,
        ext: { width: logo.w * scale, height: logo.h * scale },
      });
    }
    merged(report.heading1, levelFont("heading", true), "center");
    ws.addRow([]).height = 6; // small gap between the two headings
    merged(report.heading2, levelFont("columnHead", false), "center");
    if (report.branchLabel) merged(report.branchLabel, levelFont("group", false), "left");
    ws.addRow([]).height = report.branchLabel ? 18 : 15;

    // left block : Customer ID / Customer Name / Division    (label in A, value in B:E)
    // right block: Payment Terms / Credit Limit / Currency   (label in F, value in G: at the right edge, next to the label)
    // the colon is part of the label text, so there is no gap before it
    const info = (l1: string, v1: string | number, l2: string, v2: string | number) => {
      const r = ws.addRow([`${l1} :`, v1, "", "", "", `${l2} :`, v2]);
      r.height = INFO_ROW_HEIGHT;
      ws.mergeCells(r.number, 2, r.number, 5); // left value
      r.getCell(1).font = levelFont("group", false);
      r.getCell(2).font = levelFont("group", false);
      r.getCell(6).font = levelFont("group", false);
      r.getCell(7).font = levelFont("group", false);
      r.getCell(1).alignment = { horizontal: "left" };
      r.getCell(2).alignment = { horizontal: "left" };
      r.getCell(6).alignment = { horizontal: "left" };
      r.getCell(7).alignment = { horizontal: "left" };
      return r;
    };
    info("Customer ID", a.accountId, "Payment Terms", `${a.paymentDays} DAYS`);
    info("Customer Name", a.accountName, "Credit Limit", a.creditLimit).getCell(7).numFmt = MONEY;
    info("Division", a.division, "Currency", report.currency);
    ws.addRow([]);

    const head = ws.addRow(["Date", "Br. ID", "Document No.", "Description", "Debit", "Credit", "Balance"]);
    head.eachCell((cell, col) => {
      cell.font = levelFont("columnHead", true);
      cell.border = thin;
      cell.alignment = { horizontal: col >= 5 ? "right" : "left" };
    });

    for (const r of a.rows) {
      const row = ws.addRow([
        r.date,
        r.brId,
        r.docNo,
        r.description,
        r.debit || 0,
        r.credit || 0,
        r.balance,
      ]);
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cell.border = thin;
        cell.alignment = {
          horizontal: col >= 5 ? "right" : "left",
          vertical: "middle",
          wrapText: col === 4,
        };
      });
      [5, 6].forEach((c) => (row.getCell(c).numFmt = MONEY));
      row.getCell(7).numFmt = BALANCE;
    }

    const tot = ws.addRow(["", "", "", "Total :", a.totalDebit, a.totalCredit, a.closing]);
    tot.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.font = { bold: true };
      cell.border = thin;
      cell.alignment = { horizontal: col >= 4 ? "right" : "left" };
    });
    [5, 6].forEach((c) => (tot.getCell(c).numFmt = MONEY));
    tot.getCell(7).numFmt = BALANCE;

    if (a.ageing) {
      ws.addRow([]);
      const h = ws.addRow([...report.ageingHeadings, "Total"]);
      h.eachCell({ includeEmpty: false }, (cell) => {
        cell.font = levelFont("columnHead", true);
        cell.border = thin;
        cell.alignment = { horizontal: "right" };
      });
      const v = ws.addRow([...a.ageing.buckets, a.ageing.total]);
      for (let c = 1; c <= 7; c++) {
        v.getCell(c).numFmt = BALANCE; // 1,643.00 Cr (the number stays a number, a credit is not shown with a minus)
        v.getCell(c).border = thin;
      }
    }

    ws.addRow([]);
    merged(report.statementNote, levelFont("small", false), "left");

    if (a.bank.accountNo || a.bank.iban) {
      merged("Please transfer to our below bank account :", levelFont("group", true), "left");
      (
        [
          ["Account Name", a.bank.beneficiary],
          ["Bank Name", `${a.bank.bankName} ${a.bank.branch}`.trim()],
          ["Account Number", a.bank.accountNo],
          ["IBAN", a.bank.iban],
          ["SWIFT CODE", a.bank.swift],
        ] as const
      ).forEach(([k, v]) => ws.addRow([k, `: ${v}`]));
    }
    ws.addRow([`Prepared By : ${report.userId}`]);

    // footer image (Footer.jpg) under every statement, across the table width
    if (footer && footerId !== null) {
      const width = 960;
      const height = Math.round((width * footer.h) / footer.w);
      const start0 = ws.rowCount;
      for (let i = 0; i < Math.ceil(height / ROW_PX) + 1; i++) ws.addRow([]);
      ws.addImage(footerId, { tl: { col: 0, row: start0 + 0.3 }, ext: { width, height } });
    }
  });

  // the user and the time: bottom right of every printed page
  setPrintedFooter(ws, report.reportInfo);

  // the whole sheet in the report font (a cell keeps its own size and bold)
  applyReportFont(ws);

  return Buffer.from(await wb.xlsx.writeBuffer());
};
