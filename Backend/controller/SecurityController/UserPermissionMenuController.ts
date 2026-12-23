import type { Request, Response } from "express";
import pool from "../../DB/db.js";
import { UserAudit } from "../../utils/UserAudit.js";
import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { validateSecurityWrite } from "../../validators/SecurityPageValidator.js";
import { resolveServerDate } from "../../services/common/DateTimeService.js";

/* ---------------------------------------------------------
   TYPES
--------------------------------------------------------- */

interface PermissionRow {
  fmenuid: string;
  fmenuname: string | null;
  fmenucaption: string;
  fmenubuttons: string | null;
  fuserid: string;
  fuserbuttons: string;
  fparentid: string;
  fright: string | number;
}

interface PermissionNode {
  lkpMenuID: string;
  txtMenuName: string | null;
  txtMenuCaption: string;
  txtMenuButtons: string | null;
  lkpUserID: string;
  txtUserButtons: string;
  lkpParentMenuID: string;
  txtRight: number;
  children: PermissionNode[];
}

interface PermissionInput {
  lkpMenuID: string;
  txtUserButtons?: string | null;
}

interface SaveBody {
  PstrCoID?: string;
  PstrYear?: string;
  PstrUserID?: string;
  permissions?: PermissionInput[];
  // the time the page got from /datetime/server-date
  dtpServerDate?: string;
}

interface CopyBody {
  PstrCoID?: string;
  PstrYear?: string;
  PstrUserID?: string;
  lkpCopyToUserID?: string;
  // true: the user picked in the popup already has rights and they are to be replaced
  chkReplace?: boolean;
  dtpServerDate?: string;
}

interface DeleteBody {
  PstrCoID?: string;
  PstrYear?: string;
  PstrUserID?: string;
}

interface UserParams {
  lkpUserID: string;
}

/* ---------------------------------------------------------
   BUILD PERMISSION TREE
--------------------------------------------------------- */

function buildTree(rows: PermissionRow[]): PermissionNode[] {
  const nodes = new Map<string, PermissionNode>();

  rows.forEach((r) => {
    nodes.set(r.fmenuid, {
      lkpMenuID: r.fmenuid,
      txtMenuName: r.fmenuname,
      txtMenuCaption: r.fmenucaption,
      txtMenuButtons: r.fmenubuttons,
      lkpUserID: r.fuserid,
      txtUserButtons: r.fuserbuttons,
      lkpParentMenuID: r.fparentid,
      txtRight: Number(r.fright),
      children: [],
    });
  });

  const roots: PermissionNode[] = [];

  nodes.forEach((node) => {
    const parent = node.lkpParentMenuID
      ? nodes.get(node.lkpParentMenuID)
      : undefined;

    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  });

  const sortRec = (list: PermissionNode[]): void => {
    list.sort((a, b) => a.lkpMenuID.localeCompare(b.lkpMenuID));
    list.forEach((node) => sortRec(node.children));
  };

  sortRec(roots);

  return roots;
}

/* ---------------------------------------------------------
   GET USER ID LIST (lkpUserID dropdown)
   GET /api/user-permission/users/list?PstrCoID=...
--------------------------------------------------------- */

export const getUserIdList = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { PstrCoID } = req.query;

    if (!PstrCoID) {
      res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
      return;
    }

    // dbo.filluserid: the User ID, with the name of the User Type and of the Status (the lookup of the
    // User Permission Menu and Branch screens). Admin users (User Type AU) are left out: they have every menu and every
    // branch already (MenuController, utils/buttonRights.ts, dbo.userbranches), so there is nothing to set for them
    const result = await pool.query(
      `SELECT * FROM dbo.filluserid($1) WHERE dbo.getusertype($1, fuserid) IS DISTINCT FROM 'AU'`,
      [PstrCoID]
    );

    res.json({
      success: true,
      data: result.rows.map((row) => ({
        lkpUserID: row.fuserid,
        txtUserTypeName: row.fusertypename,
        txtUserStatusName: row.fuserstatusname,
      })),
    });
  } catch (err) {
    console.error("GET user-permission users/list failed:", err);

    res.status(500).json({
      success: false,
      message: "Failed to load user ID list",
    });
  }
};

