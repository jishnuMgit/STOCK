import pool from "../../../../DB/db.js";
import { amountToWords } from "../../../../utils/numberToWords.js";

/* =========================================================
   TYPES
========================================================= */

export interface JournalPrintParams {
  coId: string;
  year: string;
  branch: string;
  docNo: string;
}

export interface JournalPrintRow {
  slNo: number;
  accountId: string;
  accountName: string;
  costCenter: string;
  division: string;
  fileNo: string;
  description: string;
  debit: number;
  credit: number;
}

export interface JournalPrintData {
  coId: string;
  heading: string;

  branchId: string;
  branchName: string;
  docNo: string;
  docTypeNo: string;
  date: string;

  jvType: string;       // e.g. 'SM'
  jvTypeName: string;   // e.g. 'Settlement'

  paidTo: string;
  reference: string;
  chequeDate: string;
  note: string;

  currency: string;
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  amountInWords: string;

  preparedBy: string;
  preparedDate: string;

  company: {
    nameEn: string;
    nameAr: string;
    addressEn: string[];
    addressAr: string[];
  };

  rows: JournalPrintRow[];
}

/* =========================================================
   CONSTANTS / HELPERS
========================================================= */

const CURRENCY = "SAR";
const DOC_TYPE = "JV";
const SAFE_TOKEN = /^[A-Za-z0-9 _\-./]{1,20}$/;

const text = (value: unknown): string =>
  value === null || value === undefined ? "" : String(value).trim();

const toNumber = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const pad = (v: number) => String(v).padStart(2, "0");

/* dd/MM/yyyy HH:mm:ss — fuserdate is a timestamp without time zone */
const formatDateTime = (value: unknown): string => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return (
      `${pad(value.getDate())}/${pad(value.getMonth() + 1)}/${value.getFullYear()} ` +
      `${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`
    );
  }
  return text(value);
};

const sqlLiteral = (value: string): string =>
  `'${value.replace(/'/g, "''")}'`;

/* =========================================================
   FILTER  (same as VB GeneratePrintFilter, validated + quoted)
========================================================= */

const buildPrintFilter = ({
  coId,
  year,
  branch,
  docNo,
}: JournalPrintParams): string => {
  for (const [name, value] of Object.entries({ coId, year, branch, docNo })) {
    if (!SAFE_TOKEN.test(value)) {
      throw new Error(`Invalid value for ${name}`);
    }
  }

  return [
    `fcoid=${sqlLiteral(coId)}`,
    `fyear=${sqlLiteral(year)}`,
    `fbrid=${sqlLiteral(branch)}`,
    `fdoctype=${sqlLiteral(DOC_TYPE)}`,
    `fdocno=${sqlLiteral(docNo)}`,
    `forigin=${sqlLiteral("UI")}`,
  ].join(" AND ");
};

/* =========================================================
   CALL sp_rptfindocjvprint  (filter + cursor only)
========================================================= */

async function runPrintProcedure(filter: string): Promise<Record<string, any>[]> {
  const cursorName = `cur_rptfindocjvprint_${Date.now()}_${Math.floor(
    Math.random() * 100000
  )}`;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `CALL dbo.sp_rptfindocjvprint($1::varchar, $2::refcursor)`,
      [filter, cursorName]
    );

    const result = await client.query(`FETCH ALL FROM "${cursorName}"`);

    await client.query("COMMIT");
    return result.rows;
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/* =========================================================
   GET JOURNAL PRINT DATA — null when the document is missing
========================================================= */

export async function getJournalPrintData(
  params: JournalPrintParams
): Promise<JournalPrintData | null> {
  const dbRows = await runPrintProcedure(buildPrintFilter(params));

  if (dbRows.length === 0) {
    return null;
  }

  const first = dbRows[0];

  const rows: JournalPrintRow[] = dbRows.map((row, index) => ({
    slNo: index + 1,
    accountId: text(row.faccountid),
    accountName: text(row.faccountname),
    costCenter: text(row.fccid),
    division: text(row.fdivid),
    fileNo: "",                          // no file-no column in tblfintrans / SP
    description: text(row.fdescription),
    debit: toNumber(row.fdebit),
    credit: toNumber(row.fcredit),
  }));

  const totalDebit = round2(rows.reduce((s, r) => s + r.debit, 0));
  const totalCredit = round2(rows.reduce((s, r) => s + r.credit, 0));

  const lines = (...values: unknown[]) =>
    values.map(text).filter((v) => v !== "");

  return {
    coId: text(first.fcoid) || params.coId,
    heading: "JOURNAL VOUCHER",

    branchId: text(first.fbrid) || params.branch,
    branchName: text(first.fbrname),
    docNo: text(first.fdocno) || params.docNo,
    docTypeNo: text(first.fdoctypeno),
    date: text(first.fdate),             // already 'DD-Mon-YYYY' from the SP

    jvType: text(first.fjvtype),
    jvTypeName: text(first.fjvtypename),

    paidTo: text(first.freceivedfrompaidto),
    reference: text(first.freference),
    chequeDate: "",                      // SP does not return a cheque date
    note: text(first.fnote),

    currency: CURRENCY,
    totalDebit,
    totalCredit,
    isBalanced: totalDebit === totalCredit,
    amountInWords: amountToWords(totalDebit),

    preparedBy: text(first.fuserid),
    preparedDate: formatDateTime(first.fuserdate),

    company: {
      nameEn: text(first.fconame),
      nameAr: text(first.fconame_ar),
      addressEn: lines(
        first.fcombinedaddress1,
        first.fcombinedaddress2,
        first.fcombinedaddress4,
        first.fcombinedaddress3
      ),
      addressAr: lines(
        first.fcombinedaddress1_a,
        first.fcombinedaddress2_a,
        first.fcombinedaddress4_a,
        first.fcombinedaddress3_a
      ),
    },

    rows,
  };
}