/* =========================================================
   PDF/A3 page of an INV / INVR / DN document: a server-side copy of the Invoice Print
   (Frontend/stock/src/components/Transaction/Invoice/InvoicePrint.tsx) and, for
   INVR, of the Credit Note Print (.../CreditNote/CreditNotePrint.tsx), fed by
   the same data (dbo.sp_rpttaxinvprint -> mapInvoiceRows). DN is the Debit Note
   Print (.../DebitNote/DebitNotePrint.tsx), fed by getDebitNotePrintData.
   A change to the layout of any of these prints has to be made here too.
========================================================= */

import QRCode from "qrcode";
import pool from "../../../DB/db.js";
import { RptTaxInvPrint } from "../../Finance/Transaction/Invoice/Rpttaxinvprint.service.js";
import { mapInvoiceRows } from "../../../utils/invoiceMapper.js";
import { getDebitNotePrintData } from "../../Finance/Transaction/DebitNote/DebitNotePrintService.js";
import type { InvoiceParty, InvoicePrintData, InvoicePrintRow } from "../../../types/Invoicetype.js";

/* ---------- pagination (counted in text lines), as in the print ---------- */
const CHARS_PER_LINE = 95;
const FIRST_PAGE_LINES = 18;
const NEXT_PAGE_LINES = 28;
const FIRST_LAST_LINES = 7;
const NEXT_LAST_LINES = 16;
const LINE_MM = 6.4;

const rowLines = (row: InvoicePrintRow): number =>
  String(row.description || "")
    .split(/\r?\n/)
    .reduce((s, p) => s + Math.max(1, Math.ceil(p.length / CHARS_PER_LINE)), 0);

const splitIntoPages = (rows: InvoicePrintRow[]): InvoicePrintRow[][] => {
  const pages: InvoicePrintRow[][] = [[]];
  let used = 0;
  let cap = FIRST_PAGE_LINES;

  for (const row of rows) {
    const cost = rowLines(row);
    if (pages[pages.length - 1].length > 0 && used + cost > cap) {
      pages.push([]);
      used = 0;
      cap = NEXT_PAGE_LINES;
    }
    pages[pages.length - 1].push(row);
    used += cost;
  }

  // the last page must also fit totals + note + bank + sign-off
  const lastCap = pages.length === 1 ? FIRST_LAST_LINES : NEXT_LAST_LINES;
  if (used > lastCap) pages.push([]);

  return pages;
};

/* ---------- helpers ---------- */
const esc = (v: unknown): string =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const formatAmount = (n: number): string =>
  Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ZATCA TLV, used only when the print procedure returns no QR text
const tlvBase64 = (values: string[]): string =>
  Buffer.concat(
    values.map((v, i) => {
      const bytes = Buffer.from(v, "utf8");
      return Buffer.concat([Buffer.from([i + 1, bytes.length]), bytes]);
    })
  ).toString("base64");

/* ---------- blocks ---------- */
type Kind = "inv" | "invr" | "dn";

// captions of the document number / issue time / issue date rows, as on each print
const INFO_LABELS: Record<Kind, Record<"noEn" | "no" | "timeEn" | "time" | "dateEn" | "date", string>> = {
  inv: {
    noEn: "Invoice Number", no: "رقم الفاتورة",
    timeEn: "Invoice Issue Time", time: "وقت إصدار الفاتورة",
    dateEn: "Invoice Issue Date", date: "تاريخ إصدار الفاتورة",
  },
  invr: {
    noEn: "Credit Note Number", no: "رقم الإشعار الدائن",
    timeEn: "Credit Note Issue Time", time: "وقت اصدار الاشعار الدائن",
    dateEn: "Credit Note Issue Date", date: "تاريخ إصدار الفاتورة",
  },
  dn: {
    noEn: "Debit Note No.", no: "اشعار مدين رقم",
    timeEn: "Debit Note Issue Time", time: "وقت اصدار الاشعار المدين",
    dateEn: "Debit Note Issue Date", date: "تاريخ اصدار الاشعار المدين",
  },
};

