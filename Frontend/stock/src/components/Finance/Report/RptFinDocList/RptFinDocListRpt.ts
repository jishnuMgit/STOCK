// RptFinDocListRpt.ts
// The printed Document List (the old rptRVSListRpt, rptPVSListRpt, rptJVListRpt, rptCNListRpt, rptDNListRpt), A4 portrait.
//
//   Every document is a block that is not split over two pages: its lines of information (Branch, Document No., Date ...),
//   the column labels, its lines, the Total row and the Note. The company, the heading and "Page x of y" repeat at the top of
//   every page, "Printed By : ..." at the bottom right (the stock look, common/reportStyle.ts, STOCK_REPORT_CSS).
//   The layout is made ONCE here (buildLayout) as rows of cells: the preview / printer (buildHtml) and the PDF
//   (RptFinDocListPdf.ts) only draw it, so the three can never differ.
// Printed through components/common/printHtml (a hidden iframe).
import { esc, printHtmlDocument } from "../../../common/printHtml";
import { reportPrintCss } from "../../../common/reportStyle";

// ---- what the server sends (names = the server's response keys) ----

export type FinDocListLine = {
  // Invoice: the Line No. and the VAT Slab of the line
  txtSlNo: number;
  txtVatSlab: string;
  txtAccountID: string;
  txtAccountName: string;
  txtDivID: string;
  txtCCID: string;
  txtDescription: string;
  txtDebit: number;
  txtCredit: number;
  txtTaxableAmount: number;
  txtVatPer: number;
  txtVatAmount: number;
  txtAmount: number;
};

export type FinDocListDocument = {
  txtBranchName: string;
  txtDocNo: string;
  // dd-MMM-yyyy
  txtDate: string;
  txtCashBankName: string;
  txtCostCenter: string;
  txtPartyName: string;
  txtPartyID: string;
  txtReference: string;
  // Invoice: the Payment Terms
  txtPaymentTerms: string;
  // Supplier Invoice: the Misc. Supplier, the Sup. Invoice Date (dd-MMM-yyyy; the Sup. Invoice No. is txtReference) and the Description
  txtMiscID: string;
  txtMiscName: string;
  txtSupInvoiceDate: string;
  txtGlDescription: string;
  txtNote: string;
  // Receipt: the Type of the Receipt screen, B (Bank Receipt) or C (Cash Receipt)
  txtType: string;
  // who saved the document and when (dd/mm/yyyy hh:mm:ss): Prepared By
  txtPreparedBy: string;
  txtPreparedDate: string;
  txtCreditAccount: string;
  txtDebitAccount: string;
  lines: FinDocListLine[];
  txtTotalDebit: number;
  txtTotalCredit: number;
  txtTotalTaxableAmount: number;
  txtTotalVatAmount: number;
  txtTotal: number;
  txtAmountInWords: string;
};

export type FinDocListLayout = "receipt" | "payment" | "journal" | "creditNote" | "debitNote" | "invoice" | "supplierInvoice";

export type PrintReport = {
  txtCoName: string;
  txtHeading: string;
  txtReportInfo: string;
  txtLayout: FinDocListLayout;
  documents: FinDocListDocument[];
};

// the amounts: 2 decimals, a negative in brackets, 0 as 0.00
export const formatAmount = (value: number) => {
  const text = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return value < 0 ? `(${text})` : text;
};

// ---- the layout: rows of cells ----

export type Cell = {
  text: string;
  // how many columns the cell takes (1 when not given)
  span?: number;
  align?: "left" | "right" | "center";
  bold?: boolean;
  // a second line under the text (the description of a line)
  sub?: string;
  // the cell is split into equal parts, one text in each (Prepared By | Checked By | Approved By): `text` is then empty
  parts?: string[];
  // the share of each part (equal when not given)
  partWeights?: number[];
  // the share of each part in the Print Preview (the screen), when it differs from the print (PDF)
  previewPartWeights?: number[];
};

