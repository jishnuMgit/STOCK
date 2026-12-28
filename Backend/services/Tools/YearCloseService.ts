import pool from "../../DB/db.js";

// ---------- Combos ----------
export const getBranches = async (coId: string, userId: string) => {
  if (userId.toUpperCase() === 'ADMIN') {
    const { rows } = await pool.query(
      `SELECT fbrname, fbrid FROM dbo.tblbranch
       WHERE fcoid = $1 AND fneedyearclose = true
       ORDER BY fpositionno, fbrid`,
      [coId]
    );
    return rows;
  }
  const { rows } = await pool.query(
    `SELECT fbrname, fbrid, fneedyearclose FROM dbo.tblbranch
     WHERE fcoid = $1 AND fneedyearclose = true
       AND fbrid IN (SELECT fbrid FROM dbo.tbluserrightcobranch
                     WHERE fuserid = $2 AND fcoid = $1)
     ORDER BY fpositionno, fbrid`,
    [coId, userId]
  );
  return rows;
};

export const getYears = async (coId: string, brId: string) => {
  const { rows } = await pool.query(
    `SELECT fyear, fyearclosestatus FROM dbo.tblyear
     WHERE fcoid = $1 AND fbrid = $2
     ORDER BY fyear DESC`,
    [coId, brId]
  );
  return rows;
};

// ---------- Status helpers (replace with your existing ones if you have them) ----------
export const getYearCloseStatusId = async (
  coId: string,
  brId: string,
  ycMethod?: string | null
): Promise<string | null> => {
  if (!ycMethod || ycMethod === 'C') return null; // VB skipped lookup when method is "C" at validate time
  const { rows } = await pool.query(
    `SELECT fyearclosestatusid FROM dbo.tblyear
     WHERE fcoid = $1 AND fbrid = $2
     ORDER BY fyear DESC LIMIT 1`,
    [coId, brId]
  );
  return rows[0]?.fyearclosestatusid ?? null;
};

export const getYCMethod = async (coId: string): Promise<string | null> => {
  const { rows } = await pool.query(`SELECT dbo.getycmethod($1) AS m`, [coId]);
  return rows[0]?.m ?? null;
};

// the company's Year Closing Method ('B' Branchwise, 'C' Companywise; set in Administration > Company) and its Head Office
// branch (tblbranch.fho, ticked in Set Branch Info; "" when no branch is ticked)
export const getClosingSettings = async (coId: string) => {
  const methods = await pool.query(
    `SELECT fpid AS "lkpYearClosingMethod", fpname AS "txtYearClosingMethod"
       FROM dbo.filllookupycfinparam($1) ORDER BY fpid`,
    [coId]
  );
  const headOffice = await pool.query(
    `SELECT fbrid, fbrname FROM dbo.tblbranch WHERE fcoid = $1 AND fho = true ORDER BY fpositionno, fbrid LIMIT 1`,
    [coId]
  );
  return {
    lkpYearClosingMethod: (await getYCMethod(coId)) ?? '',
    methods: methods.rows as { lkpYearClosingMethod: string; txtYearClosingMethod: string }[],
    lkpHeadOfficeBranch: String(headOffice.rows[0]?.fbrid ?? ''),
    txtHeadOfficeBranch: String(headOffice.rows[0]?.fbrname ?? ''),
  };
};

// ---------- Validation helpers ----------
export const isRPLAccountExist = async (coId: string): Promise<boolean> => {
  const { rows } = await pool.query(
    `SELECT faccountid FROM dbo.tblfinsetting WHERE fcoid = $1 AND ftype = 'RP&L'`,
    [coId]
  );
  return rows.length > 0 && !!rows[0].faccountid;
};

export const isBGRecordExist = async (coId: string, year: number): Promise<boolean> => {
  const { rows } = await pool.query(
    `SELECT 1 FROM dbo.tblfintrans
     WHERE fcoid = $1 AND fyear = $2 AND fdoctype = 'BG' LIMIT 1`,
    [coId, year]
  );
  return rows.length > 0;
};

// Beginning balance: total debit must equal total credit
export const isBGTally = async (coId: string, brId: string): Promise<boolean> => {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(COALESCE(fdebit,0) - COALESCE(fcredit,0)), 0) AS diff
     FROM dbo.tblfintrans
     WHERE fcoid = $1 AND fbrid = $2 AND fdoctype = 'BG'`,
    [coId, brId]
  );
  return Number(rows[0].diff) === 0;
};

export const getNonPostedDocCount = async (
  coId: string,
  brId: string,
  year: number,
  ycMethod?: string | null
): Promise<number> => {
  const params: any[] = [coId, year];
  let sql = `SELECT COUNT(DISTINCT fdocno) AS kount FROM dbo.tblfintrans
             WHERE fcoid = $1 AND fyear = $2 AND fpost = false
               AND fdoctype NOT IN ('BG','OP')`;
  if (ycMethod !== 'C') {
    sql += ` AND fbrid = $3`;
    params.push(brId);
  }
  const { rows } = await pool.query(sql, params);
  return Number(rows[0].kount);
};

// returns true when no inaccurate docs found
export const checkDocAccuracy = async (
  coId: string,
  year: number,
  brId: string
): Promise<boolean> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `CALL dbo.sp_pageyearclosedocaccuracy($1::varchar, $2::varchar, $3::varchar, 'yearclosedocaccuracy'::refcursor)`,
      [coId, String(year), brId]
    );
    const { rows } = await client.query(`FETCH ALL IN "yearclosedocaccuracy"`);
    await client.query('COMMIT');
    return rows.length === 0;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
};

// ---------- Apply (single transaction) ----------
export interface ApplyYearCloseParams {
  coId: string;
  userId: string;
  year: number;
  brId: string;
  statusText: string;
  statusId: string;
}

export const applyYearClose = async (p: ApplyYearCloseParams): Promise<boolean> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `CALL dbo.sp_pageyearclose($1::varchar, $2::varchar, $3::varchar, $4::varchar, $5::varchar, $6::varchar)`,
      [p.coId, String(p.year), p.brId, p.statusText, p.statusId, p.userId]
    );
    await client.query('COMMIT');
    return true;
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('applyYearClose failed:', e);
    return false;
  } finally {
    client.release();
  }
};