// RptBalConfirmationRpt.ts
// The printed Balance Confirmation (port of rptCustomerBalanceRpt): A4 PORTRAIT, one confirmation letter per customer,
// each on a page of its own: the company logo, Date / Messrs / Address, the letter, the reply slip.
// The positions are the ones of the VB report (its unit is 1/100 inch: header band 225, letter body 684 high), in Times New Roman.
// buildHtml is used by the print preview; printBalConfirmationReport sends the report to the printer (browser print
// dialog, hidden iframe - no pop-up).

import { esc } from "../../../common/printHtml";

export type BalConfirmationLetter = {
  accountId: string;
  accountName: string;
  address: string; // "city , street , Building # n , P O Box # n"
  balance: number; // debit - credit: positive = Dr, negative = Cr
};

// the letterhead (as the Receipt E-Print header): English / Arabic name + address lines
export type CompanyHeader = {
  nameEn: string;
  nameAr: string;
  addressEn: string[];
  addressAr: string[];
};

export type PrintReport = {
  coName: string;
  auditor?: { name: string; email: string }; // Set Auditor Info; "" = not configured (nothing is printed in its place)
  company?: CompanyHeader;
  logo: string; // data: URI, "" = none
  asOnDate: string; // dd-MMM-yyyy
  currency: string; // "SAR"
  reportInfo: string;
  letters: BalConfirmationLetter[];
};

// VB {0:#,#.00 Dr;#,#.00 Cr;0.00 Dr}: the absolute amount, Dr for zero or positive, Cr for negative
export const balanceText = (v: number) =>
  `${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${v < 0 ? "Cr" : "Dr"}`;

// the fixed words of the letter (as the VB report)
// the auditor comes from Set Auditor Info (tblcompany); a missing value prints nothing
export const auditorOf = (r: PrintReport) => ({
  name: (r.auditor?.name ?? "").trim(),
  email: (r.auditor?.email ?? "").trim(),
});
export const LINE = "_".repeat(82);
export const EMAIL_LABEL = "Email\u00a0:\u00a0"; // non-breaking: the label stays on the line of its address

// positions of the VB report, in its units (1/100 inch)
export const HEADER_H = 225; // the page header band: logo + Date / Messrs / Address
export const BODY_H = 575.375; // the letter body (detail band): taller than the VB report, for the signature / date rows moved down and apart
export const WIDTH = 731; // the whole printable width (A4 8.27in - 0.75in left - 0.2in right margin): the letter, its rows and the letterhead all use it
export const LOGO = { y: 15, w: 154, h: 100 }; // centred (39 mm wide, as the Receipt E-Print logo)
export const HEADER_W = WIDTH; // the letterhead uses the same full width
export const HDR_TOP = 5; // the letterhead block starts a little higher than the logo of the PDF: a long company name wraps in the narrow printed column and must stay clear of the Date line
export const SIGN_SHIFT = 40; // the bottom Date / Signature / Name of client rows, moved down for the physical signature
export const ADDRESS_TOP = 125; // the Date / Messrs / Address table, in the header band
export const ROW = 25;
export const SECOND_RULE = 455.375; // the lower of the two lines for exceptions (the upper one is at 420.375)
export const SIGN_GAP = 40; // from the Signature row down to the Name of client row
export const SIGN_W = 420; // the Signature / Name of client block (label + underline), ending at the right edge as the lines above
export const SIGN_LABEL_W = 110; // its label column: the colons and the underlines line up

const u = (n: number) => `${(n / 100).toFixed(3)}in`;

const row = (top: number, html: string, extra = "", cls = "") =>
  `<div class="r ${cls}" style="top:${u(top)};${extra}">${html}</div>`;

// English (left, LTR) | logo (centre) | Arabic (right, RTL). Built as the Statement of Account letterhead is (RptSOARpt.ts): an ordinary
// in-flow table, 3 cells of fixed width (the side cells equal, so the logo is centred on the page). An absolutely positioned grid
// here was painted as one solid black box by Chrome's print, hiding the company details.
const headerHtml = (r: PrintReport) => {
  const c = r.company;
  const side = (name: string, lines: string[]) =>
    `<div class="hn">${esc(name)}</div>${lines.map((x) => `<div>${esc(x)}</div>`).join("")}`;
  return `<table class="hdr"><tr>
    <td class="hdr-en">${side(c?.nameEn ?? "", c?.addressEn ?? [])}</td>
    <td class="hdr-logo">${r.logo ? `<img src="${r.logo}" />` : ""}</td>
    <td class="hdr-ar" dir="rtl">${side(c?.nameAr ?? "", c?.addressAr ?? [])}</td>
  </tr></table>`;
};

// a paragraph that wraps over the whole width / a full-width rule (the printed letter's own lines)
const para = (top: number, html: string) => `<div class="pp" style="top:${u(top)}">${html}</div>`;
const rule = (top: number) => `<div class="hl" style="top:${u(top)}"></div>`;
// a Signature / Name of client field: the label, then an underline filling the rest of the block
const signField = (label: string) => `<span class="sg"><span class="sl">${label} :</span><span class="su"></span></span>`;

