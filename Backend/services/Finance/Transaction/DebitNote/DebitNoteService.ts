import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";
import { UserAudit } from "../../../../utils/UserAudit.js";
import { ServiceError } from "../Invoice/InvoiceService.js";

/* =========================================================
   DEBIT NOTE  (old clsDN / frmDN)
   Writes go through dbo.sp_pagedn (GHD / GTL read through the
   p_result cursor, S inserts one line with its postings, D deletes).
   Modify = D, then S for every line, keeping the original creator.
========================================================= */

export const DOC_TYPE = "DN";
const SCREEN_NAME = "Debit Note";
const SP = "dbo.sp_pagedn";
/* VB frmDN "Type": S = sales VAT account. The screen has no Type box,
   and VB requires a sales invoice, so it is always S. */
const TYPE_ID = "S";

/* VB control lengths / column sizes */
const LEN = { docNo: 14, invoiceNo: 15, documentNo: 15, desc: 100, note: 800 };
const DOC_NO_RE = /^[A-Za-z0-9/-]+$/;
const MAX_LINES = 999; // reverse lines are 1000 + n, VAT lines 2000 + n

export interface Ctx {
  coId?: string;
  userId?: string;
}

export interface DocKeyInput {
  year: string;
  brId: string;
  docNo: string;
}

export interface DebitNoteLineInput {
  documentNo?: string;
  description?: string;
  taxableAmt?: string | number;
  vatPercent?: string | number;
  /** as on the screen: a typed Incl. VAT can differ by 0.01 from Excl. + VAT % */
  amountInclVat?: string | number;
}

export interface SaveInput extends DocKeyInput {
  mode: "S" | "M";
  /** fdoctypeno, built by the frontend (getDocTypeNo) */
  docTypeNo?: string;
  date: string; // yyyy-mm-dd
  debitAccountId: string;
  creditAccountId: string;
  ccId?: string;
  invoiceNo: string;
  invoiceDate: string; // yyyy-mm-dd
  note: string;
  rows: DebitNoteLineInput[];
}

const str = (v: unknown) => (v == null ? "" : String(v));
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const normDocNo = (v: unknown) => str(v).trim().toUpperCase();
const isYmd = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(str(v));
/* yyyy-mm-dd -> dd/mm/yyyy, the format the procedure reads */
const dmy = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;

/* timestamp (no tz) comes back as a local Date */
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: unknown) =>
  d instanceof Date
    ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    : str(d).slice(0, 10);
