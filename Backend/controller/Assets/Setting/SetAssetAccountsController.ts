import { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/authMiddleware.js";
import { hasButtonRight } from "../../../utils/buttonRights.js";
import { validateSetChartOfAccount } from "../../../validators/SetChartOfAccountValidator.js";

import pool from "../../../DB/db.js";
import {
  getAssetAccountsService,
  saveAssetAccountsService,
  deleteAssetAccountRowService,
  getAssetParameterService,
  type AssetAccountRow,
  type AssetAccountRowPayload,
} from "../../../services/Assets/Setting/setAssetAccountsService.js";
import { UserAudit } from "../../../utils/UserAudit.js";
import {
  mapRows,
  finAccountListKeys,
} from "../../../utils/responseKeys.js";

/* =========================================================
   GET PARAMETER LIST (lkpParameterType dropdown - the asset
   parameters of the logged-in company, in position order)
========================================================= */

export const getParameterList = async (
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

    return res.status(200).json({
      success: true,
      data: await getAssetParameterService(String(PstrCoID)),
    });
  } catch (error: unknown) {
    console.error("getParameterList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load parameter list",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   GET ACCOUNT LIST (lkpAccountID / lkpAccountName dropdowns -
   posting-level and group accounts of the logged-in company,
   lkpGPH tells whether each one is a G, H or P account)
========================================================= */

export const getAccountList = async (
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
      FROM dbo.fillfinaccount($1)
      `,
      [PstrCoID]
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, finAccountListKeys),
    });
  } catch (error: unknown) {
    console.error("getAccountList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load account list",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   GET ASSET ACCOUNTS (the saved parameter -> account rows
   that fill the grid when the page opens)
========================================================= */

export const getAssetAccounts = async (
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

    // the service already returns the form field names
    const rows = await getAssetAccountsService(String(PstrCoID));

    return res.status(200).json({
      success: true,
      data: rows,
    });
  } catch (error: unknown) {
    console.error("getAssetAccounts error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load asset account setting",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   NAMES FOR THE AUDIT NOTE
   Turns a parameter type (A/S) into its name and an account
   id (1101001) into "1101001 PETTY CASH".
========================================================= */

const loadNameLookups = async (PstrCoID: string, rows: AssetAccountRow[]) => {
  const accountIds = [
    ...new Set(
      rows
        .map((row) => row.lkpAccountID)
        .filter((id): id is string => !!id)
    ),
  ];

  const accountNameById = new Map<string, string>();

  if (accountIds.length > 0) {
    const accountResult = await pool.query(
      `SELECT faccountid, faccountname FROM dbo.tblaccount WHERE fcoid = $1 AND faccountid = ANY($2)`,
      [PstrCoID, accountIds]
    );

    for (const row of accountResult.rows) {
      accountNameById.set(row.faccountid, String(row.faccountname).trim());
    }
  }

  const parameterNameByType = new Map<string, string>(
    (await getAssetParameterService(PstrCoID)).map((row) => [
      row.lkpParameterType,
      String(row.lkpParameterName).trim(),
    ])
  );

  return {
    parameter: (type: string) => parameterNameByType.get(type) ?? type,
    account: (id: string | null) =>
      id ? `${id} ${accountNameById.get(id) ?? ""}`.trim() : "(none)",
  };
};

/* =========================================================
   SAVE ASSET ACCOUNTS (the whole grid: new rows -> S1,
   changed rows -> M1)
========================================================= */

// dbo.tblmenu fmenuid of the Set Asset Accounts screen
const MENU_ID = "1203";

export const saveAssetAccounts = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      PstrUserID,
      dtpServerDate,
      rows,
    }: {
      PstrCoID: string;
      PstrYear: string;
      PstrUserID: string;
      // the time the page got from /datetime/server-date (the service checks it)
      dtpServerDate?: string;
      rows: AssetAccountRowPayload[];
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

    if (!Array.isArray(rows)) {
      return res.status(400).json({
        success: false,
        message: "There is no information for saving.",
      });
    }

    // validators/SetChartOfAccountValidator.ts (same rules as that screen): idle user, then every row
    // has a Parameter and an Account and no pair is repeated - the first
    // rule that fails stops the save
    const check = await validateSetChartOfAccount({ PstrUserID, rows });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    // Save (S) when the company has no asset account rows yet, Modify (M)
    // when it already has - each needs its own button right. The user comes
    // from the session (authenticate), not from the request body.
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const wantedMode =
      (await getAssetAccountsService(PstrCoID)).length > 0 ? "M" : "S";

    if (!(await hasButtonRight(req.user, MENU_ID, wantedMode))) {
      return res.status(403).json({
        success: false,
        message: `You do not have permission to ${wantedMode === "M" ? "Modify" : "Save"}.`,
        field: "lkpParameterType-0",
      });
    }

    const result = await saveAssetAccountsService(
      PstrCoID,
      rows,
      PstrUserID,
      dtpServerDate
    );

    if (!result.changed) {
      return res.status(200).json({
        success: true,
        message: "No changes to save",
      });
    }

    // =====================================================
    // USER AUDIT (only after the save has actually succeeded)
    // the note lists every added / changed row
    // =====================================================

    try {
      const { inserted, updated } = result;

      const { parameter, account } = await loadNameLookups(PstrCoID, [
        ...inserted,
        ...updated.flatMap(({ before, after }) => [before, after]),
      ]);

      const parts: string[] = [];

      for (const row of inserted) {
        parts.push(
          `Added ${parameter(row.lkpParameterType)} -> ${account(row.lkpAccountID)}`
        );
      }

      for (const { before, after } of updated) {
        const changes: string[] = [];

        if (before.lkpParameterType !== after.lkpParameterType) {
          changes.push(
            `Parameter ${parameter(before.lkpParameterType)} -> ${parameter(after.lkpParameterType)}`
          );
        }

        if ((before.lkpAccountID ?? null) !== (after.lkpAccountID ?? null)) {
          changes.push(
            `Account ${account(before.lkpAccountID)} -> ${account(after.lkpAccountID)}`
          );
        }

        parts.push(`Changed ${parameter(before.lkpParameterType)} (${changes.join("; ")})`);
      }

      await UserAudit(
        PstrCoID,
        PstrYear,
        null,
        null,
        null,
        "Set Asset Accounts",
        updated.length === 0 ? "S" : "M",
        PstrUserID,
        `Asset account setting: ${parts.join("; ")}`.slice(0, 2000) // fnote holds 2000
      );
    } catch (auditError: unknown) {
      // the settings are already saved - don't fail the request
      // over an audit-logging problem, just log it
      console.error("UserAudit error (saveAssetAccounts):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Set Asset Accounts saved successfully",
      mode: wantedMode,
    });
  } catch (error: unknown) {
    console.error("saveAssetAccounts error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Asset account setting could not be saved",
    });
  }
};

/* =========================================================
   DELETE ONE ROW (mode 'D1') - the X button on a grid row
========================================================= */

export const deleteAssetAccountRow = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      PstrUserID,
      txtOriginalSlNo,
      lkpOriginalParameterType,
    }: {
      PstrCoID: string;
      PstrYear: string;
      PstrUserID: string;
      txtOriginalSlNo: number;
      lkpOriginalParameterType: string;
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

    if (txtOriginalSlNo == null || !lkpOriginalParameterType) {
      return res.status(400).json({
        success: false,
        message: "The row to delete is required",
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

    const deleted = await deleteAssetAccountRowService(
      PstrCoID,
      Number(txtOriginalSlNo),
      lkpOriginalParameterType,
      PstrUserID
    );

    // =====================================================
    // USER AUDIT (only after the delete has actually succeeded)
    // =====================================================

    try {
      const { parameter, account } = await loadNameLookups(PstrCoID, [deleted]);

      await UserAudit(
        PstrCoID,
        PstrYear,
        null,
        null,
        null,
        "Set Asset Accounts",
        "D",
        PstrUserID,
        `Asset account setting: Removed ${parameter(deleted.lkpParameterType)} -> ${account(deleted.lkpAccountID)}`
      );
    } catch (auditError: unknown) {
      // the row is already deleted - don't fail the request
      // over an audit-logging problem, just log it
      console.error("UserAudit error (deleteAssetAccountRow):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Asset account setting deleted successfully",
    });
  } catch (error: unknown) {
    console.error("deleteAssetAccountRow error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Asset account setting could not be deleted",
    });
  }
};
