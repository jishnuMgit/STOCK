import { Response } from "express";

import type { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import { hasButtonRight } from "../../../../utils/buttonRights.js";
import { UserAudit } from "../../../../utils/UserAudit.js";
import { getGLBeginningBalanceBranchListService } from "../../../../services/Finance/Transaction/GLBeginningBalance/glBeginningBalanceService.js";
import {
  getCSBeginningBalanceAccountListService,
  getCSBeginningBalanceDivisionListService,
  getCSBeginningBalanceService,
  saveCSBeginningBalanceService,
  deleteCSBeginningBalanceService,
  postCSBeginningBalanceService,
  deleteCSBeginningBalanceLineService,
  buildCSBeginningBalanceAuditNote,
  getCSBeginningBalancePrintService,
  type CSBeginningBalanceLine,
  type CSBeginningBalancePrint,
} from "../../../../services/Finance/Transaction/CSBeginningBalance/csBeginningBalanceService.js";
import { buildCSBeginningBalanceWorkbook } from "../../../../services/Finance/Transaction/CSBeginningBalance/csBeginningBalanceExcel.js";
import {
  validateCSAccount,
  validateCSChange,
  validateCSDivision,
  validateCSRows,
} from "../../../../validators/CSBeginningBalanceValidator.js";
import {
  mapRows,
  branchListKeys,
  csBeginningBalanceAccountKeys,
  csBeginningBalanceDivisionKeys,
  csBeginningBalanceLineKeys,
  csBeginningBalancePrintHeaderKeys,
  csBeginningBalancePrintLineKeys,
  mapKeys,
} from "../../../../utils/responseKeys.js";

// dbo.tblmenu fmenuid of the Customer/Supplier Beginning Balance page
const MENU_ID = "110114";

const SCREEN_NAME = "C/S Beginning Balance";

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const serverError = (res: Response, name: string, message: string, error: unknown): Response => {
  console.error(`${name} (C/S beginning balance) error:`, error);

  return res.status(500).json({ success: false, message, error: messageOf(error) });
};

const noRight = (res: Response, action: string): Response =>
  res.status(403).json({ success: false, message: `You do not have permission to ${action}.`, field: "lkpCSAccountID" });

// the account as the audit note names it: each division has its own balance
const auditAccount = (lkpCSAccountID: string, lkpDivID: string): string =>
  lkpDivID ? `${lkpCSAccountID}; Division : ${lkpDivID}` : lkpCSAccountID;

// a document's lines, to tell whether a save changed them
const signature = (lines: CSBeginningBalanceLine[]) =>
  JSON.stringify(
    lines
      .map((line) => [line.fbrid, String(line.fdate ?? ""), Number(line.fdebit), Number(line.fcredit), line.fdescription ?? ""].join("|"))
      .sort()
  );

// User Audit: one row for each Document No. of the balance, saved as BG/<customer or supplier ID> (the fdoctypeno of its
// lines); the note names the customer/supplier. A Save / Modify writes only the documents that were added, changed or removed.
// The branch is filled when all the document's lines are of one branch.
const audit = async (
  req: AuthenticatedRequest,
  PstrCoID: string,
  PstrYear: string,
  lkpCSAccountID: string,
  lkpDivID: string,
  action: "S" | "M" | "D" | "T",
  before: CSBeginningBalanceLine[],
  after: CSBeginningBalanceLine[]
) => {
  const account = auditAccount(lkpCSAccountID, lkpDivID);

  for (const docNo of new Set([...before, ...after].map((line) => line.fdocno))) {
    const was = before.filter((line) => line.fdocno === docNo);
    const now = after.filter((line) => line.fdocno === docNo);
    let done = action;

    if (action === "S" || action === "M") {
      if (was.length === 0) done = "S";
      else if (now.length < was.length) done = "D"; // one of its lines, or all of them, deleted
      else if (signature(was) !== signature(now)) done = "M";
      else continue;
    }

    const branches = new Set((done === "D" ? was : now).map((line) => line.fbrid));

    await UserAudit(
      PstrCoID,
      PstrYear || null,
      branches.size === 1 ? [...branches][0] : null,
      "BG",
      lkpCSAccountID,
      SCREEN_NAME,
      done,
      req.user!.userId,
      // with lines still left, the note is the one that names the removed line(s)
      buildCSBeginningBalanceAuditNote(account, done === "D" && now.length > 0 ? "M" : done, was, now)
    );
  }
};

/* =========================================================
   GET BRANCH LIST (the Branch column): the branches the logged-in user has a
   right to, ordered by position no.
========================================================= */

export const getBranchList = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const { PstrCoID } = req.query;

    if (!PstrCoID) return res.status(400).json({ success: false, message: "Company ID is required" });
    if (!req.user) return res.status(401).json({ success: false, message: "Authentication required" });

    const branches = await getGLBeginningBalanceBranchListService(String(PstrCoID), req.user.userId);

    return res.status(200).json({ success: true, data: mapRows(branches, branchListKeys) });
  } catch (error: unknown) {
    return serverError(res, "getBranchList", "Failed to load branch list", error);
  }
};

