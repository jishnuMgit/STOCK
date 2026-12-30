import pool from "../../../../DB/db.js";
import { ServiceError } from "../SupplierInvoice/SupplierInvoiceService.js";
import { DOC_TYPE, type Ctx, type DocKeyInput } from "./SupplierCreditNoteService.js";

/* =========================================================
   SUPPLIER CREDIT NOTE PRINT  (old rptSupplierInvoiceRefundPrint)
   dbo.sp_rptsuppliercreditnoteprint (a procedure) hands back a
   cursor in p_result, fetched on the same connection inside one transaction.
   The header logo is tblcompany.fcologo (dbo.getcompanylogo).
========================================================= */

const HEADING = "Supplier Credit Note";

const text = (v: unknown): string => (v == null ? "" : String(v).trim());

const toNumber = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const pad = (v: number) => String(v).padStart(2, "0");

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/* timestamp (no tz) comes back as a local Date */
const formatDate = (v: unknown): string =>
  v instanceof Date
    ? `${pad(v.getDate())}-${MONTHS[v.getMonth()]}-${v.getFullYear()}`
    : text(v);

const formatDateTime = (v: unknown): string =>
  v instanceof Date
    ? `${pad(v.getDate())}/${pad(v.getMonth() + 1)}/${v.getFullYear()} ${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`
    : text(v);

async function runPrintProcedure(
  params: [string, number, string, string, string],
): Promise<Record<string, unknown>[]> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await client.query(
      `CALL dbo.sp_rptsuppliercreditnoteprint(
         $1::varchar, $2::smallint, $3::varchar, $4::varchar, $5::varchar
       )`,
      params,
    );
    const rows = await client.query(`FETCH ALL FROM "${text(r.rows[0]?.p_result)}"`);
    await client.query("COMMIT");
    return rows.rows;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

const logoUrlOf = async (coId: string): Promise<string> => {
  const r = await pool.query(`SELECT dbo.getcompanylogo($1) AS fcompanylogo`, [coId]);
  const logo = r.rows[0]?.fcompanylogo as Buffer | null | undefined;
  return logo?.length ? `data:image/png;base64,${logo.toString("base64")}` : "";
};

/* null when the document does not exist */
export async function getSupplierCreditNotePrintData(
  ctx: Ctx,
  q: Partial<DocKeyInput>,
) {
  if (!ctx.coId) throw new ServiceError(401, "Authentication required");

  const year = text(q.year);
  const brId = text(q.brId);
  const docNo = text(q.docNo).toUpperCase();
  if (!/^\d{4}$/.test(year) || !brId || !docNo)
    throw new ServiceError(400, "year, brId and docNo are required");

  const dbRows = await runPrintProcedure([ctx.coId, Number(year), brId, DOC_TYPE, docNo]);
  if (dbRows.length === 0) return null;

  const first = dbRows[0];
  const lines = (...values: unknown[]) => values.map(text);

  return {
    heading: HEADING,
    logoUrl: await logoUrlOf(ctx.coId),

    company: {
      nameEn: text(first.fconame),
      nameAr: text(first.fconame_a),
      /* same line order as the old report: address 1, 2, 4, VAT, telephone */
      addressEn: lines(
        first.fcombinedaddress1,
        first.fcombinedaddress2,
        first.fcombinedaddress4,
        first.fcombinedaddress3,
        first.fcombinedtelephone,
      ),
      addressAr: lines(
        first.fcombinedaddress1_a,
        first.fcombinedaddress2_a,
        first.fcombinedaddress4_a,
        first.fcombinedaddress3_a,
        first.fcombinedtelephone_a,
      ),
    },

    branchId: text(first.fbrid),
    branchName: text(first.fbrname),
    docNo: text(first.fdocno),
    date: formatDate(first.fdate),

    supplierId: text(first.fsupplierid),
    supplierName: text(first.faccountname),
    miscSupplierId: text(first.fcashsupplierid),
    miscSupplierName: text(first.fcashsuppliername),
    supplierVatNo: text(first.fsuppliervatno),
    supplierInvNo: text(first.fsupplierinvno),
    supplierInvDate: formatDate(first.fsupplierdate),

    invoiceNote: text(first.finvdescription),

    netAmountExclVat: toNumber(first.fnetdocamtwovat),
    netVatAmount: toNumber(first.fnetvatamt),
    netAmount: toNumber(first.fnetdocamt),

    preparedBy: text(first.fuserid),
    preparedDate: formatDateTime(first.fuserdate),

    rows: dbRows.map((r) => ({
      accountId: text(r.fdebitaccountid),
      accountName: text(r.fdebitaccountname),
      ccId: text(r.fccid),
      description: text(r.fgldescription), // of this line (one row per line)
      amountExclVat: toNumber(r.famountexclvat),
      vatPer: toNumber(r.fvatper),
      vatAmt: toNumber(r.fvatamt),
      amountInclVat: toNumber(r.famountinclvat),
    })),
  };
}
