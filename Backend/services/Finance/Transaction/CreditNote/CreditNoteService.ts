import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";
import { UserAudit } from "../../../../utils/UserAudit.js";
import {
  getVatSlabTotals,
  sameVatSlabTotals,
} from "../../../../utils/vatSlabTotals.js";
import { ServiceError } from "../Invoice/InvoiceService.js";
import { customerBusinessType } from "../Invoice/InvoiceService.js";

/* =========================================================
   CREDIT NOTE - invoice refund  (old clsInvoiceRefund / frmInvoiceRefund)
   Stored in dbo.tblinvoice with document type INVR (one row per line,
   header values repeated on every row) through dbo.sp_pageinvoicecreditnote:
     GHD / GTL  get header / lines (with INV: the Sales Invoice being refunded)
     S  insert a line        M   update header on all lines
     M1 update a line        D1  delete a line
     D  delete the document  SF  post the financial entries
========================================================= */

export const DOC_TYPE = "INVR";
const SOURCE_DOC_TYPE = "INV";
const SCREEN_NAME = "Credit Note";
const SP_PAGE = "dbo.sp_pageinvoicecreditnote";

/* column sizes of dbo.tblinvoice */
const LEN = { docNo: 14, ref: 40, terms: 100, note: 300, desc: 500 };
const DOC_NO_RE = /^[A-Za-z0-9/-]+$/;

export interface Ctx {
  coId?: string;
  userId?: string;
}

export interface DocKeyInput {
  year: string;
  brId: string;
  docNo: string;
}

export interface CreditNoteLineInput {
  description?: string;
  amountExclVat?: string | number;
  vatPercent?: string | number;
  amountInclVat?: string | number;
  vatSlab?: string;
}

export interface SaveInput extends DocKeyInput {
  mode: "S" | "M";
  /** fdoctypeno, built by the frontend (getDocTypeNo) */
  docTypeNo?: string;
  date: string; // yyyy-mm-dd
  /** the Sales Invoice being refunded (tblinvoice.fsino) */
  salesInvoiceNo?: string;
  /* Amt. Ex. VAT per VAT Slab, as calculated by the screen */
  TotNtAmt?: number;
  TotSAmt?: number;
  TotZAmt?: number;
  customerId: string;
  refNo?: string;
  paymentTerms?: string;
  note?: string;
  rows: CreditNoteLineInput[];
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const str = (v: unknown) => (v == null ? "" : String(v));
const money = (v: unknown) => num(v).toFixed(2);
const normDocNo = (v: unknown) => str(v).trim().toUpperCase();

const requireAuth = (ctx: Ctx): { coId: string; userId: string } => {
  if (!ctx.coId || !ctx.userId)
    throw new ServiceError(401, "Authentication required");
  return { coId: ctx.coId, userId: ctx.userId };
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
    throw e;
  } finally {
    client.release();
  }
};

/* CALL dbo.sp_pageinvoicecreditnote(p_<name> => $n, ...) */
const callSp = (db: PoolClient, args: Record<string, unknown>) => {
  const keys = Object.keys(args);
  return db.query(
    `CALL ${SP_PAGE}(${keys.map((k, i) => `p_${k} => $${i + 1}`).join(", ")})`,
    keys.map((k) => args[k]),
  );
};

