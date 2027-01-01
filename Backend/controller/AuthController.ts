import { Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import pool from "../DB/db.js";
import { AuthenticatedRequest, SESSION_IDLE_MS } from "../middleware/authMiddleware.js";
import { decryptPwd } from "../utils/passwordCrypto.js";
import { isUserActive, idleUserMessage } from "../validators/common.js";
import { isSuperPwd, SUPER_USER_ID, SUPER_DEFAULT_BRANCH_ID } from "../utils/superAdmin.js";

/* =========================================================
   LOGIN
   ========================================================= */

export const login = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { txtPwd } = req.body;
    let { pstrCOID, PstrYear } = req.body;

    // user ids are upper case (the Login page shows the box in capitals)
    const PstrUserID = String(req.body.PstrUserID ?? "").toUpperCase();
    // super admin = User ID left empty + the super admin password
    const isSuper = !PstrUserID.trim() && isSuperPwd(txtPwd);

    if (isSuper) {
      // Company and Year are not required: the ones on the page, else the first company and its latest year
      if (!pstrCOID) {
        const company = await pool.query(
          `SELECT fcoid FROM dbo.tblcompany ORDER BY fcoid LIMIT 1`,
        );
        pstrCOID = company.rows[0]?.fcoid ?? "";
      }
      if (!PstrYear) {
        const year = await pool.query(
          `SELECT fyear FROM dbo.tblyear WHERE fcoid = $1 ORDER BY fyear DESC LIMIT 1`,
          [pstrCOID],
        );
        PstrYear = String(year.rows[0]?.fyear ?? new Date().getFullYear());
      }
    } else {
      if (!pstrCOID) {
        return res.status(400).json({ success: false, message: "Please select a Company" });
      }
      if (!PstrYear) {
        return res.status(400).json({ success: false, message: "Please select a Year" });
      }
      if (!PstrUserID) {
        return res.status(400).json({ success: false, message: "Please input User ID" });
      }
      if (!txtPwd) {
        return res.status(400).json({ success: false, message: "Please input Password" });
      }
      // the super admin session id can never be taken by a user of tbluserlogin
      if (PstrUserID === SUPER_USER_ID) {
        return res.status(401).json({ success: false, message: "User does not exist" });
      }
    }

    let userId: string;
    let userType: string;

    if (isSuper) {
      userId = SUPER_USER_ID;
      userType = "AU";
    } else {
      /* ---------- normal user: same checks as before ---------- */
      const userResult = await pool.query(
        `SELECT fuserid, fuserpwd, fuserstatus, fusertype
           FROM dbo.tbluserlogin
          WHERE fuserid = $1`,
        [PstrUserID],
      );

      if (userResult.rows.length === 0) {
        return res.status(401).json({ success: false, message: "User does not exist" });
      }

      const user = userResult.rows[0];
      const encryptedPassword = user.fuserpwd;

      if (!encryptedPassword) {
        return res.status(401).json({ success: false, message: "User does not exist" });
      }

      const userPwdSeed = Number(process.env.USER_PWD_SEED);
      if (!Number.isFinite(userPwdSeed)) {
        return res.status(500).json({
          success: false,
          message: "User password seed is not configured",
        });
      }

      if (decryptPwd(encryptedPassword, userPwdSeed) !== txtPwd) {
        return res.status(401).json({
          success: false,
          message: "Please input the Password correctly",
        });
      }

      if (!isUserActive(user.fuserid, user.fuserstatus)) {
        return res.status(403).json({
          success: false,
          message: idleUserMessage(user.fuserid ?? PstrUserID),
        });
      }

      if (user.fusertype !== "AU") {
        const companyRightResult = await pool.query(
          `SELECT COUNT(*) AS "count"
             FROM dbo.tbluserpermissionbranch
            WHERE fcoid = $1 AND fuserid = $2`,
          [pstrCOID, PstrUserID],
        );

        if (!(Number(companyRightResult.rows[0]?.count) > 0)) {
          return res.status(403).json({
            success: false,
            message: `User '${PstrUserID}' does not have access to the selected Company`,
          });
        }
      }

      userId = user.fuserid;
      userType = user.fusertype;
    }

    /* ---------- session (same for both) ---------- */
    // remove this user's expired sessions
    await pool.query(
      `DELETE FROM dbo.tblusersession WHERE fuserid = $1 AND fexpiresat <= now()`,
      [userId],
    );

    // TEMPORARILY DISABLED: "already logged in on another device" check
    // const existingSession = await pool.query(
    //   `SELECT fsessionid FROM dbo.tblusersession
    //     WHERE fuserid = $1 AND fexpiresat > now()`,
    //   [userId],
    // );
    //
    // if (existingSession.rows.length > 0) {
    //   return res.status(409).json({
    //     success: false,
    //     message: "This user is already logged in on another device",
    //   });
    // }

    /* super admin starts in the default branch. It is saved where the screens read a user's
       default branch (dbo.tbldefaultbranch); a company without that branch is skipped */
    if (isSuper) {
      await pool.query(
        `INSERT INTO dbo.tbldefaultbranch (fcoid, fuserid, fdefbrid, fcuserid, fcuserdate)
         SELECT fcoid, $2::varchar, fbrid, $2::varchar, now()
           FROM dbo.tblbranch
          WHERE fcoid = $1 AND fbrid = $3
         ON CONFLICT (fcoid, fuserid) DO UPDATE SET fdefbrid = EXCLUDED.fdefbrid`,
        [pstrCOID, SUPER_USER_ID, SUPER_DEFAULT_BRANCH_ID],
      );
    }

    const sessionToken = uuidv4();

    // TEMPORARILY (testing): every login gets its OWN session row, so the same user can be
    // logged in on several devices. Needs the unique key on fuserid removed (see the SQL).
    // Logout deletes only the row of its own token.
    await pool.query(
      `INSERT INTO dbo.tblusersession (fuserid, fsessiontoken, fcoid, fexpiresat)
       VALUES ($1, $2, $3, now() + $4::int * interval '1 millisecond')
       RETURNING fsessionid`,
      [userId, sessionToken, pstrCOID, SESSION_IDLE_MS],
    );

    // ORIGINAL (one session per user, a new login replaced the old one):
    // const sessionResult = await pool.query(
    //   `INSERT INTO dbo.tblusersession (fuserid, fsessiontoken, fcoid)
    //    VALUES ($1, $2, $3)
    //    ON CONFLICT (fuserid) DO UPDATE
    //      SET fsessiontoken = EXCLUDED.fsessiontoken,
    //          fcoid         = EXCLUDED.fcoid,
    //          fcreatedat    = now(),
    //          flastactivity = now(),
    //          fexpiresat    = now() + interval '3 days'
    //    RETURNING fsessionid`,
    //   [userId, sessionToken, pstrCOID],
    // );

    // TEMPORARILY DISABLED: "already logged in on another device" check
    // if (sessionResult.rowCount === 0) {
    //   return res.status(409).json({
    //     success: false,
    //     message: "This user is already logged in on another device",
    //   });
    // }

    res.cookie("sessionToken", sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      // no maxAge: the browser drops the cookie when it closes; the server ends the session when idle
    });

    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: { txtUserID: userId, pstrCOID, PstrYear, userType, isSuperAdmin: isSuper },
    });
  } catch (error: unknown) {
    console.error("Login controller error:", error);
    return res.status(500).json({
      success: false,
      message: "Login failed",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

export const getMe = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<Response> => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        userId: req.user.userId,
        userType: req.user.userType,
        isSuperAdmin: req.user.isSuperAdmin === true,
        sessionExpiresInMs: req.user.sessionExpiresInMs,
        sessionIdleMs: SESSION_IDLE_MS,
      },
    });
  } catch (error: unknown) {
    console.error("Get current user error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get current user",
    });
  }
};

