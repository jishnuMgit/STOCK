import pool from "../../DB/db.js";

/* =========================================================
   Set Auditor Info: only dbo.tblcompany.fauditorname / fauditoremail
   of the selected company are read and written.
========================================================= */

export type AuditorInfo = {
  auditorName: string;
  auditorEmail: string;
};

// null = the company does not exist
export async function getAuditorInfoService(
  coId: string
): Promise<AuditorInfo | null> {
  const { rows } = await pool.query(
    `SELECT fauditorname, fauditoremail
       FROM dbo.tblcompany
      WHERE fcoid = $1`,
    [coId]
  );

  if (rows.length === 0) return null;

  return {
    auditorName: String(rows[0].fauditorname ?? "").trim(),
    auditorEmail: String(rows[0].fauditoremail ?? "").trim(),
  };
}

// false = the company does not exist
export async function updateAuditorInfoService(
  coId: string,
  auditorName: string,
  auditorEmail: string
): Promise<boolean> {
  const result = await pool.query(
    `UPDATE dbo.tblcompany
        SET fauditorname = $2,
            fauditoremail = $3
      WHERE fcoid = $1`,
    [coId, auditorName || null, auditorEmail || null]
  );

  return (result.rowCount ?? 0) > 0;
}
