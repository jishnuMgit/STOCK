import pool from "../DB/db.js";
import { AuthenticatedRequest } from "../middleware/authMiddleware.js";
import { UserAudit } from "./UserAudit.js";

/* =========================================================
   USER AUDIT for the Customer and Supplier screens
   (dbo.tblaccountcs). Call it only after the save / delete
   has been committed.
========================================================= */

// the account as it is now, read before a change: null when it does not exist
export const findAccount = async (coId: string, accountId: string) => {
  const { rows } = await pool.query(
    `SELECT fcsaccountname, fbrid FROM dbo.tblaccountcs WHERE fcoid = $1 AND fcsaccountid = $2`,
    [coId, accountId],
  );
  return rows[0]
    ? { name: String(rows[0].fcsaccountname ?? ""), brId: String(rows[0].fbrid ?? "") }
    : null;
};

export const auditAccount = async (
  req: AuthenticatedRequest,
  screen: "Customer" | "Supplier",
  mode: "S" | "M" | "D",
  account: { id: string; name?: unknown; brId?: unknown; oldId?: string },
) => {
  const year = String(req.headers["x-year"] ?? "");
  const id = String(account.id).trim();
  const oldId = account.oldId?.trim();
  const shownId = oldId && oldId !== id ? `${oldId} -> ${id}` : id;

  try {
    await UserAudit(
      req.user!.CoID,
      /^\d{4}$/.test(year) ? year : null,
      String(account.brId ?? "").trim() || null,
      null, // master data: no document type, the number is the account ID
      id,
      screen,
      mode,
      req.user!.userId,
      `${screen} ID : ${shownId}; Name : ${String(account.name ?? "").trim()}`.slice(0, 2000),
    );
  } catch (auditError: unknown) {
    // already saved: do not fail the request over the audit
    console.error(`UserAudit error (${screen.toLowerCase()}):`, auditError);
  }
};
