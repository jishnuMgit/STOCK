// RptBalConfirmationPdf.ts
// The Balance Confirmation as a PDF (returned as a Blob; saveFile.ts saves it): the same page as the printed report
// (RptBalConfirmationRpt.ts) - A4 portrait, one confirmation letter per customer, each on a page of its own, in the
// positions of the VB report (its unit is 1/100 inch). Times, the PDF's own font (the VB report uses Times New Roman).
import { jsPDF } from "jspdf";

import {
  ADDRESS_TOP,
  auditorOf,
  EMAIL_LABEL,
  HEADER_H,
  LOGO,
  HEADER_W,
  ROW,
  SECOND_RULE,
  SIGN_GAP,
  SIGN_INSET,
  SIGN_SHIFT,
  WIDTH,
  balanceText,
  type PrintReport,
} from "./RptBalConfirmationRpt";

const MM = 0.254; // mm per VB unit (1/100 inch)
const PAGE_W_MM = 210; // A4 width
const PAGE_H_MM = 279.4; // US Letter height (11 in)
const LEFT = 0.75 * 25.4; // the page's left margin, as the VB report (0.75 in)
const TOP = 0.3 * 25.4;

type Style = "normal" | "bold";

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

// the letterhead drawn on a canvas (jsPDF's own fonts have no Arabic): English (left) | logo (centre) | Arabic (right, RTL)
const headerCanvas = async (report: PrintReport): Promise<HTMLCanvasElement | null> => {
  const SCALE = 4; // pixels per VB unit
  const w = HEADER_W * SCALE;
  const h = (LOGO.h + 10) * SCALE;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // the canvas starts transparent and the header goes into the PDF as a JPEG, which has no transparency: every transparent
  // pixel would become BLACK (the black blocks beside the logo, hiding the black company text). Paint it white first.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);

  const pt = (n: number) => (n * 100 * SCALE) / 72; // font size (pt) -> canvas pixels (1 unit = 0.01 in = SCALE px)
  const logoW = LOGO.w * SCALE;
  const sideW = (w - logoW) / 2;
  const gap = 2 * (100 / 25.4) * SCALE; // 2 mm column gap

  const c = report.company;
  ctx.fillStyle = "#000";
  ctx.textBaseline = "top";

  const side = (name: string, lines: string[], rtl: boolean) => {
    const x = rtl ? w : 0;
    ctx.direction = rtl ? "rtl" : "ltr";
    ctx.textAlign = rtl ? "right" : "left";
    let y = 0;
    ctx.font = `${pt(12.5)}px "Segoe UI", Tahoma, Arial, sans-serif`;
    ctx.fillText(name, x, y, sideW - gap);
    y += pt(12.5) * 1.5;
    ctx.font = `${pt(8.75)}px "Segoe UI", Tahoma, Arial, sans-serif`;
    for (const line of lines) {
      ctx.fillText(line, x, y, sideW - gap);
      y += pt(8.75) * 1.45;
    }
  };
  if (c) {
    side(c.nameAr, c.addressAr, true);
    side(c.nameEn, c.addressEn, false);
  }

  if (report.logo) {
    const img = await loadImage(report.logo);
    if (img) {
      const s = Math.min(logoW / img.width, (LOGO.h * SCALE) / img.height);
      ctx.drawImage(img, sideW + (logoW - img.width * s) / 2, 0, img.width * s, img.height * s);
    }
  }
  return canvas;
};

