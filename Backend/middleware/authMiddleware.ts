import { Request, Response, NextFunction } from "express";
import pool from "../DB/db.js";
import { isUserActive, idleUserMessage } from "../validators/common.js";
import { SUPER_USER_ID } from "../utils/superAdmin.js";

export interface AuthenticatedRequest extends Request {
  user?: { userId: string; userType: string; CoID: string, Year?: string }; // Add the year property as optional
}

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
       GET SESSION
    ===================================================== */

    const sessionResult = await pool.query(
      `
  SELECT fuserid, fcoid
  FROM dbo.tblusersession
  WHERE fsessiontoken = $1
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

    // super admin has no row in tbluserlogin
    if (userId === SUPER_USER_ID) {
      req.user = { userId, userType: "AU", CoID };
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
