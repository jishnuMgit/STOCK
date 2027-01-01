import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";
import { UserAudit } from "../../../../utils/UserAudit.js";
import { applyDocumentPosting } from "../../../../utils/ApplyDocumentPosting.js";
import {
  applyAttachmentRows,
  AttachmentError,
} from "../../../../controller/common/AttachementController.js";

/* =========================================================
   SUPPLIER INVOICE  (old clsSupplierInvoice / frmSupplierInvoice)
   Everything goes through dbo.sp_pagesupplierinvoice
   (a function returning SETOF refcursor):
     GetHD / GetTL  read header / lines (cursor)
     D1  delete the invoice + its postings (VB ApplyD1)
     S   insert one line                    (VB Apply loop)
     SF  post one line's financial entries  (VB ApplySF loop)
     SFG post VAT + supplier entries        (VB ApplySFG)
     D   delete the invoice with attachments (VB ApplyD)
========================================================= */

export const DOC_TYPE = "SINV";
const SCREEN_NAME = "Supplier Invoice"; // the caption of the menu (the audit trail names the screen)
const SP = "dbo.sp_pagesupplierinvoice";

/* SP / table sizes */
const LEN = { docNo: 14, supInvNo: 25, glDesc: 40, invDesc: 50 };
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

export interface SupplierInvoiceRowInput {
  accountId?: string;
  ccId?: string;
  vatSlab?: string;
  vatPercent?: string | number;
  amountExclVat?: string | number;
  description?: string; // the line's own description (fgldescription)
}