/* ---------------------------------------------------------
   GET USER PERMISSIONS (lkpUserID's own permission tree)
   GET /api/user-permission/:lkpUserID
--------------------------------------------------------- */

export const getUserPermissions = async (
  req: Request<UserParams>,
  res: Response
): Promise<void> => {
  const { PstrCoID } = req.query;

  if (!PstrCoID) {
    res.status(400).json({
      success: false,
      message: "Company ID is required",
    });
    return;
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Call the stored procedure in GET mode.
    await client.query(
      `CALL dbo.sp_pageuserpermissionmenu(
        $1, $2, $3, $4, $5, $6, $7::timestamp, $8
      )`,
      [
        "G",
        PstrCoID,
        req.params.lkpUserID,
        null,
        null,
        null,
        null,
        "permission_cursor",
      ]
    );

    // Fetch the result set from the cursor.
    const { rows } = await client.query<PermissionRow>(
      'FETCH ALL FROM "permission_cursor"'
    );

    await client.query('CLOSE "permission_cursor"');
    await client.query("COMMIT");

    res.json({
      success: true,
      data: buildTree(rows),
    });
  } catch (err) {
    await client.query("ROLLBACK");

    console.error("GET user-permission failed:", err);

    res.status(500).json({
      success: false,
      message: "Failed to load permissions",
    });
  } finally {
    client.release();
  }
};

/* ---------------------------------------------------------
   GET MENU STRUCTURE (no specific user)
   GET /api/user-permission/structure?PstrCoID=...

   Lets the page show the full menu tree the instant it opens,
   before any user is picked - every box unchecked, since the
   procedure's mode 'G' left-joins the rights and an empty user
   id matches none.
--------------------------------------------------------- */

export const getMenuStructure = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { PstrCoID } = req.query;

  if (!PstrCoID) {
    res.status(400).json({
      success: false,
      message: "Company ID is required",
    });
    return;
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `CALL dbo.sp_pageuserpermissionmenu(
        $1, $2, $3, $4, $5, $6, $7::timestamp, $8
      )`,
      ["G", PstrCoID, "", null, null, null, null, "permission_cursor"]
    );

    const { rows } = await client.query<PermissionRow>(
      'FETCH ALL FROM "permission_cursor"'
    );

    await client.query('CLOSE "permission_cursor"');
    await client.query("COMMIT");

    res.json({
      success: true,
      data: buildTree(rows),
    });
  } catch (err) {
    await client.query("ROLLBACK");

    console.error("GET user-permission structure failed:", err);

    res.status(500).json({
      success: false,
      message: "Failed to load menu structure",
    });
  } finally {
    client.release();
  }
};

/* ---------------------------------------------------------
   SAVE USER PERMISSIONS (mode 'S', delete-then-reinsert)
   PUT /api/user-permission/:lkpUserID
--------------------------------------------------------- */

// dbo.tblmenu fmenuid of the User Permission - Menu screen
const MENU_ID = "9302";