const letterHtml = (r: PrintReport, l: BalConfirmationLetter, last: boolean) => {
  const aud = auditorOf(r);
  const bal = esc(balanceText(l.balance));
  const cur = esc(r.currency);
  const date = esc(r.asOnDate);
  const b = HEADER_H; // the body starts under the header band

  return `<section class="letter"${last ? ' style="page-break-after:auto;break-after:auto"' : ""}>
  ${headerHtml(r)}

  <div class="addr" style="top:${u(ADDRESS_TOP)}">
    <div class="ar"><span class="k">Date</span><span class="c">:</span><span class="v">${date}</span></div>
    <div class="ar"><span class="k">Messrs</span><span class="c">:</span><span class="v"><b>${esc(l.accountName)}</b></span></div>
    <div class="ar"><span class="k">Address</span><span class="c">:</span><span class="v">${esc(l.address)}</span></div>
  </div>

  ${row(b + 0, `<b>Subject : Balance Confirmation Letter</b>`)}
  ${row(b + 40, `Dear Sir,`)}

  ${para(b + 80, `In connection with the regular annual examination of our accounts, please confirm directly to our auditors,${aud.name ? ` <b>${esc(aud.name)} ,</b>` : ""} ${aud.email ? `<b>${EMAIL_LABEL}${esc(aud.email)}</b> ` : ""}the correctness of the balance of your account with us <b>${cur}</b> <span class="amt"><b>${bal}</b></span> as at ${date} .`)}

  ${para(b + 155, `This is not a request for payment, but we would be grateful if you could reply as soon as possible as the information is needed for audit purposes.`)}

  ${row(b + 225.375, `(Signed)`, `width:${u(110.4167)};text-align:center`)}
  ${rule(b + 265.375)}
  ${aud.name ? row(b + 300.375, `<b>To :   ${esc(aud.name)}</b>`) : ""}
  ${aud.email ? row(b + 325.375, `<b>${EMAIL_LABEL}${esc(aud.email)}</b>`) : ""}

  ${para(b + 375.375, `The balance of <b>${cur}</b> <span class="amt"><b>${bal}</b></span> shown as owed by us as on ${date} is correct, with the following exceptions:`)}
  ${rule(b + 420.375)}
  ${rule(b + SECOND_RULE)}

  ${row(b + 470.375 + SIGN_SHIFT, `<span>Date :_______________</span>${signField("Signature")}`, "display:flex;justify-content:space-between", "full")}
  ${row(b + 470.375 + SIGN_SHIFT + SIGN_GAP, `<span></span>${signField("Name of client")}`, "display:flex;justify-content:space-between", "full")}
</section>`;
};

