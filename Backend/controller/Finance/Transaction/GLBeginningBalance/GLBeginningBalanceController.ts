import { Response } from "express";

import type { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import { hasButtonRight } from "../../../../utils/buttonRights.js";
import { UserAudit } from "../../../../utils/UserAudit.js";
import {
  validateGLBeginningBalance,
  validateGLBeginningBalanceDelete,
  validateGLBeginningBalancePost,
  validateGLBeginningBalancePrint,
  validateGLBeginningBalanceView,
} from "../../../../validators/GLBeginningBalanceValidator.js";
import {
  getGLBeginningBalanceBranchListService,
  getGLBeginningBalanceDefaultBranchService,
  getGLBeginningBalanceAccountListService,
  getGLBeginningBalanceCostCenterListService,
  getGLBeginningBalanceService,
  saveGLBeginningBalanceService,
  deleteGLBeginningBalanceService,
  postGLBeginningBalanceService,
  getGLBeginningBalancePrintService,
  buildGLBeginningBalanceAuditNote,
  buildGLBeginningBalanceDeleteAuditNote,
  buildGLBeginningBalancePostAuditNote,
  type GLBeginningBalanceRowPayload,
} from "../../../../services/Finance/Transaction/GLBeginningBalance/glBeginningBalanceService.js";
import { buildGLBeginningBalanceWorkbook } from "../../../../services/Finance/Transaction/GLBeginningBalance/glBeginningBalanceExcel.js";
import {
  mapRows,
  mapKeys,
  branchListKeys,
  glBeginningBalanceAccountKeys,
  glBeginningBalanceCostCenterKeys,
  glBeginningBalanceHeaderKeys,
  glBeginningBalanceLineKeys,
  glBeginningBalancePrintHeaderKeys,
  glBeginningBalancePrintLineKeys,
} from "../../../../utils/responseKeys.js";

// dbo.tblmenu fmenuid of the Beginning Balance page
const MENU_ID = "110113";

const SCREEN_NAME = "GL. Beginning Balance";

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/* =========================================================
   GET BRANCH LIST (the Branch box)
   Only the branches the logged-in user has a right to, plus the user's own
   default branch (lkpDefaultBranch) when it is one of them. The user comes
   from the SESSION (authenticate), not from the request.
========================================================= */

export const getBranchList = async (
  req: AuthenticatedRequest,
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

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const branches = await getGLBeginningBalanceBranchListService(
      String(PstrCoID),
      req.user.userId
    );

    // the default branch counts only while the user still has a right to it
    const defaultBranch = await getGLBeginningBalanceDefaultBranchService(
      String(PstrCoID),
      req.user.userId
    );

    const lkpDefaultBranch = branches.some((row) => row.fbrid === defaultBranch)
      ? defaultBranch
      : "";

    return res.status(200).json({
      success: true,
      data: mapRows(branches, branchListKeys),
      lkpDefaultBranch,
    });
  } catch (error: unknown) {
    console.error("getBranchList (beginning balance) error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load branch list",
      error: messageOf(error),
    });
  }
};

/* =========================================================
   GET ACCOUNT LIST (the Account ID, Account Name and C.C. ID boxes of the grid)
   The head accounts twice - by Account ID and by Account Name - and the cost
   centers.
========================================================= */

export const getAccountList = async (
  req: AuthenticatedRequest,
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

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const accounts = await getGLBeginningBalanceAccountListService(
      String(PstrCoID)
    );

    const costCenters = await getGLBeginningBalanceCostCenterListService(
      String(PstrCoID)
    );

    return res.status(200).json({
      success: true,
      accountsByID: mapRows(accounts.byId, glBeginningBalanceAccountKeys),
      accountsByName: mapRows(accounts.byName, glBeginningBalanceAccountKeys),
      costCenters: mapRows(costCenters, glBeginningBalanceCostCenterKeys),
    });
  } catch (error: unknown) {
    console.error("getAccountList (beginning balance) error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load the accounts",
      error: messageOf(error),
    });
  }
};

/* =========================================================
   GET BEGINNING BALANCE (the grid of a branch)
   The branch's balance: the header (date, saved by, modified by), the lines, and
   whether it is posted (then the page is locked). Nothing is returned for a
   branch that has no balance yet. Needs a branch the user has a right to.
========================================================= */