export const saveUserPermissions = async (
  req: Request<UserParams, unknown, SaveBody>,
  res: Response
): Promise<void> => {
  const { lkpUserID } = req.params;
  const { PstrCoID, PstrYear, PstrUserID, permissions } = req.body;

  if (!PstrCoID) {
    res.status(400).json({
      success: false,
      message: "Company ID is required",
    });
    return;
  }

  if (!PstrYear) {
    res.status(400).json({
      success: false,
      message: "Year is required",
    });
    return;
  }

  if (!PstrUserID) {
    res.status(400).json({
      success: false,
      message: "User ID is required",
    });
    return;
  }

  // validators/SecurityPageValidator.ts: idle user, then logged in with the
  // Save right - the first rule that fails stops the save
  const check = await validateSecurityWrite({
    PstrUserID,
    user: (req as unknown as AuthenticatedRequest).user,
    menuId: MENU_ID,
    code: "S",
    field: "lkpUserID",
  });

  if (!check.valid) {
    res.status(check.status).json({
      success: false,
      message: check.message,
      field: check.field,
    });
    return;
  }

  if (!Array.isArray(permissions)) {
    res.status(400).json({
      success: false,
      message: "permissions must be an array",
    });
    return;
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // What this user already had, before we touch anything -
    // used below to build a proper "inserted / deleted" audit
    // note instead of just a final count.
    const before = await client.query(
      `SELECT fmenuid, fuserbuttons FROM dbo.tbluserpermission WHERE fcoid = $1 AND fuserid = $2`,
      [PstrCoID, lkpUserID]
    );

    // Only menus with a real action-button string count as a
    // meaningful grant for the audit note. Checking a parent
    // menu (e.g. Purchase) cascades "checked" onto every
    // container above/below it too, but those containers have
    // no fmenubuttons of their own, so they're saved with
    // fuserbuttons = '0' - present in the table (they still
    // gate menu visibility), but not a real permission grant
    // worth naming individually in the note.
    const oldMenuIds = new Set<string>(
      before.rows
        .filter((r) => r.fuserbuttons && r.fuserbuttons !== "0")
        .map((r) => r.fmenuid)
    );

    // Remove only the menus the user no longer has (for this company). The others stay, so that they keep who
    // created them (fcuserid) - the procedure updates them below.
    const keptMenuIds = new Set<string>(permissions.map((p) => p.lkpMenuID ?? ""));

    for (const row of before.rows) {
      if (keptMenuIds.has(row.fmenuid)) continue;

      await client.query(
        `CALL dbo.sp_pageuserpermissionmenu(
          $1, $2, $3, $4, $5, $6, $7::timestamp, $8
        )`,
        ["R", PstrCoID, lkpUserID, row.fmenuid, null, null, null, "unused_cursor"]
      );
    }

    // the time written on the rows: the database server's, as the page got it (checked here)
    const serverDate = await resolveServerDate(client, req.body.dtpServerDate);

    // Insert each permission.
    // Same "meaningful grant" rule as oldMenuIds above - only
    // menus saved with a real, non-'0' button string.
    const newMenuIds = new Set<string>();

    for (const permission of permissions) {
      if (!permission.lkpMenuID) continue;

      const buttons = permission.txtUserButtons ?? "0";

      if (buttons !== "0") {
        newMenuIds.add(permission.lkpMenuID);
      }

      await client.query(
        `CALL dbo.sp_pageuserpermissionmenu(
          $1, $2, $3, $4, $5, $6, $7::timestamp, $8
        )`,
        [
          "S",
          PstrCoID,
          lkpUserID,
          permission.lkpMenuID,
          permission.txtUserButtons ?? "0",
          (req as unknown as AuthenticatedRequest).user!.userId,
          serverDate,
          "unused_cursor",
        ]
      );
    }

    await client.query("COMMIT");

    // =====================================================
    // USER AUDIT (only after the save has actually succeeded)
    // note describes exactly what changed: which menus were
    // newly granted vs which were removed, not just a count
    // =====================================================

    try {
      const insertedIds = [...newMenuIds].filter((id) => !oldMenuIds.has(id));
      const deletedIds = [...oldMenuIds].filter((id) => !newMenuIds.has(id));

      let captionById = new Map<string, string>();

      const changedIds = [...insertedIds, ...deletedIds];

      if (changedIds.length > 0) {
        const captionResult = await pool.query(
          `SELECT fmenuid, fmenucaption FROM dbo.tblmenu WHERE fmenuid = ANY($1)`,
          [changedIds]
        );

        captionById = new Map(
          captionResult.rows.map((r) => [r.fmenuid, r.fmenucaption])
        );
      }

      const describe = (ids: string[]) =>
        ids.map((id) => captionById.get(id) || id).join(", ");

      const noteParts: string[] = [];

      if (insertedIds.length > 0) {
        noteParts.push(`Inserted menu(s): ${describe(insertedIds)}`);
      }

      if (deletedIds.length > 0) {
        noteParts.push(`Deleted menu(s): ${describe(deletedIds)}`);
      }

      const note =
        noteParts.length > 0
          ? `${noteParts.join(" | ")} for user '${lkpUserID}'`
          : `Updated permission buttons for user '${lkpUserID}' (no menus added or removed)`;

      await UserAudit(
        PstrCoID,
        PstrYear,
        null,
        null,
        lkpUserID,
        "User Permission - Menu",
        "S",
        PstrUserID,
        note
      );
    } catch (auditError: unknown) {
      // the permissions are already saved - don't fail the request
      // over an audit-logging problem, just log it
      console.error("UserAudit error (saveUserPermissions):", auditError);
    }

    res.json({
      success: true,
      message: "Permission saved successfully",
    });
  } catch (err) {
    await client.query("ROLLBACK");

    console.error("PUT user-permission failed:", err);

    res.status(500).json({
      success: false,
      message: "Failed to save permissions",
    });
  } finally {
    client.release();
  }
};

