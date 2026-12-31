/* The print of the Supplier Invoice and of the Supplier Credit Note (the old rptSupplierInvoicePrint;
   the heading and the data differ, the layout is one): A4 landscape, shown in the
   shared Print Preview (components/common/ReportPreview). Lengths in mm are the old
   report's units x 0.254. */
import React, { useEffect, useMemo, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import ReportPreview from "../../common/ReportPreview";
import { esc, printHtmlDocument } from "../../common/printHtml";
import { buildSupplierInvoicePdf } from "./SupplierInvoicePdf";

export interface SupplierInvoicePrintRow {
  accountId: string;
  accountName: string;
  description: string;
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
  invoiceNote: string;
  netAmountExclVat: number;
  netVatAmount: number;
  netAmount: number;
  preparedBy: string;
  preparedDate: string;
  rows: SupplierInvoicePrintRow[];
}

/* ---------- pagination (mm) ---------- */

const PAGE_BODY_MM = 192; // 210 - 5 top - 12.7 bottom
const PAGE_HEADER_MM = 90;
const PAGE_FOOTER_MM = 22; // only when there is a footer image
const TOTALS_MM = 55; // totals, note and the sign-off
const ROW_MM = 6.35;
const WRAP_LINE_MM = 4;
const NAME_CHARS_PER_LINE = 34;
const DESC_CHARS_PER_LINE = 32;

/* the longer of the two wrapping cells decides the height of a line */
const rowMm = (row: SupplierInvoicePrintRow) => {
  const textLines = Math.max(
    1,
    Math.ceil(row.accountName.length / NAME_CHARS_PER_LINE),
    Math.ceil(row.description.length / DESC_CHARS_PER_LINE),
  );
  return ROW_MM + (textLines - 1) * WRAP_LINE_MM;
};

/* the totals go on a page of their own when they do not fit under the last lines */
const splitIntoPages = (rows: SupplierInvoicePrintRow[], hasFooter: boolean) => {
  const capacity = PAGE_BODY_MM - PAGE_HEADER_MM - (hasFooter ? PAGE_FOOTER_MM : 0);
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

/* ---------- one sheet ---------- */

/* "70000   supplier1" (non-breaking spaces: HTML would collapse ordinary ones into one) */
const party = (id: string, name: string) => [id, name].filter(Boolean).join("\u00A0\u00A0 ");

/* Account ID | Account Name | Description | C.C. ID | Excl. VAT | VAT % | VAT Amt. | Incl. VAT */
const Columns = () => (
  <colgroup>
    {[8.33, 23, 22.1, 5.88, 11.76, 7.35, 9.8, 11.78].map((width, i) => (
      <col key={i} style={{ width: `${width}%` }} />
    ))}
  </colgroup>
);

const PageHeader: React.FC<{
  data: SupplierInvoicePrintData;
  page: number;
  pages: number;
}> = ({ data, page, pages }) => (
  <>
    <div className="si-company">
      <div className="si-company-en">
        <div className="si-company-name">{data.company.nameEn}</div>
        {data.company.addressEn.map((line, i) => (
          <div className="si-address" key={i}>{line}</div>
        ))}
      </div>

      <div className="si-logo">
        {data.logoUrl && <img src={data.logoUrl} alt="" />}
      </div>

      <div className="si-company-ar" dir="rtl">
        <div className="si-company-name">{data.company.nameAr}</div>
        {data.company.addressAr.map((line, i) => (
          <div className="si-address" key={i}>{line}</div>
        ))}
      </div>
    </div>

    <div className="si-heading">{data.heading}</div>
    <div className="si-page-no">
      <span>Page {page} of {pages}</span>
    </div>

    <div className="si-info">
      <span className="si-label">Branch<span>:</span></span>
      <span>{data.branchName || data.branchId}</span>
      <span className="si-label">Entry No.<span>:</span></span>
      <span className="si-docno">{data.docNo}</span>
      <span className="si-label">Supplier<span>:</span></span>
      <span>{party(data.supplierId, data.supplierName)}</span>
      <span className="si-label">Date<span>:</span></span>
      <span>{data.date}</span>
      <span className="si-label">Misc. Supplier<span>:</span></span>
      <span>{party(data.miscSupplierId, data.miscSupplierName)}</span>
      <span className="si-label">Misc. Supplier VAT No.<span>:</span></span>
      <span>{data.supplierVatNo}</span>
      <span className="si-label">Sup. Invoice No.<span>:</span></span>
      <span>{data.supplierInvNo}</span>
      <span className="si-label">Sup. Invoice Date<span>:</span></span>
      <span>{data.supplierInvDate}</span>
    </div>
  </>
);

const Totals: React.FC<{ data: SupplierInvoicePrintData }> = ({ data }) => (
  <>
    <table className="si-table si-total">
      <Columns />
      <tbody>
        <tr>
          <td colSpan={4} className="si-r">Total :</td>
          <td className="si-r">{money(sum(data.rows, "amountExclVat"))}</td>
          <td />
          <td className="si-r">{money(sum(data.rows, "vatAmt"))}</td>
          <td className="si-r">{money(sum(data.rows, "amountInclVat"))}</td>
        </tr>
      </tbody>
    </table>

    <div className="si-notes">
      <div>
        <span>Invoice Note</span>
        <span>:</span>
        <span>{data.invoiceNote}</span>
      </div>
    </div>

    <table className="si-table si-summary">
      <colgroup>
        <col style={{ width: "78.42%" }} />
        <col style={{ width: "9.8%" }} />
        <col style={{ width: "11.78%" }} />
      </colgroup>
      <tbody>
        <tr>
          <td className="si-blank" />
          <td className="si-r">Total Amt. :</td>
          <td className="si-r">{money(data.netAmountExclVat)}</td>
        </tr>
        <tr>
          <td className="si-blank" />
          <td className="si-r">VAT Amt. :</td>
          <td className="si-r">{money(data.netVatAmount)}</td>
        </tr>
        <tr>
          <td className="si-blank" />
          <td className="si-r">Invoice Amt. :</td>
          <td className="si-r">{money(data.netAmount)}</td>
        </tr>
      </tbody>
    </table>

    <div className="si-signoff">
      <span>Prepared By :</span>
      <span>{data.preparedBy}</span>
      <span>Checked By :</span>
      <span>Approved By :</span>
      <span />
      <span>{data.preparedDate}</span>
    </div>
  </>
);

/* ---------- styles of the printed page ---------- */

const CSS = `
  @page { size: A4 landscape; margin: 0; }
  html, body { margin: 0; padding: 0; }
  body { background: #fff; }
  .si-root { width: 297mm; margin: 0 auto; }
  .si-root * { box-sizing: border-box; }
  .si-sheet {
    position: relative; width: 297mm; height: 210mm; margin: 0 auto; overflow: hidden;
    padding: 5mm 14mm 12.7mm 13mm; background: #fff; color: #000;
    font: 9pt/1.3 "Segoe UI", Tahoma, Arial, sans-serif;
    display: flex; flex-direction: column;
  }

  .si-company { display: flex; justify-content: space-between; height: 43mm; white-space: nowrap; }
  .si-company-en, .si-company-ar { width: 105mm; }
  .si-company-ar { text-align: right; }
  .si-company-name { height: 7.6mm; font-size: 14pt; line-height: 7.4mm; }
  .si-address { height: 5.08mm; line-height: 5.08mm; }
  .si-logo { position: absolute; left: 125.5mm; top: 5mm; width: 41mm; height: 38mm; display: flex; align-items: center; justify-content: center; }
  /* not object-fit: the PDF capture ignores it and would stretch the logo */
  .si-logo img { max-width: 100%; max-height: 100%; }

  .si-heading { height: 6.3mm; line-height: 6.3mm; text-align: center; font-size: 12pt; }
  .si-page-no { height: 6.2mm; line-height: 6.2mm; font-size: 8.5pt; }
  .si-page-no span { display: block; text-align: right; }

  /* two columns of label | value at fixed positions; a long name wraps inside its own column */
  .si-info { display: grid; grid-template-columns: 31mm minmax(0, 1fr) 46mm max-content; grid-auto-rows: minmax(6.5mm, auto); line-height: 6.5mm; }
  .si-info > span { padding: 0 0.8mm; min-width: 0; overflow-wrap: anywhere; }
  .si-info > span:nth-child(4n) { padding-right: 0; white-space: nowrap; }
  .si-label { display: flex; justify-content: space-between; white-space: nowrap; } /* colons line up */
  .si-docno { font-weight: 600; }

  .si-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .si-table td, .si-table th { padding: 0 0.6mm; height: 6.35mm; font-weight: normal; text-align: left; vertical-align: middle; overflow-wrap: anywhere; }
  .si-table .si-r { text-align: right; }
  .si-lines { margin-top: 0.5mm; }
  .si-lines th { background: #eff3fa; border: 1px solid #b0c4de; }
  .si-lines td { border: 1px solid #b0c4de; font-size: 8.5pt; }
  .si-total td { background: #eff3fa; border: 1px solid #b0c4de; border-top: 0; font-size: 9.75pt; }
  .si-total td:last-child { font-size: 9pt; }
  .si-summary { margin-top: 3mm; }
  .si-summary td { border: 1px solid #d3d3d3; font-size: 9.75pt; }
  .si-summary td.si-blank { border: 0; }

  .si-notes { margin-top: 4mm; }
  .si-notes > div { display: grid; grid-template-columns: 13.24% 1.41% 85.35%; min-height: 5.8mm; }
  .si-notes span { padding: 0 0.5mm; overflow-wrap: anywhere; }
  .si-notes span:nth-child(2) { text-align: center; }

  /* at the bottom of the last page */
  .si-signoff { display: grid; grid-template-columns: 7.84% 24.85% 33.66% 33.65%; grid-auto-rows: 6.35mm; align-items: end; margin-top: auto; white-space: nowrap; }
  .si-signoff > span { padding: 0 0.5mm; }

  .si-footer-space { height: 22mm; flex-shrink: 0; }
  .si-footer { position: absolute; left: 49mm; bottom: 12.7mm; width: 186.7mm; height: 21.6mm; }

  @media print {
    .si-sheet { height: 209.5mm; break-after: page; page-break-after: always; }
    .si-sheet:last-of-type { break-after: auto; page-break-after: auto; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
`;

/* On screen only: like the other previews the report fills the window's width and runs
   on without the empty rest of the paper. Print and PDF keep the A4 page above. */
const SCREEN_CSS = `
  html { overflow-y: scroll; }
  .si-root { width: 270mm; }
  .si-sheet { width: 270mm; height: auto; padding: 0; overflow: visible; margin-bottom: 8mm; }
  .si-logo { left: 112.5mm; top: 0; }
  .si-signoff { margin-top: 12mm; }
  .si-footer-space { display: none; }
  .si-footer { position: static; display: block; margin: 4mm 0 0 36mm; }
`;

/* scales the report to the width of the preview (the body's side padding is the preview's) */
const FIT_SCRIPT = `<script>(function(){var r=document.querySelector('.si-root');function fit(){var b=getComputedStyle(document.body);var w=document.documentElement.clientWidth-parseFloat(b.paddingLeft)-parseFloat(b.paddingRight);r.style.zoom=1;r.style.zoom=w/r.offsetWidth;}fit();addEventListener('resize',fit);})();</script>`;

/* ---------- the page as HTML (preview, print and PDF) ---------- */

// also used by Document Export
// eslint-disable-next-line react-refresh/only-export-components
export const buildHtml = (data: SupplierInvoicePrintData, footerUrl: string | null) => {
  const pages = splitIntoPages(data.rows, !!footerUrl);

  const body = renderToStaticMarkup(
    <div className="si-root">
      {pages.map((rows, i) => (
        <section className="si-sheet" key={i}>
          <PageHeader data={data} page={i + 1} pages={pages.length} />

          <table className="si-table si-lines">
            <Columns />
            <thead>
              <tr>
                <th>Account ID</th>
                <th>Account Name</th>
                <th>Description</th>
                <th>C.C. ID</th>
                <th className="si-r">Amount Excl. VAT</th>
                <th className="si-r">VAT %</th>
                <th className="si-r">VAT Amt.</th>
                <th className="si-r">Amount Incl. VAT</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  <td>{row.accountId}</td>
                  <td>{row.accountName}</td>
                  <td>{row.description}</td>
                  <td>{row.ccId}</td>
                  <td className="si-r">{money(row.amountExclVat)}</td>
                  <td className="si-r">{money(row.vatPer)}</td>
                  <td className="si-r">{money(row.vatAmt)}</td>
                  <td className="si-r">{money(row.amountInclVat)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {i === pages.length - 1 && <Totals data={data} />}

          {footerUrl && (
            <>
              <div className="si-footer-space" style={i === pages.length - 1 ? undefined : { marginTop: "auto" }} />
              <img className="si-footer" src={footerUrl} alt="" />
            </>
          )}
        </section>
      ))}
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
  const previewHtml = useMemo(
    () =>
      html
        .replace("</head>", () => `<style>@media screen {${SCREEN_CSS}}</style></head>`)
        .replace("</body>", () => `${FIT_SCRIPT}</body>`),
    [html],
  );

  if (!html) return null;

  return (
    <ReportPreview
      showClose={false}
      showExcel={false}
      width="1280" // the wide preview window of the landscape pages
      html={previewHtml}
      fileBase={fileBase}
      onPrint={() => printHtmlDocument(html)}
      buildPdf={() => buildSupplierInvoicePdf(html)}
      fetchExcel={async () => null}
      onClose={onClose}
    />
  );
};

export default SupplierInvoicePrint;
