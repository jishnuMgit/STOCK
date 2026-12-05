import { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/authMiddleware.js";
import { hasButtonRight } from "../../../utils/buttonRights.js";
import { validateItemPage } from "../../../validators/ItemPageValidator.js";

import pool from "../../../DB/db.js";
import {
  getItemPageService,
  saveItemPageService,
  deleteItemService,
  deleteItemBranchRowService,
  haveItemTransService,
  type ItemBranchRowPayload,
} from "../../../services/Purchase/Setup/itemPageService.js";
import { UserAudit } from "../../../utils/UserAudit.js";
import {
  mapKeys,
  mapRows,
  unitListKeys,
  itemGroupListKeys,
  supplierListKeys,
  branchListKeys,
  itemHeaderKeys,
  itemBranchRowKeys,
  itemListKeys,
} from "../../../utils/responseKeys.js";

/* =========================================================
   GET UNIT LIST (lkpUnit dropdown)
========================================================= */

export const getUnitList = async (
  req: Request,
  res: Response,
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
      FROM dbo.fillunit($1)
      `,
      [PstrCoID],
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, unitListKeys),
    });
  } catch (error: unknown) {
    console.error("getUnitList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load unit list",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   GET ITEM GROUP LIST (lkpItemGroupID dropdown)
========================================================= */

export const getItemGroupList = async (
  req: Request,
  res: Response,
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
      FROM dbo.fillitemgroup($1)
      `,
      [PstrCoID],
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, itemGroupListKeys),
    });
  } catch (error: unknown) {
    console.error("getItemGroupList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load item group list",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   GET SUPPLIER LIST (lkpSupplierID dropdown)
========================================================= */

export const getSupplierList = async (
  req: Request,
  res: Response,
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
      FROM dbo.fillsupplier($1)
      `,
      [PstrCoID],
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, supplierListKeys),
    });
  } catch (error: unknown) {
    console.error("getSupplierList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load supplier list",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   GET BRANCH LIST (lkpBranch dropdown, filtered by
   dbo.userbranches — same as SetDocumentNo)
========================================================= */

export const getBranchList = async (
  req: Request,
  res: Response,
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
      [PstrCoID, PstrUserID],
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
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   GET ITEM (header mode 'GHD', branch rows mode 'GTL')
   — used by the Find/Search button to prefill the form
========================================================= */

export const getItem = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { PstrCoID, txtItemID } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!txtItemID) {
      return res.status(400).json({
        success: false,
        message: "Item ID is required",
      });
    }

    const { header, rows } = await getItemPageService(
      String(PstrCoID),
      String(txtItemID),
    );

    if (!header) {
      return res.status(404).json({
        success: false,
        message: `Item '${txtItemID}' not found`,
      });
    }

    return res.status(200).json({
      success: true,
      header: header ? mapKeys(header, itemHeaderKeys) : null,
      rows: mapRows(rows, itemBranchRowKeys),
      // transactions already use this item: the page locks the Item ID box (and Delete is refused)
      haveTrans: await haveItemTransService(String(PstrCoID), String(txtItemID)),
    });
  } catch (error: unknown) {
    console.error("getItem error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load item",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   SAVE ITEM (header mode 'SHD'/'MHD', per-row 'STL'/'MTL')
========================================================= */

// dbo.tblmenu fmenuid of the Item page
const MENU_ID = "010201";

export const saveItem = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrUserID,
      dtpServerDate,
      txtItemID,
      txtItemName,
      txtItemDescription,
      lkpUnit,
      txtPacking,
      txtCBM,
      lkpItemGroupID,
      lkpSupplierID,
      txtSupplierItemID,
      txtReorderLevel,
      txtReorderQty,
      rows,
    }: {
      PstrCoID: string;
      PstrUserID: string;
      // the time the page got from /datetime/server-date (the service checks it)
      dtpServerDate?: string;
      txtItemID: string;
      txtItemName: string;
      txtItemDescription: string | null;
      lkpUnit: string;
      txtPacking: string | number;
      txtCBM: string | number;
      lkpItemGroupID: string;
      lkpSupplierID: string;
      txtSupplierItemID: string;
      txtReorderLevel: string | number;
      txtReorderQty: string | number;
      rows: ItemBranchRowPayload[];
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

    // validators/ItemPageValidator.ts: idle user, then the mandatory boxes
    // (the ones with the red *) and at least one Branch row - the first rule
    // that fails stops the save
    const check = await validateItemPage({
      PstrUserID,
      txtItemID,
      txtItemName,
      lkpUnit,
      lkpItemGroupID,
      lkpSupplierID,
      txtSupplierItemID,
      rows,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    const branchRows = (rows || []).filter((row) => row.lkpBranch);

    // Save (S) for a new Item ID, Modify (M) for one that already exists -
    // each needs its own button right. The user comes from the session
    // (authenticate), not from the request body.
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const existingItem = await pool.query(
      `SELECT 1 FROM dbo.tblitemhd WHERE fcoid = $1 AND fitemid = $2`,
      [PstrCoID, txtItemID],
    );
    const wantedMode = existingItem.rows.length > 0 ? "M" : "S";

    if (!(await hasButtonRight(req.user, MENU_ID, wantedMode))) {
      return res.status(403).json({
        success: false,
        message: `You do not have permission to ${wantedMode === "M" ? "Modify" : "Save"}.`,
        field: "txtItemID",
      });
    }

    // An item that transactions already use CAN be modified (its name, unit, group ... and its branches). Only the
    // Item ID is locked then - the page does not let it be typed over (see haveTrans in getItem) - and the item
    // cannot be deleted (see deleteItem, which still checks HaveTrans).

    await saveItemPageService(
      PstrCoID,
      txtItemID,
      txtItemName,
      txtItemDescription || null,
      lkpUnit,
      Number(txtPacking) || 0,
      Number(txtCBM) || 0,
      lkpItemGroupID,
      lkpSupplierID || null,
      txtSupplierItemID,
      Number(txtReorderLevel) || 0,
      Number(txtReorderQty) || 0,
      PstrUserID,
      branchRows,
      dtpServerDate,
    );

    return res.status(200).json({
      success: true,
      message:
        wantedMode === "M"
          ? "Item modified successfully"
          : "Item saved successfully",
      mode: wantedMode,
    });
  } catch (error: unknown) {
    console.error("saveItem error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error ? error.message : "Item could not be saved",
    });
  }
};

/* =========================================================
   DELETE ITEM (mode 'D' — whole item)
========================================================= */

export const deleteItem = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      PstrUserID,
      txtItemID,
      txtItemName,
    }: {
      PstrCoID: string;
      PstrYear: string;
      PstrUserID: string;
      txtItemID: string;
      txtItemName: string;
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

    if (!txtItemID) {
      return res.status(400).json({
        success: false,
        message: "Item ID is required",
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

    // an item that transactions already use cannot be deleted (the old
    // HaveTrans check on the Item ID)
    if (await haveItemTransService(PstrCoID, txtItemID)) {
      return res.status(409).json({
        success: false,
        message: `You can't delete. Transactions already entered with this Item '${txtItemID}'`,
      });
    }

    await deleteItemService(PstrCoID, txtItemID);

    // =====================================================
    // USER AUDIT (only after the delete has actually succeeded)
    // Whole-item delete isn't branch-specific, so fbrid is null.
    // =====================================================

    try {
      await UserAudit(
        PstrCoID,
        PstrYear,
        null,
        null,
        txtItemID,
        "Item Page",
        "D",
        PstrUserID,
        `Deleted item '${txtItemID}' (${txtItemName || txtItemID})`,
      );
    } catch (auditError: unknown) {
      // the item is already deleted - don't fail the request over
      // an audit-logging problem, just log it
      console.error("UserAudit error (deleteItem):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Item deleted successfully",
    });
  } catch (error: unknown) {
    console.error("deleteItem error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error ? error.message : "Item could not be deleted",
    });
  }
};