const ts = (d: unknown) =>
  d instanceof Date
    ? `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    : "";
const stamp = (user: unknown, d: unknown) =>
  user
    ? `${str(user)} ${d instanceof Date ? `${dmy(ymd(d))} ${pad(d.getHours())}:${pad(d.getMinutes())}` : ""}`.trim()
    : "";

const requireAuth = (ctx: Ctx): { coId: string; userId: string } => {
  if (!ctx.coId || !ctx.userId)
    throw new ServiceError(401, "Authentication required");
  return { coId: ctx.coId, userId: ctx.userId };
};

const parseKey = (q: Partial<DocKeyInput>): DocKeyInput => {
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  const docNo = normDocNo(q.docNo);
  if (!/^\d{4}$/.test(year) || !brId || !docNo)
    throw new ServiceError(400, "year, brId and docNo are required");
  return { year, brId, docNo };
};

const withTransaction = async <T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    /* RAISE EXCEPTION in the procedure (e.g. VAT account not set) is a user message */
    if ((e as { code?: string }).code === "P0001")
      throw new ServiceError(400, (e as Error).message);
    throw e;
  } finally {
    client.release();
  }
};

/* CALL dbo.sp_pagedn(p_name => $n, ...) */
const callSp = (db: PoolClient, args: Record<string, unknown>) => {
  const keys = Object.keys(args);
  return db.query(
    `CALL ${SP}(${keys.map((k, i) => `p_${k} => $${i + 1}`).join(", ")})`,
    keys.map((k) => args[k]),
  );
};

const keyArgs = (coId: string, k: DocKeyInput) => ({
  gstrcoid: coId,
  gintyear: Number(k.year),
  strbrid: k.brId,
  strdoctype: DOC_TYPE,
  strdocno: k.docNo,
});

/* GHD / GTL: read the cursor in the same transaction */
const readCursor = async (
  db: PoolClient,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>[]> => {
  const r = await callSp(db, args);
  const name = str(r.rows[0]?.p_result);
  if (!name) return [];
  const rows = await db.query(`FETCH ALL FROM "${name}"`);
  await db.query(`CLOSE "${name}"`);
  return rows.rows;
};

const readHeader = async (db: PoolClient, coId: string, k: DocKeyInput) =>
  (await readCursor(db, { strmode: "GHD", ...keyArgs(coId, k) }))[0];

export const requireBranch = async (coId: string, userId: string, brId: string) => {
  const r = await pool.query(
    `SELECT 1 FROM dbo.filluserbranch($1::varchar, $2::varchar) WHERE fbrid = $3`,
    [coId, userId, brId],
  );
  if (r.rows.length === 0)
    throw new ServiceError(403, "You do not have access to this branch");
};

/* VB YearCloseStatusID = "P" */
const requireYearOpen = async (coId: string, brId: string, year: string) => {
  const r = await pool.query(
    `SELECT 1 FROM dbo.tblyear
      WHERE fcoid = $1 AND fbrid = $2 AND fyear::text = $3
        AND trim(fyearclosestatusid::text) = 'P'`,
    [coId, brId, year],
  );
  if (r.rows.length > 0)
    throw new ServiceError(
      400,
      "'Login Year' has permanently closed. So, you can't Save/Modify any document with this 'Year'",
    );
};

/* VB: posted documents are locked; ZATCA cleared ones cannot be changed */
const requireEditable = async (
  db: PoolClient,
  coId: string,
  k: DocKeyInput,
  action: "modified" | "deleted",
) => {
  const r = await db.query(
    `SELECT bool_or(COALESCE(fpost, false) AND forigin = 'UI') AS posted,
            bool_or(COALESCE(fzatcacleared, false)) AS zatca
       FROM dbo.tblfintrans
      WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5`,
    [coId, k.year, k.brId, DOC_TYPE, k.docNo],
  );
  if (r.rows[0]?.zatca)
    throw new ServiceError(
      409,
      `Already submitted to ZATCA, the E-Invoice cannot be ${action}`,
    );
  if (r.rows[0]?.posted)
    throw new ServiceError(409, `Posted document cannot be ${action}`);
};

/* =========================================================
   Lookups: GL account heads + customers / suppliers
========================================================= */
export const getAccounts = async (ctx: Ctx) => {
  const { coId } = requireAuth(ctx);
  const r = await pool.query(
    `SELECT faccountid AS id, faccountname AS name, COALESCE(fhavecc, false) AS "haveCc"
       FROM dbo.filllookupaccountname($1::varchar)
     UNION ALL
     SELECT fcsaccountid, fcsaccountname, false
       FROM dbo.tblaccountcs WHERE fcoid = $1
     ORDER BY 2`,
    [coId],
  );
  return r.rows;
};

/* Credit Account list: the account heads that are revenue accounts (dbo.isincome) */
export const getRevenueAccounts = async (ctx: Ctx) => {
  const { coId } = requireAuth(ctx);
  const r = await pool.query(
    `SELECT faccountid AS id, faccountname AS name, COALESCE(fhavecc, false) AS "haveCc"
       FROM dbo.filllookupaccountname($1::varchar)
      WHERE dbo.isincome($1::varchar, faccountid)
      ORDER BY faccountid`,
    [coId],
  );
  return r.rows;
};

export const getCostCenters = async (ctx: Ctx) => {
  const { coId } = requireAuth(ctx);
  const r = await pool.query(
    `SELECT fccid AS id, fccname AS name FROM dbo.fillcostcenters($1::varchar)`,
    [coId],
  );
  return r.rows;
};

/* =========================================================
   Next Debit Note no.: filled only when numbering is "Auto" (as VB)
========================================================= */
const numberingOf = async (
  db: Pick<PoolClient, "query">,
  coId: string,
  year: string,
  brId: string,
) => {
  const cfg = (
    await db.query(
      `SELECT fdocnoprefix, fseqnoincrementmode FROM dbo.tbldocumentno
        WHERE fcoid = $1 AND fyear = $2 AND fbrid = $3 AND fdoctype = $4
          AND fdocnoprefix IS NOT NULL AND fseqnolen IS NOT NULL
          AND fstartseqno IS NOT NULL
        LIMIT 1`,
      [coId, year, brId, DOC_TYPE],
    )
  ).rows[0];
  if (!cfg || str(cfg.fseqnoincrementmode).trim() !== "Auto")
    return { docNo: "", auto: false };

  const r = await db.query(
    `SELECT fdocno FROM dbo.getnextdocno($1::varchar, $2::varchar, $3::varchar, $4::varchar)`,
    [coId, year, brId, DOC_TYPE],
  );
  return { docNo: str(r.rows[0]?.fdocno).trim(), auto: true };
};

export const getNextDocNo = async (
  ctx: Ctx,
  q: { year?: unknown; brId?: unknown },
) => {
  const { coId } = requireAuth(ctx);
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  if (!year || !brId) throw new ServiceError(400, "year and brId are required");
  const { docNo } = await numberingOf(pool, coId, year, brId);
  return { docNo };
};

/* =========================================================
   Get one document (GHD + GTL); null when it does not exist
========================================================= */
export const getDebitNote = async (ctx: Ctx, q: Partial<DocKeyInput>) => {
  const { coId } = requireAuth(ctx);
  const key = parseKey(q);

  return withTransaction(async (client) => {
    const h = await readHeader(client, coId, key);
    if (!h) return null;
    const tl = await readCursor(client, { strmode: "GTL", ...keyArgs(coId, key) });

    return {
      header: {
        brId: key.brId,
        docNo: key.docNo,
        date: h.fdate ? ymd(h.fdate) : "",
        debitAccountId: str(h.faccountid),
        creditAccountId: str(h.fcbaccountid),
        ccId: str(h.fcbccid),
        invoiceType: str(h.finvrcntype),
        invoiceNo: str(h.finvrcnno),
        invoiceDate: h.finvrcndate ? ymd(h.finvrcndate) : "",
        note: str(h.fnote),
      },
      rows: tl.map((r) => ({
        documentNo: str(r.fdncndocno),
        description: str(r.fdescription),
        taxableAmt: num(r.ftaxableamt).toFixed(2),
        vatPercent: String(num(r.fvatper)),
        vatAmt: num(r.fvatamt).toFixed(2),
        amountInclVat: num(r.fdebit).toFixed(2),
      })),
      posted: h.fpost === true,
      savedBy: stamp(h.fcuserid, h.fcuserdate),
      modifiedBy: stamp(h.fmuserid, h.fmuserdate),
    };
  });
};

/* =========================================================
   Validation (VB ValidateMe / ValidateGrid)
========================================================= */
const validate = (input: SaveInput) => {
  const fail = (m: string) => new ServiceError(400, m);
  const year = str(input.year).trim();
  const brId = str(input.brId).trim();
  const docNo = normDocNo(input.docNo);
  const debitId = str(input.debitAccountId).trim();
  const creditId = str(input.creditAccountId).trim();
  const invoiceNo = normDocNo(input.invoiceNo);
  const note = str(input.note).trim();

  if (!brId) throw fail("Please select a 'Branch'");
  if (!docNo) throw fail("Please input 'D.N. No.'");
  if (docNo.length > LEN.docNo || !DOC_NO_RE.test(docNo))
    throw fail(`${docNo} is an invalid 'D.N. No.'`);
  if (!creditId) throw fail("Please select 'Credit Account'");
  if (!debitId) throw fail("Please select 'Debit Account'");
  if (debitId === creditId)
    throw fail("'Debit Account' and 'Credit Account' cannot be the same");
  if (!isYmd(input.date)) throw fail("Please select 'Date'");
  if (input.date.slice(0, 4) !== year)
    throw fail("'Login Year' should be same as 'Transaction Year'");
  if (!invoiceNo) throw fail("Please input 'Invoice No.'");
  if (invoiceNo.length > LEN.invoiceNo)
    throw fail(`'Invoice No.' cannot exceed ${LEN.invoiceNo} characters`);
  if (!isYmd(input.invoiceDate)) throw fail("Please select 'Invoice Date'");

  /* an empty line is dropped, as VB DeleteEmptyRow does */
  const filled = (input.rows ?? []).filter((r) =>
    [r.documentNo, r.description, r.taxableAmt, r.vatPercent].some(
      (v) => str(v).trim() !== "",
    ),
  );
  if (filled.length === 0)
    throw fail("Please input at least one description in the grid");
  if (filled.length > MAX_LINES) throw fail(`At most ${MAX_LINES} lines are allowed`);

  const lines = filled.map((r, i) => {
    const slNo = i + 1;
    const bad = (m: string) => fail(`Sl.# : ${slNo} - ${m}`);
    const documentNo = str(r.documentNo).trim();
    const description = str(r.description).trim();
    const vatText = str(r.vatPercent).trim();
    if (!documentNo) throw bad("Please input the 'Document No.'");
    if (documentNo.length > LEN.documentNo)
      throw bad(`'Document No.' cannot exceed ${LEN.documentNo} characters`);
    if (!description) throw bad("Please input the 'Description'");
    if (description.length > LEN.desc)
      throw bad(`'Description' cannot exceed ${LEN.desc} characters`);
    if (vatText === "" || !Number.isInteger(Number(vatText)))
      throw bad("Please select 'VAT Per'");

    const taxable = round2(num(r.taxableAmt));
    const vatPer = Number(vatText);
    if (taxable <= 0) throw bad("Amount should be greater than '0'.");
    /* VAT Amt = Incl. - Excl.; it may be off the VAT % by one rounding step, never at 0% */
    const computed = round2((taxable * vatPer) / 100);
    const givenIncl = str(r.amountInclVat).trim();
    const incl = givenIncl === "" ? round2(taxable + computed) : round2(num(givenIncl));
    const vatAmt = round2(incl - taxable);
    if (Math.abs(vatAmt - computed) > (vatPer ? 0.011 : 0.001))
      throw bad("'Amt. In. VAT' does not match 'Amt. Ex. VAT' and 'VAT %'");
    return { slNo, documentNo, description, taxable, vatPer, vatAmt, incl };
  });

  if (!note) throw fail("Please input 'Note'");
  if (note.length > LEN.note) throw fail(`'Note' cannot exceed ${LEN.note} characters`);

  return {
    key: { year, brId, docNo },
    debitId,
    creditId,
    invoiceNo,
    note,
    ccId: str(input.ccId).trim(),
    lines,
    total: round2(lines.reduce((t, l) => t + l.incl, 0)),
  };
};