const PARTY_FIELDS: [string, string, (p: InvoiceParty) => [string, string]][] = [
  ["Name", "الإسم", (p) => [p.name, p.nameAr]],
  ["Building No.", "رقم المبنى", (p) => [p.buildingNo, p.buildingNo]],
  ["Street Name", "اسم الشارع", (p) => [p.streetName, p.streetNameAr]],
  ["District", "المنطقة", (p) => [p.district, p.districtAr]],
  ["City", "المدينة", (p) => [p.city, p.cityAr]],
  ["Country", "الدولة", (p) => [p.country, p.countryAr]],
  ["Postal Code", "الرمز البريدى", (p) => [p.postalCode, p.postalCode]],
  ["Additional No.", "الرقم الإضافي", (p) => [p.additionalNo, p.additionalNo]],
  ["VAT Number", "الرقم الضريبي", (p) => [p.vatNumber, p.vatNumber]],
  ["CR No.", "رقم السجل التجاري", (p) => [p.otherId, p.otherId]],
];

const buyerTable = (party: InvoiceParty): string => `
<div class="inv-parties"><table class="inv-party">
  <colgroup><col style="width:17%"><col style="width:33%"><col style="width:32.5%"><col style="width:17%"></colgroup>
  <thead style="border:1px solid #DEDEDE"><tr>
    <th colspan="2" class="inv-left">Buyer</th><th colspan="2" class="inv-right" dir="rtl">المشترى</th>
  </tr></thead>
  <tbody>${PARTY_FIELDS.map(([en, ar, get]) => {
    const [v, vAr] = get(party);
    return `<tr>
      <td class="inv-nowrap">${en}<span class="inv-colon">:</span></td>
      <td>${esc(v)}</td>
      <td dir="rtl" class="inv-right">${esc(vAr)}</td>
      <td dir="rtl" class="inv-right inv-nowrap"><span class="inv-colon-ar">:</span>${ar}</td>
    </tr>`;
  }).join("")}</tbody>
</table></div>`;

const pageTop = (data: InvoicePrintData, logo: string, page: number, totalPages: number, kind: Kind): string => {
  const labels = INFO_LABELS[kind];
  const co = data.company ?? {
    nameEn: data.seller.name,
    nameAr: data.seller.nameAr,
    addressEn: [] as string[],
    addressAr: [] as string[],
  };
  const address = (lines: string[]) =>
    lines.filter(Boolean).map((l) => `<div style="margin-top:5px">${esc(l)}</div>`).join("");

  const dated = (en: string, ar: string, v: string, h: string, big = false) => `<tr>
    <td>${en}<span class="inv-colon">:</span></td>
    <td class="${big ? "inv-docno" : ""}">${esc(v)}</td>
    <td class="inv-right ${big ? "inv-docno" : ""}">${esc(h)}</td>
    <td dir="rtl" class="inv-right"><span class="inv-colon-ar">:</span>${ar}</td>
  </tr>`;
  const plain = (en: string, v: string) => `<tr class="inv-no-arabic">
    <td>${en}<span class="inv-colon">:</span></td><td colspan="3">${esc(v)}</td>
  </tr>`;

  return `
<div class="inv-head">
  <div class="inv-head-col"><div class="inv-head-name">${esc(co.nameEn)}</div>${address(co.addressEn)}</div>
  <div class="inv-logo-box">${logo ? `<img src="${logo}" alt="" class="inv-logo" style="margin-top:80px">` : ""}</div>
  <div class="inv-head-col inv-head-ar" dir="rtl"><div class="inv-head-name">${esc(co.nameAr)}</div>${address(co.addressAr)}</div>
</div>
<div class="inv-title" style="margin-top:40px;width:100%">${esc(data.heading || "TAX INVOICE - فاتورة ضريبية")}
  <span class="inv-pageno">Page ${page} of ${totalPages}</span>
</div>
<div class="inv-top"><table class="inv-info">
  <colgroup><col style="width:20%"><col style="width:30%"><col style="width:30%"><col style="width:20%"></colgroup>
  <tbody>
    ${dated(labels.noEn, labels.no, data.invoiceNo, data.invoiceNo, true)}
    ${dated(labels.timeEn, labels.time, data.issueTime, data.issueTime_ar)}
    ${dated(labels.dateEn, labels.date, data.issueDate, data.issueDate_ar)}
    ${kind === "dn" ? "" : plain("Reference", data.freference ?? "") + plain("Payment Terms", data.fpaymentterms ?? "")}
  </tbody>
</table></div>`;
};