export interface SaveInput extends DocKeyInput {
  mode: "S" | "M";
  /** fdoctypeno, built by the frontend (getDocTypeNo) and passed on unchanged */
  docTypeNo?: string;
  date: string; // yyyy-mm-dd
  supplierId?: string;
  miscSupplierId?: string;
  supInvNo: string;
  supInvDate: string; // yyyy-mm-dd
  note?: string;
  rows: SupplierInvoiceRowInput[];
  /** files picked before the first save (mode S only) */
  attachments?: { note?: string | null; fileName?: string | null; fileType?: string | null; dox?: string | null }[];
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
const normDocNo = (v: unknown) => str(v).trim().toUpperCase();
const isYmd = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(str(v));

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

/* timestamp (no tz) comes back as a local Date */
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
const dmy = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
const ts = (d: unknown): string | null => {
  if (!(d instanceof Date)) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${ymd(d)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/* SELECT * FROM dbo.sp_pagesupplierinvoice(pname => $n, ...) */
const callSp = (db: Pick<PoolClient, "query">, args: Record<string, unknown>) => {
  const keys = Object.keys(args);
  return db.query(
    `SELECT cur FROM ${SP}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) AS cur`,
    keys.map((k) => args[k]),
  );
};

/* GetHD / GetTL: the function returns the cursor name; read it in the same transaction */
const readCursor = async (
  db: PoolClient,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>[]> => {
  const r = await callSp(db, args);
  const name = str(r.rows[0]?.cur);
  if (!name) return [];
  const rows = await db.query(`FETCH ALL FROM "${name}"`);
  await db.query(`CLOSE "${name}"`);
  return rows.rows;
};

const keyOf = (coId: string, i: DocKeyInput) => ({
  pstrcoid: coId,
  pintyear: Number(i.year),
  pstrbrid: i.brId,
  pstrdoctype: DOC_TYPE,
  pstrdocno: i.docNo,
});

/* =========================================================
   Lookups
========================================================= */

/* supplier accounts (VB: tblAccountCS type 'S') */
export const getSuppliers = async (ctx: Ctx) => {
  const { coId } = requireAuth(ctx);
  const r = await pool.query(
    `SELECT fcsaccountid AS id, fcsaccountname AS name
       FROM dbo.tblaccountcs
      WHERE fcoid = $1
        AND dbo.issupplier($1::varchar, fcsaccountid) = true
      ORDER BY fcsaccountid`,
    [coId],
  );
  return r.rows.map((x) => ({ id: str(x.id), name: str(x.name) }));
};

/* misc. (cash) suppliers */
export const getMiscSuppliers = async (ctx: Ctx) => {
  const { coId } = requireAuth(ctx);
  const r = await pool.query(
    `SELECT fmisccsaccountid AS id, fmisccsaccountname AS name
       FROM dbo.tblaccountmisccs
      WHERE fcoid = $1
      ORDER BY fmisccsaccountid`,
    [coId],
  );
  return r.rows.map((x) => ({ id: str(x.id), name: str(x.name) }));
};

/* account heads for the debit-account column */
export const getAccounts = async (ctx: Ctx) => {
  const { coId } = requireAuth(ctx);
  const r = await pool.query(
    `SELECT faccountid AS id, faccountname AS name, fhavecc AS "haveCc"
       FROM dbo.fillaccountheads($1::varchar)
      ORDER BY faccountid`,
    [coId],
  );
  return r.rows.map((x) => ({
    id: str(x.id),
    name: str(x.name),
    haveCc: x.haveCc === true,
  }));
};

export const getCostCenters = async (ctx: Ctx) => {
  const { coId } = requireAuth(ctx);
  const r = await pool.query(
    `SELECT fccid AS id, fccname AS name FROM dbo.fillcostcenters($1::varchar)`,
    [coId],
  );
  return r.rows.map((x) => ({ id: str(x.id), name: str(x.name) }));
};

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
   Next entry no. (VB GetNextDocNo); "" when the branch has no
   document-no setup for SINV (typed by hand, as in VB)
========================================================= */
const nextDocNoOf = async (
  db: Pick<PoolClient, "query">,
  coId: string,
  year: string,
  brId: string,
): Promise<{ docNo: string; auto: boolean }> => {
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
  return nextDocNoOf(pool, coId, year, brId);
};

/* VB: IsPosted("tblFinTrans", ... fPost=1 And fOrigin<>'UIG') */
const isPosted = async (
  db: Pick<PoolClient, "query">,
  coId: string,
  year: string,
  brId: string,
  docNo: string,
): Promise<boolean> => {
  const r = await db.query(
    `SELECT 1 FROM dbo.tblfintrans
      WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
        AND fpost = true AND COALESCE(forigin,'') <> 'UIG'
      LIMIT 1`,
    [coId, year, brId, DOC_TYPE, docNo],
  );
  return r.rows.length > 0;
};

const parseKey = (q: Partial<DocKeyInput>): DocKeyInput => {
  const year = str(q.year).trim();
  const brId = str(q.brId).trim();
  const docNo = normDocNo(q.docNo);
  if (!/^\d{4}$/.test(year) || !brId || !docNo)
    throw new ServiceError(400, "year, brId and docNo are required");
  return { year, brId, docNo };
};

/* fgldescription of each saved line, by line no. (GetTL does not return it) */
const lineDescriptions = async (
  db: Pick<PoolClient, "query">,
  coId: string,
  key: DocKeyInput,
): Promise<Map<number, string>> => {
  const r = await db.query(
    `SELECT fslno, fgldescription FROM dbo.tblsupplierinvoice
      WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5`,
    [coId, key.year, key.brId, DOC_TYPE, key.docNo],
  );
  return new Map(r.rows.map((x) => [Number(x.fslno), str(x.fgldescription)]));
};

/* =========================================================
   Get one invoice (GetHD + GetTL); null when it does not exist
========================================================= */
export const getSupplierInvoice = async (ctx: Ctx, q: Partial<DocKeyInput>) => {
  const { coId } = requireAuth(ctx);
  const key = parseKey(q);
  const spKey = keyOf(coId, key);

  const loaded = await withTransaction(async (client) => {
    const hd = await readCursor(client, { pstrmode: "GetHD", ...spKey });
    if (hd.length === 0) return null;
    const tl = await readCursor(client, { pstrmode: "GetTL", ...spKey });
    return { h: hd[0], tl, descriptions: await lineDescriptions(client, coId, key) };
  });
  if (!loaded) return null;
  const { h, tl, descriptions } = loaded;

  const ids = tl.map((r) => str(r.fdebitaccountid)).filter(Boolean);
  const names = new Map<string, string>();
  if (ids.length) {
    const a = await pool.query(
      `SELECT faccountid, faccountname FROM dbo.tblaccount
        WHERE fcoid = $1 AND faccountid = ANY($2::varchar[])`,
      [coId, ids],
    );
    a.rows.forEach((x) => names.set(str(x.faccountid), str(x.faccountname)));
  }

  const savedBy = h.fsuserid ? `${str(h.fsuserid)} ${dmyHm(h.fsuserdate)}`.trim() : "";
  const modifiedBy = h.fmuserid ? `${str(h.fmuserid)} ${dmyHm(h.fmuserdate)}`.trim() : "";

  return {
    header: {
      brId: key.brId,
      docNo: key.docNo,
      date: ymd(h.fdate),
      supplierId: str(h.fsupplierid),
      miscSupplierId: str(h.fcashsupplierid),
      supInvNo: str(h.fsupplierinvno),
      supInvDate: h.fsupplierdate ? ymd(h.fsupplierdate) : "",
      note: str(h.finvdescription),
    },
    rows: tl.map((r) => ({
      slNo: Number(r.fslno),
      accountId: str(r.fdebitaccountid),
      accountName: names.get(str(r.fdebitaccountid)) ?? "",
      ccId: str(r.fccid),
      vatSlab: str(r.fvatslab),
      vatPercent: money(r.fvatper),
      amountExclVat: money(r.famountexclvat),
      vatAmt: money(r.fvatamt),
      amountInclVat: money(r.famountinclvat),
      description: descriptions.get(Number(r.fslno)) ?? "",
    })),
    totals: {
      excl: money(h.fnetdocamtwovat),
      vat: money(h.fnetvatamt),
      incl: money(h.fnetdocamt),
    },
    posted: await isPosted(pool, coId, key.year, key.brId, key.docNo),
    savedBy,
    modifiedBy,
  };
};

/* =========================================================
   Validation + totals (VB ValidateMe / ValidateGrid / grid VAT calc)
========================================================= */
const validateHeaderAndRows = (input: SaveInput) => {
  const docNo = normDocNo(input.docNo);
  const supplierId = str(input.supplierId).trim();
  const miscId = str(input.miscSupplierId).trim();

  if (!input.brId?.trim()) throw new ServiceError(400, "Please select a 'Branch'");
  if (!docNo) throw new ServiceError(400, "Please input 'Entry No.'");
  if (docNo.length > LEN.docNo || !DOC_NO_RE.test(docNo))
    throw new ServiceError(400, `${docNo} is an invalid 'Entry No.'`);
  if (!isYmd(input.date)) throw new ServiceError(400, "Please select 'Date'");
  if (input.date.slice(0, 4) !== str(input.year))
    throw new ServiceError(400, "'Login Year' should be same as 'Transaction Year'");

  /* at least one of Supplier / Misc. Supplier; both may be given */
  if (!supplierId && !miscId)
    throw new ServiceError(400, "Please select a 'Supplier' or 'Misc. Supplier'");

  const supInvNo = str(input.supInvNo).trim();
  if (!supInvNo) throw new ServiceError(400, "Please input 'Sup. Invoice No.'");
  if (supInvNo.length > LEN.supInvNo)
    throw new ServiceError(400, `'Sup. Invoice No.' cannot exceed ${LEN.supInvNo} characters`);
  if (!isYmd(input.supInvDate))
    throw new ServiceError(400, "Please select 'Sup. Invoice Date'");

  const note = str(input.note).trim();
  if (note.length > LEN.invDesc)
    throw new ServiceError(400, `'Invoice Note' cannot exceed ${LEN.invDesc} characters`);

  /* a row without an account is dropped (VB DeleteEmptyRow) */
  const filled = (input.rows ?? []).filter(
    (r) => str(r.accountId).trim() !== "" || str(r.amountExclVat).trim() !== "",
  );
  if (filled.length === 0)
    throw new ServiceError(
      400,
      "There is no 'Information' for Saving, Please Input the 'Information'.",
    );

  const seen = new Set<string>();
  const lines = filled.map((r, i) => {
    const slNo = i + 1;
    const accountId = str(r.accountId).trim();
    if (!accountId)
      throw new ServiceError(400, `Sl.# : ${slNo} - Please input the 'Account ID'`);
    if (seen.has(accountId))
      throw new ServiceError(400, `Sl.# : ${slNo} - 'Account ID' already exists`);
    seen.add(accountId);

    const exclStr = str(r.amountExclVat).trim();
    if (exclStr === "" || !Number.isFinite(Number(exclStr)))
      throw new ServiceError(400, `Sl.# : ${slNo} - Please input 'Amount Excl. VAT'`);
    const vatStr = str(r.vatPercent).trim();
    const vatPer = round2(vatStr === "" ? 0 : Number(vatStr));
    if (!Number.isFinite(vatPer) || vatPer < 0 || vatPer > 100)
      throw new ServiceError(400, `Sl.# : ${slNo} - 'VAT %' must be 0 - 100`);

    const description = str(r.description).trim();
    if (!description)
      throw new ServiceError(400, `Sl.# : ${slNo} - Please input 'GL Description'`);
    if (description.length > LEN.glDesc)
      throw new ServiceError(400, `Sl.# : ${slNo} - 'GL Description' cannot exceed ${LEN.glDesc} characters`);

    const excl = round2(Number(exclStr));
    const vatAmt = round2((excl * vatPer) / 100);
    return {
      slNo,
      accountId,
      ccId: str(r.ccId).trim(),
      vatSlab: str(r.vatSlab).trim(),
      description,
      excl,
      vatPer,
      vatAmt,
      incl: round2(excl + vatAmt),
    };
  });

  const totals = {
    excl: round2(lines.reduce((t, r) => t + r.excl, 0)),
    vat: round2(lines.reduce((t, r) => t + r.vatAmt, 0)),
    incl: round2(lines.reduce((t, r) => t + r.incl, 0)),
  };

  return { docNo, supplierId, miscId, supInvNo, note, lines, totals };
};

/* =========================================================
   Save / Modify  (VB cmdSave_Click)
   D1 (clear) -> S per line -> SF per line -> SFG
========================================================= */
export const saveSupplierInvoice = async (ctx: Ctx, input: SaveInput) => {
  const { coId, userId } = requireAuth(ctx);
  if (!["S", "M"].includes(input.mode))
    throw new ServiceError(400, "mode must be 'S' or 'M'");

  const year = str(input.year).trim();
  const brId = str(input.brId).trim();
  const v = validateHeaderAndRows({ ...input, year, brId });

  /* the frontend built it from the Entry No. it sent: it must end with that no. */
  const requestedDocTypeNo = str(input.docTypeNo).trim();
  if (!requestedDocTypeNo)
    throw new ServiceError(400, "Document type number is required");
  if (!requestedDocTypeNo.endsWith(v.docNo))
    throw new ServiceError(400, "Document type number does not match the Entry No.");

  const branch = await pool.query(
    `SELECT 1 FROM dbo.filluserbranch($1::varchar, $2::varchar) WHERE fbrid = $3`,
    [coId, userId, brId],
  );
  if (branch.rows.length === 0)
    throw new ServiceError(403, "You do not have access to this branch");

  /* VB IsActivePeriod */
  const period = await pool.query(
    `SELECT dbo.isactiveperiod($1::varchar, $2::varchar, $3::varchar) AS ok`,
    [coId, brId, dmy(input.date)],
  );
  if (period.rows[0]?.ok !== true)
    throw new ServiceError(400, "'Date' must be within the Active Period");

  /* supplier / misc. supplier must exist */
  if (v.supplierId) {
    const s = await pool.query(
      `SELECT 1 FROM dbo.tblaccountcs WHERE fcoid = $1 AND fcsaccountid = $2
          AND dbo.issupplier($1::varchar, fcsaccountid) = true`,
      [coId, v.supplierId],
    );
    if (s.rows.length === 0) throw new ServiceError(400, "Supplier not found");
  }
  if (v.miscId) {
    const s = await pool.query(
      `SELECT 1 FROM dbo.tblaccountmisccs WHERE fcoid = $1 AND fmisccsaccountid = $2`,
      [coId, v.miscId],
    );
    if (s.rows.length === 0) throw new ServiceError(400, "Misc. Supplier not found");
  }

  /* accounts: exist, active, cost centre when the account needs one (VB ValidateGrid) */
  const accIds = v.lines.map((l) => l.accountId);
  const acc = await pool.query(
    `SELECT a.faccountid, a.fhavecc, a.fstatus, a.fstatusreason,
            (h.faccountid IS NOT NULL) AS ishead
       FROM dbo.tblaccount a
       LEFT JOIN dbo.fillaccountheads($1::varchar) h ON h.faccountid = a.faccountid
      WHERE a.fcoid = $1 AND a.faccountid = ANY($2::varchar[])`,
    [coId, accIds],
  );
  const accMap = new Map(acc.rows.map((a) => [str(a.faccountid), a]));
  for (const l of v.lines) {
    const a = accMap.get(l.accountId);
    if (!a || a.ishead !== true)
      throw new ServiceError(400, `Sl.# : ${l.slNo} - Account '${l.accountId}' not found`);
    if (a.fstatus === false)
      throw new ServiceError(
        400,
        `Sl.# : ${l.slNo} - '${l.accountId}' is an Inactive Account ${str(a.fstatusreason)}`.trim(),
      );
    if (a.fhavecc === true && !l.ccId)
      throw new ServiceError(400, `Sl.# : ${l.slNo} - 'Cost Center' is required`);
    if (a.fhavecc !== true) l.ccId = ""; // VB clears the C.C. when not required
  }
  if (new Set(v.lines.map((l) => l.ccId).filter(Boolean)).size > 0) {
    const cc = await pool.query(
      `SELECT fccid FROM dbo.fillcostcenters($1::varchar)`,
      [coId],
    );
    const known = new Set(cc.rows.map((c) => str(c.fccid)));
    for (const l of v.lines)
      if (l.ccId && !known.has(l.ccId))
        throw new ServiceError(400, `Sl.# : ${l.slNo} - Cost Center '${l.ccId}' not found`);
  }

  const result = await withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `${DOC_TYPE}-${coId}-${year}-${brId}`,
    ]);

    let docNo = v.docNo;
    let docNoChanged = false;

    const existing = async () =>
      (
        await client.query(
          `SELECT 1 FROM dbo.tblsupplierinvoice
            WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
            LIMIT 1`,
          [coId, year, brId, DOC_TYPE, docNo],
        )
      ).rows.length > 0;

    let createdUserId = "";
    let createdUserDate = "";

    if (input.mode === "S") {
      if (await existing()) {
        /* VB: auto numbering -> next valid no., else refuse */
        const next = await nextDocNoOf(client, coId, year, brId);
        if (!next.auto)
          throw new ServiceError(
            409,
            "Supplier Invoice with the same Entry No. is already saved from other workstation",
          );
        docNo = next.docNo;
        docNoChanged = true;
        if (await existing())
          throw new ServiceError(409, "Entry No. already exists, try again");
      }
    } else {
      if (!(await existing())) throw new ServiceError(404, "Supplier Invoice not found");
      if (await isPosted(client, coId, year, brId, docNo))
        throw new ServiceError(409, "Posted document cannot be modified");
      /* keep the original creator (VB strCreatedUserID / dtpCreatedUserDate) */
      const hd = await readCursor(client, {
        pstrmode: "GetHD",
        ...keyOf(coId, { year, brId, docNo }),
      });
      createdUserId = str(hd[0]?.fsuserid);
      createdUserDate = ts(hd[0]?.fsuserdate) ?? "";
    }

    /* renumbered above (auto numbering): the same no. goes into fdoctypeno */
    const docTypeNo = docNoChanged
      ? requestedDocTypeNo.slice(0, requestedDocTypeNo.length - v.docNo.length) + docNo
      : requestedDocTypeNo;

    const digits = docNo.match(/(\d{1,9})$/);
    const base = {
      ...keyOf(coId, { year, brId, docNo }),
      pintdocno: digits ? parseInt(digits[1], 10) : 0,
      pdtpdate: input.date,
      pstraccountid: v.supplierId || null,
      pstrcashsupplierid: v.miscId || null,
      pstrsupplierinvno: v.supInvNo,
      pdtpsupplierdate: input.supInvDate,
      pstrgldescription: v.lines[0].description, // VAT / supplier ledger lines
      pstrinvdescription: v.note,
      pnumnetdocamtwovat: v.totals.excl,
      pnumnetvatamt: v.totals.vat,
      pnumnetdocamt: v.totals.incl,
      pstruserid: userId,
      pstrdoctypeno: docTypeNo,
      pstrcreateduserid: createdUserId || null,
      pdtpcreateduserdate: createdUserDate || null,
    };

    /* VB ApplyD1: clear everything, then re-insert */
    await callSp(client, { pstrmode: "D1", ...keyOf(coId, { year, brId, docNo }) });

    const lineArgs = (l: (typeof v.lines)[number]) => ({
      pintmslno: l.slNo,
      pstrdebitaccountid: l.accountId,
      pstrccid: l.ccId,
      pstrvatslab: l.vatSlab || null,
      pstrgldescription: l.description,
      pnumamountexclvat: l.excl,
      pnumvatper: l.vatPer,
      pnumvatamount: l.vatAmt,
      pnumamountinclvat: l.incl,
    });

    for (const l of v.lines)
      await callSp(client, { pstrmode: "S", ...base, ...lineArgs(l) });
    for (const l of v.lines)
      await callSp(client, { pstrmode: "SF", ...base, ...lineArgs(l) });
    await callSp(client, { pstrmode: "SFG", ...base });

    /* files attached before the first save: same transaction, under the final Entry No. */
    if (input.mode === "S" && input.attachments?.length) {
      try {
        await applyAttachmentRows(
          client,
          [coId, Number(year), brId, DOC_TYPE, docNo],
          userId,
          input.attachments.map((a, i) => ({
            slNo: i + 1,
            note: a.note,
            fileName: a.fileName,
            fileType: a.fileType,
            dox: a.dox,
          })),
        );
      } catch (e) {
        if (e instanceof AttachmentError) throw new ServiceError(400, e.message);
        throw e;
      }
    }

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
      `Date : ${input.date}; Supplier : ${v.supplierId || v.miscId}; Total Amt. : ${v.totals.excl.toFixed(2)}; VAT Amount : ${v.totals.vat.toFixed(2)}; Net Supplier Amt. : ${v.totals.incl.toFixed(2)}`,
    );
  } catch (e) {
    /* already saved: do not fail the request over the audit */
    console.error("Supplier Invoice audit error:", e);
  }

