import pool from "../../../../DB/db.js";

export type Branch = { brId: string; brName: string };

const text = (value: unknown): string => String(value ?? "").trim();

// the branches the logged-in user has a right to
export const getBranches = async (PstrCoID: string, PstrUserID: string): Promise<Branch[]> => {
  const { rows } = await pool.query(
    `
    SELECT fbrid, fbrname
      FROM dbo.tblbranch
     WHERE fcoid = $1
       AND dbo.userbranches($1, $2, fbrid)
     ORDER BY fpositionno, fbrid
    `,
    [PstrCoID, PstrUserID]
  );

  return rows.map((r) => ({ brId: text(r.fbrid), brName: text(r.fbrname) }));
};

// the user's default branch (Set Default Branch); "" when none is set
export const getDefaultBranch = async (PstrCoID: string, PstrUserID: string): Promise<string> => {
  const { rows } = await pool.query(`SELECT dbo.getuserdefbranch($1, $2) AS "defaultBranch"`, [
    PstrCoID,
    PstrUserID,
  ]);

  return text(rows[0]?.defaultBranch);
};

/* =========================================================
   THE REPORT: dbo.sp_rptvatreturnsales / dbo.sp_rptvatreturnpurchase
   one PROCEDURE per side, with the same arguments and an INOUT refcursor
========================================================= */

export type VATReturnParams = {
  PstrCoID: string;
  rdgBranch: 0 | 1; // 0 One Branch, 1 All Branch
  lkpBranch: string; // One Branch
  userBranches: string[]; // All Branch: the branches the user has a right to
  rdgSOrP: 0 | 1; // 0 Sales, 1 Purchase
  rdgDetOrSum: 0 | 1; // 0 Detail, 1 Summary
  dtpFromDate: string; // yyyy-mm-dd
  dtpToDate: string; // yyyy-mm-dd
};

// one printed line: a document line (Detail) or a document and VAT % (Summary)
export type VATReturnLine = {
  txtDate: string; // dd/mm/yyyy
  txtDocType: string; // INV, DN, INVR / SINV, SCN, DN
  txtDocNo: string; // "Invoice No.": for SINV and SCN the supplier's invoice number
  txtAccountID: string;
  txtAccountName: string;
  txtVatNo: string;
  txtAmtExVat: number;
  txtVatAmt: number;
};

export type VATReturnAmounts = {
  txtAmtExVat: number;
  txtVatAmt: number;
};

// the lines of one heading ("DOMESTIC SALES WITH 15% VAT") and their total
export type VATReturnGroup = VATReturnAmounts & {
  txtGroupName: string;
  lines: VATReturnLine[];
};

// Summary only: one line under the Net Total ("Zero Rated Sales")
export type VATReturnBreakdown = { txtVatName: string; txtAmtExVat: number };

export type VATReturnResult = {
  groups: VATReturnGroup[];
  breakdown: VATReturnBreakdown[];
  totals: VATReturnAmounts;
};

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// the amounts are kept to 2 decimals so the additions do not drag float noise along
const round2 = (v: number) => Math.round(v * 100) / 100;