// info    a line of the document's details (Branch, Document No., Date ...)      labels  the column labels
// line    a line of the document                                                total   the Total row
// note    "Note : ..." and the signature line (no table lines)                  gap     the space after a block
// space   a small empty space (above the Note)
export type Row = { type: "info" | "labels" | "line" | "total" | "note" | "gap" | "space"; cells: Cell[] };

export type Block = Row[];

export type Layout = {
  // the width of every column (the weights add up to 1)
  weights: number[];
  blocks: Block[];
};

const info = (...cells: Cell[]): Row => ({ type: "info", cells });
const note = (text: string, span: number): Row => ({ type: "note", cells: [{ text, span }] });

// a small empty space (above the Note)
const space = (span: number): Row => ({ type: "space", cells: [{ text: "", span }] });

// one empty line under the Note, to write in
const blankLine = (span: number): Row => note("\u00a0", span);

// the Note of a document: some space above it, and the "Note :" label is printed also when there is no note
const noteRow = (d: FinDocListDocument, span: number): Row[] => [space(span), note(`Note : ${d.txtNote}`, span), blankLine(span)];

// the space after a block
const gap = (span: number): Row => ({ type: "gap", cells: [{ text: "", span }] });

const amount = (value: number): Cell => ({ text: formatAmount(value), align: "right" });

// ----- Receipt (BR, CR) and Payment (BP, CP): Account ID | Account Name / Description | Div. ID | CC. ID | Credit Amt. (Receipt) / Debit Amt. (Payment) -----
// both print as their screens: Branch | Type | No.;  Bank or Cash | Date;  Received From (Receipt) or Paid To (Payment) | Reference
const cashBankBlock = (d: FinDocListDocument, kind: "receipt" | "payment"): Block => [
  // the order of the Receipt screen: Branch | Type | Receipt No.;  Bank | Date;  Received From | Reference (the Reference label is
  // printed also when it is empty). Receipt No., Date and Reference start in the same column
  // Type is in the middle of the page (it starts at 47.7% of the width, so its middle is the middle of the page, the Receipt No. at 75%)
  info({ text: "", span: 3, parts: [`Branch : ${d.txtBranchName}`, `Type : ${d.txtType}`], partWeights: [47.7, 27.6] }, { text: `${kind === "receipt" ? "Receipt" : "Payment"} No. : ${d.txtDocNo}`, span: 2 }),
  info({ text: `${d.txtType === "C" ? "Cash" : "Bank"} : ${d.txtCashBankName}`, span: 3 }, { text: `Date : ${d.txtDate}`, span: 2 }),
  info({ text: `${kind === "receipt" ? "Received From" : "Paid To"} : ${d.txtPartyName}`, span: 3 }, { text: `Reference : ${d.txtReference}`, span: 2 }),
  {
    type: "labels",
    cells: [
      { text: "Account ID" },
      { text: "Account Name / Description" },
      { text: "Div. ID" },
      { text: "CC. ID" },
      { text: kind === "receipt" ? "Credit Amt." : "Debit Amt.", align: "right" }, // as the screen
    ],
  },
  ...d.lines.map(
    (l): Row => ({
      type: "line",
      cells: [
        { text: l.txtAccountID },
        { text: l.txtAccountName, sub: l.txtDescription },
        { text: l.txtDivID },
        { text: l.txtCCID },
        amount(l.txtAmount),
      ],
    })
  ),
  { type: "total", cells: [{ text: "Total :", span: 4, align: "right", bold: true }, { ...amount(d.txtTotal), bold: true }] },
  ...noteRow(d, 5),
  // as the Receipt / Payment screen print: Prepared By (the user, and the date and time under it) | Checked By | Approved By, and on a
  // payment also Received By (they start at equal distances: one cell of the whole width, split in equal parts)
  {
    type: "note",
    cells: [
      {
        text: "",
        span: 5,
        parts: [
          `Prepared By : ${d.txtPreparedBy}`,
          "Checked By :",
          "Approved By :",
          ...(kind === "payment" ? ["Received By :"] : []),
        ],
      },
    ],
  },
  { type: "note", cells: [{ text: d.txtPreparedDate, span: 2 }, { text: "", span: 3 }] },
  gap(5),
];

