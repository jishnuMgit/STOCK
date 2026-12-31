import { Request, Response } from "express";

import pool from "../../DB/db.js";
import {
  getCompanyInfoService,
  updateCompanyInfoService,
} from "../../services/SettingServices/setcompanyInfoService.js";
import { mapKeys, mapRows, companyListKeys, companyDetailKeys } from "../../utils/responseKeys.js";
import { validateSetCompanyInfo } from "../../validators/SetCompanyInfoValidator.js";
import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { UserAudit } from "../../utils/UserAudit.js";

// User Audit screen name: the menu caption
const SCREEN_NAME = "Set Company Info";

// the boxes of the screen, as the audit note names them
const FIELD_LABELS: Record<string, string> = {
  txtCoName: "Name",
  txtCoName_AR: "Name (Arabic)",
  txtCoName_QR: "Name (QR)",
  txtCoName_Short: "Short Name",
  txtCoVATNo: "VAT No.",
  txtCoVATNo_AR: "VAT No. (Arabic)",
  txtCoStatus: "Status",
};

/* =========================================================
   GET COMPANY LIST (lkpCoName dropdown)
========================================================= */

export const getCompanyList = async (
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

    const result = await pool.query(
      `
      SELECT *
      FROM dbo.filllookupcompanyname($1)
      `,
      [PstrCoID]
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, companyListKeys),
    });
  } catch (error: unknown) {
    console.error("getCompanyList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load company list",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   GET COMPANY DETAILS (prefill the form, mode 'G')
========================================================= */

export const getCompanyDetails = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const { lkpCoName } = req.body;

    // validators/SetCompanyInfoValidator.ts - mode "G"
    const check = await validateSetCompanyInfo("G", { lkpCoName });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    const data = await getCompanyInfoService(lkpCoName);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    return res.status(200).json({
      success: true,
      data: mapKeys(data, companyDetailKeys),
    });
  } catch (error: unknown) {
    console.error("getCompanyDetails error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load company details",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   SAVE COMPANY DETAILS (mode 'M')
========================================================= */

export const saveCompanyDetails = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      lkpCoName,
      PstrYear,
      PstrUserID,
      txtCoName,
      txtCoName_AR,
      txtCoName_QR,
      txtCoName_Short,
      txtCoVATNo,
      txtCoVATNo_AR,
      txtCoStatus,
      // the time the page got from /datetime/server-date (the service checks it)
      dtpServerDate,
    } = req.body;

    if (!PstrUserID) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    // validators/SetCompanyInfoValidator.ts - mode "M": idle user, company,
    // names, VAT numbers - the first rule that fails stops the save
    const check = await validateSetCompanyInfo("M", {
      lkpCoName,
      PstrUserID,
      txtCoName_AR,
      txtCoName_QR,
      txtCoName_Short,
      txtCoVATNo,
      txtCoVATNo_AR,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    // what is saved now, for the audit note
    const stored = await getCompanyInfoService(lkpCoName).catch(() => null);

    await updateCompanyInfoService({
      PstrCoID: lkpCoName,
      txtCoName: txtCoName || null,
      txtCoName_AR: txtCoName_AR || null,
      txtCoName_QR: txtCoName_QR || null,
      txtCoName_Short: txtCoName_Short || null,
      txtCoVATNo: txtCoVATNo || null,
      txtCoVATNo_AR: txtCoVATNo_AR || null,
      txtCoStatus: txtCoStatus || null,
      PstrUserID,
      dtpServerDate,
    });

    // USER AUDIT (only after the save has actually succeeded): one row with the boxes that changed, kept under the
    // login company. There is no document, so no type or number; the user is the logged-in one.
    try {
      const before: Record<string, unknown> = stored ? mapKeys(stored, companyDetailKeys) : {};
      const after: Record<string, unknown> = req.body;
      const text = (value: unknown) => String(value ?? "").trim();

      const changes = Object.entries(FIELD_LABELS)
        .filter(([key]) => text(before[key]) !== text(after[key]))
        .map(([key, label]) => `${label}: ${text(before[key]) || "(none)"} -> ${text(after[key]) || "(none)"}`);

      if (changes.length > 0) {
        await UserAudit(
          req.user!.CoID,
          /^\d{4}$/.test(String(PstrYear)) ? String(PstrYear) : null,
          null,
          null,
          null,
          SCREEN_NAME,
          "M",
          req.user!.userId,
          `Company Info of company '${lkpCoName}': ${changes.join("; ")}`.slice(0, 2000)
        );
      }
    } catch (auditError: unknown) {
      // the company is already saved - don't fail the request over an audit-logging problem, just log it
      console.error("UserAudit error (saveCompanyDetails):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Set Company Info saved successfully",
    });
  } catch (error: unknown) {
    console.error("saveCompanyDetails error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Company info could not be saved",
    });
  }
};
