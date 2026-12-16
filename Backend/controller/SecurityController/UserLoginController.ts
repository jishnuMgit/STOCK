import { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { validateSecurityWrite } from "../../validators/SecurityPageValidator.js";

import pool from "../../DB/db.js";
import {
  getUserLoginListService,
  getUserLoginPrintService,
  saveUserLoginListService,
  deleteUserLoginRowService,
  type UserLoginRowPayload,
} from "../../services/SecurityServices/userLoginService.js";
import { buildUserLoginWorkbook } from "../../services/SecurityServices/userLoginExcel.js";
import { UserAudit } from "../../utils/UserAudit.js";
import { mapRows, userTypeListKeys, userStatusListKeys } from "../../utils/responseKeys.js";

/* =========================================================
   ADMIN CHECK
   Only an Admin User (AU) may view or change user logins.
   Returns an error message, or null when the user is allowed.
========================================================= */

const checkAdminUser = async (
  PstrCoID: string,
  PstrUserID: string
): Promise<string | null> => {
  const result = await pool.query(
    `SELECT dbo.getusertype($1, $2) AS "userType"`,
    [PstrCoID, PstrUserID]
  );

  return result.rows[0]?.userType === "AU"
    ? null
    : "Only an Admin User can manage user logins";
};

/* =========================================================
   GET USER TYPE LIST (lkpUserType dropdown)
========================================================= */

export const getUserTypeList = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const { PstrCoID } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    const result = await pool.query(`SELECT * FROM dbo.fillusertype($1)`, [PstrCoID]);

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, userTypeListKeys),
    });
  } catch (error: unknown) {
    console.error("getUserTypeList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load user type list",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   GET USER STATUS LIST (lkpUserStatus dropdown)
========================================================= */

export const getUserStatusList = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const { PstrCoID } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    const result = await pool.query(`SELECT * FROM dbo.filluserstatus($1)`, [PstrCoID]);

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, userStatusListKeys),
    });
  } catch (error: unknown) {
    console.error("getUserStatusList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load user status list",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   GET USER LOGIN LIST (mode 'G')
========================================================= */

export const getUserLoginList = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const { PstrCoID, PstrUserID } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!PstrUserID) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    const notAllowed = await checkAdminUser(String(PstrCoID), String(PstrUserID));

    if (notAllowed) {
      return res.status(403).json({ success: false, message: notAllowed });
    }

    const data = await getUserLoginListService(String(PstrCoID));

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error: unknown) {
    console.error("getUserLoginList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load user logins",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   SAVE USER LOGIN LIST (mode 'S' new / 'M' existing)
========================================================= */

// dbo.tblmenu fmenuid of the User Login screen
const MENU_ID = "9301";

export const saveUserLoginList = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrUserID,
      rows,
    }: {
      PstrCoID: string;
      PstrUserID: string;
      rows: UserLoginRowPayload[];
    } = req.body;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!PstrUserID) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No user login changes to save",
      });
    }

    // validators/SecurityPageValidator.ts: idle user, then logged in with the
    // Save right - the first rule that fails stops the save
    const check = await validateSecurityWrite({
      PstrUserID,
      user: req.user,
      menuId: MENU_ID,
      code: "S",
      field: "txtUserID-0",
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    // only an Admin User may change user logins - asked of the session user,
    // not of the user id in the request body
    const notAllowed = await checkAdminUser(PstrCoID, req.user!.userId);

    if (notAllowed) {
      return res.status(403).json({ success: false, message: notAllowed });
    }

    // the time the page got from /datetime/server-date (the service checks it)
    const dtpServerDate = req.body?.dtpServerDate as string | undefined;

    await saveUserLoginListService(PstrCoID, rows, req.user!.userId, dtpServerDate);

    // =====================================================
    // USER AUDIT (dbo.tbluseraudit): one row for every user added ('S') or
    // changed ('M') - only after the save has actually succeeded. The page sends
    // only new and changed users. The password itself is never written.
    // =====================================================

    for (const row of rows) {
      const txtUserID = row.txtUserID.trim();
      const txtOriginal_UserID = row.txtOriginal_UserID;

      const note = !txtOriginal_UserID
        ? `Added UserID '${txtUserID}'`
        : `Modified UserID '${txtUserID}'` +
          (row.txtPwd ? ", password changed" : "");

      try {
        await UserAudit(
          PstrCoID,
          (req.body?.PstrYear as string | undefined) || null,
          null,
          null,
          txtUserID,
          "User Login",
          txtOriginal_UserID ? "M" : "S",
          req.user!.userId,
          note
        );
      } catch (auditError: unknown) {
        // the user is already saved - don't fail the request over
        // an audit-logging problem, just log it
        console.error("UserAudit error (saveUserLoginList):", auditError);
      }
    }

    return res.status(200).json({
      success: true,
      message: "User logins saved successfully",
    });
  } catch (error: unknown) {
    console.error("saveUserLoginList error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "User logins could not be saved",
    });
  }
};

