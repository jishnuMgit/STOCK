// RptBalConfirmationPdf.ts
// The Balance Confirmation as a PDF (returned as a Blob; saveFile.ts saves it): the same page as the printed report
// (RptBalConfirmationRpt.ts) - A4 portrait, one confirmation letter per customer, each on a page of its own, in the
// positions of the VB report (its unit is 1/100 inch). Times, the PDF's own font (the VB report uses Times New Roman).
import { jsPDF } from "jspdf";

import {
  ADDRESS_TOP,
  AUDITOR,
  AUDITOR_EMAIL,
  HEADER_H,
  LINE,
  LOGO,
  HEADER_W,
  ROW,
  SIGN_SHIFT,
  WIDTH,
  balanceText,
  type PrintReport,
} from "./RptBalConfirmationRpt";

const MM = 0.254; // mm per VB unit (1/100 inch)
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
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  doc.setTextColor(0, 0, 0);

  const x = (n: number) => LEFT + n * MM;
  const y = (n: number) => TOP + n * MM;

  // a row of text: the baseline sits in the lower part of the row (rows are 25 units = 6.35 mm high)
  const baseline = (top: number, size: number) => y(top) + (ROW * MM) / 2 + size * 0.1235;

  const font = (style: Style, size: number) => {
    doc.setFont("times", style);
    doc.setFontSize(size);
  };

  // pieces of text one after the other on a row; returns the x where the last one ends
  const run = (top: number, parts: { t: string; s?: Style }[], size = 12, left = 0) => {
    let cx = x(left);
    const by = baseline(top, size);
    for (const p of parts) {
      font(p.s ?? "normal", size);
      doc.text(p.t, cx, by);
      cx += doc.getTextWidth(p.t);
    }
    return cx;
  };

  const date = report.asOnDate;
  const header = await headerCanvas(report);

  report.letters.forEach((l, i) => {
    if (i > 0) doc.addPage();
    const bal = balanceText(l.balance);
    const b = HEADER_H;

    // ---- page header: logo, Date / Messrs / P.O. Box ----
    if (header) doc.addImage(header.toDataURL("image/jpeg", 0.95), "JPEG", x(0), y(LOGO.y), HEADER_W * MM, (header.height / header.width) * HEADER_W * MM);
    const kx = 52.5; // the colon / the value columns, as the printed page
    const vx = kx + 17.7;
    [
      { k: "Date", v: date, s: "normal" as Style },
      { k: "Messrs", v: l.accountName, s: "bold" as Style },
      { k: "P.O. Box", v: l.address, s: "normal" as Style },
    ].forEach((a, n) => {
      const top = ADDRESS_TOP + n * ROW;
      run(top, [{ t: a.k }], 9.75);
      run(top, [{ t: ":" }], 9.75, kx);
      run(top, [{ t: a.v, s: a.s }], 9.75, vx);
    });

    // ---- the letter ----
    run(b + 0, [{ t: "Subject : Balance Confirmation Letter", s: "bold" }]);
    run(b + 40, [{ t: "Dear Sir," }]);

    run(b + 80, [{ t: "In connection with the regular annual examination of our accounts, please confirm directly to" }]);
    run(b + 105, [{ t: "our auditors, " }, { t: `${AUDITOR} , Jeddah ,`, s: "bold" }]);
    run(b + 130, [{ t: `Email:- ${AUDITOR_EMAIL}`, s: "bold" }, { t: " the correctness of the balance of your account with us" }]);
    // "SAR" + the balance on a line + "as at <date> ." (the balance is underlined and right aligned in a 120-unit box)
    const amountBox = (top: number, from: number) => {
      font("bold", 12);
      const boxW = 120 * MM;
      const bx = from + doc.getTextWidth(" ");
      const by = baseline(top, 12);
      doc.text(bal, bx + boxW - doc.getTextWidth(bal) - 0.5, by);
      doc.setLineWidth(0.2);
      doc.line(bx, by + 1.3, bx + boxW, by + 1.3);
      return bx + boxW;
    };
    {
      const top = b + 155;
      const afterCur = run(top, [{ t: report.currency, s: "bold" }]);
      const end = amountBox(top, afterCur);
      font("normal", 12);
      doc.text(` as at ${date} .`, end, baseline(top, 12));
    }

    run(b + 195, [{ t: "This is not a request for payment, but we would be grateful if you could reply as soon as possible as the" }]);
    run(b + 220, [{ t: "information is needed for audit purposes." }]);

    // (Signed), centred in a 110-unit box
    font("normal", 12);
    doc.text("(Signed)", x(110.4167 / 2), baseline(b + 309.375, 12), { align: "center" });
    run(b + 359.375, [{ t: LINE }]);
    run(b + 409.375, [{ t: `To :   ${AUDITOR}`, s: "bold" }]);
    run(b + 434.375, [{ t: `Jeddah,   Email:- ${AUDITOR_EMAIL}`, s: "bold" }]);

    // ---- the reply slip ----
    {
      const top = b + 534.375;
      const afterThe = run(top, [{ t: "The balance of " }, { t: report.currency, s: "bold" }]);
      const end = amountBox(top, afterThe);
      font("normal", 12);
      doc.text(` shown as owed by us as on ${date} is correct, with`, end, baseline(top, 12));
    }
    run(b + 559.375, [{ t: "the following exceptions:" }]);
    run(b + 584.375, [{ t: LINE }]);
    run(b + 609.375, [{ t: LINE }]);

    // Date at the left edge; Signature / Name of client end at the right edge (the full width, as the printed page)
    font("normal", 12);
    const lineW = doc.getTextWidth("__________________");
    const lx = x(WIDTH) - lineW; // where the underline starts
    run(b + 634.375 + SIGN_SHIFT, [{ t: "Date :_______________" }]);
    doc.text("Signature : ", lx, baseline(b + 634.375 + SIGN_SHIFT, 12), { align: "right" });
    doc.text("__________________", lx, baseline(b + 634.375 + SIGN_SHIFT, 12));
    doc.text("Name of client : ", lx, baseline(b + 659.375 + SIGN_SHIFT, 12), { align: "right" });
    doc.text("__________________", lx, baseline(b + 659.375 + SIGN_SHIFT, 12));
  });

  return doc.output("blob");
};