/* ---------------------------------------------------------
   DELETE USER PERMISSIONS (mode 'D')
   DELETE /api/user-permission/:lkpUserID
--------------------------------------------------------- */

export const deleteUserPermissions = async (
  req: Request<UserParams, unknown, DeleteBody>,
  res: Response
): Promise<void> => {
  const { lkpUserID } = req.params;
  const { PstrCoID, PstrYear, PstrUserID } = req.body;

  if (!PstrCoID) {
    res.status(400).json({
      success: false,
      message: "Company ID is required",
    });
    return;
  }

  if (!PstrYear) {
    res.status(400).json({
      success: false,
      message: "Year is required",
    });
    return;
  }

  if (!PstrUserID) {
    res.status(400).json({
      success: false,
      message: "User ID is required",
    });
    return;
  }

  // idle user, then logged in with the Delete right
  const check = await validateSecurityWrite({
    PstrUserID,
    user: (req as unknown as AuthenticatedRequest).user,
    menuId: MENU_ID,
    code: "D",
    field: "lkpUserID",
  });

  if (!check.valid) {
    res.status(check.status).json({
      success: false,
      message: check.message,
      field: check.field,
    });
    return;
  }

  try {
    await pool.query(
      `CALL dbo.sp_pageuserpermissionmenu(
        $1, $2, $3, $4, $5, $6, $7::timestamp, $8
      )`,
      [
        "D",
        PstrCoID,
        lkpUserID,
        null,
        null,
        null,
        null,
        "unused_cursor",
      ]
    );

    // =====================================================
    // USER AUDIT (only after the delete has actually succeeded)
    // =====================================================

    try {
      await UserAudit(
        PstrCoID,
        PstrYear,
        null,
        null,
        lkpUserID,
        "User Permission - Menu",
        "D",
        PstrUserID,
        `Deleted all permissions for user '${lkpUserID}'`
      );
    } catch (auditError: unknown) {
      // the permissions are already deleted - don't fail the request
      // over an audit-logging problem, just log it
      console.error("UserAudit error (deleteUserPermissions):", auditError);
    }

    res.json({
      success: true,
      message: "Permissions removed",
    });
  } catch (err) {
    console.error("DELETE user-permission failed:", err);

    res.status(500).json({
      success: false,
      message: "Failed to delete permissions",
    });
  }
};