const audit = async (
  coId: string,
  key: DocKeyInput,
  action: string,
  userId: string,
  note: string,
) => {
  try {
    await UserAudit(coId, key.year, key.brId, DOC_TYPE, key.docNo, SCREEN_NAME, action, userId, note);
  } catch (e) {
    /* the document is already saved: do not fail the request over the audit */
    console.error("Debit Note audit error:", e);
  }
};

/* =========================================================
   Save / Modify  (VB cmdSave_Click)
========================================================= */
export const saveDebitNote = async (ctx: Ctx, input: SaveInput) => {
  const { coId, userId } = requireAuth(ctx);
  if (!["S", "M"].includes(input.mode))
    throw new ServiceError(400, "mode must be 'S' or 'M'");

  const v = validate(input);
  const { year, brId } = v.key;

  const requestedDocTypeNo = str(input.docTypeNo).trim();
  if (requestedDocTypeNo !== `${DOC_TYPE}/${v.key.docNo}`)
    throw new ServiceError(400, "Document type number does not match the D.N. No.");

  await requireBranch(coId, userId, brId);
  await requireYearOpen(coId, brId, year);

  /* VB IsActivePeriod */
  const period = await pool.query(
    `SELECT dbo.isactiveperiod($1::varchar, $2::varchar, $3::varchar) AS ok`,
    [coId, brId, dmy(input.date)],
  );
  if (period.rows[0]?.ok !== true)
    throw new ServiceError(400, "'Date' must be within the Active Period");

  const accounts = await getAccounts(ctx);
  const debit = accounts.find((a) => a.id === v.debitId);
  const credit = accounts.find((a) => a.id === v.creditId);
  if (!debit) throw new ServiceError(400, "Debit Account not found");
  if (!credit) throw new ServiceError(400, "Credit Account not found");

  /* VB HaveCC(credit account) */
  if (credit.haveCc) {
    if (!v.ccId) throw new ServiceError(400, "Please select 'Cost Center'");
    const cc = await getCostCenters(ctx);
    if (!cc.some((c) => c.id === v.ccId))
      throw new ServiceError(400, `Cost Center '${v.ccId}' not found`);
  }

  /* VAT % comes from the VAT slabs, as the VB lookup */
  const slabs = await pool.query(
    `SELECT fvatper FROM dbo.tblvatslab WHERE fcoid = $1`,
    [coId],
  );
  const rates = new Set(slabs.rows.map((r) => Number(r.fvatper)));
  const wrong = v.lines.find((l) => !rates.has(l.vatPer));
  if (wrong)
    throw new ServiceError(400, `Sl.# : ${wrong.slNo} - 'VAT %' ${wrong.vatPer} is not a VAT slab`);

  /* the invoice must exist as INV or INVR */
  const invoice = await pool.query(
    `SELECT 1 FROM dbo.tblfintrans
      WHERE fcoid = $1 AND fdoctype IN ('INV','INVR') AND fdocno = $2
      LIMIT 1`,
    [coId, v.invoiceNo],
  );
  if (invoice.rows.length === 0)
    throw new ServiceError(400, "Invoice No. does not exist");
  const invoiceType = "ST";

  const result = await withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `${DOC_TYPE}-${coId}-${year}-${brId}`,
    ]);

    let key = v.key;
    let docNoChanged = false;
    const exists = async () =>
      (
        await client.query(
          `SELECT 1 FROM dbo.tblfintrans
            WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
            LIMIT 1`,
          [coId, year, brId, DOC_TYPE, key.docNo],
        )
      ).rows.length > 0;

    let createdUserId = "";
    let createdUserDate = "";

    if (input.mode === "S") {
      if (await exists()) {
        /* VB: with auto numbering take the next free no., else refuse */
        const next = await numberingOf(client, coId, year, brId);
        if (!next.auto || !next.docNo)
          throw new ServiceError(
            409,
            "Debit Note with the same D.N. No. is already saved from other workstation",
          );
        key = { ...key, docNo: next.docNo };
        docNoChanged = true;
        if (await exists())
          throw new ServiceError(409, "D.N. No. already exists, try again");
      }
    } else {
      const h = await readHeader(client, coId, key);
      if (!h) throw new ServiceError(404, "Debit Note not found");
      await requireEditable(client, coId, key, "modified");
      createdUserId = str(h.fcuserid);
      createdUserDate = ts(h.fcuserdate);
      await callSp(client, { strmode: "D", ...keyArgs(coId, key) });
    }

    const digits = key.docNo.match(/(\d{1,9})$/);
    for (const l of v.lines)
      await callSp(client, {
        strmode: "S",
        ...keyArgs(coId, key),
        intmslno: l.slNo,
        intdocno: digits ? parseInt(digits[1], 10) : 0,
        dtpdate: dmy(input.date),
        strcustomerid: v.debitId,
        straccountid: v.creditId,
        strtypeid: TYPE_ID,
        strccid: v.ccId,
        numtaxableamt: l.taxable,
        intvatper: l.vatPer,
        numvatamt: l.vatAmt,
        numamountinclvat: l.incl,
        strdescription: l.description,
        strnote: v.note,
        strinvrcntype: invoiceType,
        strinvrcnno: v.invoiceNo,
        strtktvoucherno: l.documentNo,
        dtpinvrcndate: dmy(input.invoiceDate),
        dtpinvdate: null,
        gstruserid: userId,
        strcreateduserid: createdUserId || null,
        dtpcreateduserdate: createdUserDate || null,
        strdoctypeno: `${DOC_TYPE}/${key.docNo}`,
      });

    return { key, docNoChanged };
  });

  await audit(
    coId, result.key, input.mode, userId,
    `Date : ${input.date}; Debit Account ID : ${v.debitId}; Credit Account ID : ${v.creditId}; Lines : ${v.lines.length}; Total Amount : ${v.total.toFixed(2)}`,
  );

  return {
    message: input.mode === "S" ? "Saved successfully" : "Modified successfully",
    data: { docNo: result.key.docNo, docNoChanged: result.docNoChanged },
  };
};

