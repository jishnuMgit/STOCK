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
  txtNote: string;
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
};

// info    a line of the document's details (Branch, Document No., Date ...)      labels  the column labels
// line    a line of the document                                                total   the Total row
// note    "Note : ..." and the signature line (no table lines)                  gap     the space after a block
export type Row = { type: "info" | "labels" | "line" | "total" | "note" | "gap"; cells: Cell[] };

export type Block = Row[];

export type Layout = {
  // the width of every column (the weights add up to 1)
  weights: number[];
  blocks: Block[];
};

const info = (...cells: Cell[]): Row => ({ type: "info", cells });
const note = (text: string, span: number): Row => ({ type: "note", cells: [{ text, span }] });

// the Note of a document (not printed when there is none)
const noteRow = (d: FinDocListDocument, span: number): Row[] => (d.txtNote ? [note(`Note : ${d.txtNote}`, span)] : []);

// the space after a block
const gap = (span: number): Row => ({ type: "gap", cells: [{ text: "", span }] });

const amount = (value: number): Cell => ({ text: formatAmount(value), align: "right" });

// ----- Receipt (BR, CR): Account ID | Account Name / Description | Div. ID | CC. ID | Amount -----
const receiptBlock = (d: FinDocListDocument): Block => [
  info({ text: `Branch : ${d.txtBranchName}`, span: 2 }, { text: `Receipt No. : ${d.txtDocNo}`, span: 3 }),
  info({ text: `Cash/Bank : ${d.txtCashBankName}`, span: 2 }, { text: `Date : ${d.txtDate}`, span: 3 }),
  info({ text: `Received From : ${d.txtPartyName}`, span: 2 }, { text: `Cost Center : ${d.txtCostCenter}`, span: 3 }),
  ...(d.txtReference ? [info({ text: `Reference : ${d.txtReference}`, span: 5 })] : []),
  {
    type: "labels",
    cells: [
      { text: "Account ID" },
      { text: "Account Name / Description" },
      { text: "Div. ID" },
      { text: "CC. ID" },
      { text: "Amount", align: "right" },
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
  note("Accountant ............................................", 5),
  gap(5),
];

// ----- Payment (BP, CP): Account ID | Name / Description | Div. ID | CC. ID | Amount -----
const paymentBlock = (d: FinDocListDocument): Block => [
  info({ text: `Branch : ${d.txtBranchName}`, span: 2 }, { text: `Payment No. : ${d.txtDocNo}`, span: 3 }),
  info({ text: `Mr/ M/s : ${d.txtPartyName}`, span: 2 }, { text: `Date : ${d.txtDate}`, span: 3 }),
  info({ text: `Bank : ${d.txtCashBankName}`, span: 2 }, { text: `Reference : ${d.txtReference}`, span: 3 }),
  info({ text: `Amount : ${formatAmount(d.txtTotal)}`, span: 5 }),
  info({ text: `S. R. : ${d.txtAmountInWords}`, span: 5 }),
  info({ text: `For : ${d.txtNote}`, span: 5 }),
  {
    type: "labels",
    cells: [
      { text: "Account ID" },
      { text: "Name / Description" },
      { text: "Div. ID" },
      { text: "CC. ID" },
      { text: "Amount", align: "right" },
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
  gap(5),
];

// the signatures at the end of the Payment list (the old report footer)
const paymentSignatures = (): Block => [
  gap(5),
  gap(5),
  {
    type: "note",
    cells: [
      { text: "Prepared By", align: "center" as const },
      { text: "Accountant", align: "center" as const },
      { text: "Regional Manager", span: 2, align: "center" as const },
      { text: "General Manager", align: "center" as const },
    ],
  },
];

// ----- Journal (JV), Invoice (INV), Supplier Invoice (SINV): Account ID | Account Name / Description | Div. ID | CC. ID | Debit | Credit -----
// (an invoice is shown as it is posted: its lines, VAT included; the Customer / Supplier is on the line under the Branch)
const journalBlock = (d: FinDocListDocument, docLabel = "Journal", partyLabel = ""): Block => [
  info({ text: `Branch : ${d.txtBranchName}`, span: 3 }, { text: `${docLabel} No. : ${d.txtDocNo}`, span: 3 }),
  partyLabel && (d.txtPartyID || d.txtPartyName)
    ? info(
        { text: `Date : ${d.txtDate}`, span: 3 },
        // as the General Ledger: the ID, a gap of 8 spaces, then the name
        { text: `${partyLabel} : ${d.txtPartyID}${"\u00A0".repeat(8)}${d.txtPartyName}`, span: 3 }
      )
    : info({ text: `Date : ${d.txtDate}`, span: 6 }),
  {
    type: "labels",
    cells: [
      { text: "Account ID" },
      { text: "Account Name / Description" },
      { text: "Div. ID" },
      { text: "CC. ID" },
      { text: "Debit", align: "right" },
      { text: "Credit", align: "right" },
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
  gap(6),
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
  // Account ID 105 px, Div. ID 75 px and CC. ID 75 px, as the grid of the Receipt screen (185 mm of the page = 699 px)
  receipt: [0.15, 0.426, 0.107, 0.107, 0.21],
  payment: [0.15, 0.426, 0.107, 0.107, 0.21],
  journal: [0.15, 0.336, 0.107, 0.107, 0.15, 0.15],
  invoice: [0.15, 0.336, 0.107, 0.107, 0.15, 0.15],
  supplierInvoice: [0.15, 0.336, 0.107, 0.107, 0.15, 0.15],
  creditNote: [0.07, 0.33, 0.17, 0.1, 0.15, 0.18],
  debitNote: [0.07, 0.33, 0.17, 0.1, 0.15, 0.18],
};

export const buildLayout = (r: PrintReport): Layout => {
  const blocks: Block[] = r.documents.map((d) => {
    switch (r.txtLayout) {
      case "receipt":
        return receiptBlock(d);
      case "payment":
        return paymentBlock(d);
      case "journal":
        return journalBlock(d);
      case "invoice":
        return journalBlock(d, "Invoice", "Customer");
      case "supplierInvoice":
        return journalBlock(d, "Supplier Invoice", "Supplier");
      default:
        return noteBlock(d, r.txtLayout);
    }
  });

  if (r.txtLayout === "payment") blocks.push(paymentSignatures());

  return { weights: WEIGHTS[r.txtLayout], blocks };
};

// ---- the preview and the printer ----

const cellHtml = (cell: Cell, tag: "td" | "th") => {
  const classes = [cell.align === "right" ? "r" : cell.align === "center" ? "c" : ""].filter(Boolean).join(" ");
  const text = cell.bold ? `<b>${esc(cell.text)}</b>` : esc(cell.text);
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
      return `<tr>${row.cells.map((c) => cellHtml(c, "td")).join("")}</tr>`;
    case "gap":
      return `<tr class="gap">${row.cells.map((c) => cellHtml(c, "td")).join("")}</tr>`;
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
    marginLeft: "15mm",
    groupSelector: "td.group",
    extra: `tr.gap td { height: 18px; border-bottom: 1px dotted #888; } .d { font-size: 10px; color: #333; } tr.info td.c { text-align: center; }`,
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