// dd/mm/yyyy of a date the database sent (a Date or a yyyy-mm-dd text)
const ddmmyyyy = (value: unknown): string => {
  const d = value instanceof Date ? value : new Date(`${text(value).slice(0, 10)}T00:00:00`);

  if (Number.isNaN(d.getTime())) return "";

  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

// CALL and FETCH must run in ONE transaction
let cursorSeq = 0;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = Record<string, any>;

const sum = (rows: DbRow[], column: "famtexvat" | "fvatamt") =>
  round2(rows.reduce((total, r) => total + num(r[column]), 0));

// the lines under the Net Total of a Summary (the old reports'): one for each VAT % of the VAT slabs, and Zero Rated for the
// 0% slabs. Sales has them for Domestic and for International; Purchase only for Domestic. A VAT % saved on a document
// that no slab has any more gets a line too, so no amount is left out.
// The customer's country is not checked (as the old report), so every amount is Domestic and the International lines
// are 0.00.
const vatBreakdown = (rows: DbRow[], rdgSOrP: 0 | 1, slabRates: number[]): VATReturnBreakdown[] => {
  const side = rdgSOrP === 0 ? "Sales" : "Purchase";
  const rates = [...new Set([...slabRates, ...rows.map((r) => num(r.fvatper))])]
    .filter((rate) => rate !== 0)
    .sort((a, b) => a - b);

  const domestic = rates.map((rate) => ({
    txtVatName: `Domestic ${side} With ${rate}% VAT`,
    txtAmtExVat: sum(
      rows.filter((r) => num(r.fvatper) === rate),
      "famtexvat"
    ),
  }));

  const international = rates.map((rate) => ({
    txtVatName: `International ${side} With ${rate}% VAT`,
    txtAmtExVat: 0,
  }));

  return [
    ...domestic,
    ...(rdgSOrP === 0 ? international : []),
    {
      txtVatName: `Zero Rated ${side}`,
      txtAmtExVat: sum(
        rows.filter((r) => num(r.fvatper) === 0),
        "famtexvat"
      ),
    },
  ];
};

export const getVATReturn = async (p: VATReturnParams): Promise<VATReturnResult> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const cursor = `cur_rptvatreturn_${process.pid}_${++cursorSeq}`.toLowerCase();

    const procedure = p.rdgSOrP === 0 ? "dbo.sp_rptvatreturnsales" : "dbo.sp_rptvatreturnpurchase";

    await client.query(
      `
      CALL ${procedure}(
        $1::varchar, $2::int, $3::varchar, $4::varchar[],
        $5::int, $6::date, $7::date, $8::refcursor
      )
      `,
      [
        p.PstrCoID, // p_pstrcoid
        p.rdgBranch, // p_rdgbranch: 0 One Branch, 1 All Branch
        p.rdgBranch === 0 ? p.lkpBranch : null, // p_lkpbranch
        p.rdgBranch === 1 ? p.userBranches : null, // p_userbranches
        p.rdgDetOrSum, // p_rdgdetorsum: 0 Detail, 1 Summary
        p.dtpFromDate, // p_dtpfromdate
        p.dtpToDate, // p_dtptodate
        cursor, // p_cursor
      ]
    );

    const { rows } = await client.query<DbRow>(`FETCH ALL FROM "${cursor}"`);

    const slabs =
      p.rdgDetOrSum === 1
        ? await client.query<DbRow>(`SELECT fvatper FROM dbo.tblvatslab WHERE fcoid = $1`, [p.PstrCoID])
        : { rows: [] };

    await client.query("COMMIT");

    // the rows come in the order of the report: a new heading starts a new group
    const grouped: { name: string; rows: DbRow[] }[] = [];

    for (const r of rows) {
      const name = text(r.fgroupname);
      const last = grouped[grouped.length - 1];

      if (last && last.name === name) last.rows.push(r);
      else grouped.push({ name, rows: [r] });
    }

    const groups: VATReturnGroup[] = grouped.map((g) => ({
      txtGroupName: g.name,
      lines: g.rows.map((r) => ({
        txtDate: ddmmyyyy(r.fdate),
        txtDocType: text(r.fdoctype),
        txtDocNo: text(r.finvno),
        txtAccountID: text(r.faccountid),
        txtAccountName: text(r.faccountname),
        txtVatNo: text(r.fvatno),
        txtAmtExVat: num(r.famtexvat),
        txtVatAmt: num(r.fvatamt),
      })),
      txtAmtExVat: sum(g.rows, "famtexvat"),
      txtVatAmt: sum(g.rows, "fvatamt"),
    }));

    return {
      groups,
      breakdown:
        p.rdgDetOrSum === 1
          ? vatBreakdown(
              rows,
              p.rdgSOrP,
              slabs.rows.map((s) => num(s.fvatper))
            )
          : [],
      totals: {
        txtAmtExVat: sum(rows, "famtexvat"),
        txtVatAmt: sum(rows, "fvatamt"),
      },
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }

    throw error;
  } finally {
    client.release();
  }
};

/* =========================================================
   THE SUBMISSION: dbo.sp_rptvatreturnsubmission (Sales and Purchases on one page)
========================================================= */

export type VATSubmissionParams = Omit<VATReturnParams, "rdgSOrP" | "rdgDetOrSum">;

// one line of the page; the empty line between Sales and Purchases has no amounts
export type VATSubmissionRow = {
  txtRowType: string; // ROW, TOTAL, DIFF, BLANK
  txtDescription: string;
  txtAmtExVat: number | null;
  txtVatAmt: number | null;
};

export const getVATSubmission = async (p: VATSubmissionParams): Promise<VATSubmissionRow[]> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const cursor = `cur_vatsubmission_${process.pid}_${++cursorSeq}`.toLowerCase();

    await client.query(
      `
      CALL dbo.sp_rptvatreturnsubmission(
        $1::varchar, $2::int, $3::varchar, $4::varchar[],
        $5::date, $6::date, $7::refcursor
      )
      `,
      [
        p.PstrCoID, // p_pstrcoid
        p.rdgBranch, // p_rdgbranch: 0 One Branch, 1 All Branch
        p.rdgBranch === 0 ? p.lkpBranch : null, // p_lkpbranch
        p.rdgBranch === 1 ? p.userBranches : null, // p_userbranches
        p.dtpFromDate, // p_dtpfromdate
        p.dtpToDate, // p_dtptodate
        cursor, // p_cursor
      ]
    );

    const { rows } = await client.query<DbRow>(`FETCH ALL FROM "${cursor}"`);

    await client.query("COMMIT");

    return rows.map((r) => ({
      txtRowType: text(r.fstyle),
      txtDescription: text(r.fdescription),
      txtAmtExVat: r.famtexvat === null ? null : num(r.famtexvat),
      txtVatAmt: r.fvatamt === null ? null : num(r.fvatamt),
    }));
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }

    throw error;
  } finally {
    client.release();
  }
};
