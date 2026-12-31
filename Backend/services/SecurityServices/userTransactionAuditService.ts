import type { PoolClient } from "pg";
import pool from "../../DB/db.js";
import { relabelNote, relabelScreen, type UserAuditRow } from "./userAuditService.js";

/* =========================================================
   USER TRANSACTION AUDIT REPORT - calls dbo.sp_pageusertransactionaudit
   Every audit row whose Document No./Key ID (dbo.tbluseraudit.fdoctypeno) has the typed text in it, shown as on User Audit.
   PstrUserID is the logged-in user: the procedure shows an Admin User every user's rows and
   anyone else only their own.
========================================================= */

export async function getUserTransactionAuditListService(p: {
  PstrCoID: string;
  txtDocumentNo: string;
  PstrUserID: string;
}): Promise<UserAuditRow[]> {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    const cursorName =
      `cur_pageusertransactionaudit_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    await client.query(
      `
      CALL dbo.sp_pageusertransactionaudit(
        p_pstrcoid      => $1::varchar,
        p_strdocno      => $2::varchar,
        p_pstruserid    => $3::varchar,
        p_result_cursor => $4::refcursor
      )
      `,
      [p.PstrCoID, p.txtDocumentNo, p.PstrUserID, cursorName]
    );

    const result = await client.query(`FETCH ALL FROM "${cursorName}"`);

    await client.query("COMMIT");

    return (result.rows as UserAuditRow[]).map((row) => ({
      ...row,
      fscreenname: relabelScreen(row.fscreenname),
      fnote: relabelNote(row.fnote, row.fscreenname),
    }));
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    console.error("getUserTransactionAuditListService error:", error);
    throw error;
  } finally {
    client.release();
  }
}
