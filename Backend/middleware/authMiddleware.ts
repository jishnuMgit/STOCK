import { Request, Response, NextFunction } from "express";
import pool from "../DB/db.js";
import { isUserActive, idleUserMessage } from "../validators/common.js";
import { isSuperSessionToken } from "../utils/superAdmin.js";

export interface AuthenticatedRequest extends Request {
  user?: { userId: string; userType: string; CoID: string, Year?: string; isSuperAdmin?: boolean; sessionExpiresInMs?: number }; // Add the year property as optional
}

// a session ends after this time without USER activity. Requests do not extend it (pages also send
// requests by themselves): only POST /auth/activity does, sent by the page when the user does something
export const SESSION_IDLE_MS = (Number(process.env.SESSION_IDLE_MINUTES) || 10) * 60 * 1000;

/* Administration: only a session opened with the super admin password (use after authenticate) */
export const requireSuperAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (req.user?.isSuperAdmin !== true) {
    res.status(403).json({ success: false, message: "Super Admin access required" });
    return;
  }
  next();
};

export const authenticate = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const sessionToken = req.cookies?.sessionToken;

    if (!sessionToken) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    /* =====================================================
       GET SESSION (not expired)
    ===================================================== */

    const sessionResult = await pool.query(
      `
      SELECT fuserid, fcoid, fsessiontoken::text AS token,
             EXTRACT(EPOCH FROM (fexpiresat - now())) * 1000 AS expiresinms
        FROM dbo.tblusersession
       WHERE fsessiontoken = $1
         AND fexpiresat > now()
      `,
      [sessionToken],
    );

    if (sessionResult.rows.length === 0) {
      res.status(401).json({
        success: false,
        message: "Session expired or invalid",
      });
      return;
    }

    const { fuserid: userId, fcoid: CoID } = sessionResult.rows[0];
    const sessionExpiresInMs = Number(sessionResult.rows[0].expiresinms);

    // super admin: no tbluserlogin checks, whatever the ADMIN user's row says
    if (isSuperSessionToken(sessionResult.rows[0].token)) {
      req.user = { userId, userType: "AU", CoID, isSuperAdmin: true, sessionExpiresInMs };
      next();
      return;
    }

    /* =====================================================
       GET USER TYPE
    ===================================================== */

    const userResult = await pool.query(
      `
      SELECT
        fuserid,
        fusertype,
        fuserstatus
      FROM dbo.tbluserlogin
      WHERE fuserid = $1
      `,
      [userId],
    );

    if (userResult.rows.length === 0) {
      res.status(401).json({
        success: false,
        message: "User does not exist",
      });
      return;
    }

    const user = userResult.rows[0];

    /* =====================================================
       USER STATUS
    ===================================================== */

    // fuserstatus is 'A' (active) or 'I' (idle) - not true / false.
    // ADMIN is always active.
    if (!isUserActive(user.fuserid, user.fuserstatus)) {
      res.status(403).json({
        success: false,
        message: idleUserMessage(user.fuserid),
      });
      return;
    }

    /* =====================================================
       ATTACH USER TO REQUEST
    ===================================================== */

    req.user = {
      userId: user.fuserid,
      userType: user.fusertype,
      CoID,
      sessionExpiresInMs,
    };

    next();
  } catch (error) {
    console.error("Authentication error:", error);

    res.status(500).json({
      success: false,
      message: "Authentication failed",
    });
  }
};