const linesTable = (rows: InvoicePrintRow[]): string => {
  const cell = (v: string, cls = "") => `<td style="border:1px solid #DEDEDE" class="${cls}">${v}</td>`;
  const head = (cls: string, ar: string, en: string) =>
    `<th class="${cls}"><div dir="rtl" class="${cls === "inv-left" ? cls : ""}">${ar}</div><div>${en}</div></th>`;

  return `
<table class="inv-lines">
  <colgroup><col style="width:5%"><col style="width:50%"><col style="width:13%"><col style="width:8%"><col style="width:12%"><col style="width:12%"></colgroup>
  <thead style="border:1px solid #DEDEDE"><tr>
    ${head("inv-left", "الرقم", "Line")}
    ${head("inv-left", "وصف المادة", "Description")}
    ${head("inv-right", "المبلغ غير شامل ضريبة القيمة المضافة", "Amt. Ex. VAT")}
    ${head("inv-right", "ضريبة %", "VAT %")}
    ${head("inv-right", "قيمة الضريبه", "VAT Amt.")}
    ${head("inv-right", "المبلغ شامل ضريبة القيمة المضافة", "Amt. In. VAT")}
  </tr></thead>
  <tbody style="border:1px solid #DEDEDE">${rows
    .map(
      (r) => `<tr style="height:${LINE_MM}mm">
      ${cell(esc(r.lineNo))}
      ${cell(esc(r.description), "inv-pre")}
      ${cell(formatAmount(r.totalExclVat), "inv-right")}
      ${cell(formatAmount(r.vatPercent), "inv-right")}
      ${cell(formatAmount(r.vatAmount), "inv-right")}
      ${cell(formatAmount(r.totalInclVat), "inv-right")}
    </tr>`
    )
    .join("")}</tbody>
</table>`;
};

const pageEnd = (data: InvoicePrintData, qr: string, kind: Kind): string => {
  const total = (en: string, ar: string, v: number, cls = "") =>
    `<tr class="${cls}"><td>${en}</td><td dir="rtl" class="inv-right">${ar}</td><td class="inv-right">${formatAmount(v)}</td></tr>`;

  // the Credit / Debit Note Prints have no bank details
  const bank = data.bank && kind === "inv"
    ? `<table class="inv-bank">
  <colgroup><col style="width:auto"><col style="width:21%"><col style="width:22%"><col style="width:19%"><col style="width:12%"></colgroup>
  <thead><tr><th>Beneficiary Name</th><th>Bank Name</th><th>IBAN Number</th><th>Account Number</th><th>Branch</th></tr></thead>
  <tbody><tr><td>${esc(data.bank.beneficiary)}</td><td>${esc(data.bank.bank)}</td><td>${esc(data.bank.iban)}</td><td>${esc(data.bank.accountNumber)}</td><td>${esc(data.bank.branch)}</td></tr></tbody>
</table>`
    : "";

  return `
<div class="inv-totals-head-row"><span>Total Amounts</span><span dir="rtl">إجمالي المبالغ</span></div>
<div class="inv-totals-wrap">
  <div class="inv-qr-box"><img src="${qr}" alt="" class="inv-qr"></div>
  <table class="inv-totals">
    <colgroup><col style="width:34%"><col style="width:42%"><col style="width:24%"></colgroup>
    <tbody>
      ${total("Total 0% Taxable Amount", "إجمالي المبالغ الخاضعة للضريبة بنسبة 0%", data.taxableAmt0Per)}
      ${total("Total 15% Taxable Amount", "إجمالي المبالغ الخاضعة للضريبة بنسبة 15%", data.taxableAmt15Per)}
      ${total("Total VAT Amount", "إجمالي مبلغ ضريبة القيمة المضافة", data.totalVat)}
      ${total(`Total Amount Due in ${esc(data.currency)}`, "المبلغ الإجمالي المستحق بالريال السعودي", data.totalDue, "inv-due")}
    </tbody>
  </table>
</div>
<div class="inv-words">(${esc(data.currency)} : ${esc(data.amountInWords)})</div>
<div class="inv-note"><span class="inv-note-label">Note :</span><span class="inv-pre">${esc(data.fnote)}</span></div>
${bank}
<div class="inv-signoff">
  <div>Prepared By : <span>${esc(data.fcuserid)}</span></div>
  ${
    kind === "dn"
      ? `<div dir="rtl">تم الاعداد من قبل</div><div>Approved By :</div><div dir="rtl">تمت الموافقة من قبل</div>`
      : `<div dir="rtl">تم الاعداد من قبل : <span>${esc(data.fcuserid)}</span></div>`
  }
</div>`;
};