/* =========================================================
   GET ACCOUNT LIST (the Customer/Supplier ID and name boxes)
========================================================= */

export const getAccountList = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const { PstrCoID } = req.query;

    if (!PstrCoID) return res.status(400).json({ success: false, message: "Company ID is required" });

    const accounts = await getCSBeginningBalanceAccountListService(String(PstrCoID));

    return res.status(200).json({
      success: true,
      accountsByID: mapRows(accounts.byId, csBeginningBalanceAccountKeys),
      accountsByName: mapRows(accounts.byName, csBeginningBalanceAccountKeys),
    });
  } catch (error: unknown) {
    return serverError(res, "getAccountList", "Failed to load customer/supplier list", error);
  }
};

/* =========================================================
   GET DIVISION LIST (the Division box): the divisions of the chosen customer
========================================================= */

export const getDivisionList = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const PstrCoID = String(req.query.PstrCoID ?? "");
    const lkpCSAccountID = String(req.query.lkpCSAccountID ?? "");

    if (!PstrCoID) return res.status(400).json({ success: false, message: "Company ID is required" });

    const divisions = await getCSBeginningBalanceDivisionListService(PstrCoID, lkpCSAccountID);

    return res.status(200).json({ success: true, data: mapRows(divisions, csBeginningBalanceDivisionKeys) });
  } catch (error: unknown) {
    return serverError(res, "getDivisionList", "Failed to load division list", error);
  }
};

/* =========================================================
   GET the lines of a customer/supplier in one division (lkpDivID "" = without a division); chkPosted locks the page
========================================================= */

export const getBeginningBalance = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const PstrCoID = String(req.query.PstrCoID ?? "");
    const lkpCSAccountID = String(req.query.lkpCSAccountID ?? "");
    const lkpDivID = String(req.query.lkpDivID ?? "").trim();

    if (!PstrCoID) return res.status(400).json({ success: false, message: "Company ID is required" });
    if (!req.user) return res.status(401).json({ success: false, message: "Authentication required" });

    const check = await validateCSAccount({ PstrCoID, PstrUserID: req.user.userId, lkpCSAccountID });

    if (!check.valid) {
      return res.status(check.status).json({ success: false, message: check.message, field: check.field });
    }

    const current = await getCSBeginningBalanceService(PstrCoID, lkpCSAccountID, lkpDivID);

    return res.status(200).json({
      success: true,
      chkSaved: current.lines.length > 0,
      chkPosted: current.posted,
      // the page's C.: / M.: (the same keys as the General Ledger Beginning Balance)
      txtSavedBy: current.header?.fcuserid ?? "",
      txtSavedOn: current.header?.fcuserdate ?? "",
      txtModifiedBy: current.header?.fmuserid ?? "",
      txtModifiedOn: current.header?.fmuserdate ?? "",
      lkpDivID,
      data: mapRows(current.lines, csBeginningBalanceLineKeys),
    });
  } catch (error: unknown) {
    return serverError(res, "getBeginningBalance", "Failed to load the Beginning Balance", error);
  }
};

/* =========================================================
   SAVE / MODIFY. The logged-in user comes from the SESSION.
========================================================= */

