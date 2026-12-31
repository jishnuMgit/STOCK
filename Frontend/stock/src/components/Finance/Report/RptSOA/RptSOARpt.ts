// RptSOARpt.ts
// The printed Statement Of Account (port of rptSOARpt / rptSOAAgeRpt): A4 PORTRAIT, one
// section per account: company, heading, period, customer block, then
// Date / Br. ID / Document No. / Description / Debit / Credit / Balance,
// Total, the ageing line (when asked), the statement note, bank details and
// "Prepared By". "Page x / y" top right, "Printed By : user  date" bottom right.
// Opens the browser print dialog from a hidden iframe (no pop-up to block).
// The font and the sizes are the "inter" look of components/common/reportStyle.ts; the tables follow the stock look
// (11 px text, the light thin lines, "Printed By : ..." in 9 px at the bottom right).
import { cssStr, esc, printHtmlDocument } from "../../../common/printHtml";
import { REPORT_STYLE, STOCK_DOCUMENT_FOOTER_SIZE, reportLook } from "../../../common/reportStyle";

export type PrintRow = {
  date: string;
  brId: string;
  docType: string;
  docNo: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
};

export type PrintAccount = {
  accountId: string;
  accountName: string;
  paymentDays: string;
  creditLimit: number;
  division: string;
  company: {
    name: string;
    nameAr: string;
    address: string[]; // address 1, 2, 4, 3 (the order of the VB header)
    addressAr: string[];
    telephone: string;
  };
  bank: {
    beneficiary: string;
    bankName: string;
    branch: string;
    accountNo: string;
    iban: string;
    swift: string;
  };
  ageing: { total: number; buckets: number[] } | null;
  rows: PrintRow[];
  totalDebit: number;
  totalCredit: number;
  closing: number;
};

export type PrintReport = {
  logo: string; // data: URI, "" = none
  footerImage: string; // data: URI, "" = none
  coName: string;
  heading1: string;
  heading2: string;
  branchLabel: string;
  currency: string;
  statementNote: string;
  ageingHeadings: string[];
  reportInfo: string;
  userId: string;
  accounts: PrintAccount[];
};

