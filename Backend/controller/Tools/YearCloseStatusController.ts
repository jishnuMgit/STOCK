import { Response } from "express";
import pool from "../../DB/db.js";
import { AuthenticatedRequest } from "../../middleware/authMiddleware.js";

const T_STATUS = "dbo.tblyear";

// Same spelling as the VB combo so existing data keeps matching
const STATUSES = ["Open", "Temporarily Closed", "Permently Closed"];

const getSession = (req: AuthenticatedRequest) => ({
    CoID: req.user?.CoID as string | undefined,
    userId: (req.user as any)?.userId as string | undefined,
});

const noCompany = (res: Response) =>
    res
        .status(401)
        .json({ success: false, message: "Company not found in session" });

const bad = (res: Response, message: string, status = 400) =>
    res.status(status).json({ success: false, message });

const parseYear = (v: unknown): number | null => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 && n <= 32767 ? n : null; // smallint
};

// ============================================================
// GET /api/year-close?year=2026      (mode 'G')
// ============================================================
export const getYearCloseStatus = async (
    req: AuthenticatedRequest,
    res: Response,
) => {
    try {
        const { CoID } = getSession(req);
        if (!CoID) return noCompany(res);

        const year = parseYear(req.query.year);
        if (!year) return bad(res, "Please select a 'Year'");

        const result = await pool.query(
            `SELECT fbrid, fyearclosestatus,
              COALESCE(fmuserid, fcuserid)     AS fuserid,
              COALESCE(fmuserdate, fcuserdate) AS fuserdate
         FROM ${T_STATUS}
        WHERE fcoid = $1 AND fyear = $2
        ORDER BY fbrid`,
            [CoID, year],
        );

        const data = result.rows.map((r) => ({
            branchId: r.fbrid,
            status: r.fyearclosestatus,
            userId: r.fuserid,
            userDate: r.fuserdate,
        }));

        return res
            .status(200)
            .json({ success: true, year, count: data.length, data });
    } catch (error) {
        console.error("getYearCloseStatus error:", error);
        return bad(res, "Failed to fetch year close status", 500);
    }
};

// ============================================================
// PUT /api/year-close
// body: { year, rows: [{ branchId, status }] }
// Updates the status of the given branches for that year, in one transaction.
// ============================================================
export const saveYearCloseStatus = async (
    req: AuthenticatedRequest,
    res: Response,
) => {
    try {
        const { CoID, userId } = getSession(req);
        if (!CoID) return noCompany(res);

        const body = req.body ?? {};
        const year = parseYear(body.year);
        if (!year) return bad(res, "Please select an 'Year'");

        if (!Array.isArray(body.rows)) return bad(res, "rows must be an array");

        // normalise + validate (empty rows are dropped, like DeleteEmptyRow)
        const rows: { branchId: string; status: string }[] = [];
        const seen = new Set<string>();
        for (const r of body.rows) {
            const branchId = String(r?.branchId ?? "").trim();
            if (!branchId) continue;

            const status = String(r?.status ?? "").trim() || STATUSES[0];
            if (!STATUSES.includes(status))
                return bad(res, `Invalid status '${status}' for branch ${branchId}`);

            if (seen.has(branchId))
                return bad(res, `Branch ${branchId} is listed more than once`);
            seen.add(branchId);

            rows.push({ branchId, status });
        }

        const client = await pool.connect();
        try {
            await client.query("BEGIN");

            // tblyear rows already exist per company/year/branch, so only
            // the status (and who/when) is updated - nothing is inserted or deleted.
            for (const r of rows) {
                const upd = await client.query(
                    `UPDATE ${T_STATUS}
              SET fyearclosestatus = $1,
                  fmuserid         = $2,
                  fmuserdate       = CURRENT_TIMESTAMP
            WHERE fcoid = $3 AND fyear = $4 AND fbrid = $5`,
                    [r.status, userId ?? null, CoID, year, r.branchId],
                );
                if (upd.rowCount === 0)
                    throw Object.assign(
                        new Error(`No year ${year} entry for branch ${r.branchId}`),
                        { code: "NO_ROW" },
                    );
            }

            await client.query("COMMIT");
        } catch (err) {
            await client.query("ROLLBACK");
            throw err;
        } finally {
            client.release();
        }

        return res
            .status(200)
            .json({ success: true, message: "Year close status saved successfully" });
    } catch (error: any) {
        console.error("saveYearCloseStatus error:", error);
        if (error?.code === "NO_ROW") return bad(res, error.message, 404);
        return bad(res, "Failed to save year close status", 500);
    }
};