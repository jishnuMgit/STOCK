// RptSOAPdf.ts
// The Statement Of Account as a PDF (returned as a Blob; saveFile.ts saves it):
// A4 PORTRAIT, one section per account (each starts on a new page): company,
// heading, period, customer block, the transactions with Total, the ageing
// line (when asked), the statement note, bank details and "Prepared By".
// Column labels repeat on every page, page number top right, report info
// bottom right.
// Needs:  npm i jspdf jspdf-autotable
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  STOCK_DOCUMENT_PDF,
  registerReportPdfFont,
  stockDocumentTable,
} from "../../../common/reportPdf";
import { balanceWithDrCr, blankZero, money, type PrintReport } from "./RptSOARpt";

type RGB = [number, number, number];
const BLACK: RGB = [0, 0, 0];

const PAGE_W = 210; // A4 portrait, mm
const PAGE_H = 297;
const MARGIN = { top: 14, right: 10, bottom: 16, left: 12 };
const INFO_VERTICAL_PADDING = 0.96;
const BRANCH_INFO_GAP = 3.6;

// same column proportions as the printed page
const COL_PCT = [9, 9, 15, 24, 14, 14.5, 14.5]; // wide enough for the 14 px labels and a 6-figure amount, with the cell padding

// Arabic needs a font with Arabic letters. jsPDF cannot use the system fonts, so
// the file public/fonts/ArabicPdf.ttf (a small DejaVu Sans subset) is fetched
// once and embedded. Without it the PDF is still made, only without Arabic.
const bytesToBase64 = (buf: ArrayBuffer) => {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
};

let arabicFont: Promise<string | null> | null = null;
const loadArabicFont = (): Promise<string | null> => {
  if (!arabicFont) {
    arabicFont = fetch(`${import.meta.env.BASE_URL}fonts/ArabicPdf.ttf`)
      .then((r) => {
        if (!r.ok) throw new Error(`Arabic font not found (${r.status})`);
        return r.arrayBuffer();
      })
      .then(bytesToBase64)
      .catch((error) => {
        console.warn("SOA pdf:", error);
        arabicFont = null; // try again next time
        return null;
      });
  }
  return arabicFont;
};