/* =========================================================
   DELETE ONE BRANCH ROW (mode 'D1', guarded by
   dbo.userbranches — same pattern as SetDocumentNo)
========================================================= */

export const deleteItemBranchRow = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      PstrUserID,
      txtItemID,
      txtItemName,
      lkpBranch,
      branchName,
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

    if (!txtItemID || !lkpBranch) {
      return res.status(400).json({
        success: false,
        message: "Item ID and Branch are required",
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
      [PstrCoID, PstrUserID, lkpBranch],
    );

    if (!branchAccessResult.rows[0]?.hasAccess) {
      return res.status(403).json({
        success: false,
        message: `User '${PstrUserID}' does not have access to Branch '${lkpBranch}'`,
      });
    }

    await deleteItemBranchRowService(PstrCoID, txtItemID, lkpBranch);

    // =====================================================
    // USER AUDIT (only after the delete has actually succeeded)
    // =====================================================

    try {
      await UserAudit(
        PstrCoID,
        PstrYear,
        lkpBranch,
        null,
        txtItemID,
        "Item Page",
        "D",
        PstrUserID,
        `Deleted item '${txtItemID}' (${txtItemName || txtItemID}) from branch '${branchName || lkpBranch}'`,
      );
    } catch (auditError: unknown) {
      // the branch row is already deleted - don't fail the request over
      // an audit-logging problem, just log it
      console.error("UserAudit error (deleteItemBranchRow):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Branch row deleted successfully",
    });
  } catch (error: unknown) {
    console.error("deleteItemBranchRow error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Branch row could not be deleted",
    });
  }
};