/* =========================================================
   Delete (VB cmdDelete_Click -> ApplyD)
========================================================= */
export const deleteDebitNote = async (ctx: Ctx, q: Partial<DocKeyInput>) => {
  const { coId, userId } = requireAuth(ctx);
  const key = parseKey(q);
  await requireBranch(coId, userId, key.brId);
  await requireYearOpen(coId, key.brId, key.year);

  await withTransaction(async (client) => {
    if (!(await readHeader(client, coId, key)))
      throw new ServiceError(404, "Debit Note not found");
    await requireEditable(client, coId, key, "deleted");
    await callSp(client, { strmode: "D", ...keyArgs(coId, key) });
  });

  await audit(coId, key, "D", userId, `Debit Note No. : ${key.docNo}`);
  return { message: "Deleted successfully" };
};

/* =========================================================
   Post (VB cmdPost_Click). Only THIS document: the shared
   dbo.sp_pagefindocpost posts every unposted document of the type.
========================================================= */
export const postDebitNote = async (ctx: Ctx, q: Partial<DocKeyInput>) => {
  const { coId, userId } = requireAuth(ctx);
  const key = parseKey(q);
  await requireBranch(coId, userId, key.brId);
  await requireYearOpen(coId, key.brId, key.year);

  await withTransaction(async (client) => {
    if (!(await readHeader(client, coId, key)))
      throw new ServiceError(404, "New document can't be posted");
    for (const table of ["dbo.tblfintrans", "dbo.tblarap"])
      await client.query(
        `UPDATE ${table} SET fpost = true
          WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5`,
        [coId, key.year, key.brId, DOC_TYPE, key.docNo],
      );
  });

  await audit(coId, key, "T", userId, `Debit Note No. : ${key.docNo} posted`);
  return { message: "Document posted" };
};