// ----- Journal (JV): as the Journal screen: Branch | Type | Journal No.;  Date;  Account ID | Account Name / Description | Div. ID | CC. ID | Debit Amt. | Credit Amt. -----
const journalScreenBlock = (d: FinDocListDocument): Block => [
  // as the screen: the Type is under the Branch; Journal No. and Date are on the right: they start at 80% of the width in the
  // Print Preview and at 74% in the print (PDF)
  info({ text: "", span: 6, parts: [`Branch : ${d.txtBranchName}`, `Journal No. : ${d.txtDocNo}`], partWeights: [74, 26], previewPartWeights: [80, 20] }),
  info({ text: "", span: 6, parts: [`Type : ${d.txtType}`, `Date : ${d.txtDate}`], partWeights: [74, 26], previewPartWeights: [80, 20] }),
  {
    type: "labels",
    cells: [
      { text: "Account ID" },
      { text: "Account Name / Description" },
      { text: "Div. ID" },
      { text: "CC. ID" },
      { text: "Debit Amt.", align: "right" },
      { text: "Credit Amt.", align: "right" },
    ],
  },
  ...d.lines.map(
    (l): Row => ({
      type: "line",
      cells: [
        { text: l.txtAccountID },
        { text: l.txtAccountName, sub: l.txtDescription },
        { text: l.txtDivID },
        { text: l.txtCCID },
        amount(l.txtDebit),
        amount(l.txtCredit),
      ],
    })
  ),
  {
    type: "total",
    cells: [
      { text: "Total :", span: 4, align: "right", bold: true },
      { ...amount(d.txtTotalDebit), bold: true },
      { ...amount(d.txtTotalCredit), bold: true },
    ],
  },
  ...noteRow(d, 6),
  // Prepared By (the user, and the date and time under it) | Checked By | Approved By, at equal distances
  { type: "note", cells: [{ text: "", span: 6, parts: [`Prepared By : ${d.txtPreparedBy}`, "Checked By :", "Approved By :"] }] },
  { type: "note", cells: [{ text: d.txtPreparedDate, span: 3 }, { text: "", span: 3 }] },
  gap(6),
];

// ----- Invoice (INV): as the Invoice screen: Branch | Invoice No. | Date;  Customer | Reference;  Payment Terms;
// Line | Description | VAT Slab | Amt. Ex. VAT | VAT Amt. | Amt. In. VAT -----
const invoiceBlock = (d: FinDocListDocument): Block => [
  // the Invoice No. starts at 48% of the width, the Date at 74% (the Reference on the line below starts under the Date)
  info({ text: "", span: 6, parts: [`Branch : ${d.txtBranchName}`, `Invoice No. : ${d.txtDocNo}`, `Date : ${d.txtDate}`], partWeights: [48, 26, 26] }),
  // as the General Ledger: the ID, a gap of 8 spaces, then the name
  info({ text: "", span: 6, parts: [`Customer : ${d.txtPartyID}${"\u00A0".repeat(8)}${d.txtPartyName}`, `Reference : ${d.txtReference}`], partWeights: [74, 26] }),
  info({ text: `Payment Terms : ${d.txtPaymentTerms}`, span: 6 }),
  {
    type: "labels",
    cells: [
      { text: "Line", align: "center" },
      { text: "Description" },
      { text: "VAT Slab" },
      { text: "Amt. Ex. VAT", align: "right" },
      { text: "VAT Amt.", align: "right" },
      { text: "Amt. In. VAT", align: "right" },
    ],
  },
  ...d.lines.map(
    (l): Row => ({
      type: "line",
      cells: [
        { text: String(l.txtSlNo), align: "center" },
        { text: l.txtDescription },
        { text: l.txtVatSlab },
        amount(l.txtTaxableAmount),
        amount(l.txtVatAmount),
        amount(l.txtAmount),
      ],
    })
  ),
  {
    type: "total",
    cells: [
      { text: "Total :", span: 3, align: "right", bold: true },
      { ...amount(d.txtTotalTaxableAmount), bold: true },
      { ...amount(d.txtTotalVatAmount), bold: true },
      { ...amount(d.txtTotal), bold: true },
    ],
  },
  ...noteRow(d, 6),
  // Prepared By (the user, and the date and time under it) | Checked By | Approved By, at equal distances
  { type: "note", cells: [{ text: "", span: 6, parts: [`Prepared By : ${d.txtPreparedBy}`, "Checked By :", "Approved By :"] }] },
  { type: "note", cells: [{ text: d.txtPreparedDate, span: 3 }, { text: "", span: 3 }] },
  gap(6),
];

