import { Request, Response } from "express";
import pg from "pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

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