export const saveBeginningBalance = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const { PstrCoID, PstrYear, lkpCSAccountID, dtpServerDate, rows } = req.body;
    const lkpDivID = String(req.body.lkpDivID ?? "").trim();

    if (!PstrCoID) return res.status(400).json({ success: false, message: "Company ID is required" });
    if (!/^\d{4}$/.test(String(PstrYear))) return res.status(400).json({ success: false, message: "Year is required" });
    if (!req.user) return res.status(401).json({ success: false, message: "Authentication required" });

    const data = { PstrCoID, PstrYear: String(PstrYear), PstrUserID: req.user.userId, lkpCSAccountID, lkpDivID, rows };

    // the first rule that fails stops the save
    for (const validate of [validateCSAccount, validateCSChange, validateCSDivision, validateCSRows]) {
      const check = await validate(data);

      if (!check.valid) {
        return res.status(check.status).json({ success: false, message: check.message, field: check.field });
      }
    }

    // Save (S) when the division has no lines yet, Modify (M) when it has - each needs its own button right
    const current = await getCSBeginningBalanceService(PstrCoID, lkpCSAccountID, lkpDivID);
    const mode = current.lines.length > 0 ? "M" : "S";

    if (!(await hasButtonRight(req.user, MENU_ID, mode))) return noRight(res, mode === "M" ? "Modify" : "Save");

    const result = await saveCSBeginningBalanceService({
      PstrCoID,
      lkpCSAccountID,
      lkpDivID,
      rows,
      PstrUserID: req.user.userId,
      dtpServerDate,
    });

    await audit(req, PstrCoID, String(PstrYear), lkpCSAccountID, lkpDivID, result.mode, result.before, result.after);

    return res.status(200).json({ success: true, message: result.mode === "M" ? "Modified" : "Saved" });
  } catch (error: unknown) {
    return serverError(res, "saveBeginningBalance", "Not saved, try again", error);
  }
};

/* =========================================================
   DELETE and POST: all the lines of the customer/supplier
========================================================= */

const changeBalance =
  (
    action: "D" | "T",
    name: string,
    work: (PstrCoID: string, lkpCSAccountID: string, lkpDivID: string) => Promise<CSBeginningBalanceLine[]>
  ) =>
  async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
    try {
      const { PstrCoID, PstrYear, lkpCSAccountID } = req.body;
      const lkpDivID = String(req.body.lkpDivID ?? "").trim();

      if (!PstrCoID) return res.status(400).json({ success: false, message: "Company ID is required" });
      if (!req.user) return res.status(401).json({ success: false, message: "Authentication required" });

      const data = { PstrCoID, PstrUserID: req.user.userId, lkpCSAccountID, lkpDivID };

      for (const validate of [validateCSAccount, validateCSChange]) {
        const check = await validate(data);

        if (!check.valid) {
          return res.status(check.status).json({ success: false, message: check.message, field: check.field });
        }
      }

      if (!(await hasButtonRight(req.user, MENU_ID, action))) return noRight(res, name);

      const current = await getCSBeginningBalanceService(PstrCoID, lkpCSAccountID, lkpDivID);

      if (current.lines.length === 0) {
        return res.status(400).json({ success: false, message: `There is nothing to ${name}`, field: "lkpCSAccountID" });
      }

      const lines = await work(PstrCoID, lkpCSAccountID, lkpDivID);

      await audit(req, PstrCoID, String(PstrYear ?? ""), lkpCSAccountID, lkpDivID, action, lines, action === "D" ? [] : lines);

      return res.status(200).json({ success: true, message: action === "D" ? "Deleted" : "Posted" });
    } catch (error: unknown) {
      return serverError(res, `${name} balance`, action === "D" ? "Not deleted, try again" : "Not posted, try again", error);
    }
  };

export const deleteBeginningBalance = changeBalance("D", "Delete", deleteCSBeginningBalanceService);
export const postBeginningBalance = changeBalance("T", "Post", postCSBeginningBalanceService);

/* =========================================================
   PRINT and EXCEL (the Print Preview): the SAVED lines of the customer/supplier.
========================================================= */

const pad = (n: number) => String(n).padStart(2, "0");