export const getGLBeginningBalance = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { PstrCoID, PstrYear, lkpBranch } = req.query;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!PstrYear || !/^\d{4}$/.test(String(PstrYear))) {
      return res.status(400).json({
        success: false,
        message: "Year is required",
      });
    }

    if (!lkpBranch) {
      return res.status(400).json({
        success: false,
        message: "Branch is required",
      });
    }

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const check = await validateGLBeginningBalanceView({
      PstrCoID,
      PstrUserID: req.user.userId,
      lkpBranch,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    const current = await getGLBeginningBalanceService(
      String(PstrCoID),
      String(PstrYear),
      String(lkpBranch)
    );

    return res.status(200).json({
      success: true,
      chkSaved: current.lines.length > 0,
      chkPosted: current.posted,
      header: current.header
        ? mapKeys(current.header, glBeginningBalanceHeaderKeys)
        : null,
      data: mapRows(current.lines, glBeginningBalanceLineKeys),
    });
  } catch (error: unknown) {
    console.error("getGLBeginningBalance error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load the Beginning Balance",
      error: messageOf(error),
    });
  }
};

/* =========================================================
   SAVE BEGINNING BALANCE (the Save / Modify button)
   S: the branch has no balance yet   M: it has one (each needs its own button
   right). A posted balance is locked. The logged-in user comes from the SESSION,
   not from the request body.
========================================================= */

export const saveGLBeginningBalance = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      lkpBranch,
      dtpDate,
      dtpServerDate,
      txtDocTypeNo,
      rows = [],
    }: {
      PstrCoID: string;
      PstrYear: string;
      lkpBranch: string;
      dtpDate: string;
      // the time the page got from /datetime/server-date (the service checks it)
      dtpServerDate?: string;
      // fdoctypeno, built by the frontend (getDocTypeNo)
      txtDocTypeNo?: string;
      rows: GLBeginningBalanceRowPayload[];
    } = req.body;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!PstrYear || !/^\d{4}$/.test(String(PstrYear))) {
      return res.status(400).json({
        success: false,
        message: "Year is required",
      });
    }

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    if (!String(txtDocTypeNo ?? "").trim()) {
      return res.status(400).json({
        success: false,
        message: "'Doc. Type No.' is missing. Refresh the page and try again",
        field: "lkpBranch",
      });
    }

    const PstrUserID = req.user.userId;

    // validators/GLBeginningBalanceValidator.ts: idle user, year not closed, branch
    // (and the right to it), date, then every line - the first rule that fails
    // stops the save
    const check = await validateGLBeginningBalance({
      PstrCoID,
      PstrYear,
      PstrUserID,
      lkpBranch,
      dtpDate,
      rows,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    // Save (S) when the branch has no balance yet, Modify (M) when it has one -
    // each needs its own button right
    const current = await getGLBeginningBalanceService(
      PstrCoID,
      PstrYear,
      lkpBranch
    );

    const wantedMode = current.lines.length > 0 ? "M" : "S";

    if (!(await hasButtonRight(req.user, MENU_ID, wantedMode))) {
      return res.status(403).json({
        success: false,
        message: `You do not have permission to ${wantedMode === "M" ? "Modify" : "Save"}.`,
        field: "lkpBranch",
      });
    }

    // a posted balance is locked: it cannot be changed
    if (current.posted) {
      return res.status(409).json({
        success: false,
        message: "This Beginning Balance is already posted and cannot be modified.",
        field: "lkpBranch",
      });
    }

    const result = await saveGLBeginningBalanceService({
      PstrCoID,
      PstrYear,
      lkpBranch,
      dtpDate,
      txtDocTypeNo: String(txtDocTypeNo).trim(),
      rows,
      PstrUserID,
      dtpServerDate,
    });

    // =====================================================
    // USER AUDIT (only after the save has actually succeeded)
    // =====================================================

    try {
      // the note says WHAT was added, changed and removed, line by line
      const note = buildGLBeginningBalanceAuditNote(lkpBranch, dtpDate, result);

      await UserAudit(
        PstrCoID,
        PstrYear,
        lkpBranch,
        "BG",
        "BG",
        SCREEN_NAME,
        result.removedLines.length > 0 ? "D" : result.mode, // D when the save deleted a line
        PstrUserID,
        note
      );
    } catch (auditError: unknown) {
      // the balance is already saved - don't fail the request over an
      // audit-logging problem, just log it
      console.error("UserAudit error (saveGLBeginningBalance):", auditError);
    }

    return res.status(200).json({
      success: true,
      message:
        result.mode === "M"
          ? "Beginning Balance modified successfully"
          : "Beginning Balance saved successfully",
      mode: result.mode,
    });
  } catch (error: unknown) {
    console.error("saveGLBeginningBalance error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Beginning Balance could not be saved",
    });
  }
};

/* =========================================================
   DELETE BEGINNING BALANCE (the Delete button)
   The whole balance of the branch. Needs the Delete right; a posted one cannot
   be deleted. The logged-in user comes from the SESSION.
========================================================= */