export const buildSoaPdf = async (report: PrintReport): Promise<Blob> => {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const look = await registerReportPdfFont(doc, "inter"); // the font and the sizes of the look

  const fontData = await loadArabicFont();
  if (fontData) {
    doc.addFileToVFS("ArabicPdf.ttf", fontData);
    doc.addFont("ArabicPdf.ttf", "ArabicPdf", "normal");
  }
  const hasArabic = fontData !== null;
  const usable = PAGE_W - MARGIN.left - MARGIN.right;
  const centre = PAGE_W / 2;
  // room for the footer image (Footer.jpg) at the bottom of every page
  const FOOT_H = 18;
  const bottom = report.footerImage ? MARGIN.bottom + FOOT_H + 2 : MARGIN.bottom;
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  const columnStyles: Record<number, { cellWidth: number; halign?: "right" }> = {};
  COL_PCT.forEach((p, i) => {
    columnStyles[i] = {
      cellWidth: (p / 100) * usable,
      ...(i >= 4 ? { halign: "right" as const } : {}),
    };
  });

  // the Date column is never narrower than its longest date (plus the cell space): a narrower one cut the date ("05-Dec-...");
  // what it needs beyond its share is taken from the Description column
  doc.setFont(look.font, "normal");
  doc.setFontSize(look.size.pdfBody);
  const dateNeeded =
    Math.max(doc.getTextWidth("Date"), ...report.accounts.flatMap((acc) => acc.rows.map((r) => doc.getTextWidth(r.date)))) +
    2 * STOCK_DOCUMENT_PDF.cellPaddingX +
    1;
  if (dateNeeded > columnStyles[0].cellWidth) {
    columnStyles[3].cellWidth -= dateNeeded - columnStyles[0].cellWidth;
    columnStyles[0].cellWidth = dateNeeded;
  }

  // moves to a new page when the next block does not fit
  const ensureSpace = (y: number, needed: number) => {
    if (y + needed > PAGE_H - bottom) {
      doc.addPage();
      return MARGIN.top;
    }
    return y;
  };

  // y of the Branch line (the heading line when there is no branch) on the first page of every statement: "Page x of y" is
  // printed there; the other pages have it at the top right
  const pageLabelY = new Map<number, number>();

  report.accounts.forEach((a, idx) => {
    if (idx > 0) doc.addPage();
    let y = MARGIN.top;

    doc.setTextColor(0, 0, 0);
    // header: company name, address 1/2/4/3 and telephone on the left
    doc.setFont(look.font, "bold");
    doc.setFontSize(look.size.company);
    const companyName = a.company.name || report.coName;
    doc.text(companyName, MARGIN.left, (y += 4));
    const nameEnd = MARGIN.left + doc.getTextWidth(companyName); // where the English name ends (company font, bold)

    doc.setFont(look.font, "normal");
    doc.setFontSize(look.size.group);
    [...a.company.address, a.company.telephone]
      .filter((l) => l !== "")
      .forEach((l) => doc.text(l, MARGIN.left, (y += 5.2)));

    // the same header in Arabic on the right
    let arabicStart = PAGE_W - MARGIN.right;
    if (hasArabic) {
      const xr = PAGE_W - MARGIN.right;
      let ya = MARGIN.top + 4;
      doc.setFont("ArabicPdf", "normal");
      doc.setFontSize(look.size.company);
      if (a.company.nameAr) {
        doc.text(a.company.nameAr, xr, ya, { align: "right" });
        arabicStart = xr - doc.getTextWidth(a.company.nameAr); // where the Arabic name starts
      }
      doc.setFontSize(look.size.group);
      [...a.company.addressAr, a.company.telephone]
        .filter((l) => l !== "")
        .forEach((l) => doc.text(l, xr, (ya += 5.2), { align: "right" }));
      y = Math.max(y, ya);
      doc.setFont(look.font, "normal");
    }

    // company logo (Header_<CoID>.jpg) in the middle, fitted into 40 x 37 mm
    if (report.logo) {
      try {
        const p = doc.getImageProperties(report.logo);
        const s = Math.min(40 / p.width, 37 / p.height);
        const w = p.width * s;
        const h = p.height * s;
        // in the middle, but pushed to the right when the company name is long, so it never covers the name
        // (and kept clear of the Arabic name on the right)
        const x = Math.min(Math.max(centre - w / 2, nameEnd + 3), arabicStart - w - 2);
        doc.addImage(report.logo, "JPEG", Math.max(x, nameEnd + 3), MARGIN.top, w, h);
        y = Math.max(y, MARGIN.top + h);
      } catch {
        // an unreadable image is skipped
      }
    }

    doc.setFont(look.font, "bold");
    doc.setFontSize(look.size.heading);
    doc.text(report.heading1, centre, (y += 8), { align: "center" });
    doc.setFont(look.font, "normal");
    doc.setFontSize(look.size.columnHead ?? look.size.pdfBody);
    doc.text(report.heading2, centre, (y += 7), { align: "center" });
    if (report.branchLabel) {
      doc.setFontSize(look.size.group);
      doc.text(report.branchLabel, MARGIN.left, (y += 5));
    }
    pageLabelY.set(doc.getCurrentPageInfo().pageNumber, y);

    // customer block
    autoTable(doc, {
      theme: "plain",
      startY: y + (report.branchLabel ? BRANCH_INFO_GAP : 3),
      margin: { left: MARGIN.left, right: MARGIN.right },
      styles: {
        font: look.font,
        fontSize: look.size.pdfBody,
        cellPadding: { top: INFO_VERTICAL_PADDING, bottom: INFO_VERTICAL_PADDING, left: 0.8, right: 0.8 },
        textColor: BLACK,
      },
      tableWidth: usable,
      // the same columns as the printed page: the right-hand pair starts at 62% of the width and its value ends
      // at the right edge of the Balance column
      columnStyles: {
        // left: Customer ID / Customer Name / Division     right: Payment Terms / Credit Limit / Currency
        // the label has no right padding and the colon sits right after it
        0: { fontStyle: "bold", cellWidth: 24, cellPadding: { top: INFO_VERTICAL_PADDING, bottom: INFO_VERTICAL_PADDING, left: 0, right: 0 } },
        1: { halign: "left", cellWidth: 3, cellPadding: { top: INFO_VERTICAL_PADDING, bottom: INFO_VERTICAL_PADDING, left: 0, right: 0 } },
        2: { cellWidth: usable - 84 },
        3: { fontStyle: "bold", cellWidth: 24, cellPadding: { top: INFO_VERTICAL_PADDING, bottom: INFO_VERTICAL_PADDING, left: 0.8, right: 0 } },
        4: { halign: "left", cellWidth: 3, cellPadding: { top: INFO_VERTICAL_PADDING, bottom: INFO_VERTICAL_PADDING, left: 0, right: 0 } },
        // the right-hand block sits at the right edge; its values start right after the colon (30 mm fits the biggest Credit Limit: an integer column, 2,147,483,647.00)
        5: { halign: "left", cellWidth: 30, cellPadding: { top: INFO_VERTICAL_PADDING, bottom: INFO_VERTICAL_PADDING, left: 2, right: 0 } },
      },
      body: [
        ["Customer ID", ":", a.accountId, "Payment Terms", ":", `${a.paymentDays} DAYS`],
        ["Customer Name", ":", a.accountName, "Credit Limit", ":", money(a.creditLimit)],
        ["Division", ":", a.division, "Currency", ":", report.currency],
      ],
    });

    // transactions + Total
    autoTable(doc, {
      theme: "plain",
      startY: lastY() + 3,
      margin: {
        top: MARGIN.top,
        right: MARGIN.right,
        bottom,
        left: MARGIN.left,
      },
      tableWidth: usable,
      rowPageBreak: "avoid",
      showHead: "everyPage",
      // the stock look (common/reportPdf.ts, STOCK_DOCUMENT_PDF): the cell space, the thin light lines drawn once
      ...stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX),
      columnStyles,
      head: [
        ["Date", "Br. ID", "Doc. No.", "Description", "Debit", "Credit", "Balance"].map(
          (t, i) => ({
            content: t,
            styles: { halign: i >= 4 ? ("right" as const) : ("left" as const) },
          }),
        ),
      ],
      body: [
        ...a.rows.map((r) => [
          r.date,
          r.brId,
          r.docNo,
          r.description,
          blankZero(r.debit),
          blankZero(r.credit),
          balanceWithDrCr(r.balance),
        ]),
        [
          { content: "Total :", colSpan: 4, styles: { halign: "right" as const, fontStyle: "bold" as const } },
          { content: money(a.totalDebit), styles: { halign: "right" as const, fontStyle: "bold" as const } },
          { content: money(a.totalCredit), styles: { halign: "right" as const, fontStyle: "bold" as const } },
          { content: balanceWithDrCr(a.closing), styles: { halign: "right" as const, fontStyle: "bold" as const } },
        ],
      ],
    });

    y = lastY();

    // ageing line
    if (a.ageing) {
      y = ensureSpace(y + 5, 16);
      autoTable(doc, {
        theme: "plain",
        startY: y,
        margin: { left: MARGIN.left, right: MARGIN.right },
        ...(() => {
          const t = stockDocumentTable(look, STOCK_DOCUMENT_PDF.cellPaddingX, STOCK_DOCUMENT_PDF.cellPaddingX);
          return { ...t, styles: { ...t.styles, halign: "right" as const } };
        })(),
        head: [[...report.ageingHeadings, "Total"]],
        body: [[...a.ageing.buckets.map((v) => balanceWithDrCr(v)), balanceWithDrCr(a.ageing.total)]],
      });
      y = lastY();
    }

    // statement note
    doc.setFont(look.font, "normal");
    doc.setFontSize(look.size.small);
    const note = doc.splitTextToSize(report.statementNote, usable) as string[];
    // the room the note + bank details + "Prepared By" really need (not a fixed 40 mm), so they stay under the table
    // on the same page whenever they fit
    const bankHeight = a.bank.accountNo || a.bank.iban ? 3 + 5 * 4.2 + 3 : 0;
    y = ensureSpace(y + 6, note.length * 3.6 + 2 + bankHeight + 6 + 2);
    doc.text(note, MARGIN.left, y);
    y += note.length * 3.6 + 2;

    // bank details
    const b = a.bank;
    if (b.accountNo || b.iban) {
      doc.setFontSize(look.size.group);
      doc.setFont(look.font, "bold");
      doc.text("Please transfer to our below bank account :", MARGIN.left, (y += 3));
      doc.setFont(look.font, "normal");
      (
        [
          ["Account Name", b.beneficiary],
          ["Bank Name", [b.bankName, b.branch].filter(Boolean).join(" ")],
          ["Account Number", b.accountNo],
          ["IBAN", b.iban],
          ["SWIFT CODE", b.swift],
        ] as const
      ).forEach(([k, v]) => {
        y += 4.2;
        doc.text(k, MARGIN.left, y);
        doc.text(`: ${v}`, MARGIN.left + 32, y);
      });
      y += 3;
    }

    doc.setFontSize(look.size.group);
    doc.text(`Prepared By : ${report.userId}`, MARGIN.left, (y += 6));
  });

  // page numbers need the final page count, so they are added at the end
  const pages = doc.getNumberOfPages();
  doc.setFont(look.font, "normal");
  doc.setTextColor(0, 0, 0);
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    if (report.footerImage) {
      try {
        doc.addImage(
          report.footerImage,
          "JPEG",
          MARGIN.left,
          PAGE_H - MARGIN.bottom - FOOT_H,
          usable,
          FOOT_H,
        );
      } catch {
        // an unreadable image is skipped
      }
    }
    doc.setFontSize(look.size.pdfBody); // 11 px
    doc.text(`Page ${i} of ${pages}`, PAGE_W - MARGIN.right, pageLabelY.get(i) ?? MARGIN.top - 4, { align: "right" });
    doc.setFontSize(STOCK_DOCUMENT_PDF.footerSize); // "Printed : ..." in 9 px
    doc.text(`Printed By : ${report.reportInfo}`, PAGE_W - MARGIN.right, PAGE_H - MARGIN.bottom + 8, {
      align: "right",
    });
  }

  return doc.output("blob");
};