// "<user>  dd/mm/yyyy hh:mm" of the print: used when the saved lines have no creator
const reportInfoOf = (userId: string): string => {
  const d = new Date();

  return `${userId}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

type PreparedPrint =
  | { ok: true; report: CSBeginningBalancePrint; reportInfo: string }
  | { ok: false; status: number; body: Record<string, unknown> };

// the checks and the data of Print and Excel
const preparePrint = async (req: AuthenticatedRequest): Promise<PreparedPrint> => {
  const PstrCoID = String(req.body.PstrCoID ?? "");
  const lkpCSAccountID = String(req.body.lkpCSAccountID ?? "");
  const lkpDivID = String(req.body.lkpDivID ?? "").trim();

  const stop = (status: number, message: string, field?: string): PreparedPrint => ({
    ok: false,
    status,
    body: { success: false, message, ...(field ? { field } : {}) },
  });

  if (!PstrCoID) return stop(400, "Company ID is required");
  if (!req.user) return stop(401, "Authentication required");

  const check = await validateCSAccount({ PstrCoID, PstrUserID: req.user.userId, lkpCSAccountID });

  if (!check.valid) return stop(check.status, check.message, check.field);

  if (!(await hasButtonRight(req.user, MENU_ID, "P"))) {
    return stop(403, "You do not have permission to Print.", "lkpCSAccountID");
  }

  const report = await getCSBeginningBalancePrintService(PstrCoID, lkpCSAccountID, lkpDivID);

  if (report.lines.length === 0) return stop(404, "Beginning Balance not found", "lkpCSAccountID");

  return { ok: true, report, reportInfo: reportInfoOf(req.user.userId) };
};

export const printBeginningBalance = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const prepared = await preparePrint(req);

    if (!prepared.ok) return res.status(prepared.status).json(prepared.body);

    return res.status(200).json({
      success: true,
      header: {
        ...mapKeys(prepared.report.header, csBeginningBalancePrintHeaderKeys),
        txtReportInfo: prepared.reportInfo,
      },
      data: mapRows(prepared.report.lines, csBeginningBalancePrintLineKeys),
    });
  } catch (error: unknown) {
    return serverError(res, "printBeginningBalance", "Failed to load the Beginning Balance print", error);
  }
};

export const downloadBeginningBalanceExcel = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const prepared = await preparePrint(req);

    if (!prepared.ok) return res.status(prepared.status).json(prepared.body);

    const buffer = await buildCSBeginningBalanceWorkbook(prepared.report, prepared.reportInfo);

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="CSBeginningBalance.xlsx"');
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    return serverError(res, "downloadBeginningBalanceExcel", "Failed to create the Beginning Balance Excel file", error);
  }
};

/* =========================================================
   DELETE ONE SAVED LINE (the x of a line, procedure mode D1): it leaves the database at once,
   as on Stock Transfer; the other lines are not touched. txtSlNo is the line number (fslno).
========================================================= */

export const deleteBeginningBalanceLine = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const { PstrCoID, PstrYear, lkpCSAccountID, txtSlNo, lkpBranch, txtDocNo } = req.body;

    if (!PstrCoID) return res.status(400).json({ success: false, message: "Company ID is required" });
    if (!req.user) return res.status(401).json({ success: false, message: "Authentication required" });

    const lkpDivID = String(req.body.lkpDivID ?? "").trim();
    const data = { PstrCoID, PstrUserID: req.user.userId, lkpCSAccountID, lkpDivID };

    for (const validate of [validateCSAccount, validateCSChange]) {
      const check = await validate(data);

      if (!check.valid) {
        return res.status(check.status).json({ success: false, message: check.message, field: check.field });
      }
    }

    const current = await getCSBeginningBalanceService(PstrCoID, lkpCSAccountID, lkpDivID);
    const slNo = Number(txtSlNo);
    const line = current.lines.find((saved) => Number(saved.fslno) === slNo);

    // the line the page means must still be there
    if (!line || line.fbrid !== lkpBranch || line.fdocno !== txtDocNo) {
      return res.status(404).json({
        success: false,
        message: "This line has changed. Press Clear and try again.",
        field: "lkpCSAccountID",
      });
    }

    const wholeBalance = current.lines.length === 1;

    if (!(await hasButtonRight(req.user, MENU_ID, wholeBalance ? "D" : "M"))) {
      return noRight(res, wholeBalance ? "Delete" : "Modify");
    }

    const result = await deleteCSBeginningBalanceLineService(PstrCoID, lkpCSAccountID, lkpDivID, slNo);

    await audit(
      req,
      PstrCoID,
      String(PstrYear ?? ""),
      lkpCSAccountID,
      lkpDivID,
      wholeBalance ? "D" : "M",
      result.before,
      result.after
    );

    return res.status(200).json({ success: true, message: "Deleted", chkBalanceDeleted: wholeBalance });
  } catch (error: unknown) {
    return serverError(res, "deleteBeginningBalanceLine", "The line could not be deleted", error);
  }
};