  return {
    message: input.mode === "S" ? "Saved successfully" : "Modified successfully",
    data: {
      docNo: result.docNo,
      docNoChanged: result.docNoChanged,
      totals: v.totals,
    },
  };
};

/* =========================================================
   Delete (VB cmdDelete_Click -> ApplyD)
========================================================= */
export const deleteSupplierInvoice = async (ctx: Ctx, q: Partial<DocKeyInput>) => {
  const { coId, userId } = requireAuth(ctx);
  const key = parseKey(q);

  await withTransaction(async (client) => {
    const found = await client.query(
      `SELECT 1 FROM dbo.tblsupplierinvoice
        WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
        LIMIT 1`,
      [coId, key.year, key.brId, DOC_TYPE, key.docNo],
    );
    if (found.rows.length === 0)
      throw new ServiceError(404, "Supplier Invoice not found");
    if (await isPosted(client, coId, key.year, key.brId, key.docNo))
      throw new ServiceError(409, "Posted document cannot be deleted");

    await callSp(client, { pstrmode: "D", ...keyOf(coId, key), pstruserid: userId });
  });

  try {
    await UserAudit(
      coId,
      key.year,
      key.brId,
      DOC_TYPE,
      key.docNo,
      SCREEN_NAME,
      "D",
      userId,
      `Supplier Invoice No. : ${key.docNo}`,
    );
  } catch (e) {
    console.error("Supplier Invoice audit error:", e);
  }

  return { message: "Deleted successfully" };
};