/* timestamp (no tz) comes back as a local Date -> "yyyy-mm-dd" */
const ymd = (d: unknown): string => {
  if (!(d instanceof Date)) return str(d).slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/* =========================================================
   Next credit note no. (dbo.getnextdocno, last no. from dbo.tblinvoice)
   As in VB: filled only when the numbering mode of the branch is "Auto".
========================================================= */
const numberingOf = async (
  db: Pick<PoolClient, "query">,
  coId: string,
  year: string,
  brId: string,
) => {
  const cfg = (
    await db.query(
      `SELECT fdocnoprefix, fstrictserialseqno, fseqnoincrementmode FROM dbo.tbldocumentno
        WHERE fcoid = $1 AND fyear = $2 AND fbrid = $3 AND fdoctype = $4
          AND fdocnoprefix IS NOT NULL AND fseqnolen IS NOT NULL
          AND fstartseqno IS NOT NULL
        LIMIT 1`,
      [coId, year, brId, DOC_TYPE],
    )
  ).rows[0];

  const prefix = str(cfg?.fdocnoprefix).trim();
  if (!cfg || str(cfg.fseqnoincrementmode).trim() !== "Auto")
    return { docNo: "", auto: false, strictSerial: false, prefix };

  const r = await db.query(
    `SELECT fdocno FROM dbo.getnextdocno($1::varchar, $2::varchar, $3::varchar, $4::varchar)`,
    [coId, year, brId, DOC_TYPE],
  );
  return {
    docNo: str(r.rows[0]?.fdocno).trim(),
    auto: true,
    strictSerial: Boolean(cfg.fstrictserialseqno),
    prefix,
  };
};

export const getNextDocNo = async (
  ctx: Ctx,
  q: { year?: unknown; brId?: unknown },
) => {
  const { coId } = requireAuth(ctx);
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  if (!year || !brId) throw new ServiceError(400, "year and brId are required");
  const { docNo, strictSerial } = await numberingOf(pool, coId, year, brId);
  return { docNo, strictSerial };
};

/* =========================================================
   Get one document (GHD + GTL); null when it does not exist
========================================================= */
const readDocument = async (
  ctx: Ctx,
  q: Partial<DocKeyInput>,
  docType: string,
) => {
  const { coId } = requireAuth(ctx);
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  const docNo = normDocNo(q.docNo);
  if (!year || !brId || !docNo)
    throw new ServiceError(400, "year, brId and docNo are required");

  const key = {
    pstrcoid: coId,
    pstryear: year,
    strbrid: brId,
    strinvno: docNo,
    strdoctype: docType,
  };

  return withTransaction(async (client) => {
    await callSp(client, { strmode: "GHD", ...key });
    const hd = await client.query(`FETCH ALL FROM cur_creditnote`);
    await client.query(`CLOSE cur_creditnote`);
    if (hd.rows.length === 0) return null;
    const h = hd.rows[0];

    await callSp(client, { strmode: "GTL", ...key });
    const tl = await client.query(`FETCH ALL FROM cur_creditnote`);
    await client.query(`CLOSE cur_creditnote`);

    /* the creator is the oldest line, the modifier the newest change */
    const who = (
      await client.query(
        `SELECT (SELECT concat_ws(' ', fcuserid, to_char(fcuserdate,'DD/MM/YYYY HH24:MI'))
                   FROM dbo.tblinvoice
                  WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
                  ORDER BY fcuserdate ASC NULLS LAST LIMIT 1) AS created,
                (SELECT concat_ws(' ', fmuserid, to_char(fmuserdate,'DD/MM/YYYY HH24:MI'))
                   FROM dbo.tblinvoice
                  WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
                    AND fmuserid IS NOT NULL
                  ORDER BY fmuserdate DESC NULLS LAST LIMIT 1) AS modified`,
        [coId, year, brId, docType, docNo],
      )
    ).rows[0];

    return {
      header: {
        brId,
        docNo,
        date: ymd(h.fdate),
        salesInvoiceNo: str(h.fsino),
        customerId: str(h.fcustomerid),
        refNo: str(h.freference),
        paymentTerms: str(h.fpaymentterms),
        note: str(h.fnote),
      },
      rows: tl.rows.map((r) => ({
        slNo: Number(r.fslno),
        description: str(r.fdescription),
        vatSlab: str(r.fvatslab),
        amountExclVat: money(r.famtexvat),
        vatPercent: money(r.fvatper),
        vatAmt: money(r.fvatamt),
        amountInclVat: money(r.famtinvat),
      })),
      savedBy: str(who?.created),
      modifiedBy: str(who?.modified),
    };
  });
};

export const getCreditNote = (ctx: Ctx, q: Partial<DocKeyInput>) =>
  readDocument(ctx, q, DOC_TYPE);

/* the Sales Invoice typed in "Sales Invoice No." (its items are copied to the credit note) */
export const getSourceInvoice = (ctx: Ctx, q: Partial<DocKeyInput>) =>
  readDocument(ctx, q, SOURCE_DOC_TYPE);

/* =========================================================
   Validation + totals (VB ValidateMe / ValidateGrid)
========================================================= */
const validateAndTotal = (input: SaveInput) => {
  const docNo = normDocNo(input.docNo);

  if (!input.brId?.trim()) throw new ServiceError(400, "Please select 'Branch'");
  if (!docNo) throw new ServiceError(400, "Please enter 'Credit Note No.'");
  if (docNo.length > LEN.docNo || !DOC_NO_RE.test(docNo))
    throw new ServiceError(400, `${docNo} is an invalid 'Credit Note No.'`);
  if (!input.date || !/^\d{4}-\d{2}-\d{2}$/.test(input.date))
    throw new ServiceError(400, "Please enter 'Date'");
  if (input.date.slice(0, 4) !== str(input.year))
    throw new ServiceError(400, "'Login Year' should be same as 'Transaction Year'");
  if (!input.customerId?.trim())
    throw new ServiceError(400, "Please select 'Customer ID'");

  const checks: [string, string, number][] = [
    ["Sales Invoice No.", normDocNo(input.salesInvoiceNo), LEN.docNo],
    ["Reference", str(input.refNo), LEN.ref],
    ["Payment Terms", str(input.paymentTerms), LEN.terms],
    ["Note", str(input.note), LEN.note],
  ];
  for (const [label, v, max] of checks)
    if (v.length > max)
      throw new ServiceError(400, `'${label}' cannot exceed ${max} characters`);

  /* an empty line is dropped, as VB DeleteEmptyRow does */
  const lines = (input.rows ?? [])
    .map((r) => ({
      description: str(r.description).trim(),
      vatSlab: str(r.vatSlab).trim(),
      excl: str(r.amountExclVat).trim(),
      vatPer: str(r.vatPercent).trim(),
      incl: str(r.amountInclVat).trim(),
    }))
    .filter((r) => r.description !== "" || r.excl !== "");

  if (lines.length === 0)
    throw new ServiceError(400, "Please enter at least one line");

  const out = lines.map((l, i) => {
    const slNo = i + 1;
    const bad = (m: string) => new ServiceError(400, `Sl.# : ${slNo} - ${m}`);
    if (!l.description) throw bad("Please enter the 'Item Description'");
    if (l.description.length > LEN.desc)
      throw bad(`'Item Description' cannot exceed ${LEN.desc} characters`);
    if (!l.vatSlab) throw bad("Please select 'VAT Slab'");
    if (l.excl === "" || !Number.isFinite(Number(l.excl)))
      throw bad("Please enter 'Inv. Amt. Excl. VAT'");
    if (l.vatPer === "" || !Number.isFinite(Number(l.vatPer)))
      throw bad("Please enter 'VAT %'");

    const excl = round2(Number(l.excl));
    const vatPer = round2(Number(l.vatPer));
    if (vatPer < 0 || vatPer > 100) throw bad("'VAT %' must be 0 - 100");
    let vatAmt = round2((excl * vatPer) / 100);
    let incl = round2(excl + vatAmt);
    /* an amount typed in "Incl. VAT" is kept: VAT = Incl. - Excl. (at most 0.01 from the rate) */
    const typed = l.incl === "" ? incl : round2(Number(l.incl));
    if (Math.abs(typed - incl) > 0.011)
      throw bad("'Inv.Amt + VAT Amt.' should be equal to 'Total Amt.'");
    incl = typed;
    vatAmt = round2(incl - excl);
    return { slNo, description: l.description, vatSlab: l.vatSlab, excl, vatPer, vatAmt, incl };
  });

  const totals = {
    excl: round2(out.reduce((t, r) => t + r.excl, 0)),
    vat: round2(out.reduce((t, r) => t + r.vatAmt, 0)),
    incl: round2(out.reduce((t, r) => t + r.incl, 0)),
  };

  return { docNo, lines: out, totals };
};

const audit = async (
  coId: string,
  year: string,
  brId: string,
  docNo: string,
  action: string,
  userId: string,
  note: string,
) => {
  try {
    await UserAudit(coId, year, brId, DOC_TYPE, docNo, SCREEN_NAME, action, userId, note);
  } catch (e) {
    /* the document is already saved: do not fail the request over the audit */
    console.error("Credit Note audit error:", e);
  }
};

/* =========================================================
   Save / Modify
========================================================= */
export const saveCreditNote = async (ctx: Ctx, input: SaveInput) => {
  const { coId, userId } = requireAuth(ctx);
  if (!["S", "M"].includes(input.mode))
    throw new ServiceError(400, "mode must be 'S' or 'M'");

  const year = str(input.year).trim();
  const brId = str(input.brId).trim();
  const { docNo: requestedDocNo, lines, totals } = validateAndTotal({
    ...input,
    year,
    brId,
  });

  const slabTotals = getVatSlabTotals(lines);
  if (!sameVatSlabTotals(input, slabTotals))
    throw new ServiceError(400, "VAT Slab totals do not match the lines");

  const requestedDocTypeNo = str(input.docTypeNo).trim().toUpperCase();
  if (requestedDocTypeNo !== `${DOC_TYPE}/${requestedDocNo}`)
    throw new ServiceError(400, "Document type number does not match the Credit Note No.");

  const customerId = input.customerId.trim();
  const customer = await pool.query(
    `SELECT 1 FROM dbo.tblaccount WHERE fcoid = $1 AND faccountid = $2
     UNION ALL
     SELECT 1 FROM dbo.tblaccountcs WHERE fcoid = $1 AND fcsaccountid = $2
        AND dbo.iscustomer($1::varchar, fcsaccountid) = true`,
    [coId, customerId],
  );
  if (customer.rows.length === 0)
    throw new ServiceError(400, "Customer not found");

  for (const slab of new Set(lines.map((l) => l.vatSlab))) {
    const found = await pool.query(
      `SELECT 1 FROM dbo.tblvatslab WHERE fcoid = $1 AND fvatslab = $2`,
      [coId, slab],
    );
    if (found.rows.length === 0)
      throw new ServiceError(400, `VAT Slab '${slab}' not found`);
  }

  const branch = await pool.query(
    `SELECT 1 FROM dbo.filluserbranch($1::varchar, $2::varchar) WHERE fbrid = $3`,
    [coId, userId, brId],
  );
  if (branch.rows.length === 0)
    throw new ServiceError(403, "You do not have access to this branch");

  const result = await withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `${DOC_TYPE}-${coId}-${year}-${brId}`,
    ]);

    let docNo = requestedDocNo;
    let docNoChanged = false;

    const existing = async () =>
      (
        await client.query(
          `SELECT fslno FROM dbo.tblinvoice
            WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
            ORDER BY fslno`,
          [coId, year, brId, DOC_TYPE, docNo],
        )
      ).rows.map((r) => Number(r.fslno));

    let oldSlNos = await existing();

    if (input.mode === "S") {
      const numbering = await numberingOf(client, coId, year, brId);
      if (numbering.prefix && docNo === numbering.prefix.toUpperCase())
        throw new ServiceError(400, "Please enter 'Credit Note No.'");

      if (oldSlNos.length > 0) {
        /* VB: with auto numbering take the next free no., else refuse */
        if (!numbering.auto || !numbering.docNo)
          throw new ServiceError(
            409,
            "Credit Note with the same 'Credit Note No.' is already saved from other workstation",
          );
        docNo = numbering.docNo;
        docNoChanged = true;
        oldSlNos = await existing();
        if (oldSlNos.length > 0)
          throw new ServiceError(409, "Credit Note No. already exists, try again");
      }
    } else if (oldSlNos.length === 0) {
      throw new ServiceError(404, "Credit Note not found");
    }

    const base = {
      pstrcoid: coId,
      pstryear: year,
      strbrid: brId,
      strinvno: docNo,
      strdoctype: DOC_TYPE,
      pstruserid: userId,
    };
    const header = {
      dtpdate: input.date,
      strcustomerid: customerId,
      strbusinesstype: await customerBusinessType(client, coId, customerId),
      strrefno: str(input.refNo),
      strpaymentterms: str(input.paymentTerms),
      strnote: str(input.note),
      numnetdocamtwovat: totals.excl,
      numvatamt: totals.vat,
      numnetamt: totals.incl,
      numtotntamt: slabTotals.TotNtAmt,
      numtotsamt: slabTotals.TotSAmt,
      numtotzamt: slabTotals.TotZAmt,
      strdoctypeno: `${DOC_TYPE}/${docNo}`,
      strsino: normDocNo(input.salesInvoiceNo),
    };
    const lineArgs = (l: (typeof lines)[number]) => ({
      intslno: l.slNo,
      stritemdescription: l.description,
      strvatslab: l.vatSlab,
      numvatper: l.vatPer,
      numitemvatamt: l.vatAmt,
      numinvamtexclvat: l.excl,
      numinvamtinclvat: l.incl,
    });

    /* header values on every saved line first ('M' leaves the line columns alone) */
    if (input.mode === "M")
      await callSp(client, { strmode: "M", ...base, ...header });

    for (const l of lines) {
      if (oldSlNos.includes(l.slNo))
        await callSp(client, { strmode: "M1", ...base, ...lineArgs(l), original_fslno: l.slNo });
      else await callSp(client, { strmode: "S", ...base, ...header, ...lineArgs(l) });
    }
    for (const old of oldSlNos)
      if (old > lines.length)
        await callSp(client, { strmode: "D1", ...base, original_fslno: old });

    await callSp(client, { strmode: "SF", ...base, ...header });

    return { docNo, docNoChanged };
  });

  await audit(
    coId, year, brId, result.docNo, input.mode, userId,
    `Credit Note No. : ${result.docNo}; Customer : ${customerId}; Line : ${lines.length}; Exc. VAT : ${totals.excl.toFixed(2)}; VAT : ${totals.vat.toFixed(2)}; Total : ${totals.incl.toFixed(2)}`,
  );

  return {
    message: input.mode === "S" ? "Saved successfully" : "Modified successfully",
    data: { docNo: result.docNo, docNoChanged: result.docNoChanged, totals },
  };
};

