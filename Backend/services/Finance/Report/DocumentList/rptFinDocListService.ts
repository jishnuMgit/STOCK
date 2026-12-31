import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";
import { amountToWords } from "../../../../utils/numberToWords.js";

/* =========================================================
   DOCUMENT LIST (Finance) - the old frmRptFinDocList
     dbo.fillfindocprint    the Finance documents (the Document list)
     dbo.sp_rptfindoclist   the lines of the documents of one kind, by Document No. or by Document Date
   The keys of what is sent to the page are the names of the page's elements (txt...), never the column names.
========================================================= */

const text = (value: unknown): string => String(value ?? "").trim();

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

// the amounts are kept to 2 decimals so the additions do not drag float noise along
const round2 = (value: number): number => Math.round(value * 100) / 100;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// dd-MMM-yyyy of a date the database sent (a Date or a yyyy-mm-dd text)
const ddmmmyyyy = (value: unknown): string => {
  const d = value instanceof Date ? value : new Date(`${text(value).slice(0, 10)}T00:00:00`);

  if (Number.isNaN(d.getTime())) return "";

  return `${String(d.getDate()).padStart(2, "0")}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`;
};

export type PostStatus = "ALL" | "POSTED" | "UNPOSTED";

/* ---------------------------------------------------------
   THE DOCUMENT LIST
   Only the documents that have a printed layout are listed: Receipts, Payments, Journal, Credit and Debit Notes, Invoice and Supplier Invoice.
--------------------------------------------------------- */

export type DocumentType = { docType: string; docName: string };

// the layout of each document: the print of the lines is made from it
export type FinDocListKind = "receipt" | "payment" | "journal" | "creditNote" | "debitNote" | "invoice" | "supplierInvoice";

const KINDS: Record<string, FinDocListKind> = {
  BR: "receipt",
  CR: "receipt",
  BP: "payment",
  CP: "payment",
  JV: "journal",
  CN: "creditNote",
  DN: "debitNote",
  INV: "invoice",
  SINV: "supplierInvoice",
};

export const getKind = (lkpDocument: string): FinDocListKind | undefined => KINDS[lkpDocument];

export const getDocuments = async (PstrCoID: string): Promise<DocumentType[]> => {
  const { rows } = await pool.query(`SELECT fdoctype, fdocname FROM dbo.fillfindocprint($1)`, [PstrCoID]);

  return rows
    .map((r) => ({ docType: text(r.fdoctype), docName: text(r.fdocname) }))
    .filter((d) => d.docType in KINDS);
};

/* ---------------------------------------------------------
   THE REPORT
--------------------------------------------------------- */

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
  // the amount of the line in the layout of the document: Receipt = credit, Payment = debit, Credit Note = credit,
  // Debit Note = debit (a Journal shows its debit and credit side by side)
  txtAmount: number;
};

// dd/mm/yyyy hh:mm:ss of a date the database sent (server time, as the Receipt print shows it)
const ddmmyyyyhhmmss = (value: unknown): string => {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return "";

  const p = (n: number) => String(n).padStart(2, "0");

  return `${p(value.getDate())}/${p(value.getMonth() + 1)}/${value.getFullYear()} ${p(value.getHours())}:${p(value.getMinutes())}:${p(value.getSeconds())}`;
};

export type FinDocListDocument = {
  txtBranchName: string;
  txtDocNo: string;
  // dd-MMM-yyyy
  txtDate: string;
  // Receipt / Payment: the Cash / Bank account
  txtCashBankName: string;
  // Receipt / Payment: the cost center of the Cash / Bank row; Credit / Debit Note: the cost center of the document
  txtCostCenter: string;
  // Receipt: Received From; Payment: Mr/ M/s
  txtPartyName: string;
  // Invoice / Supplier Invoice: the ID of the customer / supplier (txtPartyName is then its name)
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
  // Credit / Debit Note: "ID - Name"
  txtCreditAccount: string;
  txtDebitAccount: string;
  lines: FinDocListLine[];
  txtTotalDebit: number;
  txtTotalCredit: number;
  txtTotalTaxableAmount: number;
  txtTotalVatAmount: number;
  // the total of the amounts of the lines
  txtTotal: number;
  // Payment: the total in words (the old "S. R. :")
  txtAmountInWords: string;
};