/* the print rules of the Invoice Print */
const CSS = `
@page { size: A4; margin: 5mm 7.5mm 0 12mm; }
html, body { margin: 0; padding: 0; background: white; }
.inv-doc { width: 190.5mm; color: #000; font-family: "Segoe UI", Tahoma, Arial, sans-serif; font-size: 8.5pt; line-height: 1.25; }
.inv-doc * { box-sizing: border-box; }
.inv-sheet { position: relative; width: 190.5mm; height: 286mm; overflow: hidden; break-after: page; page-break-after: always; break-inside: avoid; }
.inv-sheet:last-child { break-after: auto; page-break-after: auto; }
.inv-page { position: relative; width: 190.5mm; }
.inv-left { text-align: left; }
.inv-right { text-align: right; }
.inv-nowrap { white-space: nowrap; }
.inv-pre { white-space: pre-wrap; }
.inv-colon { position: absolute; right: 1mm; }
.inv-colon-ar { position: absolute; left: 1mm; }
.inv-head { display: grid; grid-template-columns: 1fr 34mm 1fr; min-height: 8mm; }
.inv-head-col { font-size: 8.5pt; line-height: 1.55; }
.inv-head-ar { text-align: right; }
.inv-head-name { font-size: 13pt; line-height: 1.25; margin-bottom: 0.5mm; }
.inv-logo-box { display: flex; align-items: center; justify-content: center; height: 30mm; margin-top: -20px; }
.inv-logo { width: auto; height: 120%; max-width: 100%; max-height: none; object-fit: contain; }
.inv-title { position: relative; height: 9mm; display: flex; align-items: center; justify-content: center; background: #dedede; font-size: 15pt; }
.inv-pageno { position: absolute; right: 3mm; top: 50%; transform: translateY(-50%); font-size: 8pt; }
.inv-top { display: block; width: 100%; margin-top: 1.5mm; }
.inv-info { width: 100%; border-collapse: collapse; table-layout: fixed; }
.inv-info td { position: relative; height: 6mm; padding: 0 2mm; border: 1px solid #cfcfcf; vertical-align: middle; font-size: 9pt; }
.inv-docno { font-size: 14pt; font-weight: bold; }
.inv-qr-box { display: flex; align-items: center; justify-content: center; padding: 1mm; }
.inv-qr { width: 23mm; height: 23mm; }
.inv-parties { margin-top: 1.5mm; }
.inv-party { width: 100%; border-collapse: collapse; table-layout: fixed; }
.inv-party th { background: #dedede; padding: 1mm 2mm; font-size: 10pt; font-weight: normal; }
.inv-party td { position: relative; padding: 0.7mm 4mm 0.7mm 1.5mm; vertical-align: top; border: 1px solid #cfcfcf; overflow-wrap: anywhere; }
.inv-lines { width: 100%; margin-top: 2mm; border-collapse: collapse; table-layout: fixed; }
.inv-lines th { background: #dedede; padding: 1.5mm 2mm; font-weight: normal; vertical-align: bottom; }
.inv-lines td { padding: 1.2mm 2mm 0; vertical-align: top; }
.inv-totals-head-row { display: flex; justify-content: space-between; margin-top: 2mm; padding: 1mm 2mm; font-size: 11pt; border: 1px solid #cfcfcf; border-bottom: 0; }
.inv-totals-wrap { display: flex; align-items: stretch; border: 1px solid #cfcfcf; min-height: 22mm; }
.inv-totals-wrap .inv-qr-box { width: 25%; border-right: 1px solid #cfcfcf; }
.inv-totals { width: 75%; border-collapse: collapse; table-layout: fixed; margin-left: auto; }
.inv-totals td { position: relative; padding: 1.2mm 2mm; border: 1px solid #cfcfcf; }
.inv-due td:last-child { font-size: 11pt; }
.inv-words { margin: 3mm 0 0 1mm; font-size: 10pt; }
.inv-note { display: flex; gap: 2mm; margin-top: 4mm; min-height: 9mm; padding: 1.5mm 2mm; border: 1px solid #cfcfcf; }
.inv-note-label { white-space: nowrap; }
.inv-bank { width: 100%; margin-top: 6mm; border-collapse: collapse; border: 1px solid #f0a050; text-align: center; }
.inv-bank th { background: #dedede; font-weight: normal; padding: 1.5mm; border: 1px solid #f0a050; }
.inv-bank td { padding: 1.5mm; border: 1px solid #f0a050; }
.inv-signoff { display: flex; justify-content: space-between; margin-top: 8mm; font-size: 9pt; }
`;