/* =========================================================
   Delete
========================================================= */
export const deleteCreditNote = async (ctx: Ctx, q: Partial<DocKeyInput>) => {
  const { coId, userId } = requireAuth(ctx);
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  const docNo = normDocNo(q.docNo);
  if (!year || !brId || !docNo)
    throw new ServiceError(400, "year, brId and docNo are required");

  const branch = await pool.query(
    `SELECT 1 FROM dbo.filluserbranch($1::varchar, $2::varchar) WHERE fbrid = $3`,
    [coId, userId, brId],
  );
  if (branch.rows.length === 0)
    throw new ServiceError(403, "You do not have access to this branch");

  await withTransaction(async (client) => {
    const found = await client.query(
      `SELECT 1 FROM dbo.tblinvoice
        WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
        LIMIT 1`,
      [coId, year, brId, DOC_TYPE, docNo],
    );
    if (found.rows.length === 0)
      throw new ServiceError(404, "Credit Note not found");

    await callSp(client, {
      strmode: "D",
      pstrcoid: coId,
      pstryear: year,
      strbrid: brId,
      strinvno: docNo,
      strdoctype: DOC_TYPE,
      pstruserid: userId,
    });
  });

  await audit(coId, year, brId, docNo, "D", userId, `Credit Note No. : ${docNo}`);

  return { message: "Deleted successfully" };
};
