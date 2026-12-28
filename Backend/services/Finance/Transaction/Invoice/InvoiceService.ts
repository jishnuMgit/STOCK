import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";
import { UserAudit } from "../../../../utils/UserAudit.js";
import {
  getVatSlabTotals,
  sameVatSlabTotals,
} from "../../../../utils/vatSlabTotals.js";

/* =========================================================
   INVOICE  (old clsInvoice / frmInvoice)
   Everything is stored in dbo.tblinvoice (one row per line,
   header values repeated on every row) through dbo.sp_pageinvoice:
     S  insert a line        M   update header on all lines
     M1 update a line        D1  delete a line
     D  delete the invoice   SF  post the financial entries
========================================================= */

export const DOC_TYPE = "INV";
const SCREEN_NAME = "Invoice";
const SP_PAGE_INVOICE = "dbo.sp_pageinvoice";

/* column sizes of dbo.tblinvoice */
const LEN = { docNo: 14, divId: 4, ref: 40, terms: 100, note: 300, desc: 500 };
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

export interface InvoiceLineInput {
  description?: string;
  amountExclVat?: string | number;
  vatPercent?: string | number;
  vatSlab?: string;
}

export interface SaveInput extends DocKeyInput {
  mode: "S" | "M";
  /** fdoctypeno, built by the frontend (getDocTypeNo) and passed on unchanged */
  docTypeNo?: string;
  date: string; // yyyy-mm-dd
  /* Amt. Ex. VAT per VAT Slab, as calculated by the screen */
  TotNtAmt?: number;
  TotSAmt?: number;
  TotZAmt?: number;
  customerId: string;
  /** fdivid of the customer's division (optional, varchar(4)) */
  divId?: string;
  refNo?: string;
  poNo?: string;
  proformaNo?: string;
  paymentTerms?: string;
  note?: string;
  rows: InvoiceLineInput[];
}

export class ServiceError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/* ---------- helpers ---------- */

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const str = (v: unknown) => (v == null ? "" : String(v));
const money = (v: unknown) => num(v).toFixed(2);

const requireAuth = (ctx: Ctx): { coId: string; userId: string } => {
  if (!ctx.coId || !ctx.userId)
    throw new ServiceError(401, "Authentication required");
  return { coId: ctx.coId, userId: ctx.userId };
};

const normDocNo = (v: unknown) => str(v).trim().toUpperCase();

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

/* CALL dbo.sp_pageinvoice(p_<name> => $n, ...) */
const callInvoice = (db: PoolClient, args: Record<string, unknown>) => {
  const keys = Object.keys(args);
  return db.query(
    `CALL ${SP_PAGE_INVOICE}(${keys.map((k, i) => `p_${k} => $${i + 1}`).join(", ")})`,
    keys.map((k) => args[k]),
  );
};

/* the customer's Business Type (B2B / B2C), saved in tblinvoice.fbussinesstype; null when the customer has none */
export const customerBusinessType = async (
  db: Pick<PoolClient, "query">,
  coId: string,
  customerId: string,
): Promise<string | null> => {
  const r = await db.query(
    `SELECT fbussinesstype FROM dbo.tblaccountcs WHERE fcoid = $1 AND fcsaccountid = $2`,
    [coId, customerId],
  );
  const type = str(r.rows[0]?.fbussinesstype).trim().toUpperCase();
  return type === "B2B" || type === "B2C" ? type : null;
};