export const buildHtml = (r: PrintReport) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Balance Confirmation</title>
<style>
  @page { size: A4 portrait; margin: 0.3in 0.2in 0.2in 0.75in; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; height: auto; background: #fff; }
  body { font: 12pt 'Times New Roman', Times, serif; color: #000;
         -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .letter { position: relative; width: ${u(WIDTH)}; height: ${u(HEADER_H + BODY_H)}; page-break-after: always; overflow: hidden; }
  /* between two customers the PREVIEW shows a band (as the Statement of Account's preview: it has no page breaks); a print / PDF page-breaks instead */
  .stmt-band { display: none; }
  @media screen { .stmt-band { display: block; margin: 14px -20px 14px -40px; padding: 6px 40px; background: #eef1f6; border-top: 1px dashed #8a97b0; border-bottom: 1px dashed #8a97b0; color: #44506a; font: 600 11px Inter, Arial, sans-serif; } }
  /* the letterhead: an in-flow table (as the Statement of Account's), white background, black text */
  .hdr { width: ${u(WIDTH)}; margin: ${u(HDR_TOP)} 0 0; border-collapse: collapse; table-layout: fixed; background: #fff; color: #000; }
  .hdr td { padding: 0; vertical-align: top; background: #fff; color: #000; font: 8.75pt/1.6 'Segoe UI', Tahoma, Arial, sans-serif; }
  .hdr-en { width: 38%; text-align: left; }
  .hdr-logo { width: 24%; text-align: center; }
  .hdr-ar { width: 38%; text-align: right; }
  .hdr .hn { font-size: 12.5pt; line-height: 1.3; }
  .hdr-logo img { max-width: ${u(LOGO.w)}; max-height: ${u(LOGO.h)}; }
  /* the print widths are fixed (the printable width of the A4 page), so the print does not depend on the size of the frame it is made from.
     Only the on-screen preview stretches to its window; it pads the body 40px left / 20px right: take 20px off the right so both gaps are 40px */
  @media screen { .letter { width: 100%; } .hdr, .r.full, .pp, .hl { width: calc(100% - 20px) !important; } }
  .r { position: absolute; left: 0; width: ${u(WIDTH)}; height: ${u(ROW)}; line-height: ${u(ROW)}; white-space: nowrap; }
  .pp { position: absolute; left: 0; width: ${u(WIDTH)}; line-height: ${u(ROW)}; }
  .r.full { width: ${u(WIDTH)}; }
  .hl { position: absolute; left: 0; width: ${u(WIDTH)}; height: ${u(19)}; border-bottom: 1px solid #000; }
  .addr { position: absolute; left: 0; width: ${u(WIDTH)}; font-size: 9.75pt; }
  .ar { display: flex; height: ${u(ROW)}; line-height: ${u(ROW)}; white-space: nowrap; }
  .ar .k { width: ${u(52.5)}; }
  .ar .c { width: ${u(17.7)}; }
  .ar .v { flex: 1; overflow: hidden; }
  .amt { display: inline-block; min-width: ${u(120)}; text-align: right; border-bottom: 1px solid #000; line-height: 1.2; vertical-align: baseline; padding: 0 2px; }
  .sg { display: flex; align-items: baseline; width: ${u(SIGN_W)}; }
  .sg .sl { width: ${u(SIGN_LABEL_W)}; padding-right: ${u(5)}; text-align: right; }
  .sg .su { flex: 1; border-bottom: 1px solid #000; }
</style>
</head>
<body>
${r.letters.map((l, i) => (i > 0 ? `<div class="stmt-band">Customer ${i + 1} of ${r.letters.length} : ${esc(l.accountId)} ${esc(l.accountName)}</div>` : "") + letterHtml(r, l, i === r.letters.length - 1)).join("\n")}
</body>
</html>`;

// The browser print dialog. The page is laid out in an iframe that is the size of an A4 page and is really on screen (painted, but
// behind the application: z-index below everything, pointer-events off), not hidden / 0 x 0 / off screen: a frame the browser never paints
// is the one whose text can come out of the print as solid black boxes, and whose size the percentage widths would be taken from.
// (The shared printHtmlDocument uses a 0 x 0 frame; this report prints from its own.)
// Before win.print(): the document is complete, the fonts and the logo have loaded, the letterhead really is white / black text, and the
// letters are measured (each must fit the printable height of an A4 page).
const A4_PRINTABLE_H_IN = 11.69 - 0.3 - 0.2; // @page: A4 minus the top and bottom margin

export const printBalConfirmationReport = (report: PrintReport): void => {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.tabIndex = -1;
  iframe.style.cssText =
    "position:fixed;left:0;top:0;width:210mm;height:297mm;border:0;background:#fff;z-index:-2147483647;pointer-events:none";
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    throw new Error("Could not open the print view");
  }

  // removed only when the printing is over (afterprint), or after a long while for a browser that never says so
  let removeTimer = 0;
  const cleanup = () => {
    window.clearTimeout(removeTimer);
    setTimeout(() => iframe.remove(), 500);
  };
  win.addEventListener("afterprint", cleanup);

  doc.open();
  doc.write(buildHtml(report));
  doc.close();

  const ready = async () => {
    // the document and the logo(s) completely loaded
    if (doc.readyState !== "complete") await new Promise<void>((r) => win.addEventListener("load", () => r(), { once: true }));
    await Promise.all(
      Array.from(doc.images).map((img) =>
        img.complete ? Promise.resolve() : new Promise<void>((r) => { img.onload = img.onerror = () => r(); }),
      ),
    );
    // the fonts the letter uses are really loaded (layout waits for them), then one painted frame
    try {
      await Promise.all([doc.fonts.load("8.75pt 'Segoe UI'"), doc.fonts.load("12pt 'Times New Roman'")]);
      await doc.fonts.ready;
    } catch {
      /* no font API: print with what is there */
    }
    await new Promise<void>((r) => win.requestAnimationFrame(() => win.requestAnimationFrame(() => r())));
  };

  const check = () => {
    // the letterhead: no background but white, text black (a rule of the page that was overridden would show here)
    doc.querySelectorAll<HTMLElement>(".hdr, .hdr *").forEach((el) => {
      const cs = win.getComputedStyle(el);
      const bg = cs.backgroundColor;
      if (bg !== "rgba(0, 0, 0, 0)" && bg !== "rgb(255, 255, 255)") {
        console.warn("Balance Confirmation: unexpected letterhead background", el.className, bg);
        el.style.setProperty("background", "#fff", "important");
      }
      if (el.tagName !== "IMG" && cs.color !== "rgb(0, 0, 0)") {
        console.warn("Balance Confirmation: unexpected letterhead text colour", el.className, cs.color);
        el.style.setProperty("color", "#000", "important");
      }
    });

    // every letter fits one A4 page (the letters are separated by page-break-after: always, one customer per page)
    const dpi = 96;
    doc.querySelectorAll<HTMLElement>(".letter").forEach((letter, i) => {
      const heightIn = letter.getBoundingClientRect().height / dpi;
      if (heightIn > A4_PRINTABLE_H_IN) console.warn("Balance Confirmation: letter " + (i + 1) + " is " + heightIn.toFixed(2) + "in high, more than one A4 page");
    });
  };

  void ready().then(() => {
    check();
    win.focus();
    win.print();
    removeTimer = window.setTimeout(() => iframe.remove(), 10 * 60 * 1000);
  });
};
