import { Request, Response, NextFunction } from "express";
import pool from "../DB/db.js";
import { isUserActive, idleUserMessage } from "../validators/common.js";
import { SUPER_USER_ID } from "../utils/superAdmin.js";

export interface AuthenticatedRequest extends Request {
  user?: { userId: string; userType: string; CoID: string, Year?: string; isSuperAdmin?: boolean }; // Add the year property as optional
}

// TEMPORARILY DISABLED (testing period: sessions do not expire, they are removed on logout)
// a session lasts 3 days from the last activity (sliding)
// const SESSION_DAYS = 3;
// const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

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
       GET SESSION (no expiry check for now)
    ===================================================== */

    const sessionResult = await pool.query(
      `
      SELECT fuserid, fcoid
        FROM dbo.tblusersession
       WHERE fsessiontoken = $1
      `,
      [sessionToken],
    );

    // TEMPORARILY DISABLED: expiry check + sliding extension (3 days)
    // const sessionResult = await pool.query(
    //   `
    //   UPDATE dbo.tblusersession
    //      SET flastactivity = now(),
    //          fexpiresat    = now() + interval '${SESSION_DAYS} days'
    //    WHERE fsessiontoken = $1
    //      AND fexpiresat > now()
    //RETURNING fuserid, fcoid
    //   `,
    //   [sessionToken],
    // );

    if (sessionResult.rows.length === 0) {
      res.status(401).json({
        success: false,
        message: "Session expired or invalid",
      });
      return;
    }

    // TEMPORARILY DISABLED: keep the browser cookie as long as the session
    // res.cookie("sessionToken", sessionToken, {
    //   httpOnly: true,
    //   secure: process.env.NODE_ENV === "production",
    //   sameSite: "lax",
    //   maxAge: SESSION_MS,
    // });

    const { fuserid: userId, fcoid: CoID } = sessionResult.rows[0];

    // super admin has no row in tbluserlogin
    if (userId === SUPER_USER_ID) {
      req.user = { userId, userType: "AU", CoID, isSuperAdmin: true };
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