export type FinDocListParams = {
  PstrCoID: string;
  PstrYear: string;
  lkpBranch: string;
  lkpDocument: string;
  // "ID" By Document No., "Date" By Document Date
  rdgFilter: "ID" | "Date";
  txtFromDocNo: string;
  txtToDocNo: string;
  dtpFromDate: string | null;
  dtpToDate: string | null;
  lkpPostStatus: PostStatus;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = Record<string, any>;

const named = (id: unknown, name: unknown): string => {
  const accountId = text(id);
  const accountName = text(name);

  return accountId && accountName ? `${accountId} - ${accountName}` : accountId || accountName;
};

// the lines of every document of the search, one document after the other (the procedure gives them in that order)
export const getFinDocList = async (p: FinDocListParams): Promise<FinDocListDocument[]> => {
  const kind = KINDS[p.lkpDocument];

  if (!kind) throw new Error(`'${p.lkpDocument}' is not in the Document List`);

  const client: PoolClient = await pool.connect();
  let rows: DbRow[];

  try {
    // CALL and FETCH must run in ONE transaction
    await client.query("BEGIN");

    const cursor = `cur_rptfindoclist_${process.pid}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    await client.query(
      `
      CALL dbo.sp_rptfindoclist(
        p_pstrcoid      => $1::varchar,
        p_pstryear      => $2::varchar,
        p_strbrid       => $3::varchar,
        p_strdoctype    => $4::varchar,
        p_rdgbyidordate => $5::smallint,
        p_strfromdocno  => $6::varchar,
        p_strtodocno    => $7::varchar,
        p_dtpfromdate   => $8::date,
        p_dtptodate     => $9::date,
        p_strpoststatus => $10::varchar,
        p_result        => $11::refcursor
      )
      `,
      [
        p.PstrCoID,
        p.PstrYear,
        p.lkpBranch,
        p.lkpDocument,
        p.rdgFilter === "ID" ? 0 : 1,
        p.txtFromDocNo,
        p.txtToDocNo,
        p.dtpFromDate,
        p.dtpToDate,
        p.lkpPostStatus,
        cursor,
      ]
    );

    ({ rows } = await client.query(`FETCH ALL FROM "${cursor}"`));

    await client.query("COMMIT");
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  const documents: FinDocListDocument[] = [];
  let current: FinDocListDocument | undefined;
  let currentNo = "";

  for (const r of rows) {
    const docNo = text(r.fdocno);

    if (!current || docNo !== currentNo) {
      currentNo = docNo;
      current = {
        txtBranchName: text(r.fbrname),
        txtDocNo: docNo,
        txtDate: ddmmmyyyy(r.fdate),
        txtCashBankName: kind === "receipt" || kind === "payment" ? text(r.fcbaccountname) : "",
        txtCostCenter: kind === "receipt" || kind === "payment" ? text(r.fcbccid) : text(r.fccid),
        // Receipt: Received From; Payment: Mr/ M/s; Invoice / Supplier Invoice: the name of the customer / supplier
        txtPartyName:
          kind === "invoice" || kind === "supplierInvoice" ? text(r.fcsaccountname) : text(r.freceivedfrompaidto),
        txtPartyID: kind === "invoice" || kind === "supplierInvoice" ? text(r.fcsaccountid) : "",
        txtReference: text(r.freference),
        txtPaymentTerms: text(r.fpaymentterms),
        txtMiscID: text(r.fmisccsaccountid),
        txtMiscName: text(r.fmisccsaccountname),
        txtSupInvoiceDate: ddmmmyyyy(r.fsupplierinvdate),
        txtGlDescription: text(r.fgldescription),
        txtNote: text(r.fnote),
        txtType: p.lkpDocument === "JV" ? text(r.fjvtypename) : p.lkpDocument === "BR" || p.lkpDocument === "BP" ? "B" : p.lkpDocument === "CR" || p.lkpDocument === "CP" ? "C" : "",
        txtPreparedBy: text(r.fcuserid),
        txtPreparedDate: ddmmyyyyhhmmss(r.fcuserdate),
        // a Credit Note credits the account of its lines, a Debit Note debits it; the other account is on the other side
        txtCreditAccount:
          kind === "creditNote"
            ? named(r.faccountid, r.faccountname)
            : kind === "debitNote"
              ? named(r.fcbaccountid, r.fcbaccountname)
              : "",
        txtDebitAccount:
          kind === "debitNote"
            ? named(r.faccountid, r.faccountname)
            : kind === "creditNote"
              ? named(r.fcbaccountid, r.fcbaccountname)
              : "",
        lines: [],
        txtTotalDebit: 0,
        txtTotalCredit: 0,
        txtTotalTaxableAmount: 0,
        txtTotalVatAmount: 0,
        txtTotal: 0,
        txtAmountInWords: "",
      };
      documents.push(current);
    }

    // an Invoice line has its Amt. In. VAT (the Excel sheet shows it as the Debit)
    const debit = kind === "invoice" || kind === "supplierInvoice" ? num(r.famtinvat) : num(r.fdebit);
    const credit = num(r.fcredit);

    current.lines.push({
      txtSlNo: num(r.fslno),
      txtVatSlab: text(r.fvatslab),
      txtAccountID: text(r.faccountid),
      txtAccountName: text(r.faccountname),
      txtDivID: text(r.fdivid),
      txtCCID: text(r.fccid),
      txtDescription: text(r.fdescription),
      txtDebit: debit,
      txtCredit: credit,
      txtTaxableAmount: num(r.ftaxableamt),
      txtVatPer: num(r.fvatper),
      txtVatAmount: num(r.fvatamt),
      txtAmount: kind === "receipt" || kind === "creditNote" ? credit : debit,
    });
  }

  for (const d of documents) {
    d.txtTotalDebit = round2(d.lines.reduce((sum, l) => sum + l.txtDebit, 0));
    d.txtTotalCredit = round2(d.lines.reduce((sum, l) => sum + l.txtCredit, 0));
    d.txtTotalTaxableAmount = round2(d.lines.reduce((sum, l) => sum + l.txtTaxableAmount, 0));
    d.txtTotalVatAmount = round2(d.lines.reduce((sum, l) => sum + l.txtVatAmount, 0));
    d.txtTotal = round2(d.lines.reduce((sum, l) => sum + l.txtAmount, 0));
    d.txtAmountInWords = kind === "payment" ? amountToWords(d.txtTotal) : "";
  }

  return documents;
};