/* =========================================================
   Post (VB cmdPost_Click -> FinDocPost.Apply)
========================================================= */
export const postSupplierInvoice = async (ctx: Ctx, q: Partial<DocKeyInput>) => {
  const { coId, userId } = requireAuth(ctx);
  const key = parseKey(q);

  /* VB: the document must already have financial entries */
  const fin = await pool.query(
    `SELECT fdate FROM dbo.tblfintrans
      WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5
      LIMIT 1`,
    [coId, key.year, key.brId, DOC_TYPE, key.docNo],
  );
  if (fin.rows.length === 0)
    throw new ServiceError(404, "New document can't be posted");

  const date = ymd(fin.rows[0].fdate);
  const result = await applyDocumentPosting(
    coId,
    key.year,
    key.brId,
    DOC_TYPE,
    0,
    key.docNo,
    `${date.slice(8, 10)}-${date.slice(5, 7)}-${date.slice(0, 4)}`,
    userId,
  );

  // USER AUDIT (only after the post has actually succeeded), as the GL Beginning Balance Post
  try {
    await UserAudit(
      coId,
      key.year,
      key.brId,
      DOC_TYPE,
      key.docNo,
      SCREEN_NAME,
      "T",
      userId,
      `Supplier Invoice No. : ${key.docNo} posted`,
    );
  } catch (e) {
    /* already posted: do not fail the request over the audit */
    console.error("Supplier Invoice audit error:", e);
  }

  return {
    message: "Document posted",
    data: { intDocPostCount: result.intDocPostCount },
  };
};