export const buildBalConfirmationPdf = async (report: PrintReport): Promise<Blob> => {
  // the page: A4's width and US Letter's height - the part both papers share. Print sends this PDF to the printer
  // (ReportPreview -> printPdfBlob): a full A4 page (297 mm) printed at 100 % on Letter paper (279.4 mm) spills a blank strip
  // onto a 2nd sheet. The letter ends at about 242 mm, so nothing moves or is cut, and it is one sheet on A4 or Letter.
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: [PAGE_W_MM, PAGE_H_MM] });
  doc.setTextColor(0, 0, 0);

  const x = (n: number) => LEFT + n * MM;
  const y = (n: number) => TOP + n * MM;

  // a row of text: the baseline sits in the lower part of the row (rows are 25 units = 6.35 mm high)
  const baseline = (top: number, size: number) => y(top) + (ROW * MM) / 2 + size * 0.1235;

  const font = (style: Style, size: number) => {
    doc.setFont("times", style);
    doc.setFontSize(size);
  };

  // jsPDF mis-measures a non-breaking space: it is measured and drawn as an ordinary one
  const plain = (t: string) => t.replace(/\u00a0/g, " ");

  // pieces of text one after the other on a row; returns the x where the last one ends
  const run = (top: number, parts: { t: string; s?: Style }[], size = 12, left = 0) => {
    let cx = x(left);
    const by = baseline(top, size);
    for (const p of parts) {
      font(p.s ?? "normal", size);
      doc.text(plain(p.t), cx, by);
      cx += doc.getTextWidth(plain(p.t));
    }
    return cx;
  };

  const date = report.asOnDate;

  // a paragraph that wraps over the full width (bold pieces and the underlined balance box included), one row per line
  type Piece = { t?: string; s?: Style; box?: string };
  const flow = (top: number, pieces: Piece[]) => {
    const maxX = WIDTH * MM;
    let cx = 0;
    let line = 0;
    for (const p of pieces) {
      if (p.box !== undefined) {
        const w = 120 * MM;
        if (cx + w > maxX && cx > 0) {
          cx = 0;
          line += 1;
        }
        font("bold", 12);
        const by = baseline(top + line * ROW, 12);
        doc.text(p.box, x(0) + cx + w - doc.getTextWidth(p.box) - 0.5, by);
        doc.setLineWidth(0.2);
        doc.line(x(0) + cx, by + 1.3, x(0) + cx + w, by + 1.3);
        cx += w;
        continue;
      }
      font(p.s ?? "normal", 12);
      for (const seg of (p.t ?? "").match(/ +|[^ ]+/g) ?? []) {
        const w = doc.getTextWidth(plain(seg));
        const space = /^\s/.test(seg);
        if (!space && cx + w > maxX && cx > 0) {
          cx = 0;
          line += 1;
        }
        if (space && cx === 0) continue; // no space at the start of a line
        if (!space) doc.text(plain(seg), x(0) + cx, baseline(top + line * ROW, 12));
        cx += w;
      }
    }
  };
  const rule = (top: number) => {
    doc.setLineWidth(0.2);
    doc.line(x(0), baseline(top, 12) + 0.7, x(WIDTH), baseline(top, 12) + 0.7);
  };
  const header = await headerCanvas(report);

  report.letters.forEach((l, i) => {
    if (i > 0) doc.addPage();
    const bal = balanceText(l.balance);
    const aud = auditorOf(report);
    const b = HEADER_H;

    // ---- page header: logo, Date / Messrs / Address ----
    if (header) doc.addImage(header.toDataURL("image/jpeg", 0.95), "JPEG", x(0), y(LOGO.y), HEADER_W * MM, (header.height / header.width) * HEADER_W * MM);
    const kx = 52.5; // the colon / the value columns, as the printed page
    const vx = kx + 17.7;
    [
      { k: "Date", v: date, s: "normal" as Style },
      { k: "Messrs", v: l.accountName, s: "bold" as Style },
      { k: "Address", v: l.address, s: "normal" as Style },
    ].forEach((a, n) => {
      const top = ADDRESS_TOP + n * ROW;
      run(top, [{ t: a.k }], 9.75);
      run(top, [{ t: ":" }], 9.75, kx);
      run(top, [{ t: a.v, s: a.s }], 9.75, vx);
    });

    // ---- the letter ----
    run(b + 0, [{ t: "Subject : Balance Confirmation Letter", s: "bold" }]);
    run(b + 40, [{ t: "Dear Sir," }]);

    flow(b + 80, [
      { t: "In connection with the regular annual examination of our accounts, please confirm directly to our auditors," },
      ...(aud.name ? [{ t: ` ${aud.name} ,`, s: "bold" as Style }] : []),
      { t: " " },
      ...(aud.email ? [{ t: `${EMAIL_LABEL}${aud.email}`, s: "bold" as Style }, { t: " " }] : []),
      { t: "the correctness of the balance of your account with us " },
      { t: report.currency, s: "bold" },
      { t: " " },
      { box: bal },
      { t: ` as at ${date} .` },
    ]);

    flow(b + 155, [
      { t: "This is not a request for payment, but we would be grateful if you could reply as soon as possible as the information is needed for audit purposes." },
    ]);

    // (Signed), centred in a 110-unit box
    font("normal", 12);
    doc.text("(Signed)", x(110.4167 / 2), baseline(b + 225.375, 12), { align: "center" });
    rule(b + 265.375);
    if (aud.name) run(b + 300.375, [{ t: `To :   ${aud.name}`, s: "bold" }]);
    if (aud.email) run(b + 325.375, [{ t: `${EMAIL_LABEL}${aud.email}`, s: "bold" }]);

    // ---- the reply slip ----
    flow(b + 375.375, [
      { t: "The balance of " },
      { t: report.currency, s: "bold" },
      { t: " " },
      { box: bal },
      { t: ` shown as owed by us as on ${date} is correct, with the following exceptions:` },
    ]);
    rule(b + 420.375);
    rule(b + SECOND_RULE);

    // Date at the left edge; Signature / Name of client end SIGN_INSET before the right edge (as the printed page)
    font("normal", 12);
    const lineW = doc.getTextWidth("__________________");
    const lx = x(WIDTH - SIGN_INSET) - lineW; // where the underline starts
    run(b + 470.375 + SIGN_SHIFT, [{ t: "Date :_______________" }]);
    doc.text("Signature : ", lx, baseline(b + 470.375 + SIGN_SHIFT, 12), { align: "right" });
    doc.text("__________________", lx, baseline(b + 470.375 + SIGN_SHIFT, 12));
    doc.text("Name of client : ", lx, baseline(b + 470.375 + SIGN_SHIFT + SIGN_GAP, 12), { align: "right" });
    doc.text("__________________", lx, baseline(b + 470.375 + SIGN_SHIFT + SIGN_GAP, 12));
  });

  return doc.output("blob");
};