// ----- Supplier Invoice (SINV): as the Supplier Invoice screen: Branch | Entry No. | Date;  Supplier;  Misc. Sup.;  Sup. Invoice No. | Sup. Invoice Date;
// Line | Account ID | Account Name | C.C. ID | VAT Slab | Amt. Ex. VAT | VAT Amt. | Amt. In. VAT;  Description;  Note -----
const supplierInvoiceBlock = (d: FinDocListDocument): Block => [
  // the Entry No. starts at 48% of the width, the Date at 74%; the Sup. Invoice Date on the line below starts under the Date
  info({ text: "", span: 8, parts: [`Branch : ${d.txtBranchName}`, `Entry No. : ${d.txtDocNo}`, `Date : ${d.txtDate}`], partWeights: [48, 26, 26] }),
  // as the General Ledger: the ID, a gap of 8 spaces, then the name
  info({ text: `Supplier : ${d.txtPartyID}${"\u00A0".repeat(8)}${d.txtPartyName}`, span: 8 }),
  ...(d.txtMiscID || d.txtMiscName
    ? [info({ text: `Misc. Sup. : ${d.txtMiscID}${"\u00A0".repeat(8)}${d.txtMiscName}`, span: 8 })]
    : []),
  info({ text: "", span: 8, parts: [`Sup. Invoice No. : ${d.txtReference}`, `Sup. Invoice Date : ${d.txtSupInvoiceDate}`], partWeights: [74, 26] }),
  {
    type: "labels",
    cells: [
      { text: "Line", align: "center" },
      { text: "Account ID" },
      { text: "Account Name" },
      { text: "C.C. ID" },
      { text: "VAT Slab" },
      { text: "Amt. Ex. VAT", align: "right" },
      { text: "VAT Amt.", align: "right" },
      { text: "Amt. In. VAT", align: "right" },
    ],
  },
  ...d.lines.map(
    (l): Row => ({
      type: "line",
      cells: [
        { text: String(l.txtSlNo), align: "center" },
        { text: l.txtAccountID },
        { text: l.txtAccountName },
        { text: l.txtCCID },
        { text: l.txtVatSlab },
        amount(l.txtTaxableAmount),
        amount(l.txtVatAmount),
        amount(l.txtAmount),
      ],
    })
  ),
  {
    type: "total",
    cells: [
      { text: "Total :", span: 5, align: "right", bold: true },
      { ...amount(d.txtTotalTaxableAmount), bold: true },
      { ...amount(d.txtTotalVatAmount), bold: true },
      { ...amount(d.txtTotal), bold: true },
    ],
  },
  // the Description and the Note labels are printed also when they are empty
  space(8),
  note(`Description : ${d.txtGlDescription}`, 8),
  note(`Note : ${d.txtNote}`, 8),
  blankLine(8),
  // Prepared By (the user, and the date and time under it) | Checked By | Approved By, at equal distances
  { type: "note", cells: [{ text: "", span: 8, parts: [`Prepared By : ${d.txtPreparedBy}`, "Checked By :", "Approved By :"] }] },
  { type: "note", cells: [{ text: d.txtPreparedDate, span: 3 }, { text: "", span: 5 }] },
  gap(8),
];