/* ---------------------------------------------------------
   COPY USER PERMISSIONS (the Copy button, the old frmUserRightCopy)
   POST /api/user-permission/:lkpUserID/copy
   lkpUserID = the user copied FROM; lkpCopyToUserID = the user copied TO.
   What the target user already has is replaced only when chkReplace is sent.
--------------------------------------------------------- */

export const copyUserPermissions = async (
  req: Request<UserParams, unknown, CopyBody>,
  res: Response
): Promise<void> => {
  const { lkpUserID } = req.params;
  const { PstrCoID, PstrYear, PstrUserID, lkpCopyToUserID, chkReplace, dtpServerDate } = req.body;

  if (!PstrCoID || !PstrYear || !PstrUserID) {
    res.status(400).json({ success: false, message: "Company ID / Year / User ID is required" });
    return;
  }

  if (!lkpCopyToUserID) {
    res.status(400).json({ success: false, message: "Please Select 'User ID'" });
    return;
  }

  // idle user, then logged in with the Save right
  const check = await validateSecurityWrite({
    PstrUserID,
    user: (req as unknown as AuthenticatedRequest).user,
    menuId: MENU_ID,
    code: "S",
    field: "lkpUserID",
  });

  if (!check.valid) {
    res.status(check.status).json({ success: false, message: check.message, field: check.field });
    return;
  }

  const sessionUserID = (req as unknown as AuthenticatedRequest).user!.userId;

  const client = await pool.connect();
  let replaced = false;

  try {
    // ADMIN has every right already (it is not in the lists of the page either)
    if (lkpCopyToUserID.toUpperCase() === "ADMIN" || lkpCopyToUserID === lkpUserID) {
      res.status(400).json({ success: false, message: "Please Select another 'User ID'" });
      return;
    }

    const target = await client.query(`SELECT 1 FROM dbo.tbluserlogin WHERE fcoid = $1 AND fuserid = $2`, [
      PstrCoID,
      lkpCopyToUserID,
    ]);

    if (target.rows.length === 0) {
      res.status(400).json({ success: false, message: `User ID : '${lkpCopyToUserID}' does not exist` });
      return;
    }

    const rightsOf = `SELECT 1 FROM dbo.tbluserpermission WHERE fcoid = $1 AND fuserid = $2 LIMIT 1`;

    if ((await client.query(rightsOf, [PstrCoID, lkpUserID])).rows.length === 0) {
      res.status(400).json({ success: false, message: "No records for copying" });
      return;
    }

    replaced = (await client.query(rightsOf, [PstrCoID, lkpCopyToUserID])).rows.length > 0;

    if (replaced && !chkReplace) {
      res.status(409).json({
        success: false,
        exists: true,
        message: "Do you want to overwrite?",
      });
      return;
    }

    await client.query("BEGIN");

    const serverDate = await resolveServerDate(client, dtpServerDate);

    await client.query(`CALL dbo.sp_userrightcopy($1, $2, $3, $4, $5::timestamp)`, [
      PstrCoID,
      lkpCopyToUserID,
      lkpUserID,
      sessionUserID,
      serverDate,
    ]);

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);

    console.error("POST user-permission copy failed:", err);
    res.status(500).json({ success: false, message: "Not Copied, try again" });
    return;
  } finally {
    client.release();
  }

  // USER AUDIT (only after the copy has actually succeeded)
  try {
    await UserAudit(
      PstrCoID,
      PstrYear,
      null,
      null,
      lkpCopyToUserID,
      "User Permission - Menu",
      "S",
      sessionUserID,
      `Copied menu permissions from '${lkpUserID}' to '${lkpCopyToUserID}'` + (replaced ? " (replaced existing)" : "")
    );
  } catch (auditError: unknown) {
    // the permissions are already copied - don't fail the request over an audit-logging problem, just log it
    console.error("UserAudit error (copyUserPermissions):", auditError);
  }

  res.json({ success: true, message: "Copied Successfully" });
};