/* =========================================================
   Delete ONE line of a saved Supplier Invoice (the X button of the grid)
   The line is found by its real key (slno). The invoice is then re-written exactly as a Modify does it
   (D1 -> S per line -> SF per line -> SFG) with the remaining lines renumbered and the totals recalculated.
========================================================= */
export const removeSupplierInvoiceLine = async (
  client: PoolClient,
  coId: string,
  userId: string,
  key: DocKeyInput,
  slNo: number,
) => {
  const { year, brId, docNo } = key;
  const spKey = keyOf(coId, key);

  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
    `${DOC_TYPE}-${coId}-${year}-${brId}`,
  ]);

  const hd = await readCursor(client, { pstrmode: "GetHD", ...spKey });
  if (hd.length === 0) throw new ServiceError(404, "Supplier Invoice not found");
  if (await isPosted(client, coId, year, brId, docNo))
    throw new ServiceError(409, "Posted document cannot be modified");
  const h = hd[0];

  const tl = await readCursor(client, { pstrmode: "GetTL", ...spKey });
  if (!tl.some((r) => Number(r.fslno) === slNo))
    throw new ServiceError(404, `Line ${slNo} not found`);
  if (tl.length === 1)
    throw new ServiceError(400, "An invoice must have at least one line; delete the invoice instead");

  const descriptions = await lineDescriptions(client, coId, { year, brId, docNo });

  /* the remaining lines, renumbered 1..n */
  const rest = tl
    .filter((r) => Number(r.fslno) !== slNo)
    .sort((a, b) => Number(a.fslno) - Number(b.fslno))
    .map((r, i) => {
      const excl = round2(num(r.famountexclvat));
      const vatAmt = round2(num(r.fvatamt));
      return {
        slNo: i + 1,
        accountId: str(r.fdebitaccountid),
        ccId: str(r.fccid),
        vatSlab: str(r.fvatslab),
        description: descriptions.get(Number(r.fslno)) ?? "",
        vatPer: round2(num(r.fvatper)),
        excl,
        vatAmt,
        incl: round2(num(r.famountinclvat)),
      };
    });
  const totals = {
    excl: round2(rest.reduce((t, r) => t + r.excl, 0)),
    vat: round2(rest.reduce((t, r) => t + r.vatAmt, 0)),
    incl: round2(rest.reduce((t, r) => t + r.incl, 0)),
  };

  const dt = await client.query(
    `SELECT fdoctypeno FROM dbo.tblsupplierinvoice
      WHERE fcoid=$1 AND fyear=$2 AND fbrid=$3 AND fdoctype=$4 AND fdocno=$5 LIMIT 1`,
    [coId, year, brId, DOC_TYPE, docNo],
  );
  const docTypeNo = str(dt.rows[0]?.fdoctypeno).trim() || `${DOC_TYPE}/${docNo}`;

  const digits = docNo.match(/(\d{1,9})$/);
  const base = {
    ...spKey,
    pintdocno: digits ? parseInt(digits[1], 10) : 0,
    pdtpdate: ymd(h.fdate),
    pstraccountid: str(h.fsupplierid) || null,
    pstrcashsupplierid: str(h.fcashsupplierid) || null,
    pstrsupplierinvno: str(h.fsupplierinvno),
    pdtpsupplierdate: h.fsupplierdate ? ymd(h.fsupplierdate) : null,
    pstrgldescription: rest[0].description,
    pstrinvdescription: str(h.finvdescription),
    pnumnetdocamtwovat: totals.excl,
    pnumnetvatamt: totals.vat,
    pnumnetdocamt: totals.incl,
    pstruserid: userId,
    pstrdoctypeno: docTypeNo,
    pstrcreateduserid: str(h.fsuserid) || null,
    pdtpcreateduserdate: ts(h.fsuserdate),
  };

  await callSp(client, { pstrmode: "D1", ...spKey });
  const lineArgs = (l: (typeof rest)[number]) => ({
    pintmslno: l.slNo,
    pstrdebitaccountid: l.accountId,
    pstrccid: l.ccId,
    pstrvatslab: l.vatSlab || null,
    pstrgldescription: l.description,
    pnumamountexclvat: l.excl,
    pnumvatper: l.vatPer,
    pnumvatamount: l.vatAmt,
    pnumamountinclvat: l.incl,
  });
  for (const l of rest) await callSp(client, { pstrmode: "S", ...base, ...lineArgs(l) });
  for (const l of rest) await callSp(client, { pstrmode: "SF", ...base, ...lineArgs(l) });
  await callSp(client, { pstrmode: "SFG", ...base });

  return totals;
};

export const deleteSupplierInvoiceLine = async (
  ctx: Ctx,
  q: Partial<DocKeyInput> & { slNo?: unknown },
) => {
  const { coId, userId } = requireAuth(ctx);
  const key = parseKey(q);
  const slNo = Number(q.slNo);
  if (!Number.isInteger(slNo) || slNo < 1)
    throw new ServiceError(400, "slNo is required");

  const totals = await withTransaction((client) =>
    removeSupplierInvoiceLine(client, coId, userId, key, slNo),
  );

  try {
    await UserAudit(
      coId, key.year, key.brId, DOC_TYPE, key.docNo, SCREEN_NAME, "M", userId,
      `Entry No. : ${key.docNo}; Line ${slNo} deleted; Total Amt. : ${totals.excl.toFixed(2)}; VAT Amount : ${totals.vat.toFixed(2)}; Net Supplier Amt. : ${totals.incl.toFixed(2)}`,
    );
  } catch (e) {
    console.error("Supplier Invoice audit error:", e);
  }

  return { message: "Line deleted", data: { totals } };
};