// ----- Credit Note (CN), Debit Note (DN): Sl.# | Description | Taxable Amt. | VAT Per | VAT Amt. | Amount Incl. VAT -----
const noteBlock = (d: FinDocListDocument, layout: "creditNote" | "debitNote"): Block => [
  info(
    { text: `Branch : ${d.txtBranchName}`, span: 3 },
    { text: `${layout === "creditNote" ? "Credit" : "Debit"} Note No. : ${d.txtDocNo}`, span: 3 }
  ),
  info({ text: `Credit Account : ${d.txtCreditAccount}`, span: 3 }, { text: `Date : ${d.txtDate}`, span: 3 }),
  info({ text: `Debit Account : ${d.txtDebitAccount}`, span: 3 }, { text: `Cost Center : ${d.txtCostCenter}`, span: 3 }),
  {
    type: "labels",
    cells: [
      { text: "Sl.#", align: "center" },
      { text: "Description" },
      { text: "Taxable Amt.", align: "right" },
      { text: "VAT Per", align: "right" },
      { text: "VAT Amt.", align: "right" },
      { text: "Amount Incl. VAT", align: "right" },
    ],
  },
  ...d.lines.map(
    (l, i): Row => ({
      type: "line",
      cells: [
        { text: String(i + 1), align: "center" },
        { text: l.txtDescription },
        amount(l.txtTaxableAmount),
        amount(l.txtVatPer),
        amount(l.txtVatAmount),
        amount(l.txtAmount),
      ],
    })
  ),
  {
    type: "total",
    cells: [
      { text: "Total :", span: 2, align: "right", bold: true },
      { ...amount(d.txtTotalTaxableAmount), bold: true },
      { text: "" },
      { ...amount(d.txtTotalVatAmount), bold: true },
      { ...amount(d.txtTotal), bold: true },
    ],
  },
  ...noteRow(d, 6),
  gap(6),
];

// the column widths of each layout (the old reports', the labels widened where the 11 px text needs room)
const WEIGHTS: Record<FinDocListLayout, number[]> = {
  // Account ID as wide as in the Receivables report (12%); the amounts only as wide as they need, so the Account Name has the room
  receipt: [0.12, 0.526, 0.107, 0.107, 0.14],
  payment: [0.12, 0.526, 0.107, 0.107, 0.14],
  journal: [0.12, 0.406, 0.107, 0.107, 0.13, 0.13],
  // the Line column is 3.6% of the table, as the Line column of the Stock Transfer print
  invoice: [0.036, 0.464, 0.1, 0.14, 0.12, 0.14],
  supplierInvoice: [0.036, 0.13, 0.254, 0.08, 0.08, 0.14, 0.12, 0.16],
  creditNote: [0.07, 0.33, 0.17, 0.1, 0.15, 0.18],
  debitNote: [0.07, 0.33, 0.17, 0.1, 0.15, 0.18],
};

export const buildLayout = (r: PrintReport): Layout => {
  const blocks: Block[] = r.documents.map((d) => {
    switch (r.txtLayout) {
      case "receipt":
        return cashBankBlock(d, "receipt");
      case "payment":
        return cashBankBlock(d, "payment");
      case "journal":
        return journalScreenBlock(d);
      case "invoice":
        return invoiceBlock(d);
      case "supplierInvoice":
        return supplierInvoiceBlock(d);
      default:
        return noteBlock(d, r.txtLayout);
    }
  });

  return { weights: WEIGHTS[r.txtLayout], blocks };
};

