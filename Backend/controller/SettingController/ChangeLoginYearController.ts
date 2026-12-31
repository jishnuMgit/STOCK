import { Request, Response } from "express";
import pool from "../../DB/db.js";
import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { UserAudit } from "../../utils/UserAudit.js";

// User Audit screen name: the menu caption
const SCREEN_NAME = "Change Login Year";



// GET /api/ChangeLoginYear/years/:companyId
export async function getYears(req: Request, res: Response) {
  const { companyId } = req.params;

  if (!companyId || companyId.length > 3) {
    return res.status(400).json({ error: "Invalid companyId" });
  }

  try {
    const { rows } = await pool.query("SELECT * FROM dbo.getyears($1)", [
      companyId,
    ]);
    const years = rows.map((r) => r.fyear);

    res.json({ years, selectedYear: years[0] ?? null });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
}

// POST /api/ChangeLoginYear/audit  body: { PstrYear (the year before), lkpYear (the year chosen) }
// The login year is kept in the browser, so the page tells the server about the change for the User Audit.
export async function saveLoginYearAudit(req: AuthenticatedRequest, res: Response) {
  const PstrYear = String(req.body?.PstrYear ?? "").trim();
  const lkpYear = String(req.body?.lkpYear ?? "").trim();

  if (!/^\d{4}$/.test(lkpYear) || (PstrYear && !/^\d{4}$/.test(PstrYear))) {
    return res.status(400).json({ success: false, message: "Invalid year" });
  }

  try {
    await UserAudit(
      req.user!.CoID,
      lkpYear,
      null,
      null,
      null,
      SCREEN_NAME,
      "M",
      req.user!.userId,
      PstrYear ? `Login Year changed from ${PstrYear} to ${lkpYear}` : `Login Year set to ${lkpYear}`
    );

    return res.status(200).json({ success: true });
  } catch (error: unknown) {
    console.error("UserAudit error (saveLoginYearAudit):", error);

    return res.status(500).json({ success: false, message: "Audit not saved" });
  }
}