export const deleteGLBeginningBalance = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      lkpBranch,
    }: { PstrCoID: string; PstrYear: string; lkpBranch: string } = req.body;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!PstrYear || !/^\d{4}$/.test(String(PstrYear))) {
      return res.status(400).json({
        success: false,
        message: "Year is required",
      });
    }

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const PstrUserID = req.user.userId;

    // validators/GLBeginningBalanceValidator.ts: idle user, year not closed, branch
    // (and the right to it) - the first rule that fails stops the delete
    const check = await validateGLBeginningBalanceDelete({
      PstrCoID,
      PstrYear,
      PstrUserID,
      lkpBranch,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    if (!(await hasButtonRight(req.user, MENU_ID, "D"))) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to Delete.",
        field: "lkpBranch",
      });
    }

    const current = await getGLBeginningBalanceService(
      PstrCoID,
      PstrYear,
      lkpBranch
    );

    if (current.lines.length === 0) {
      return res.status(404).json({
        success: false,
        message: "There is no Beginning Balance to delete.",
        field: "lkpBranch",
      });
    }

    // a posted balance is locked: it cannot be deleted
    if (current.posted) {
      return res.status(409).json({
        success: false,
        message: "This Beginning Balance is already posted and cannot be deleted.",
        field: "lkpBranch",
      });
    }

    const result = await deleteGLBeginningBalanceService({
      PstrCoID,
      PstrYear,
      lkpBranch,
      PstrUserID,
    });

    // =====================================================
    // USER AUDIT (only after the delete has actually succeeded)
    // =====================================================

    try {
      await UserAudit(
        PstrCoID,
        PstrYear,
        lkpBranch,
        "BG",
        "BG",
        SCREEN_NAME,
        "D",
        PstrUserID,
        buildGLBeginningBalanceDeleteAuditNote(lkpBranch, result.date, result.lines)
      );
    } catch (auditError: unknown) {
      // the balance is already deleted - don't fail the request over an
      // audit-logging problem, just log it
      console.error("UserAudit error (deleteGLBeginningBalance):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Beginning Balance deleted successfully",
    });
  } catch (error: unknown) {
    console.error("deleteGLBeginningBalance error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Beginning Balance could not be deleted",
    });
  }
};

/* =========================================================
   POST BEGINNING BALANCE (the Post button)
   Marks the branch's balance posted (dbo.sp_pageglbeginningbalancepost). Needs the
   Post right (T). Once posted, the balance is locked. As in the old form the
   totals are not compared: posting does not need debit to equal credit. The
   logged-in user comes from the SESSION.
========================================================= */

export const postGLBeginningBalance = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      lkpBranch,
      dtpDate,
    }: { PstrCoID: string; PstrYear: string; lkpBranch: string; dtpDate: string } =
      req.body;

    if (!PstrCoID) {
      return res.status(400).json({
        success: false,
        message: "Company ID is required",
      });
    }

    if (!PstrYear || !/^\d{4}$/.test(String(PstrYear))) {
      return res.status(400).json({
        success: false,
        message: "Year is required",
      });
    }

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    const PstrUserID = req.user.userId;

    // validators/GLBeginningBalanceValidator.ts: idle user, year not closed, branch
    // (and the right to it), date - the first rule that fails stops the post
    const check = await validateGLBeginningBalancePost({
      PstrCoID,
      PstrYear,
      PstrUserID,
      lkpBranch,
      dtpDate,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    if (!(await hasButtonRight(req.user, MENU_ID, "T"))) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to Post.",
        field: "lkpBranch",
      });
    }

    const current = await getGLBeginningBalanceService(
      PstrCoID,
      PstrYear,
      lkpBranch
    );

    // the old ValidateMe("T"): "Beginning balance not found" (here: of THIS branch)
    if (current.lines.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Beginning balance not found",
        field: "lkpBranch",
      });
    }

    // a posted balance is locked already
    if (current.posted) {
      return res.status(409).json({
        success: false,
        message: "This Beginning Balance is already posted.",
        field: "lkpBranch",
      });
    }

    const result = await postGLBeginningBalanceService({
      PstrCoID,
      PstrYear,
      lkpBranch,
      PstrUserID,
    });

    // =====================================================
    // USER AUDIT (only after the post has actually succeeded)
    // =====================================================

    try {
      await UserAudit(
        PstrCoID,
        PstrYear,
        lkpBranch,
        "BG",
        "BG",
        SCREEN_NAME,
        "T",
        PstrUserID,
        buildGLBeginningBalancePostAuditNote(lkpBranch, result.date, result.lines)
      );
    } catch (auditError: unknown) {
      // the balance is already posted - don't fail the request over an
      // audit-logging problem, just log it
      console.error("UserAudit error (postGLBeginningBalance):", auditError);
    }

    return res.status(200).json({
      success: true,
      message: "Beginning Balance posted successfully",
    });
  } catch (error: unknown) {
    console.error("postGLBeginningBalance error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Beginning Balance could not be posted",
    });
  }
};