/* timestamp (no tz) comes back as a local Date -> "yyyy-mm-dd" */
const ymd = (d: unknown): string => {
  if (!(d instanceof Date)) return str(d).slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const dmyHm = (d: unknown): string => {
  if (!(d instanceof Date)) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const keyOf = (coId: string, i: DocKeyInput) => ({
  pstrcoid: coId,
  pstryear: i.year,
  strbrid: i.brId,
  strdoctype: DOC_TYPE,
  strinvno: i.docNo,
});

/* =========================================================
   Lookups
========================================================= */

/* customers = every account of tblaccountcs flagged as customer (fcsdet 1xx: 100 / 110, dbo.iscustomer), plus the
   receivable account heads of tblaccount that have no tblaccountcs row (the list the Sales Invoice used). One row per account. */
export const getCustomers = async (ctx: Ctx) => {
  const { coId } = requireAuth(ctx);
  const r = await pool.query(
    `SELECT x.id AS "id", x.name AS "name"
       FROM (
             SELECT cs.fcsaccountid AS id, cs.fcsaccountname AS name
               FROM dbo.tblaccountcs cs
              WHERE cs.fcoid = $1
                AND dbo.iscustomer($1::varchar, cs.fcsaccountid) = true
             UNION ALL
             SELECT a.faccountid, a.faccountname
               FROM dbo.tblaccount a
              WHERE a.fcoid = $1
                AND dbo.isar($1::varchar, a.faccountid) = true
                AND dbo.isaccounthead($1::varchar, a.faccountid) = true
                AND NOT EXISTS (SELECT 1 FROM dbo.tblaccountcs c
                                 WHERE c.fcoid = a.fcoid AND c.fcsaccountid = a.faccountid)
            ) x
      ORDER BY x.id`,
    [coId],
  );
  return r.rows.map((x) => ({ id: str(x.id), name: str(x.name) }));
};

/* divisions of one customer (dbo.fillcustomerdivisions): none when the customer has no divisions */
export const getDivisions = async (ctx: Ctx, q: { customerId?: unknown }) => {
  const { coId } = requireAuth(ctx);
  const customerId = str(q.customerId).trim();
  if (!customerId) return [];
  const r = await pool.query(
    `SELECT fdivid, fdivname FROM dbo.fillcustomerdivisions($1::varchar, $2::varchar)`,
    [coId, customerId],
  );
  return r.rows.map((x) => ({ id: str(x.fdivid).trim(), name: str(x.fdivname) }));
};

/* VAT slabs of the company (S / Z / NT ...) with their percentage */
export const getVatSlabs = async (ctx: Ctx) => {
  const { coId } = requireAuth(ctx);
  const r = await pool.query(
    `SELECT fvatslab, fvatper, fdescription FROM dbo.fillvatslab($1::varchar)`,
    [coId],
  );
  return r.rows.map((x) => ({
    id: str(x.fvatslab),
    vatPer: money(x.fvatper),
    description: str(x.fdescription),
  }));
};

/* =========================================================
   Next invoice no. (VB GetNextDocNo)
   dbo.getnextdocno with strtype = 'INV' (setup from dbo.tbldocumentno,
   last no. from dbo.tblinvoice).
   No document-no setup for the branch -> "" (typed by hand, as in VB).
========================================================= */
const nextDocNoOf = async (
  db: Pick<PoolClient, "query">,
  coId: string,
  year: string,
  brId: string,
): Promise<{ docNo: string; auto: boolean }> => {
  /* dbo.getnextdocno raises when the setup is missing, so check it first */
  const cfg = await db.query(
    `SELECT 1 FROM dbo.tbldocumentno
      WHERE fcoid = $1 AND fyear = $2 AND fbrid = $3 AND fdoctype = $4
        AND fdocnoprefix IS NOT NULL AND fseqnolen IS NOT NULL
        AND fstartseqno IS NOT NULL
      LIMIT 1`,
    [coId, year, brId, DOC_TYPE],
  );
  if (!cfg.rows[0]) return { docNo: "", auto: false };

  const r = await db.query(
    `SELECT fdocno FROM dbo.getnextdocno($1::varchar, $2::varchar, $3::varchar, $4::varchar)`,
    [coId, year, brId, DOC_TYPE],
  );
  const docNo = str(r.rows[0]?.fdocno).trim();
  return { docNo, auto: docNo !== "" };
};

export const getNextDocNo = async (
  ctx: Ctx,
  q: { year?: unknown; brId?: unknown },
) => {
  const { coId } = requireAuth(ctx);
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  if (!year || !brId) throw new ServiceError(400, "year and brId are required");
  const r = await nextDocNoOf(pool, coId, year, brId);
  return { docNo: r.docNo, auto: r.auto };
};

/* =========================================================
   Get one invoice (GHD + GTL)
   returns null when it does not exist (new entry)
========================================================= */
export const getInvoice = async (ctx: Ctx, q: Partial<DocKeyInput>) => {
  const { coId } = requireAuth(ctx);
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  const docNo = normDocNo(q.docNo);
  if (!year || !brId || !docNo)
    throw new ServiceError(400, "year, brId and docNo are required");

  const key = keyOf(coId, { year, brId, docNo });

  return withTransaction(async (client) => {
    await callInvoice(client, { strmode: "GHD", ...key });
    const hd = await client.query(`FETCH ALL FROM cur_pageinvoice`);
    await client.query(`CLOSE cur_pageinvoice`);
    if (hd.rows.length === 0) return null;
    const h = hd.rows[0];

    await callInvoice(client, { strmode: "GTL", ...key });
    const tl = await client.query(`FETCH ALL FROM cur_pageinvoice`);
    await client.query(`CLOSE cur_pageinvoice`);

    /* the creator is the oldest line, the modifier the newest change */
    const who = await client.query(
      `SELECT (SELECT ARRAY[fcuserid, to_char(fcuserdate,'DD/MM/YYYY HH24:MI')]
                 FROM dbo.tblinvoice
                WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
                ORDER BY fcuserdate ASC NULLS LAST LIMIT 1) AS created,
              (SELECT ARRAY[fmuserid, to_char(fmuserdate,'DD/MM/YYYY HH24:MI')]
                 FROM dbo.tblinvoice
                WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
                  AND fmuserid IS NOT NULL
                ORDER BY fmuserdate DESC NULLS LAST LIMIT 1) AS modified`,
      [coId, year, brId, DOC_TYPE, docNo],
    );
    const created: string[] | null = who.rows[0]?.created ?? null;
    const modified: string[] | null = who.rows[0]?.modified ?? null;
    const savedBy = created ? `${str(created[0])} ${str(created[1])}`.trim() : "";
    const modifiedBy = modified
      ? `${str(modified[0])} ${str(modified[1])}`.trim()
      : "";

    return {
      header: {
        brId,
        docNo,
        date: ymd(h.fdate),
        customerId: str(h.fcustomerid),
        divId: str(h.fdivid).trim(),
        refNo: str(h.freference),
        poNo: "",
        proformaNo: "",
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
      savedBy,
      modifiedBy,
    };
  });
};

/* =========================================================
   Validation + totals (VB ValidateMe / ValidateGrid / CalcTotalPriceInclVAT)
========================================================= */
const validateAndTotal = (input: SaveInput) => {
  const docNo = normDocNo(input.docNo);

  if (!input.brId?.trim()) throw new ServiceError(400, "Please select 'Branch'");
  if (!docNo) throw new ServiceError(400, "Please enter 'Invoice No.'");
  if (docNo.length > LEN.docNo || !DOC_NO_RE.test(docNo))
    throw new ServiceError(400, `${docNo} is an invalid 'Invoice No.'`);
  if (!input.date || !/^\d{4}-\d{2}-\d{2}$/.test(input.date))
    throw new ServiceError(400, "Please enter 'Date'");
  if (input.date.slice(0, 4) !== str(input.year))
    throw new ServiceError(
      400,
      "'Login Year' should be same as 'Transaction Year'",
    );
  if (!input.customerId?.trim())
    throw new ServiceError(400, "Please select 'Customer ID'");

  const checks: [string, string, number][] = [
    ["Div. ID", str(input.divId), LEN.divId],
    ["Reference", str(input.refNo), LEN.ref],
    ["Payment Terms", str(input.paymentTerms), LEN.terms],
    ["Note", str(input.note), LEN.note],
  ];
  for (const [label, v, max] of checks)
    if (v.length > max)
      throw new ServiceError(400, `'${label}' cannot exceed ${max} characters`);

  /* an empty line (no description) is dropped, as VB DeleteEmptyRow does */
  const lines = (input.rows ?? [])
    .map((r) => ({
      description: str(r.description).trim(),
      vatSlab: str(r.vatSlab).trim(),
      excl: str(r.amountExclVat).trim(),
      vatPer: str(r.vatPercent).trim(),
    }))
    .filter((r) => r.description !== "" || r.excl !== "");

  if (lines.length === 0)
    throw new ServiceError(400, "Please enter at least one line");

  const out = lines.map((l, i) => {
    const slNo = i + 1;
    if (!l.description)
      throw new ServiceError(
        400,
        `Sl.# : ${slNo} - Please enter the 'Item Description'`,
      );
    if (l.description.length > LEN.desc)
      throw new ServiceError(
        400,
        `Sl.# : ${slNo} - 'Item Description' cannot exceed ${LEN.desc} characters`,
      );
    if (!l.vatSlab)
      throw new ServiceError(400, `Sl.# : ${slNo} - Please select 'VAT Slab'`);
    if (l.excl === "" || !Number.isFinite(Number(l.excl)))
      throw new ServiceError(
        400,
        `Sl.# : ${slNo} - Please enter 'Inv. Amt. Excl. VAT'`,
      );
    if (l.vatPer === "" || !Number.isFinite(Number(l.vatPer)))
      throw new ServiceError(400, `Sl.# : ${slNo} - Please enter 'VAT %'`);

    const excl = round2(Number(l.excl));
    const vatPer = round2(Number(l.vatPer));
    if (vatPer < 0 || vatPer > 100)
      throw new ServiceError(400, `Sl.# : ${slNo} - 'VAT %' must be 0 - 100`);
    const vatAmt = round2((excl * vatPer) / 100);
    const incl = round2(excl + vatAmt);
    return { slNo, description: l.description, vatSlab: l.vatSlab, excl, vatPer, vatAmt, incl };
  });

  const totals = {
    excl: round2(out.reduce((t, r) => t + r.excl, 0)),
    vat: round2(out.reduce((t, r) => t + r.vatAmt, 0)),
    incl: round2(out.reduce((t, r) => t + r.incl, 0)),
  };

  return { docNo, lines: out, totals };
};

/* =========================================================
   Save / Modify
========================================================= */
export const saveInvoice = async (ctx: Ctx, input: SaveInput) => {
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

  /* the frontend built it from the Invoice No. it sent: it must end with that no. */
  const requestedDocTypeNo = str(input.docTypeNo).trim();
  if (!requestedDocTypeNo)
    throw new ServiceError(400, "Document type number is required");
  if (!requestedDocTypeNo.endsWith(requestedDocNo))
    throw new ServiceError(400, "Document type number does not match the Invoice No.");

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

  /* the Div. ID (optional) must be a division of the selected customer */
  const divId = str(input.divId).trim();
  if (divId) {
    const div = await pool.query(
      `SELECT 1 FROM dbo.fillcustomerdivisions($1::varchar, $2::varchar) WHERE fdivid = $3`,
      [coId, customerId, divId],
    );
    if (div.rows.length === 0)
      throw new ServiceError(400, "Div. ID not found for the selected customer");
  }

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
      `INV-${coId}-${year}-${brId}`,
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

    if (input.mode === "S" && oldSlNos.length > 0) {
      /* VB: with auto numbering take the next free no., else refuse */
      const next = await nextDocNoOf(client, coId, year, brId);
      if (!next.auto || !next.docNo)
        throw new ServiceError(
          409,
          "Invoice with the same 'Invoice No.' is already saved from other workstation",
        );
      docNo = next.docNo;
      docNoChanged = true;
      oldSlNos = await existing();
      if (oldSlNos.length > 0)
        throw new ServiceError(409, "Invoice No. already exists, try again");
    }
    if (input.mode === "M" && oldSlNos.length === 0)
      throw new ServiceError(404, "Invoice not found");

    /* when the Invoice No. was renumbered above (auto numbering), the same no. goes into fdoctypeno */
    const docTypeNo = docNoChanged
      ? requestedDocTypeNo.slice(0, requestedDocTypeNo.length - requestedDocNo.length) + docNo
      : requestedDocTypeNo;

    const prefixDigits = docNo.match(/(\d{1,9})$/);
    const base = {
      pstrcoid: coId,
      pstryear: year,
      strbrid: brId,
      strdoctype: DOC_TYPE,
      strinvno: docNo,
      pstruserid: userId,
      strmenuname: SCREEN_NAME,
    };
    const header = {
      intinvno: prefixDigits ? parseInt(prefixDigits[1], 10) : 0,
      dtpdate: input.date,
      strcustomerid: customerId,
      strbusinesstype: await customerBusinessType(client, coId, customerId),
      strdivid: divId,
      strrefno: str(input.refNo),
      strpaymentterms: str(input.paymentTerms),
      strnote: str(input.note),
      numnetdocamtwovat: totals.excl,
      numvatamt: totals.vat,
      numnetamt: totals.incl,
      numtotntamt: slabTotals.TotNtAmt,
      numtotsamt: slabTotals.TotSAmt,
      numtotzamt: slabTotals.TotZAmt,
      strdoctypeno: docTypeNo, // stored in tblinvoice ('S' / 'M') and tblfintrans / tblarap ('SF')
    };

    const insertLine = (l: (typeof lines)[number]) =>
      callInvoice(client, {
        strmode: "S",
        ...base,
        ...header,
        intslno: l.slNo,
        stritemdescription: l.description,
        strvatslab: l.vatSlab,
        numvatper: l.vatPer, // line VAT % (sp 'S' stores it in the line's fvatper)
        numitemvatamt: l.vatAmt,
        numinvamtexclvat: l.excl,
        numinvamtinclvat: l.incl,
      });

    if (input.mode === "S") {
      for (const l of lines) await insertLine(l);
    } else {
      /* header values on every line first ('M' leaves the line columns alone) */
      await callInvoice(client, { strmode: "M", ...base, ...header });

      for (const l of lines) {
        if (oldSlNos.includes(l.slNo))
          await callInvoice(client, {
            strmode: "M1",
            ...base,
            intslno: l.slNo,
            original_fslno: l.slNo,
            stritemdescription: l.description,
            strvatslab: l.vatSlab,
            numitemvatper: l.vatPer,
            numitemvatamt: l.vatAmt,
            numinvamtexclvat: l.excl,
            numinvamtinclvat: l.incl,
          });
        else await insertLine(l);
      }
      for (const old of oldSlNos)
        if (old > lines.length)
          await callInvoice(client, {
            strmode: "D1",
            ...base,
            original_fslno: old,
          });
    }

    /* financial posting (customer / VAT / sales) */
    await callInvoice(client, {
      strmode: "SF",
      ...base,
      ...header,
    });

    return { docNo, docNoChanged };
  });

  try {
    await UserAudit(
      coId,
      year,
      brId,
      DOC_TYPE,
      result.docNo,
      SCREEN_NAME,
      input.mode,
      userId,
      `Invoice No. : ${result.docNo}; Customer : ${customerId}; Line : ${lines.length}; Exc. VAT : ${totals.excl.toFixed(2)}; VAT : ${totals.vat.toFixed(2)}; Total : ${totals.incl.toFixed(2)}`,
    );
  } catch (e) {
    /* the invoice is already saved: do not fail the request over the audit */
    console.error("Invoice audit error:", e);
  }

  return {
    message: input.mode === "S" ? "Saved successfully" : "Modified successfully",
    data: {
      docNo: result.docNo,
      docNoChanged: result.docNoChanged,
      totals,
    },
  };
};

/* =========================================================
   Delete
========================================================= */
export const deleteInvoice = async (ctx: Ctx, q: Partial<DocKeyInput>) => {
  const { coId, userId } = requireAuth(ctx);
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  const docNo = normDocNo(q.docNo);
  if (!year || !brId || !docNo)
    throw new ServiceError(400, "year, brId and docNo are required");

  await withTransaction(async (client) => {
    const found = await client.query(
      `SELECT 1 FROM dbo.tblinvoice
        WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
        LIMIT 1`,
      [coId, year, brId, DOC_TYPE, docNo],
    );
    if (found.rows.length === 0)
      throw new ServiceError(404, "Invoice not found");

    await callInvoice(client, {
      strmode: "D",
      ...keyOf(coId, { year, brId, docNo }),
      pstruserid: userId,
    });
  });

  try {
    await UserAudit(
      coId,
      year,
      brId,
      DOC_TYPE,
      docNo,
      SCREEN_NAME,
      "D",
      userId,
      `Invoice No. : ${docNo}`,
    );
  } catch (e) {
    console.error("Invoice audit error:", e);
  }

  return { message: "Deleted successfully" };
};

/* =========================================================
   Delete ONE line of a saved invoice (the X button of the grid)
   The line is found by its real key (slno); the lines after it are renumbered (as a Modify does),
   the totals of the header are recalculated and the financial posting is redone.
========================================================= */
export const deleteInvoiceLine = async (
  ctx: Ctx,
  q: Partial<DocKeyInput> & { slNo?: unknown },
) => {
  const { coId, userId } = requireAuth(ctx);
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  const docNo = normDocNo(q.docNo);
  const slNo = Number(q.slNo);
  if (!year || !brId || !docNo || !Number.isInteger(slNo) || slNo < 1)
    throw new ServiceError(400, "year, brId, docNo and slNo are required");

  const base = {
    pstrcoid: coId,
    pstryear: year,
    strbrid: brId,
    strdoctype: DOC_TYPE,
    strinvno: docNo,
    pstruserid: userId,
    strmenuname: SCREEN_NAME,
  };

  const totals = await withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `INV-${coId}-${year}-${brId}`,
    ]);

    const found = await client.query(
      `SELECT fslno, fdescription, fvatslab, fvatper, fvatamt, famtexvat, famtinvat,
              fdate, fcustomerid, freference, fpaymentterms, fnote, fdoctypeno
         FROM dbo.tblinvoice
        WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
        ORDER BY fslno
        FOR UPDATE`,
      [coId, year, brId, DOC_TYPE, docNo],
    );
    const all = found.rows;
    if (all.length === 0) throw new ServiceError(404, "Invoice not found");
    if (!all.some((r) => Number(r.fslno) === slNo))
      throw new ServiceError(404, `Line ${slNo} not found`);
    if (all.length === 1)
      throw new ServiceError(400, "An invoice must have at least one line; delete the invoice instead");

    const rest = all.filter((r) => Number(r.fslno) !== slNo);
    const sum = (k: string) => round2(rest.reduce((s, r) => s + num(r[k]), 0));
    const totals = { excl: sum("famtexvat"), vat: sum("fvatamt"), incl: sum("famtinvat") };

    /* the line itself, then the later lines move up one place (the freed slno is always the next one) */
    await callInvoice(client, { strmode: "D1", ...base, original_fslno: slNo });
    for (const r of rest) {
      const old = Number(r.fslno);
      if (old > slNo)
        await callInvoice(client, {
          strmode: "M1",
          ...base,
          intslno: old - 1,
          original_fslno: old,
          stritemdescription: str(r.fdescription),
          strvatslab: str(r.fvatslab),
          numitemvatper: num(r.fvatper),
          numitemvatamt: num(r.fvatamt),
          numinvamtexclvat: num(r.famtexvat),
          numinvamtinclvat: num(r.famtinvat),
        });
    }

    const h = rest[0];
    const slabTotals = getVatSlabTotals(
      rest.map((r) => ({ vatSlab: str(r.fvatslab).trim(), excl: num(r.famtexvat) })),
    );
    const prefixDigits = docNo.match(/(\d{1,9})$/);
    const header = {
      intinvno: prefixDigits ? parseInt(prefixDigits[1], 10) : 0,
      dtpdate: h.fdate,
      strcustomerid: str(h.fcustomerid),
      strrefno: str(h.freference),
      strpaymentterms: str(h.fpaymentterms),
      strnote: str(h.fnote),
      numnetdocamtwovat: totals.excl,
      numvatamt: totals.vat,
      numnetamt: totals.incl,
      numtotntamt: slabTotals.TotNtAmt,
      numtotsamt: slabTotals.TotSAmt,
      numtotzamt: slabTotals.TotZAmt,
    };
    await callInvoice(client, { strmode: "M", ...base, ...header });
    await callInvoice(client, {
      strmode: "SF",
      ...base,
      ...header,
      /* the stored value, else the standard "<doc type>/<doc no>" (the lines of an older invoice may have none) */
      strdoctypeno: str(h.fdoctypeno).trim() || `${DOC_TYPE}/${docNo}`,
    });
    return totals;
  });

  try {
    await UserAudit(
      coId, year, brId, DOC_TYPE, docNo, SCREEN_NAME, "M", userId,
      `Invoice No. : ${docNo}; Line ${slNo} deleted; Exc. VAT : ${totals.excl.toFixed(2)}; VAT : ${totals.vat.toFixed(2)}; Total : ${totals.incl.toFixed(2)}`,
    );
  } catch (e) {
    console.error("Invoice audit error:", e);
  }

  return { message: "Line deleted", data: { totals } };
};
