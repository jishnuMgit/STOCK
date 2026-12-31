import { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { hasButtonRight } from "../../utils/buttonRights.js";
import { validateSetDocumentNo } from "../../validators/SetDocumentNoValidator.js";

import pool from "../../DB/db.js";
import {
  getDocumentNoListService,
  saveDocumentNoListService,
  deleteDocumentNoRowService,
  type DocumentNoRowPayload,
} from "../../services/SettingServices/setdocumentnoService.js";
import { UserAudit } from "../../utils/UserAudit.js";
import { mapRows, yearListKeys, branchListKeys, moduleListKeys, documentListKeys, documentNoGridKeys, mapKeys } from "../../utils/responseKeys.js";

/* =========================================================
   GET YEAR LIST (lkpYear dropdown)
========================================================= */

export const getYearList = async (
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
      FROM dbo.fillyear($1)
      `,
      [PstrCoID]
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, yearListKeys),
    });
  } catch (error: unknown) {
    console.error("getYearList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load year list",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   GET BRANCH LIST (lkpBranch dropdown)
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
   GET MODULE LIST (lkpModule dropdown)
========================================================= */

export const getModuleList = async (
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
      FROM dbo.fillmodule($1)
      `,
      [PstrCoID]
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, moduleListKeys),
    });
  } catch (error: unknown) {
    console.error("getModuleList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load module list",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   GET DOCUMENT LIST (grid's Document dropdown, per module)
========================================================= */

export const getDocumentList = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const { PstrCoID, lkpModule } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!lkpModule) {
      return res.status(400).json({
        success: false,
        message: "Module is required",
      });
    }

    const result = await pool.query(
      `
      SELECT *
      FROM dbo.filldocument($1, $2)
      `,
      [PstrCoID, lkpModule]
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, documentListKeys),
    });
  } catch (error: unknown) {
    console.error("getDocumentList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load document list",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   GET DOCUMENT NO LIST (grid data, mode 'G')
========================================================= */

export const getDocumentNoList = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const { PstrCoID, lkpYear, lkpBranch, lkpModule } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!lkpYear || !lkpBranch || !lkpModule) {
      return res.status(400).json({
        success: false,
        message: "Year, Branch and Module are required",
      });
    }

    const data = await getDocumentNoListService(
      String(PstrCoID),
      String(lkpYear),
      String(lkpBranch),
      String(lkpModule)
    );

    return res.status(200).json({
      success: true,
      data: mapRows(data, documentNoGridKeys),
    });
  } catch (error: unknown) {
    console.error("getDocumentNoList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load document number list",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   SAVE DOCUMENT NO LIST (mode 'S' or 'M' per row)
========================================================= */

// dbo.tblmenu fmenuid of the Set Document No screen
const MENU_ID = "9102";
// User Audit screen name
const SCREEN_NAME = "Set Document No";

// the boxes of a grid row, as the audit note names them
const NUMBERING_LABELS: Record<string, string> = {
  txtDocPrefix: "Prefix",
  txtStartSeqNo: "Start Seq. No.",
  chkStrictSerial: "Strict Serial",
  lkpMode: "+ Mode",
  lkpResetNo: "Reset Mode",
  chkPrintAfterSave: "Print After Save",
};

// a tick box is Yes / No (stored as true / false or 1 / 0), an empty box is ""
const boxText = (key: string, value: unknown) =>
  key.startsWith("chk") ? (Number(value) === 1 || value === true ? "Yes" : "No") : String(value ?? "").trim();

/* User Audit of a save: one row for each document whose numbering was added or changed. The numbering is already
   saved - an audit problem is only logged. */
const auditSave = async (
  PstrCoID: string,
  lkpYear: string,
  lkpBranch: string,
  PstrUserID: string,
  savedNumbering: any[],
  rows: DocumentNoRowPayload[]
) => {
  try {
    const stored = new Map(
      savedNumbering.map((r) => [String(r.fdoctype).trim(), mapKeys(r, documentNoGridKeys) as Record<string, unknown>])
    );
    const names = await pool.query(`SELECT fdoctype, fdocname FROM dbo.tbldocument WHERE fcoid = $1`, [PstrCoID]);
    const docName = new Map(names.rows.map((r) => [String(r.fdoctype).trim(), String(r.fdocname ?? "").trim()]));
    const branch = await pool.query(`SELECT fbrname FROM dbo.tblbranch WHERE fcoid = $1 AND fbrid = $2`, [PstrCoID, lkpBranch]);
    const branchName = branch.rows[0]?.fbrname || lkpBranch;

    for (const row of rows) {
      const docType = String(row.lkpDocument).trim();
      const before = stored.get(docType);
      const after = row as unknown as Record<string, unknown>;

      const parts = Object.entries(NUMBERING_LABELS)
        .map(([key, label]) => {
          const to = boxText(key, after[key]);
          if (!before) return `${label} ${to || "(none)"}`;

          const from = boxText(key, before[key]);
          return from === to ? "" : `${label}: ${from || "(none)"} -> ${to || "(none)"}`;
        })
        .filter(Boolean);

      if (parts.length === 0) continue;

      await UserAudit(
        PstrCoID,
        lkpYear,
        lkpBranch,
        docType,
        null,
        SCREEN_NAME,
        before ? "M" : "S",
        PstrUserID,
        `${before ? "Modified" : "Added"} document numbering for '${docName.get(docType) || docType}' (Branch: ${branchName}): ${parts.join("; ")}`.slice(0, 2000)
      );
    }
  } catch (auditError: unknown) {
    console.error("UserAudit error (saveDocumentNo):", auditError);
  }
};

export const saveDocumentNo = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      lkpYear,
      lkpBranch,
      lkpModule,
      PstrUserID,
      dtpServerDate,
      rows,
    }: {
      PstrCoID: string;
      lkpYear: string;
      lkpBranch: string;
      lkpModule: string;
      PstrUserID: string;
      // the time the page got from /datetime/server-date (the service checks it)
      dtpServerDate?: string;
      rows: DocumentNoRowPayload[];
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

    // validators/SetDocumentNoValidator.ts: idle user, then Year, Branch and
    // Module, then something to save - the first rule that fails stops the save
    const check = await validateSetDocumentNo({
      PstrUserID,
      lkpYear,
      lkpBranch,
      lkpModule,
      rows,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    // Save (S) when this Year + Branch + Module has no numbering yet, Modify
    // (M) when it already has - each needs its own button right. The user
    // comes from the session (authenticate), not from the request body.
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const savedNumbering = await getDocumentNoListService(
      PstrCoID,
      lkpYear,
      lkpBranch,
      lkpModule
    );
    const wantedMode = savedNumbering.length > 0 ? "M" : "S";

    if (!(await hasButtonRight(req.user, MENU_ID, wantedMode))) {
      return res.status(403).json({
        success: false,
        message: `You do not have permission to ${wantedMode === "M" ? "Modify" : "Save"}.`,
        field: "lkpYear",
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

    await saveDocumentNoListService(
      PstrCoID,
      lkpYear,
      lkpBranch,
      lkpModule,
      PstrUserID,
      rows,
      dtpServerDate
    );

    await auditSave(PstrCoID, lkpYear, lkpBranch, req.user.userId, savedNumbering, rows);

    return res.status(200).json({
      success: true,
      // always "saved successfully" (never "modified"), the same on every screen
      message: "Set Document No. saved successfully",
      mode: wantedMode,
    });
  } catch (error: unknown) {
    console.error("saveDocumentNo error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Document numbering could not be saved",
    });
  }
};

/* =========================================================
   DELETE ONE DOCUMENT NO ROW (mode 'D1')
========================================================= */

export const deleteDocumentNoRow = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      lkpYear,
      lkpBranch,
      lkpModule,
      lkpDocument,
      documentName,
      branchName,
      PstrUserID,
    }: {
      PstrCoID: string;
      lkpYear: string;
      lkpBranch: string;
      lkpModule: string;
      lkpDocument: string;
      documentName?: string;
      branchName?: string;
      PstrUserID: string;
    } = req.body;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!lkpYear || !lkpBranch || !lkpModule || !lkpDocument) {
      return res.status(400).json({
        success: false,
        message: "Year, Branch, Module and Document Type are required",
      });
    }

    if (!PstrUserID) {
      return res.status(400).json({
        success: false,
        message: "User ID is required",
      });
    }

    // the Delete button right, checked for the logged-in user (session)
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (!(await hasButtonRight(req.user, MENU_ID, "D"))) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to Delete.",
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

    // was anything saved for this document? Deleting an empty row removes nothing, and is not audited
    const wasSaved = (await getDocumentNoListService(PstrCoID, lkpYear, lkpBranch, lkpModule)).some(
      (r) => String(r.fdoctype).trim() === String(lkpDocument).trim()
    );

    await deleteDocumentNoRowService(
      PstrCoID,
      lkpYear,
      lkpBranch,
      lkpModule,
      lkpDocument
    );

    // =====================================================
    // USER AUDIT (only after the delete has actually succeeded)
    // =====================================================

    try {
      if (wasSaved) await UserAudit(
        PstrCoID,
        lkpYear,
        lkpBranch,
        lkpDocument,
        null,
        "Set Document No",
        "D",
        PstrUserID,
        `Deleted document numbering for '${documentName || lkpDocument}' (Branch: ${branchName || lkpBranch})`
      );
    } catch (auditError: unknown) {
      // the row is already deleted - don't fail the request over
      // an audit-logging problem, just log it
      console.error("UserAudit error (deleteDocumentNoRow):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Document numbering row deleted successfully",
    });
  } catch (error: unknown) {
    console.error("deleteDocumentNoRow error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Document numbering row could not be deleted",
    });
  }
};

/* =========================================================
   GET DEFAULT BRANCH (lkpBranch pre-select, live lookup)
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