/* =========================================================
   PRINT BEGINNING BALANCE (the Print button)
   The branch's balance as the report rows, for the Print Preview (preview, printer,
   PDF) - and, with the same body, the Excel file. A POST: the page asks for the data
   itself. Needs the Print right (P). A posted balance can be printed too - nothing is
   changed. The logged-in user comes from the SESSION.
========================================================= */

const pad = (n: number) => String(n).padStart(2, "0");

// the old objCommon.ReportInfo: "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
const reportInfoOf = (userId: string): string => {
  const d = new Date();

  return `${userId}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

type PreparedPrint =
  | {
      ok: true;
      report: Awaited<ReturnType<typeof getGLBeginningBalancePrintService>>;
      reportInfo: string;
    }
  | { ok: false; status: number; body: Record<string, unknown> };

// the checks and the data of Print and Excel
const preparePrint = async (req: AuthenticatedRequest): Promise<PreparedPrint> => {
  const {
    PstrCoID,
    PstrYear,
    lkpBranch,
    dtpDate,
  }: { PstrCoID: string; PstrYear: string; lkpBranch: string; dtpDate: string } =
    req.body;

  const stop = (status: number, message: string, field?: string): PreparedPrint => ({
    ok: false,
    status,
    body: { success: false, message, ...(field ? { field } : {}) },
  });

  if (!PstrCoID) {
    return stop(400, "Company ID is required");
  }

  if (!PstrYear || !/^\d{4}$/.test(String(PstrYear))) {
    return stop(400, "Year is required");
  }

  if (!req.user) {
    return stop(401, "Authentication required");
  }

  // validators/GLBeginningBalanceValidator.ts: idle user, branch (and the right to
  // it), date - the branch is checked BEFORE it goes into the report
  const check = await validateGLBeginningBalancePrint({
    PstrCoID,
    PstrYear,
    PstrUserID: req.user.userId,
    lkpBranch,
    dtpDate,
  });

  if (!check.valid) {
    return stop(check.status, check.message, check.field);
  }

  if (!(await hasButtonRight(req.user, MENU_ID, "P"))) {
    return stop(403, "You do not have permission to Print.", "lkpBranch");
  }

  // the old form passed the year of the date
  const report = await getGLBeginningBalancePrintService(
    PstrCoID,
    lkpBranch,
    Number(String(dtpDate).slice(0, 4))
  );

  if (report.lines.length === 0) {
    return stop(404, "Beginning Balance not found", "lkpBranch");
  }

  return { ok: true, report, reportInfo: reportInfoOf(req.user.userId) };
};

export const printGLBeginningBalance = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const prepared = await preparePrint(req);

    if (!prepared.ok) {
      return res.status(prepared.status).json(prepared.body);
    }

    return res.status(200).json({
      success: true,
      header: {
        ...mapKeys(prepared.report.header, glBeginningBalancePrintHeaderKeys),
        txtReportInfo: prepared.reportInfo,
      },
      data: mapRows(prepared.report.lines, glBeginningBalancePrintLineKeys),
    });
  } catch (error: unknown) {
    console.error("printGLBeginningBalance error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load the Beginning Balance print",
      error: messageOf(error),
    });
  }
};

/* =========================================================
   EXCEL BEGINNING BALANCE (Download in the Print Preview, File Format Excel)
   The same body and the same checks as Print; answers with the .xlsx file.
========================================================= */

// DD-MMM-YYYY of the date of the balance (the server holds it as yyyy-mm-dd... text or as a Date)
const excelDate = (value: unknown): string => {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  if (value === null || value === undefined || value === "") return "";

  if (value instanceof Date) {
    return `${String(value.getDate()).padStart(2, "0")}-${months[value.getMonth()]}-${value.getFullYear()}`;
  }

  const [year, month, day] = String(value).slice(0, 10).split("-");
  const monthName = months[Number(month) - 1];

  return monthName ? `${day}-${monthName}-${year}` : String(value);
};

export const downloadGLBeginningBalanceExcel = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const prepared = await preparePrint(req);

    if (!prepared.ok) {
      return res.status(prepared.status).json(prepared.body);
    }

    const { report, reportInfo } = prepared;

    const buffer = await buildGLBeginningBalanceWorkbook({
      coName: report.header.fconame,
      heading: "GL. Beginning Balance",
      branch: report.header.fbrname,
      date: excelDate(report.header.fdate),
      savedBy: report.header.fsavedby,
      reportInfo,
      lines: report.lines,
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", 'attachment; filename="GLBeginningBalance.xlsx"');
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    console.error("downloadGLBeginningBalanceExcel error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create the Beginning Balance Excel file",
      error: messageOf(error),
    });
  }
};