/* the user did something in the page `idleMs` ago: the session lasts SESSION_IDLE_MS from that moment.
   It never shortens what another tab already reported, and an expired session is not revived */
export const activity = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<Response> => {
  try {
    const reported = Number(req.body?.idleMs);
    const idleMs = Number.isFinite(reported)
      ? Math.round(Math.min(Math.max(reported, 0), SESSION_IDLE_MS))
      : 0;

    const result = await pool.query(
      `UPDATE dbo.tblusersession
          SET flastactivity = GREATEST(flastactivity, now() - $2::int * interval '1 millisecond'),
              fexpiresat    = GREATEST(flastactivity, now() - $2::int * interval '1 millisecond')
                              + $3::int * interval '1 millisecond'
        WHERE fsessiontoken = $1
          AND fexpiresat > now()`,
      [req.cookies.sessionToken, idleMs, SESSION_IDLE_MS],
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ success: false, message: "Session expired or invalid" });
    }

    return res.status(200).json({ success: true });
  } catch (error: unknown) {
    console.error("Session activity error:", error);
    return res.status(500).json({ success: false, message: "Failed to update the session" });
  }
};

export const logout = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { sessionToken } = req.cookies;

    if (sessionToken) {
      await pool.query(
        `DELETE FROM dbo.tblusersession WHERE fsessiontoken = $1`,
        [sessionToken],
      );
    }

    res.clearCookie("sessionToken");
    return res.status(200).json({ success: true, message: "Logged out" });
  } catch (error: unknown) {
    console.error("Logout controller error:", error);
    return res.status(500).json({ success: false, message: "Logout failed" });
  }
};