/* the Credit Limit prints as a whole number (900,000); the stored value is untouched */
export const wholeMoney = (v: number | null) =>
  v == null
    ? ""
    : v.toLocaleString("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      });

export const money = (v: number | null) =>
  v == null
    ? ""
    : v.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
export const balanceWithDrCr = (v: number) =>
  `${money(Math.abs(v))}${v < 0 ? " Cr" : v > 0 ? " Dr" : ""}`;

const accountHtml = (r: PrintReport, a: PrintAccount, index: number, total: number) => {
  const last = index === total - 1;
  const b = a.bank;
  const c = a.company;
  const tel = c.telephone ? `<div>${esc(c.telephone)}</div>` : "";

  // data-stmt: what the Print Preview shows where this statement starts (it has no page breaks); a print ignores it
  const stmt = `Statement ${index + 1} of ${total} : ${a.accountId} ${a.accountName}`;

  return `<section class="acc" data-stmt="${esc(stmt)}" ${last ? 'style="page-break-after:auto"' : ""}>
  <table class="hdr"><tr>
    <td class="hl">
      <div class="coname">${esc(c.name || r.coName)}</div>
      ${c.address.map((l) => `<div>${esc(l)}</div>`).join("")}${tel}
    </td>
    <td class="hc">${r.logo ? `<img class="logo" src="${r.logo}" />` : ""}</td>
    <td class="hr" dir="rtl">
      <div class="coname">${esc(c.nameAr)}</div>
      ${c.addressAr.map((l) => `<div>${esc(l)}</div>`).join("")}${tel}
    </td>
  </tr></table>
  <div class="h1">${esc(r.heading1)}</div>
  <div class="h2">${esc(r.heading2)}</div>
  ${r.branchLabel ? `<div class="br">${esc(r.branchLabel)}</div>` : ""}

  <table class="info">
    <colgroup>
      <col style="width:92px" /><col style="width:10px" /><col />
      <col style="width:92px" /><col style="width:10px" /><col style="width:112px" />
    </colgroup>
    <tr><td class="k">Customer ID</td><td class="c">:</td><td>${esc(a.accountId)}</td>
        <td class="k">Payment Terms</td><td class="c">:</td><td class="v">${esc(a.paymentDays)} DAYS</td></tr>
    <tr><td class="k">Customer Name</td><td class="c">:</td><td>${esc(a.accountName)}</td>
        <td class="k">Credit Limit</td><td class="c">:</td><td class="v">${esc(wholeMoney(a.creditLimit))}</td></tr>
    <tr><td class="k">Division</td><td class="c">:</td><td>${esc(a.division)}</td>
        <td class="k">Currency</td><td class="c">:</td><td class="v">${esc(r.currency)}</td></tr>
  </table>

  <table class="grid">
    <colgroup>
      <col style="width:9%" /><col style="width:7%" />
      <col style="width:14.3%" /><col style="width:26.7%" />
      <col style="width:14%" /><col style="width:14.5%" /><col style="width:14.5%" />
    </colgroup>
    <thead>
      <tr>
        <th>Date</th><th>Br. ID</th><th>Document No.</th><th>Description</th>
        <th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th>
      </tr>
    </thead>
    <tbody>
      ${a.rows
        .map(
          (row) => `<tr>
        <td>${esc(row.date)}</td><td>${esc(row.brId)}</td>
        <td>${esc(row.docNo)}</td><td>${esc(row.description)}</td>
        <td class="r">${esc(money(row.debit))}</td>
        <td class="r">${esc(money(row.credit))}</td>
        <td class="r">${esc(balanceWithDrCr(row.balance))}</td>
      </tr>`,
        )
        .join("\n")}
      <tr class="tot">
        <td colspan="4" class="r">Total :</td>
        <td class="r">${esc(money(a.totalDebit))}</td>
        <td class="r">${esc(money(a.totalCredit))}</td>
        <td class="r">${esc(balanceWithDrCr(a.closing))}</td>
      </tr>
    </tbody>
  </table>

  ${
    a.ageing
      ? `<table class="age"><thead><tr>
      ${r.ageingHeadings.map((h) => `<th>${esc(h)}</th>`).join("")}<th>Total</th></tr></thead>
      <tbody><tr>${a.ageing.buckets.map((v) => `<td>${esc(balanceWithDrCr(v))}</td>`).join("")}
      <td>${esc(balanceWithDrCr(a.ageing.total))}</td></tr></tbody></table>`
      : ""
  }

  <div class="note">${esc(r.statementNote)}</div>

  ${
    b.accountNo || b.iban
      ? `<div class="bank"><div class="bt">Please transfer to our below bank account :</div>
    <table>
      <tr><td>Account Name</td><td>: ${esc(b.beneficiary)}</td></tr>
      <tr><td>Bank Name</td><td>: ${esc([b.bankName, b.branch].filter(Boolean).join(" "))}</td></tr>
      <tr><td>Account Number</td><td>: ${esc(b.accountNo)}</td></tr>
      <tr><td>IBAN</td><td>: ${esc(b.iban)}</td></tr>
      <tr><td>SWIFT CODE</td><td>: ${esc(b.swift)}</td></tr>
    </table></div>`
      : ""
  }
  <div class="by">Prepared By : ${esc(r.userId)}</div>
  ${r.footerImage ? `<img class="foot" src="${r.footerImage}" />` : ""}
</section>`;
};

export const buildHtml = (r: PrintReport) => {
  // the font and the sizes come from the shared look (components/common/reportStyle.ts)
  const { css, size } = reportLook("inter");
  const font = css.family;
  const lineColor = "#e2e8f2"; // the light line of the stock look (a whole 1 px)

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(r.heading1)}</title>
<style>${css.importCss}
  @page {
    size: A4 portrait;
    margin: 12mm 10mm 14mm 12mm;
    @top-right    { content: "Page " counter(page) " of " counter(pages); font: 11px ${font}; }
    @bottom-right { content: "Printed By : ${cssStr(r.reportInfo)}"; font: ${STOCK_DOCUMENT_FOOTER_SIZE} ${font}; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 11px ${font}; color: #000;
         -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .acc { page-break-after: always; }
  .hdr { margin-bottom: 6px; }
  .hl, .hr { width: 40%; vertical-align: top; font-size: 11px; line-height: 1.7; }  /* a little space between the address lines */
  .hl { text-align: left; } .hr { text-align: right; }
  .hc { width: 20%; text-align: center; vertical-align: top; }
  .logo { max-width: 154px; max-height: 140px; }
  .foot { display: block; width: 100%; height: 80px; margin-top: 10px; }
  .coname { font-size: ${size.company}pt; font-weight: bold; }
  .h1   { font-size: ${size.heading}pt; font-weight: bold; text-align: center; margin-top: 8px; margin-bottom: 4px; }
  .h2   { font-size: 11px; text-align: center; margin-bottom: 6px; }
  .br   { margin-bottom: 4.8px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  thead { display: table-header-group; }            /* header repeats on every page */
  tr { page-break-inside: avoid; }
  /* the columns of the block follow the grid below: the right-hand pair starts at 62% of the width (room for a long customer name) and its value ends at the right edge of the Balance column */
  .info { margin-bottom: 8px; }
  .info td { padding: 3px 4px; vertical-align: top; overflow-wrap: anywhere; }
  .info .k { padding-right: 0; }                                       /* fixed label width: the colon sits right after the label */
  .info tr td:first-child { padding-left: 0; }               /* lines up with the Branch line above */
  .info .c { text-align: left; padding: 3px 0; }
  .info .v { text-align: left; padding-left: 8px; }          /* the right-hand block sits at the right edge; its values start right after the colon (112 px fits the biggest Credit Limit: an integer column, 2,147,483,647.00) */
  th { border: 1px solid ${lineColor}; height: ${REPORT_STYLE.html.rowHeight}px; font-size: 11px;
       padding: 0 ${REPORT_STYLE.html.cellPaddingX}px; font-weight: normal; text-align: left; }
  .grid td { border: 1px solid ${lineColor}; border-top: 0; height: ${REPORT_STYLE.html.rowHeight}px; padding: 2px ${REPORT_STYLE.html.cellPaddingX}px; font-size: 11px;
             vertical-align: middle; overflow-wrap: anywhere; }
  .r { text-align: right; }
  .tot td { font-weight: bold; border-top: 1px solid ${lineColor}; }
  .age { margin-top: 12px; }
  .age th, .age td { border: 1px solid ${lineColor}; padding: 3px ${REPORT_STYLE.html.cellPaddingX}px; text-align: right; }
  .age td { font-size: 11px; }
  .note { margin-top: 12px; font-size: 11px; }
  .bank { margin-top: 8px; page-break-inside: avoid; }
  .bank .bt { font-weight: bold; }
  .bank table { width: auto; table-layout: auto; }
  .bank td { padding: 1px 12px 1px 0; }
  .by { margin-top: 12px; }
</style>
</head>
<body>
${r.accounts.map((a, i) => accountHtml(r, a, i, r.accounts.length)).join("\n")}
</body>
</html>`;
};

export const printSoaReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
