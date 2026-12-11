import pool from "../../../../DB/db.js";
import { amountToWords } from "../../../../utils/numberToWords.js";

/* =========================================================
   TYPES
========================================================= */

export interface PaymentPrintParams {
  coId: string;
  year: string;
  branch: string;
  lkpType: string;
  docNo: string;
}

export interface PaymentPrintRow {
  slNo: number;
  accountId: string;
  accountName: string;
  description: string;
  amount: number;
}

export interface PaymentPrintData {
  coId: string;

  lkpType: string;
  heading: string;

  branchId: string;
  branchName: string;
  docNo: string;
  docTypeNo: string;
  date: string;

  paidTo: string;
  reference: string;

  /* Bank / cash account the payment was made from */
  fop: string;

  /* Payment mode (fmode / fpname) and cheque details */
  mode: string;
  modeName: string;
  chequeNo: string;
  chequeDate: string;

  note: string;

  currency: string;
  total: number;
  amountInWords: string;

  preparedBy: string;
  preparedDate: string;

  company: {
    nameEn: string;
    nameAr: string;
    addressEn: string[];
    addressAr: string[];
    licenseEn: string;
    licenseAr: string;
    categoryEn: string;
    categoryAr: string;
  };

  rows: PaymentPrintRow[];
}

/* =========================================================
   CONSTANTS
========================================================= */

const CURRENCY = "SAR";

/* Letters, digits, space and  _ - . /  only. */
const SAFE_TOKEN = /^[A-Za-z0-9 _\-./]{1,20}$/;

/* Document types sp_rptpaymentprint supports. */
const PAYMENT_TYPES = ["BP", "CP"];

/* =========================================================
   HELPERS
========================================================= */

const text = (value: unknown): string =>
  value === null || value === undefined
    ? ""
    : String(value).trim();

const toNumber = (value: unknown): number => {
  const number = Number(value);

  return Number.isFinite(number) ? number : 0;
};

const pad = (value: number) => String(value).padStart(2, "0");

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/*
   Prepared date is printed as dd/MM/yyyy HH:mm:ss.

   fuserdate comes back from the SP as a timestamp. node-pg builds
   a local Date from a timestamp without time zone, so the local
   getters give the stored value.
*/
const formatDateTime = (value: unknown): string => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return (
      `${pad(value.getDate())}/${pad(value.getMonth() + 1)}/${value.getFullYear()} ` +
      `${pad(value.getHours())}:${pad(value.getMinutes())}:${pad(value.getSeconds())}`
    );
  }

  return text(value);
};

/*
   dd-Mon-yyyy. The SP already returns fdate as text
   (to_char 'DD-Mon-YYYY'), but fchequedate is a raw timestamp,
   so both cases are handled.
*/
const formatDate = (value: unknown): string => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${pad(value.getDate())}-${MONTHS[value.getMonth()]}-${value.getFullYear()}`;
  }

  return text(value);
};

const sqlLiteral = (value: string): string =>
  `'${value.replace(/'/g, "''")}'`;

const normalizeDocType = (value: string): string => {
  const type = value.trim().toUpperCase();

  if (type === "B") {
    return "BP";
  }

  if (type === "C") {
    return "CP";
  }

  return type;
};

/* =========================================================
   FILTER

   sp_rptpaymentprint appends this to the WHERE clause of
   "SELECT ... FROM dbo.tblfintrans", so every value is
   validated and quoted here.
========================================================= */

const buildPrintFilter = ({
  coId,
  year,
  branch,
  lkpType,
  docNo,
}: PaymentPrintParams): string => {
  for (const [name, value] of Object.entries({
    coId,
    year,
    branch,
    lkpType,
    docNo,
  })) {
    if (!SAFE_TOKEN.test(value)) {
      throw new Error(`Invalid value for ${name}`);
    }
  }

  
     return [
    `fcoid=${sqlLiteral(coId)}`,
    `fyear=${sqlLiteral(year)}`,
    `fbrid=${sqlLiteral(branch)}`,
    `fdoctype=${sqlLiteral(lkpType)}`,
    `fdocno=${sqlLiteral(docNo)}`,
    `forigin=${sqlLiteral("UI")}`,
  ].join(" AND ");
};

