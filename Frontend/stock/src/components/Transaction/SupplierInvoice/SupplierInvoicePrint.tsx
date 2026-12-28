/* The print of the Supplier Invoice and of the Supplier Credit Note (the heading and the
   data differ, the layout is one). It is laid out as the Invoice print
   (Transaction/Invoice/InvoicePrint): A4 portrait, the same company header, title bar,
   bordered information table and grey headings, with the same class names, so the
   Invoice PDF builder draws it. Shown in the shared Print Preview. */
import React, { useEffect, useMemo, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import ReportPreview from "../../common/ReportPreview";
import { esc, printHtmlDocument } from "../../common/printHtml";
import { buildSupplierInvoicePdf } from "./SupplierInvoicePdf";

export interface SupplierInvoicePrintRow {
  accountId: string;
  accountName: string;
  ccId: string;
  amountExclVat: number;
  vatPer: number;
  vatAmt: number;
  amountInclVat: number;
}

export interface SupplierInvoicePrintData {
  heading: string;
  logoUrl: string;
  company: {
    nameEn: string;
    nameAr: string;
    addressEn: string[];
    addressAr: string[];
  };
  branchId: string;
  branchName: string;
  docNo: string;
  date: string;
  supplierId: string;
  supplierName: string;
  miscSupplierId: string;
  miscSupplierName: string;
  supplierVatNo: string;
  supplierInvNo: string;
  supplierInvDate: string;
  glDescription: string;
  invoiceNote: string;
  netAmountExclVat: number;
  netVatAmount: number;
  netAmount: number;
  preparedBy: string;
  preparedDate: string;
  rows: SupplierInvoicePrintRow[];
}

/* ---------- pagination (mm) ---------- */

const PAGE_BODY_MM = 184; // the sheet less the header, information table and column headings
const FOOTER_MM = 25; // only when there is a footer image
const TOTALS_MM = 90; // total row, totals, GL description, note and the sign-off
const ROW_MM = 6.4;
const WRAP_LINE_MM = 4;
const NAME_CHARS_PER_LINE = 30; // the Account Name column is 30% of the table

const rowMm = (row: SupplierInvoicePrintRow) =>
  ROW_MM +
  Math.max(0, Math.ceil(row.accountName.length / NAME_CHARS_PER_LINE) - 1) * WRAP_LINE_MM;

/* the totals go on a page of their own when they do not fit under the last lines */
const splitIntoPages = (rows: SupplierInvoicePrintRow[], hasFooter: boolean) => {
  const capacity = PAGE_BODY_MM - (hasFooter ? FOOTER_MM : 0);
  const pages: SupplierInvoicePrintRow[][] = [[]];
  let used = 0;

  for (const row of rows) {
    const height = rowMm(row);
    if (used > 0 && used + height > capacity) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push(row);
    used += height;
  }

  if (used + TOTALS_MM > capacity) pages.push([]);
  return pages;
};

const money = (n: number) =>
  Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const sum = (rows: SupplierInvoicePrintRow[], key: "amountExclVat" | "vatAmt" | "amountInclVat") =>
  rows.reduce((total, row) => total + row[key], 0);

/* "70000 — supplier1" (no dash when one of them is empty) */
const party = (id: string, name: string) => [id, name].filter(Boolean).join(" — ");

/* ---------- one sheet ---------- */

/* company header, title bar and information table: on every page, as the Invoice */
const SheetTop: React.FC<{
  data: SupplierInvoicePrintData;
  page: number;
  pages: number;
}> = ({ data, page, pages }) => {
  /* [label, value, label, value] */
  const info = [
    ["Entry No.", data.docNo, "Date", data.date],
    ["Branch", data.branchName || data.branchId, "Misc. Supplier VAT No.", data.supplierVatNo],
    ["Supplier", party(data.supplierId, data.supplierName), "Sup. Invoice No.", data.supplierInvNo],
    ["Misc. Supplier", party(data.miscSupplierId, data.miscSupplierName), "Sup. Invoice Date", data.supplierInvDate],
  ];

  return (
    <>
      <div className="inv-head">
        <div className="inv-head-col">
          <div className="inv-head-name">{data.company.nameEn}</div>
          {data.company.addressEn.filter(Boolean).map((line, i) => (
            <div className="inv-head-line" key={i}>{line}</div>
          ))}
        </div>

        <div className="inv-logo-box">
          {data.logoUrl && <img className="inv-logo" src={data.logoUrl} alt="" />}
        </div>

        <div className="inv-head-col inv-head-ar" dir="rtl">
          <div className="inv-head-name">{data.company.nameAr}</div>
          {data.company.addressAr.filter(Boolean).map((line, i) => (
            <div className="inv-head-line" key={i}>{line}</div>
          ))}
        </div>
      </div>

      <div className="inv-title">
        {data.heading}
        <span className="inv-pageno">Page {page} of {pages}</span>
      </div>

      <div className="inv-top">
        <table className="inv-info">
          <colgroup>
            {[17, 39, 24, 20].map((width, i) => (
              <col key={i} style={{ width: `${width}%` }} />
            ))}
          </colgroup>
          <tbody>
            {info.map(([label, value, label2, value2], i) => (
              <tr key={label}>
                <td>{label}<span className="inv-colon">:</span></td>
                <td className={i === 0 ? "inv-docno" : ""}>{value}</td>
                <td>{label2}<span className="inv-colon">:</span></td>
                <td>{value2}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};

/* Account ID | Account Name | C.C. ID | Excl. VAT | VAT % | VAT Amt. | Incl. VAT */
const Lines: React.FC<{
  data: SupplierInvoicePrintData;
  rows: SupplierInvoicePrintRow[];
  isLast: boolean;
}> = ({ data, rows, isLast }) => (
  <table className="inv-lines">
    <colgroup>
      {[12, 30, 8, 15, 8, 12, 15].map((width, i) => (
        <col key={i} style={{ width: `${width}%` }} />
      ))}
    </colgroup>
    <thead>
      <tr>
        <th className="inv-left">Account ID</th>
        <th className="inv-left">Account Name</th>
        <th className="inv-left">C.C. ID</th>
        <th className="inv-right">Amount Excl. VAT</th>
        <th className="inv-right">VAT %</th>
        <th className="inv-right">VAT Amt.</th>
        <th className="inv-right">Amount Incl. VAT</th>
      </tr>
    </thead>
    <tbody>
      {rows.map((row, i) => (
        <tr key={i} style={{ height: `${ROW_MM}mm` }}>
          <td>{row.accountId}</td>
          <td>{row.accountName}</td>
          <td>{row.ccId}</td>
          <td className="inv-right">{money(row.amountExclVat)}</td>
          <td className="inv-right">{money(row.vatPer)}</td>
          <td className="inv-right">{money(row.vatAmt)}</td>
          <td className="inv-right">{money(row.amountInclVat)}</td>
        </tr>
      ))}
      {isLast && (
        <tr className="inv-total-row">
          <td colSpan={3} className="inv-right">Total :</td>
          <td className="inv-right">{money(sum(data.rows, "amountExclVat"))}</td>
          <td />
          <td className="inv-right">{money(sum(data.rows, "vatAmt"))}</td>
          <td className="inv-right">{money(sum(data.rows, "amountInclVat"))}</td>
        </tr>
      )}
    </tbody>
  </table>
);

const Totals: React.FC<{ data: SupplierInvoicePrintData }> = ({ data }) => (
  <>
    <div className="inv-totals-head-row">
      <span>Total Amounts</span>
      <span dir="rtl">إجمالي المبالغ</span>
    </div>
    <table className="inv-totals">
      <colgroup>
        <col style={{ width: "76%" }} />
        <col style={{ width: "24%" }} />
      </colgroup>
      <tbody>
        <tr>
          <td>Total Amt.</td>
          <td className="inv-right">{money(data.netAmountExclVat)}</td>
        </tr>
        <tr>
          <td>VAT Amt.</td>
          <td className="inv-right">{money(data.netVatAmount)}</td>
        </tr>
        <tr className="inv-due">
          <td>Invoice Amt.</td>
          <td className="inv-right">{money(data.netAmount)}</td>
        </tr>
      </tbody>
    </table>

    <div className="inv-note">
      <span className="inv-note-label">GL Description :</span>
      <span className="inv-pre">{data.glDescription}</span>
    </div>
    <div className="inv-note">
      <span className="inv-note-label">Invoice Note :</span>
      <span className="inv-pre">{data.invoiceNote}</span>
    </div>

    <div className="inv-signoff">
      <div>
        Prepared By : <span>{data.preparedBy}</span>
        <div>{data.preparedDate}</div>
      </div>
      <div>Checked By :</div>
      <div>Approved By :</div>
    </div>
  </>
);

/* ---------- styles: those of the Invoice print ---------- */

const CSS = `
  @page { size: A4; margin: 5mm 7.5mm 0 12mm; }

  html, body { width: 100%; min-height: 100%; margin: 0; padding: 0; background: white; }

  .inv-preview-root { display: block; width: 210mm; margin: 0 auto; }
  .inv-sheet {
    position: relative; width: 210mm; height: 297mm; margin: 0 auto 14px;
    overflow: hidden; background: #fff; border: 1px solid #42464a;
    box-shadow: 0 1px 8px rgba(0,0,0,.35);
  }
  .inv-doc {
    width: 210mm; color: #000; font-family: "Segoe UI", Tahoma, Arial, sans-serif;
    font-size: 8.5pt; line-height: 1.25;
  }
  .inv-doc * { box-sizing: border-box; }
  .inv-page { position: relative; width: 190.5mm; height: 286mm; margin: 5mm 0 0 12mm; }

  .inv-left { text-align: left; }
  .inv-right { text-align: right; }
  .inv-pre { white-space: pre-wrap; overflow-wrap: anywhere; }
  .inv-colon { position: absolute; right: 1mm; }

  /* company header */
  .inv-head { display: grid; grid-template-columns: 1fr 34mm 1fr; min-height: 8mm; }
  .inv-head-col { font-size: 8.5pt; line-height: 1.55; }
  .inv-head-ar { text-align: right; }
  .inv-head-name { font-size: 13pt; line-height: 1.25; margin-bottom: 0.5mm; }
  .inv-head-line { margin-top: 5px; }
  .inv-logo-box { display: flex; align-items: center; justify-content: center; height: 30mm; margin-top: -20px; }
  .inv-logo { display: block; width: auto; height: 120%; max-width: 100%; object-fit: contain; margin-top: 80px; }

  /* title bar */
  .inv-title {
    position: relative; height: 9mm; display: flex; align-items: center; justify-content: center;
    background: #dedede; font-size: 15pt; margin-top: 40px;
  }
  .inv-pageno { position: absolute; right: 3mm; top: 50%; transform: translateY(-50%); font-size: 8pt; }

  /* information */
  .inv-top { margin-top: 1.5mm; }
  .inv-info { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .inv-info td {
    position: relative; height: 6mm; padding: 0 2mm; border: 1px solid #cfcfcf;
    vertical-align: middle; font-size: 9pt; overflow-wrap: anywhere;
  }
  .inv-info td:nth-child(odd) { padding-right: 3mm; }
  .inv-info .inv-docno { font-weight: bold; } /* Entry No., bold as the Invoice number */

  /* lines */
  .inv-lines { width: 100%; margin-top: 2mm; border-collapse: collapse; table-layout: fixed; }
  .inv-lines th {
    background: #dedede; padding: 1.5mm 2mm; font-weight: normal; vertical-align: bottom;
    border: 1px solid #dedede;
  }
  .inv-lines td { padding: 1.2mm 2mm 0; vertical-align: top; border: 1px solid #dedede; overflow-wrap: anywhere; }
  .inv-lines .inv-total-row td { background: #dedede; padding-bottom: 1.2mm; font-size: 9pt; }

  /* totals */
  .inv-totals-head-row {
    display: flex; justify-content: space-between; margin-top: 2mm;
    padding: 1mm 2mm; font-size: 11pt; border: 1px solid #cfcfcf; border-bottom: 0;
  }
  .inv-totals { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .inv-totals td { padding: 1.2mm 2mm; border: 1px solid #cfcfcf; }
  .inv-due td:last-child { font-size: 11pt; }

  /* GL description and note */
  .inv-note { display: flex; gap: 2mm; margin-top: 4mm; min-height: 9mm; padding: 1.5mm 2mm; border: 1px solid #cfcfcf; }
  .inv-note-label { width: 26mm; white-space: nowrap; flex-shrink: 0; }

  /* sign-off */
  .inv-signoff { display: grid; grid-template-columns: 1fr 1fr 1fr; margin-top: 8mm; font-size: 9pt; }
  .inv-signoff > div:nth-child(2) { text-align: center; }
  .inv-signoff > div:nth-child(3) { text-align: right; padding-right: 25mm; }

  .inv-footer { position: absolute; left: 0; bottom: 4mm; width: 100%; height: 21.6mm; }

  /* the preview: pages on a white background, as the Invoice preview. The higher specificity
     takes away the margins the shared preview gives its other reports. */
  @media screen {
    html:root { padding: 0; background: #fff; }
    html body { padding: 0; background: #fff; }
    .inv-preview-root { padding: 16px 0 10px; zoom: min(1, calc((100vw - 32px) / 793.7px)); }
  }

  @media print {
    .inv-preview-root { width: 190.5mm; }
    .inv-doc { width: 190.5mm; }
    .inv-sheet {
      width: 190.5mm; height: 286mm; margin: 0; border: 0; box-shadow: none;
      break-after: page; page-break-after: always; break-inside: avoid;
    }
    .inv-sheet:last-child { break-after: auto; page-break-after: auto; }
    .inv-page { margin: 0; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
`;

/* ---------- the pages as HTML (preview, print and PDF) ---------- */

const buildHtml = (data: SupplierInvoicePrintData, footerUrl: string | null) => {
  const pages = splitIntoPages(data.rows, !!footerUrl);

  const body = renderToStaticMarkup(
    <div className="inv-preview-root">
      <div className="inv-doc">
        {pages.map((rows, i) => {
          const isLast = i === pages.length - 1;
          return (
            <div className="inv-sheet" key={i}>
              <section className="inv-page">
                <SheetTop data={data} page={i + 1} pages={pages.length} />
                <Lines data={data} rows={rows} isLast={isLast} />
                {isLast && <Totals data={data} />}
                {footerUrl && <img className="inv-footer" src={footerUrl} alt="" />}
              </section>
            </div>
          );
        })}
      </div>
    </div>,
  );

  return `<!doctype html><html><head><meta charset="utf-8" /><title>${esc(data.heading)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
};

/* ---------- preview ---------- */

interface Props {
  data: SupplierInvoicePrintData;
  fileBase: string;
  onClose: () => void;
}

const SupplierInvoicePrint: React.FC<Props> = ({ data, fileBase, onClose }) => {
  /* the optional footer image (as the other prints): undefined = still checking */
  const [footerUrl, setFooterUrl] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const url = `${import.meta.env.VITE_API_URL}images/Footer.jpg`;
    const image = new Image();
    image.onload = () => setFooterUrl(url);
    image.onerror = () => setFooterUrl(null);
    image.src = url;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, []);

  const html = useMemo(
    () => (footerUrl === undefined ? "" : buildHtml(data, footerUrl)),
    [data, footerUrl],
  );

  if (!html) return null;

  return (
    <ReportPreview
      showClose={false}
      showExcel={false}
      html={html}
      fileBase={fileBase}
      onPrint={() => printHtmlDocument(html)}
      buildPdf={() => buildSupplierInvoicePdf(html)}
      fetchExcel={async () => null}
      onClose={onClose}
    />
  );
};

export default SupplierInvoicePrint;
