import pool from "../../../../DB/db.js";

// The Beginning / Year Close Balance report (the old rptYearCloseBal): the balance of each account as Debit or Credit,
// from the Beginning Balance documents (BG) or from the opening documents the year closing makes (OP).

export type Branch = { brId: string; brName: string };

const text = (value: unknown): string => String(value ?? "");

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

  return rows.map((r) => ({ brId: text(r.fbrid).trim(), brName: text(r.fbrname).trim() }));
};

// the user's default branch (Set Default Branch); "" when none is set
export const getDefaultBranch = async (PstrCoID: string, PstrUserID: string): Promise<string> => {
  const { rows } = await pool.query(`SELECT dbo.getuserdefbranch($1, $2) AS "defaultBranch"`, [
    PstrCoID,
    PstrUserID,
  ]);

  return text(rows[0]?.defaultBranch).trim();
};

// the years of the company (dbo.fillyear), the newest first
export const getYears = async (PstrCoID: string): Promise<string[]> => {
  const { rows } = await pool.query(`SELECT fyear FROM dbo.fillyear($1) ORDER BY fyear DESC`, [PstrCoID]);

  return rows.map((r) => text(r.fyear).trim());
};

/* =========================================================
   THE REPORT: dbo.sp_rptyearclosebal (PROCEDURE with an INOUT refcursor)
========================================================= */

export type YearCloseBalParams = {
  PstrCoID: string;
  rdgBranch: 0 | 1; // 0 One Branch, 1 All Branch
  lkpBranch: string; // One Branch
  rdgBalance: 0 | 1; // 0 Beginning Balance (BG), 1 Year Close Balance (OP)
  lkpYear: number; // Year Close Balance: the year that is closed
  txtAccountLevel: number; // 1 to 4
  lkpPrintACGroup: 0 | 1; // Print A/c Group
};

// one printed line: an account (or a group when Print A/c Group is on)
export type YearCloseBalLine = {
  lkpAccountID: string;
  txtAccountName: string;
  txtAccountLevel: number;
  lkpCCID: string;
  txtDebit: number;
  txtCredit: number;
};

export type YearCloseBalResult = {
  lines: YearCloseBalLine[];
  // yyyy-mm-dd: the first date of the documents ("" when there is none)
  dtpDate: string;
  // the Total row: only the lines of the chosen Account Level, so no account is counted twice
  totals: { txtDebit: number; txtCredit: number };
};

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// the amounts are kept to 2 decimals so the additions do not drag float noise along
const round2 = (v: number) => Math.round(v * 100) / 100;

const pad = (n: number) => String(n).padStart(2, "0");

// a date of the database as yyyy-mm-dd (the day as it is in the database)
const isoDate = (value: unknown): string => {
  if (value instanceof Date) {
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }

  return text(value).slice(0, 10);
};

// CALL and FETCH must run in ONE transaction
let cursorSeq = 0;

export const getYearCloseBal = async (p: YearCloseBalParams): Promise<YearCloseBalResult> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const cursor = `cur_yearclosebal_${process.pid}_${++cursorSeq}`.toLowerCase();

    await client.query(
      `
      CALL dbo.sp_rptyearclosebal(
        p_gstrcoid        => $1::varchar,
        p_rdgbranch       => $2::smallint,
        p_strbrid         => $3::varchar,
        p_strdoctype      => $4::varchar,
        p_intyear         => $5::smallint,
        p_intaccountlevel => $6::smallint,
        p_blnprintacgroup => $7::boolean,
        p_result_cursor   => $8::refcursor
      )
      `,
      [
        p.PstrCoID,
        p.rdgBranch,
        p.rdgBranch === 0 ? p.lkpBranch : null,
        p.rdgBalance === 0 ? "BG" : "OP",
        p.rdgBalance === 0 ? new Date().getFullYear() : p.lkpYear, // the year is only read for the Year Close Balance
        p.txtAccountLevel,
        p.lkpPrintACGroup === 1,
        cursor,
      ]
    );

    const { rows } = await client.query(`FETCH ALL FROM "${cursor}"`);

    await client.query("COMMIT");

    const lines: YearCloseBalLine[] = rows.map((r) => ({
      lkpAccountID: text(r.faccountid).trim(),
      // the name keeps its leading spaces (the indent of Print A/c Group)
      txtAccountName: text(r.faccountname).replace(/\s+$/, ""),
      txtAccountLevel: num(r.faccountlevel),
      lkpCCID: text(r.fccid).trim(),
      txtDebit: round2(num(r.fdebit)),
      txtCredit: round2(num(r.fcredit)),
    }));

    // the first date of the documents
    const dates = rows.map((r) => isoDate(r.fdate)).filter((d) => d !== "");
    const dtpDate = dates.length > 0 ? dates.reduce((a, b) => (a < b ? a : b)) : "";

    // the Total row: only the lines of the chosen level
    const accounts = lines.filter((l) => l.txtAccountLevel === p.txtAccountLevel);

    return {
      lines,
      dtpDate,
      totals: {
        txtDebit: round2(accounts.reduce((sum, l) => sum + l.txtDebit, 0)),
        txtCredit: round2(accounts.reduce((sum, l) => sum + l.txtCredit, 0)),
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
