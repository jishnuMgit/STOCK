// RptBalConfirmationRpt.ts
// The printed Balance Confirmation (port of rptCustomerBalanceRpt): A4 PORTRAIT, one confirmation letter per customer,
// each on a page of its own: the company logo, Date / Messrs / P.O. Box, the letter, the reply slip.
// The positions are the ones of the VB report (its unit is 1/100 inch: header band 225, letter body 684 high), in Times New Roman.
// buildHtml is used by the print preview; printBalConfirmationReport sends the report to the printer (browser print
// dialog, hidden iframe - no pop-up).

import { esc, printHtmlDocument } from "../../../common/printHtml";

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
export const AUDITOR = "H. Serafi & S. Ahmed certified accountants";
export const AUDITOR_EMAIL = "hosam@serafiaudit.com";
export const LINE = "_".repeat(82);

// positions of the VB report, in its units (1/100 inch)
export const HEADER_H = 225; // the page header band: logo + Date / Messrs / P.O. Box
export const BODY_H = 724.375; // the letter body (detail band): 40 units taller than the VB report, for the signature / date rows moved down
export const WIDTH = 731; // the whole printable width (A4 8.27in - 0.75in left - 0.2in right margin): the letter, its rows and the letterhead all use it
export const LOGO = { y: 15, w: 154, h: 100 }; // centred (39 mm wide, as the Receipt E-Print logo)
export const HEADER_W = WIDTH; // the letterhead uses the same full width
export const SIGN_SHIFT = 40; // the bottom Date / Signature / Name of client rows, moved down for the physical signature
export const ADDRESS_TOP = 125; // the Date / Messrs / P.O. Box table, in the header band
export const ROW = 25;

const u = (n: number) => `${(n / 100).toFixed(3)}in`;

const row = (top: number, html: string, extra = "", cls = "") =>
  `<div class="r ${cls}" style="top:${u(top)};${extra}">${html}</div>`;

// English (left, LTR) | logo (centre) | Arabic (right, RTL), as the Receipt E-Print header: the side columns are equal (1fr), so the logo stays centred
const headerHtml = (r: PrintReport) => {
  const c = r.company;
  const side = (cls: string, name: string, lines: string[]) =>
    `<div class="${cls}"><div class="hn">${esc(name)}</div>${lines.map((x) => `<div>${esc(x)}</div>`).join("")}</div>`;
  return `<div class="hdr" style="top:${u(LOGO.y)};height:${u(LOGO.h + 10)}">
    ${side("hdr-en", c?.nameEn ?? "", c?.addressEn ?? [])}
    <div class="hdr-logo">${r.logo ? `<img src="${r.logo}" />` : ""}</div>
    ${side("hdr-ar", c?.nameAr ?? "", c?.addressAr ?? [])}
  </div>`;
};

const letterHtml = (r: PrintReport, l: BalConfirmationLetter) => {
  const bal = esc(balanceText(l.balance));
  const cur = esc(r.currency);
  const date = esc(r.asOnDate);
  const b = HEADER_H; // the body starts under the header band

  return `<section class="letter">
  ${headerHtml(r)}

  <div class="addr" style="top:${u(ADDRESS_TOP)}">
    <div class="ar"><span class="k">Date</span><span class="c">:</span><span class="v">${date}</span></div>
    <div class="ar"><span class="k">Messrs</span><span class="c">:</span><span class="v"><b>${esc(l.accountName)}</b></span></div>
    <div class="ar"><span class="k">P.O. Box</span><span class="c">:</span><span class="v">${esc(l.address)}</span></div>
  </div>

  ${row(b + 0, `<b>Subject : Balance Confirmation Letter</b>`)}
  ${row(b + 40, `Dear Sir,`)}

  ${row(b + 80, `In connection with the regular annual examination of our accounts, please confirm directly to`)}
  ${row(b + 105, `our auditors, <b>${esc(AUDITOR)} , Jeddah ,</b>`)}
  ${row(b + 130, `<b>Email:- ${esc(AUDITOR_EMAIL)}</b> the correctness of the balance of your account with us`)}
  ${row(b + 155, `<b>${cur}</b> <span class="amt"><b>${bal}</b></span> as at ${date} .`)}

  ${row(b + 195, `This is not a request for payment, but we would be grateful if you could reply as soon as possible as the`)}
  ${row(b + 220, `information is needed for audit purposes.`)}

  ${row(b + 309.375, `(Signed)`, `width:${u(110.4167)};text-align:center`)}
  ${row(b + 359.375, LINE)}
  ${row(b + 409.375, `<b>To :   ${esc(AUDITOR)}</b>`)}
  ${row(b + 434.375, `<b>Jeddah,   Email:- ${esc(AUDITOR_EMAIL)}</b>`)}

  ${row(b + 534.375, `The balance of <b>${cur}</b> <span class="amt"><b>${bal}</b></span> shown as owed by us as on ${date} is correct, with`)}
  ${row(b + 559.375, `the following exceptions:`)}
  ${row(b + 584.375, LINE)}
  ${row(b + 609.375, LINE)}

  ${row(b + 634.375 + SIGN_SHIFT, `<span>Date :_______________</span><span><span>Signature : </span><span>__________________</span></span>`, "width:100%;display:flex;justify-content:space-between", "full")}
  ${row(b + 659.375 + SIGN_SHIFT, `<span></span><span><span>Name of client : </span><span>__________________</span></span>`, "width:100%;display:flex;justify-content:space-between", "full")}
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
  body { margin: 0; font: 12pt 'Times New Roman', Times, serif; color: #000;
         -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .letter { position: relative; width: 100%; height: ${u(HEADER_H + BODY_H)}; page-break-after: always; overflow: hidden; }
  .letter:last-child { page-break-after: auto; }
  .hdr { position: absolute; left: 0; width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); column-gap: 2mm;
         font: 8.75pt/1.45 'Segoe UI', Tahoma, Arial, sans-serif; white-space: nowrap; }
  /* the preview pads the body 40px left / 20px right: take 20px off the right so both gaps are 40px (print has no such padding) */
  @media screen { .hdr, .r.full { width: calc(100% - 20px) !important; } }
  .hdr-ar { direction: rtl; text-align: right; }
  .hdr-en { direction: ltr; text-align: left; }
  .hdr .hn { font-size: 12.5pt; line-height: 1.3; white-space: normal; }
  .hdr-logo { display: flex; justify-content: center; align-items: flex-start; }
  .hdr-logo img { width: ${u(LOGO.w)}; height: ${u(LOGO.h)}; object-fit: contain; }
  .r { position: absolute; left: 0; width: ${u(WIDTH)}; height: ${u(ROW)}; line-height: ${u(ROW)}; white-space: nowrap; }
  .addr { position: absolute; left: 0; width: ${u(WIDTH)}; font-size: 9.75pt; }
  .ar { display: flex; height: ${u(ROW)}; line-height: ${u(ROW)}; white-space: nowrap; }
  .ar .k { width: ${u(52.5)}; }
  .ar .c { width: ${u(17.7)}; }
  .ar .v { flex: 1; overflow: hidden; }
  .amt { display: inline-block; min-width: ${u(120)}; text-align: right; border-bottom: 1px solid #000; line-height: 1.2; vertical-align: baseline; padding: 0 2px; }
</style>
</head>
<body>
${r.letters.map((l) => letterHtml(r, l)).join("\n")}
</body>
</html>`;

export const printBalConfirmationReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