/* =========================================================
   DELETE ONE USER (mode 'D1')
========================================================= */

export const deleteUserLoginRow = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      PstrUserID,
      txtUserID,
    }: {
      PstrCoID: string;
      PstrYear: string;
      PstrUserID: string;
      txtUserID: string;
    } = req.body;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!PstrYear) {
      return res.status(400).json({
        success: false,
        message: "Year is required",
      });
    }

    if (!PstrUserID) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    if (!txtUserID) {
      return res.status(400).json({
        success: false,
        message: "User to delete is required",
      });
    }

    // idle user, then logged in with the Delete right
    const check = await validateSecurityWrite({
      PstrUserID,
      user: req.user,
      menuId: MENU_ID,
      code: "D",
      field: "txtUserID-0",
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    // only an Admin User may delete user logins (session user)
    const notAllowed = await checkAdminUser(PstrCoID, req.user!.userId);

    if (notAllowed) {
      return res.status(403).json({ success: false, message: notAllowed });
    }

    if (txtUserID.toUpperCase() === req.user!.userId.toUpperCase()) {
      return res.status(400).json({
        success: false,
        message: "You cannot delete the user you are logged in as",
      });
    }

    await deleteUserLoginRowService(PstrCoID, txtUserID);

    // =====================================================
    // USER AUDIT (only after the delete has actually succeeded)
    // =====================================================

    try {
      await UserAudit(
        PstrCoID,
        PstrYear,
        null,
        null,
        txtUserID,
        "User Login",
        "D",
        PstrUserID,
        `Deleted UserID '${txtUserID}'`
      );
    } catch (auditError: unknown) {
      // the user is already deleted - don't fail the request over
      // an audit-logging problem, just log it
      console.error("UserAudit error (deleteUserLoginRow):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: `User '${txtUserID}' deleted successfully`,
    });
  } catch (error: unknown) {
    console.error("deleteUserLoginRow error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error ? error.message : "User could not be deleted",
    });
  }
};

/* =========================================================
   PRINT / EXCEL of the user list (Admin Users only, the session user)
========================================================= */

const prepareUserLoginPrint = async (req: AuthenticatedRequest, res: Response) => {
  const PstrCoID = String(req.body?.PstrCoID ?? "");

  if (!PstrCoID) {
    res.status(400).json({ success: false, message: "Company ID is required" });
    return null;
  }

  const notAllowed = await checkAdminUser(PstrCoID, req.user!.userId);

  if (notAllowed) {
    res.status(403).json({ success: false, message: notAllowed });
    return null;
  }

  const data = await getUserLoginPrintService(PstrCoID);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");

  return {
    ...data,
    txtReportInfo: `${req.user!.userId}  ${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
};

export const printUserLogin = async (req: AuthenticatedRequest, res: Response): Promise<Response | void> => {
  try {
    const report = await prepareUserLoginPrint(req, res);
    if (!report) return;

    return res.status(200).json({ success: true, data: report });
  } catch (error: unknown) {
    console.error("printUserLogin error:", error);

    return res.status(500).json({ success: false, message: "The user list could not be printed" });
  }
};

export const downloadUserLoginExcel = async (req: AuthenticatedRequest, res: Response): Promise<Response | void> => {
  try {
    const report = await prepareUserLoginPrint(req, res);
    if (!report) return;

    const file = await buildUserLoginWorkbook({
      companyName: report.txtCoName,
      reportInfo: report.txtReportInfo,
      rows: report.rows,
    });

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="UserLogin.xlsx"');

    return res.status(200).send(file);
  } catch (error: unknown) {
    console.error("downloadUserLoginExcel error:", error);

    return res.status(500).json({ success: false, message: "Could not create the Excel file" });
  }
};
