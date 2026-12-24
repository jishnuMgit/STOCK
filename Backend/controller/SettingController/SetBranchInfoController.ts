import { Request, Response } from "express";

import pool from "../../DB/db.js";
import {
  getBranchInfoService,
  saveBranchInfoService,
  type BranchInfoPayload,
} from "../../services/SettingServices/setBranchInfoService.js";
import { mapKeys, mapRows, branchListKeys, branchInfoKeys } from "../../utils/responseKeys.js";
import { validateSetBranchInfo } from "../../validators/SetBranchInfoValidator.js";
import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { UserAudit } from "../../utils/UserAudit.js";

// User Audit screen name: the menu caption
const SCREEN_NAME = "Set Branch Info";

// txtBrName_AR -> "Branch Name (Arabic)"
const fieldLabel = (key: string) =>
  key === "chkHo"
    ? "Head Office"
    : key
        .replace(/^(txt|chk)/, "")
        .replace(/_AR$/, " (Arabic)")
        .replace(/^Br(?=[A-Z])/, "Branch ")
        .replace(/^CR/, "CR ")
        .replace(/([a-z])([A-Z0-9])/g, "$1 $2");

const fieldText = (value: unknown) =>
  typeof value === "boolean" ? (value ? "Yes" : "No") : String(value ?? "").trim();

/* =========================================================
   GET BRANCH LIST (lkpBranch dropdown, filtered by
   dbo.userbranches — same as SetDocumentNo / ItemPage)
========================================================= */

export const getBranchList = async (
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

    const result = await pool.query(
      `
      SELECT fbrid, fbrname
      FROM dbo.tblbranch
      WHERE fcoid = $1
        AND dbo.userbranches($1, $2, fbrid)
      ORDER BY fpositionno, fbrid
      `,
      [PstrCoID, PstrUserID]
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, branchListKeys),
    });
  } catch (error: unknown) {
    console.error("getBranchList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load branch list",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   GET DEFAULT BRANCH (lkpBranch pre-select, live lookup —
   same as SetDocumentNo)
========================================================= */

export const getDefaultBranch = async (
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

    const result = await pool.query(
      `SELECT dbo.getuserdefbranch($1, $2) AS "defBranch"`,
      [PstrCoID, PstrUserID]
    );

    return res.status(200).json({
      success: true,
      data: result.rows[0]?.defBranch || "",
    });
  } catch (error: unknown) {
    console.error("getDefaultBranch error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load default branch",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   GET BRANCH INFO (mode 'G', prefill on branch select)
========================================================= */

export const getBranchInfo = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const { PstrCoID, lkpBranch } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!lkpBranch) {
      return res.status(400).json({
        success: false,
        message: "Branch is required",
      });
    }

    const data = await getBranchInfoService(
      String(PstrCoID),
      String(lkpBranch)
    );

    if (!data) {
      return res.status(404).json({
        success: false,
        message: `Branch '${lkpBranch}' not found`,
      });
    }

    return res.status(200).json({
      success: true,
      data: mapKeys(data, branchInfoKeys),
    });
  } catch (error: unknown) {
    console.error("getBranchInfo error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load branch info",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   SAVE BRANCH INFO (mode 'M')
========================================================= */

export const saveBranchInfo = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      PstrUserID,
      lkpBranch,
      dtpServerDate,
      ...payload
    }: {
      PstrCoID: string;
      PstrYear?: string | null;
      PstrUserID: string;
      lkpBranch: string;
      // the time the page got from /datetime/server-date (the service checks it)
      dtpServerDate?: string;
    } & BranchInfoPayload = req.body;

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

    // validators/SetBranchInfoValidator.ts: idle user, branch, and every
    // mandatory English / Arabic box - the first rule that fails stops the save
    const check = await validateSetBranchInfo({
      lkpBranch,
      PstrUserID,
      ...payload,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    const branchAccessResult = await pool.query(
      `SELECT dbo.userbranches($1, $2, $3) AS "hasAccess"`,
      [PstrCoID, PstrUserID, lkpBranch]
    );

    if (!branchAccessResult.rows[0]?.hasAccess) {
      return res.status(403).json({
        success: false,
        message: `User '${PstrUserID}' does not have access to Branch '${lkpBranch}'`,
      });
    }

    // what is saved now, for the audit note
    const stored = await getBranchInfoService(PstrCoID, lkpBranch).catch(() => null);

    await saveBranchInfoService(
      PstrCoID,
      lkpBranch,
      payload,
      PstrUserID,
      dtpServerDate
    );

    // USER AUDIT (only after the save has actually succeeded): one row with the boxes that changed. There is no
    // document, so no type or number; the user is the logged-in one.
    try {
      const before: Record<string, unknown> = stored ? mapKeys(stored, branchInfoKeys) : {};
      const changes = Object.entries(payload)
        .filter(([key, value]) => fieldText(before[key]) !== fieldText(value))
        .map(([key, value]) => `${fieldLabel(key)}: ${fieldText(before[key]) || "(none)"} -> ${fieldText(value) || "(none)"}`);

      if (changes.length > 0) {
        await UserAudit(
          PstrCoID,
          /^\d{4}$/.test(String(PstrYear)) ? String(PstrYear) : null,
          lkpBranch,
          null,
          null,
          SCREEN_NAME,
          "M",
          req.user!.userId,
          `Branch Info of branch '${lkpBranch}': ${changes.join("; ")}`.slice(0, 2000)
        );
      }
    } catch (auditError: unknown) {
      // the branch is already saved - don't fail the request over an audit-logging problem, just log it
      console.error("UserAudit error (saveBranchInfo):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Set Branch Info saved successfully",
    });
  } catch (error: unknown) {
    console.error("saveBranchInfo error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Branch info could not be saved",
    });
  }
};