const buildHtml = (data: InvoicePrintData, qr: string, logo: string, title: string, kind: Kind): string => {
  const pages = splitIntoPages(data.rows);

  const sheets = pages
    .map((rows, i) => `
<div class="inv-sheet"><section class="inv-page">
  ${pageTop(data, logo, i + 1, pages.length, kind)}
  ${i === 0 ? buyerTable(data.buyer) : ""}
  ${linesTable(rows)}
  ${i === pages.length - 1 ? pageEnd(data, qr, kind) : ""}
</section></div>`)
    .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><div class="inv-doc">${sheets}</div></body></html>`;
};

const qrImage = (data: InvoicePrintData): Promise<string> =>
  QRCode.toDataURL(
    data.qrText ||
      tlvBase64([
        data.seller.name,
        data.seller.vatNumber,
        data.issueTime,
        data.totalDue.toFixed(2),
        data.totalVat.toFixed(2),
      ]),
    { errorCorrectionLevel: "M", margin: 0, width: 300 }
  );

/* ---------- one DN document -> the HTML of its print (null: no data) ---------- */
export const buildDebitNotePrintHtml = async (
  d: { coId: string; userId: string; year: string; branchId: string; docNo: string },
  title: string
): Promise<string | null> => {
  const print = await getDebitNotePrintData(
    { coId: d.coId, userId: d.userId },
    { year: d.year, brId: d.branchId, docNo: d.docNo }
  );
  if (!print) return null;

  const data = print as unknown as InvoicePrintData;
  return buildHtml(data, await qrImage(data), print.logoUrl, title, "dn");
};

/* ---------- one INV / INVR document -> the HTML of its print (null: no data) ---------- */
export const buildInvoicePrintHtml = async (
  d: { coId: string; branchId: string; docType: string; docNo: string },
  title: string
): Promise<string | null> => {
  const rows = await RptTaxInvPrint(pool, {
    fCoID: d.coId,
    fBrID: d.branchId,
    fDocType: d.docType,
    fDocNo: d.docNo,
  });
  if (rows.length === 0) return null;

  const data = mapInvoiceRows(rows as unknown as Record<string, unknown>[]);

  const logoRow = await pool.query(`SELECT dbo.getcompanylogo($1) AS fcompanylogo`, [d.coId]);
  const logoBytes = logoRow.rows[0]?.fcompanylogo as Buffer | null | undefined;
  const logo = logoBytes?.length ? `data:image/png;base64,${logoBytes.toString("base64")}` : "";

  // heading by the Business Type of the customer, as the print API does
  const bt = await pool.query(
    `SELECT cs.fbussinesstype FROM dbo.tblinvoice i
       JOIN dbo.tblaccountcs cs ON cs.fcoid = i.fcoid AND cs.fcsaccountid = i.fcustomerid
      WHERE i.fcoid = $1 AND i.fbrid = $2 AND i.fdoctype = $3 AND i.fdocno = $4 LIMIT 1`,
    [d.coId, d.branchId, d.docType, d.docNo]
  );
  const businessType = String(bt.rows[0]?.fbussinesstype ?? "").trim().toUpperCase();
  const isCredit = d.docType === "INVR";
  if (isCredit) {
    // the headings of the Credit Note print API
    data.heading =
      businessType === "B2C"
        ? "SIMPLIFIED TAX REFUND NOTE - مذكرة مبسطة لاسترداد الضرائب"
        : businessType === "B2B"
          ? "TAX CREDIT NOTE - REFUND - إشعار دائن ضريبي"
          : "CREDIT NOTE - إشعار دائن";
  } else if (businessType === "B2C") {
    data.heading = "SIMPLIFIED TAX INVOICE - فاتورة ضريبية مبسطة";
  }

  return buildHtml(data, await qrImage(data), logo, title, isCredit ? "invr" : "inv");
};
