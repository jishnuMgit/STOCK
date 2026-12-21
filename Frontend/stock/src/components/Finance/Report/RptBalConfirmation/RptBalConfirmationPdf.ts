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
  ROW,
  WIDTH,
  balanceText,
  type PrintReport,
} from "./RptBalConfirmationRpt";

const MM = 0.254; // mm per VB unit (1/100 inch)
const LEFT = 0.75 * 25.4; // the page's left margin, as the VB report (0.75 in)
const TOP = 0.3 * 25.4;

type Style = "normal" | "bold";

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

  report.letters.forEach((l, i) => {
    if (i > 0) doc.addPage();
    const bal = balanceText(l.balance);
    const b = HEADER_H;

    // ---- page header: logo, Date / Messrs / P.O. Box ----
    if (report.logo) {
      try {
        const p = doc.getImageProperties(report.logo);
        const s = Math.min(LOGO.w / p.width, LOGO.h / p.height);
        doc.addImage(report.logo, "JPEG", x(0), y(LOGO.y), p.width * s * MM, p.height * s * MM);
      } catch {
        /* an unreadable logo: the letter prints without it */
      }
    }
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

    const q = WIDTH / 4;
    run(b + 634.375, [{ t: "Date :_______________" }]);
    font("normal", 12);
    doc.text("Signature : ", x(q * 3), baseline(b + 634.375, 12), { align: "right" });
    run(b + 634.375, [{ t: "__________________" }], 12, q * 3);
    doc.text("Name of client : ", x(q * 3), baseline(b + 659.375, 12), { align: "right" });
    run(b + 659.375, [{ t: "__________________" }], 12, q * 3);
  });

  return doc.output("blob");
};