/* =========================================================
   GET ITEMS (dbo.sp_getitem - refcursor)
   PstrBrID is optional: when empty, items of all branches
   of the company are returned.
========================================================= */

export const getItems = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  const client = await pool.connect();

  try {
    const { PstrCoID, PstrBrID } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    const cursorName = "item_cursor";

    // a refcursor only lives inside a transaction, on one connection
    await client.query("BEGIN");

    await client.query(`CALL dbo.sp_getitem($1, $2, $3)`, [
      String(PstrCoID),
      PstrBrID ? String(PstrBrID) : null,
      cursorName,
    ]);

    const result = await client.query(`FETCH ALL IN "${cursorName}"`);

    await client.query("COMMIT");

    // sp_getitem does not return funit, so read it from the item header
    // and attach it to each row (remove this once the procedure returns it)
    const unitResult = await pool.query(
      `SELECT fitemid, funit FROM dbo.tblitemhd WHERE fcoid = $1`,
      [String(PstrCoID)],
    );

    const unitByItem = new Map<string, string | null>(
      unitResult.rows.map((r) => [
        r.fitemid as string,
        r.funit == null ? null : String(r.funit).trim(),
      ]),
    );

    const rowsWithUnit = result.rows.map((row) => ({
      ...row,
      funit: row.funit ?? unitByItem.get(row.fitemid) ?? null,
    }));

    return res.status(200).json({
      success: true,
      data: mapRows(rowsWithUnit, itemListKeys),
    });
  } catch (error: unknown) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError: unknown) {
      console.error("getItems rollback error:", rollbackError);
    }

    console.error("getItems error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load items",
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    client.release();
  }
};

/* =========================================================
   ITEM SEARCH LIST (the Search popup of the Item page): every
   item of the company, ID, name and Item Group. Inactive items are included,
   so they can be opened and changed (sp_getitem leaves them out).
========================================================= */

export const getItemSearchList = async (
  req: Request,
  res: Response,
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
      `SELECT fitemid AS "lkpItemID", fitemname AS "txtItemName", fitemgroupid AS "lkpItemGroupID"
         FROM dbo.tblitemhd
        WHERE fcoid = $1
        ORDER BY fitemid`,
      [String(PstrCoID)],
    );

    return res.status(200).json({
      success: true,
      data: result.rows,
    });
  } catch (error: unknown) {
    console.error("getItemSearchList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load items",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
