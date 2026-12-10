import { Response } from "express";
import pool from "../DB/db.js";
import { AuthenticatedRequest } from "../middleware/authMiddleware.js";

// ============================================================
// Misc. Customer/Supplier list (Finance > Setup).
// The source is tblaccountmisccs. It has no customer/supplier column, so the
// type comes from the records the Sales / Purchase Invoice popups also write:
// tblcashcustomer (C) / tblcashsupplier (S).
// Add / Modify use the invoices' cash-customer / cash-supplier endpoints.
// ============================================================

// GET /api/misc-account
export const getMiscAccountList = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const CoID = req.user?.CoID;
    if (!CoID) {
      return res
        .status(401)
        .json({ success: false, message: "Company not found in session" });
    }

    const result = await pool.query(
      `SELECT m.fmisccsaccountid,
              m.fmisccsaccountname,
              m.fmisccsvatno,
              CASE
                WHEN EXISTS (SELECT 1 FROM dbo.tblcashcustomer c
                              WHERE c.fcoid = m.fcoid
                                AND c.fcashcustomerid = m.fmisccsaccountid) THEN 'C'
                WHEN EXISTS (SELECT 1 FROM dbo.tblcashsupplier s
                              WHERE s.fcoid = m.fcoid
                                AND s.fcashsupplierid = m.fmisccsaccountid) THEN 'S'
                ELSE 'C'
              END AS ftype
         FROM dbo.tblaccountmisccs m
        WHERE m.fcoid = $1
        ORDER BY (m.fmisccsaccountid !~ '^[0-9]+$'),
                 CASE WHEN m.fmisccsaccountid ~ '^[0-9]+$' THEN m.fmisccsaccountid::numeric END,
                 m.fmisccsaccountid`,
      [CoID],
    );

    const data = result.rows.map((r) => ({
      id: r.fmisccsaccountid,
      name: r.fmisccsaccountname ?? "",
      vatNo: r.fmisccsvatno ?? "",
      type: r.ftype as "C" | "S",
    }));

    return res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    console.error("getMiscAccountList error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch misc list" });
  }
};

// DELETE /api/misc-account/:type/:id   (type: C customer / S supplier)
export const deleteMiscAccount = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  const type = String(req.params.type ?? "").toUpperCase();
  const id = String(req.params.id ?? "").trim();
  const CoID = req.user?.CoID;
  const userId = req.user?.userId;

  if (!CoID || !userId) {
    return res
      .status(401)
      .json({ success: false, message: "Authentication required" });
  }
  if ((type !== "C" && type !== "S") || !id) {
    return res
      .status(400)
      .json({ success: false, message: "Type and ID are required" });
  }

  const client = await pool.connect();
  try {
    // a Misc. account already used on a document cannot be deleted
    const used = await client.query(
      `SELECT 1 FROM dbo.tblstocktrans
        WHERE fcoid = $1 AND fmisccsaccountid = $2
        LIMIT 1`,
      [CoID, id],
    );
    if (used.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Cannot delete: this record is used in invoices",
      });
    }

    await client.query("BEGIN");
    if (type === "C") {
      await client.query(
        `CALL dbo.sp_pagecashcustomer(
           strmode => 'D', gstrcoid => $1, strcashcustomerid => $2, gstruserid => $3)`,
        [CoID, id, userId],
      );
    } else {
      await client.query(
        `CALL dbo.sp_pagecashsupplier(
           strmode => 'D', gstrcoid => $1, strcashsupplierid => $2, gstruserid => $3)`,
        [CoID, id, userId],
      );
    }
    // the procedures' Delete branch only removes the cash customer / supplier row
    await client.query(
      `DELETE FROM dbo.tblaccountmisccs WHERE fcoid = $1 AND fmisccsaccountid = $2`,
      [CoID, id],
    );
    await client.query("COMMIT");

    return res.status(200).json({ success: true, message: "Deleted" });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("deleteMiscAccount error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Not deleted, try again" });
  } finally {
    client.release();
  }
};
