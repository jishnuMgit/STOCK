import type { PoolClient } from "pg";
import pool from "../../DB/db.js";

/* =========================================================
   USER AUDIT REPORT - calls dbo.sp_pageuseraudit
   (the old report rptUserAuditRpt, on dbo.tbluseraudit)
========================================================= */

// one audit row as the procedure gives it. The audit date is text
// (16 Jun 2026 09:42:34) - the procedure formats it, so no time zone moves it.
export type UserAuditRow = {
  fyear: string | null;
  fbrid: string | null;
  fbrname: string | null;
  fdoctype: string | null;
  fdocno: string | null;
  fscreenname: string | null;
  faction: string | null;
  fnote: string | null;
  fuserid: string;
  fuserdate: string;
};

/* =========================================================
   USER LIST (the User ID dropdown - every user, ADMIN included,
   because the report shows ADMIN's rows too), with the name of each user's Status
========================================================= */

export async function getUserAuditUserListService(
  PstrCoID: string
): Promise<{ fuserid: string; fuserstatusname: string | null }[]> {
  // the Status name as dbo.filluserid gives it (that one leaves ADMIN out)
  const result = await pool.query(
    `SELECT u.fuserid, s.fpname AS fuserstatusname
       FROM dbo.tbluserlogin u
       LEFT JOIN dbo.tbluserparam s
              ON s.fcoid = u.fcoid AND s.fptype = 'USERST' AND s.fpid = u.fuserstatus
      WHERE u.fcoid = $1
      ORDER BY u.fuserid`,
    [PstrCoID]
  );

  return result.rows;
}

/* =========================================================
   COMPANY NAME (the report heading)
========================================================= */

export async function getUserAuditCompanyNameService(
  PstrCoID: string
): Promise<string> {
  const result = await pool.query(
    `SELECT fconame FROM dbo.tblcompany WHERE fcoid = $1`,
    [PstrCoID]
  );

  return String(result.rows[0]?.fconame ?? "").trim();
}

/* Labels are corrected for the report only; the stored audit rows are not touched.
   Every note shows "Line :" (not "Lines :"). A C/S Beginning Balance note is shown without its leading "Code : <ID>;"
   ("Customer/Supplier : <ID>;" on the oldest rows): the ID is already in Document No./Key ID. Its older rows also
   show "Debit Amt:" / "Credit Amt:" and "Document No. :", as the new ones are saved. */
export const relabelNote = (note: string | null, screen: string | null): string | null => {
  if (!note) return note;
  let text = note
    .replace("; Lines : ", "; Line : ")
    .replace(/^(?:Code|Customer\/Supplier) : [^;\n]*; (?=(?:Division : [^;\n]*; )?Line : )/, "");
  if (screen === "C/S Beginning Balance") {
    text = text
      .replace("; Total Debit : ", "; Debit Amt: ")
      .replace("; Total Credit : ", "; Credit Amt: ")
      .replace(/\bDoc No : /g, "Document No. : ");
  }
  // notes are saved with "Exc. VAT" or "Excl. VAT"; the report shows "Ex. VAT"
  return text.replace(/; Excl?\. VAT : /g, "; Ex. VAT : ");
};

export const relabelScreen = (screen: string | null): string | null =>
  screen === "Set Document No" ? "Set Document No." : screen;

// Finance Year Close: the year is its Document No./Key ID (rows saved earlier have none)
export const keyIdOf = (row: UserAuditRow): string | null =>
  row.fscreenname === "Finance Year Close" && !row.fdocno ? row.fyear : row.fdocno;

/* =========================================================
   GET THE REPORT ROWS
   lkpUserID "*"  = every user         lkpAction "*" = every action
   The dates are yyyy-mm-dd; the to date counts the whole day.
   PstrUserID is the logged-in user: the procedure shows an Admin User every
   user's rows and anyone else only their own.
========================================================= */

export async function getUserAuditListService(p: {
  PstrCoID: string;
  lkpUserID: string;
  lkpAction: string;
  dtpFromDate: string;
  dtpToDate: string;
  PstrUserID: string;
}): Promise<UserAuditRow[]> {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    const cursorName =
      `cur_pageuseraudit_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    await client.query(
      `
      CALL dbo.sp_pageuseraudit(
        p_pstrcoid      => $1::varchar,
        p_rdguser       => $2::smallint,
        p_struserid     => $3::varchar,
        p_rdgaction     => $4::smallint,
        p_stractionid   => $5::varchar,
        p_dtpfromdate   => $6::date,
        p_dtptodate     => $7::date,
        p_pstruserid    => $8::varchar,
        p_result_cursor => $9::refcursor
      )
      `,
      [
        p.PstrCoID,
        p.lkpUserID === "*" ? 1 : 0, // 0 = only this user, 1 = every user
        p.lkpUserID === "*" ? null : p.lkpUserID,
        p.lkpAction === "*" ? 1 : 0, // 0 = only this action, 1 = every action
        p.lkpAction === "*" ? null : p.lkpAction,
        p.dtpFromDate,
        p.dtpToDate,
        p.PstrUserID,
        cursorName,
      ]
    );

    const result = await client.query(`FETCH ALL FROM "${cursorName}"`);

    await client.query("COMMIT");

    return (result.rows as UserAuditRow[]).map((row) => ({
      ...row,
      fdocno: keyIdOf(row),
      fscreenname: relabelScreen(row.fscreenname),
      fnote: relabelNote(row.fnote, row.fscreenname),
    }));
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    console.error("getUserAuditListService error:", error);
    throw error;
  } finally {
    client.release();
  }
}