// ---- the preview and the printer ----

const cellHtml = (cell: Cell, tag: "td" | "th") => {
  const classes = [cell.align === "right" ? "r" : cell.align === "center" ? "c" : ""].filter(Boolean).join(" ");
  const text = cell.parts
    ? `<div style="display:flex">${cell.parts.map((p, i) => `<span style="flex:${(cell.previewPartWeights ?? cell.partWeights)?.[i] ?? 1} 1 0;min-width:0">${esc(p)}</span>`).join("")}</div>`
    : cell.bold
      ? `<b>${esc(cell.text)}</b>`
      : esc(cell.text);
  const sub = cell.sub ? `<br /><span class="d">${esc(cell.sub)}</span>` : "";

  return `<${tag}${cell.span && cell.span > 1 ? ` colspan="${cell.span}"` : ""}${classes ? ` class="${classes}"` : ""}>${text}${sub}</${tag}>`;
};

const rowHtml = (row: Row) => {
  switch (row.type) {
    case "labels":
      return `<tr class="labels">${row.cells.map((c) => cellHtml(c, "th")).join("")}</tr>`;
    case "total":
      return `<tr class="tot">${row.cells.map((c) => cellHtml(c, "td")).join("")}</tr>`;
    case "line":
      return `<tr class="line">${row.cells.map((c) => cellHtml(c, "td")).join("")}</tr>`;
    case "gap":
      return `<tr class="gap">${row.cells.map((c) => cellHtml(c, "td")).join("")}</tr>`;
    case "space":
      return `<tr class="info space">${row.cells.map((c) => cellHtml(c, "td")).join("")}</tr>`;
    default:
      return `<tr class="info">${row.cells.map((c) => cellHtml(c, "td")).join("")}</tr>`;
  }
};

export const buildHtml = (r: PrintReport) => {
  const layout = buildLayout(r);
  const columns = layout.weights.length;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Document List</title>
<style>${reportPrintCss({
    look: "inter",
    stockLook: true,
    reportInfo: r.txtReportInfo,
    orientation: "portrait",
    marginLeft: "20mm", // a wider left margin than the right one (10 mm)
    groupSelector: "td.group",
    extra: `@media screen { html body { padding-left: 60px; } } /* the wider left margin in the Print Preview too */ td, th { overflow-wrap: anywhere; } /* a long value without a space wraps inside its cell */ tr.info td { padding-bottom: 4px; } tr.gap td { height: 18px; border-bottom: 1px dotted #888; } tr.space, tr.space td { height: 10px; padding: 0; } tr.line td { padding-top: 10px; padding-bottom: 10px; vertical-align: top; } tr.line .d { display: block; margin-top: 6px; } tr.line:has(.d) td { padding-top: 8px; padding-bottom: 8px; } tbody.keep + tbody.keep tr:first-child { height: 39px; } tbody.keep + tbody.keep tr:first-child td { padding-top: 14px; } /* space under the dotted line before the next document */ .d { font-size: 10px; color: #333; } tr.info td.c { text-align: center; }`,
  })}
</style>
</head>
<body>
<table>
  <colgroup>
    ${layout.weights.map((w) => `<col style="width:${(w * 100).toFixed(1)}%" />`).join("")}
  </colgroup>
  <thead>
    <tr><td colspan="${columns}" class="co"   style="border:0">${esc(r.txtCoName)}</td></tr>
    <tr><td colspan="${columns}" class="head" style="border:0">${esc(r.txtHeading)}</td></tr>
    <tr><td colspan="${columns}" class="pagerow" style="border:0"></td></tr>
  </thead>
  ${layout.blocks.map((block) => `<tbody class="keep">${block.map(rowHtml).join("\n    ")}</tbody>`).join("\n  ")}
</table>
</body>
</html>`;
};

export const printFinDocListReport = (report: PrintReport): void => printHtmlDocument(buildHtml(report));