/* =========================================================
   CALL sp_rptpaymentprint
========================================================= */

async function runPrintProcedure(
  docType: string,
  filter: string
): Promise<Record<string, any>[]> {
  const cursorName = `cur_rptpaymentprint_${Date.now()}_${Math.floor(
    Math.random() * 100000
  )}`;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `
      CALL dbo.sp_rptpaymentprint(
        $1::varchar,
        $2::varchar,
        $3::refcursor
      )
      `,
      [docType, filter, cursorName]
    );

    const result = await client.query(
      `FETCH ALL FROM "${cursorName}"`
    );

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
   GET PAYMENT PRINT DATA

   Returns null when the document does not exist.
========================================================= */

export async function getPaymentPrintData(
  params: PaymentPrintParams
): Promise<PaymentPrintData | null> {
  const docType = normalizeDocType(params.lkpType);

  if (!PAYMENT_TYPES.includes(docType)) {
    throw new Error(`Unsupported document type: ${params.lkpType}`);
  }

  /* The filter must use the normalized type (BP / CP) */
  const filter = buildPrintFilter({ ...params, lkpType: docType });

  const dbRows = await runPrintProcedure(docType, filter);

  if (dbRows.length === 0) {
    return null;
  }

  const first = dbRows[0];

  /* The SP does not return a serial number, so rows are numbered
     in the order they come back. */
  const rows: PaymentPrintRow[] = dbRows.map((row, index) => ({
    slNo: index + 1,
    accountId: text(row.faccountid),
    accountName: text(row.faccountname),
    description: text(row.fdescription),
    amount: toNumber(row.famt ?? row.fdebitcredit),
  }));

  const total =
    first.ftotalamt !== undefined && first.ftotalamt !== null
      ? toNumber(first.ftotalamt)
      : rows.reduce((sum, row) => sum + row.amount, 0);

  const lines = (...values: unknown[]) =>
    values.map(text).filter((value) => value !== "");

  return {
    coId: text(first.fcoid) || params.coId,

    lkpType: docType,
    heading: docType === "BP" ? "BANK PAYMENT" : "CASH PAYMENT",

    branchId: text(first.fbrid) || params.branch,
    branchName: text(first.fbrname),
    docNo: text(first.fdocno) || params.docNo,
    docTypeNo: text(first.fdoctypeno),
    date: formatDate(first.fdate),

    paidTo: text(first.freceivedfrompaidto),
    reference: text(first.fref),
    fop: text(first.fcbaccountname),

    mode: text(first.fmode),
    modeName: text(first.fpname),
    chequeNo: text(first.fchequeno),
    chequeDate: formatDate(first.fchequedate),

    note: text(first.fnote),

    currency: CURRENCY,
    total,
    amountInWords: amountToWords(total),

    preparedBy: text(first.fuserid ?? first.fcuserid),
    preparedDate: formatDateTime(first.fuserdate ?? first.fcuserdate),

    company: {
      nameEn: text(first.fconame),
      /* sp_rptpaymentprint returns fconame_a (receipt SP used fconame_ar) */
      nameAr: text(first.fconame_a ?? first.fconame_ar),

      addressEn: lines(
        first.fcombinedaddress1,
        first.fcombinedaddress2,
        first.fcombinedaddress4,
        first.fcombinedaddress3,
        first.fcombinedtelephone
      ),

      addressAr: lines(
        first.fcombinedaddress1_a,
        first.fcombinedaddress2_a,
        first.fcombinedaddress4_a,
        first.fcombinedaddress3_a,
        first.fcombinedtelephone_a
      ),

      licenseEn: text(first.fcombinedlicenseno),
      licenseAr: text(first.fcombinedlicenseno_a),
      categoryEn: text(first.fcombinedcategory),
      categoryAr: text(first.fcombinedcategory_a),
    },

    rows,
  };
}