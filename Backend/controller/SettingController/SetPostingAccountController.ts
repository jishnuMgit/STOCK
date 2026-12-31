import { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { hasButtonRight } from "../../utils/buttonRights.js";

import pool from "../../DB/db.js";
import {
  getPostingAccountService,
  savePostingAccountService,
  postingAccountFields,
  type PostingAccountPayload,
} from "../../services/SettingServices/setPostingAccountService.js";
import { UserAudit } from "../../utils/UserAudit.js";
import { validateSetPostingAccount } from "../../validators/SetPostingAccountValidator.js";
import { mapKeys, mapRows, branchListKeys, accountListKeys, postingAccountKeys } from "../../utils/responseKeys.js";

/* =========================================================
   GET BRANCH LIST (lkpBranch dropdown, filtered by
   dbo.userbranches — same as SetBranchInfo / SetDocumentNo)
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

/* =========================================================
   GET CUSTOMER / SUPPLIER ACCOUNT LIST (the ID / Name dropdowns of the
   Cash Supplier Account and Cash Customer Account rows: dbo.tblaccountcs,
   the customers and suppliers of the company)
========================================================= */

export const getCsAccountList = async (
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

    // the same two fields as the other account list (faccountid / faccountname), so the page reads both alike
    const result = await pool.query(
      `
      SELECT
        c.fcsaccountid   AS faccountid,
        c.fcsaccountname AS faccountname
      FROM dbo.tblaccountcs c
      WHERE c.fcoid = $1
      ORDER BY c.fcsaccountid
      `,
      [PstrCoID]
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, accountListKeys),
    });
  } catch (error: unknown) {
    console.error("getCsAccountList error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load customer / supplier account list",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   GET ACCOUNT LIST (the ID / Name dropdowns of every row;
   company only - tblaccount has no branch column)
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
      FROM dbo.fillpostingaccount($1)
      `,
      [PstrCoID]
    );

    return res.status(200).json({
      success: true,
      data: mapRows(result.rows, accountListKeys),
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
   GET POSTING ACCOUNT (mode 'G', prefill on branch select)
========================================================= */

export const getPostingAccount = async (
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

    const data = await getPostingAccountService(
      String(PstrCoID),
      String(lkpBranch)
    );

    // a branch that was never saved has no row yet - not an error
    return res.status(200).json({
      success: true,
      data: data ? mapKeys(data, postingAccountKeys) : null,
    });
  } catch (error: unknown) {
    console.error("getPostingAccount error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load posting accounts",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};

/* =========================================================
   SAVE POSTING ACCOUNT (mode 'S' or 'M')
========================================================= */

// dbo.tblmenu fmenuid of the Set Stock Posting Account screen
const MENU_ID = "9111";

export const savePostingAccount = async (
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
      PstrYear: string;
      PstrUserID: string;
      lkpBranch: string;
      // the time the page got from /datetime/server-date (the service checks it)
      dtpServerDate?: string;
    } & PostingAccountPayload = req.body;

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

    // validators/SetPostingAccountValidator.ts: idle user, then branch -
    // the first rule that fails stops the save
    const check = await validateSetPostingAccount({
      lkpBranch,
      PstrUserID,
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

    // Save (S) when this branch has no posting accounts yet, Modify (M) when
    // it already has - and each needs its own button right. The user comes
    // from the session (authenticate), not from the request body.
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    // A branch counts as "already set" only when at least one account is
    // chosen. A row with every account empty (everything was cleared and
    // saved before) is still a first-time Save as far as the user is
    // concerned - the procedure itself updates that row, it doesn't insert.
    const existing = await getPostingAccountService(PstrCoID, lkpBranch);
    const wantedMode =
      existing && postingAccountFields.some(({ column }) => existing[column])
        ? "M"
        : "S";

    if (!(await hasButtonRight(req.user, MENU_ID, wantedMode))) {
      return res.status(403).json({
        success: false,
        message: `You do not have permission to ${wantedMode === "M" ? "Modify" : "Save"}.`,
        field: "lkpBranch",
      });
    }

    const { mode, before } = await savePostingAccountService(
      PstrCoID,
      lkpBranch,
      payload,
      PstrUserID,
      dtpServerDate
    );

    // =====================================================
    // USER AUDIT (only after the save has actually succeeded)
    // the note lists each account that changed, old -> new
    // =====================================================

    try {
      const changed = postingAccountFields.filter(
        ({ field, column }) =>
          (before?.[column] ?? null) !== (payload[field] ?? null)
      );

      const accountIds = [
        ...new Set(
          changed
            .flatMap(({ field, column }) => [
              before?.[column] ?? null,
              payload[field] ?? null,
            ])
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
          accountNameById.set(row.faccountid, row.faccountname);
        }
      }

      const branchResult = await pool.query(
        `SELECT fbrname FROM dbo.tblbranch WHERE fcoid = $1 AND fbrid = $2`,
        [PstrCoID, lkpBranch]
      );

      const branchName = branchResult.rows[0]?.fbrname || lkpBranch;

      const describe = (id: string | null) =>
        id ? `${id} ${accountNameById.get(id) ?? ""}`.trim() : "(none)";

      const details = changed
        .map(
          ({ field, column, label }) =>
            `${label}: ${describe(before?.[column] ?? null)} -> ${describe(payload[field] ?? null)}`
        )
        .join("; ");

      const note =
        mode === "S"
          ? `Inserted posting accounts for branch '${branchName}'${details ? ` (${details})` : ""}`
          : details
            ? `Updated posting accounts for branch '${branchName}': ${details}`
            : `Updated posting accounts for branch '${branchName}' (no changes)`;

      await UserAudit(
        PstrCoID,
        PstrYear,
        lkpBranch,
        null,
        null,
        "Set Stock Posting Account",
        mode,
        PstrUserID,
        note.slice(0, 2000) // fnote holds 2000
      );
    } catch (auditError: unknown) {
      // the posting accounts are already saved - don't fail the
      // request over an audit-logging problem, just log it
      console.error("UserAudit error (savePostingAccount):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Set Posting Account saved successfully",
      mode: wantedMode,
    });
  } catch (error: unknown) {
    console.error("savePostingAccount error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Posting accounts could not be saved",
    });
  }
};
