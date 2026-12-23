import { Response } from "express";

import type { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import { getCompanyName } from "../../../../utils/companyName.js";
import {
  getBranches,
  getDefaultBranch,
  getYearCloseBal,
  getYears,
  type YearCloseBalParams,
} from "../../../../services/Finance/Report/YearCloseBalance/rptFinYearCloseBalService.js";
import {
  buildYearCloseBalWorkbook,
  type YearCloseBalReport,
} from "../../../../services/Finance/Report/YearCloseBalance/rptFinYearCloseBalExcel.js";

// The Beginning / Year Close Balance report screen (Finance > Reports > Beginning/Year Close Balance). The logged-in
// company and user come from the SESSION (authenticate), never from the request.
//
// The keys are the element ids of the page (the old rptYearCloseBal form):
//   rdgBranch         0 One Branch, 1 All Branch
//   lkpBranch         the branch (One Branch)
//   rdgBalance        0 Beginning Balance, 1 Year Close Balance
//   lkpYear           the year (Year Close Balance)
//   txtAccountLevel   1 to 4
//   lkpPrintACGroup   0 No, 1 Yes
// and, in the lookups:
//   txtBranchName, lkpDefaultBranch, years [{ lkpYear }]

class ApiError extends Error {
  status: number;
  field?: string;

  constructor(status: number, message: string, field?: string) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// dd-MMM-yyyy of a yyyy-mm-dd text
const ddmmmyyyy = (value: string) => {
  const [year, month, day] = value.split("-");
  return `${day}-${MONTHS[Number(month) - 1]}-${year}`;
};

// the old objCommon.ReportInfo: "<user>  dd/mm/yyyy hh:mm"
const reportInfo = (PstrUserID: string) => {
  const d = new Date();

  return `${PstrUserID}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const sendError = (res: Response, error: unknown, what: string) => {
  if (error instanceof ApiError) {
    return res.status(error.status).json({
      success: false,
      message: error.message,
      field: error.field,
    });
  }

  console.error(`rptFinYearCloseBal ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: "Failed to prepare the report",
    error: error instanceof Error ? error.message : String(error),
  });
};

/* =========================================================
   GET /RptFinYearCloseBal/lookups   (the old FillCombos)
   -> branches [{ lkpBranch, txtBranchName }], lkpDefaultBranch, years [{ lkpYear }]
   The branches are the ones the logged-in user has a right to; the old screen starts on the default branch.
========================================================= */

export const getLookups = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const { CoID: PstrCoID, userId: PstrUserID } = req.user;

    const [branches, defaultBranch, years] = await Promise.all([
      getBranches(PstrCoID, PstrUserID),
      getDefaultBranch(PstrCoID, PstrUserID),
      getYears(PstrCoID),
    ]);

    return res.status(200).json({
      success: true,
      branches: branches.map((b) => ({ lkpBranch: b.brId, txtBranchName: b.brName })),
      lkpDefaultBranch: defaultBranch,
      years: years.map((y) => ({ lkpYear: y })),
    });
  } catch (error: unknown) {
    return sendError(res, error, "getLookups");
  }
};

/* =========================================================
   THE REPORT: the checks of the old form, then the data. Print and Excel share it.
========================================================= */

const prepareReport = async (
  req: AuthenticatedRequest
): Promise<{ report: YearCloseBalReport & { txtAccountLevel: number }; fileBase: string }> => {
  if (!req.user) throw new ApiError(401, "Authentication required");

  const { CoID: PstrCoID, userId: PstrUserID } = req.user;
  const body = req.body ?? {};

  const rdgBranch = Number(body.rdgBranch);
  const rdgBalance = Number(body.rdgBalance);
  const lkpPrintACGroup = Number(body.lkpPrintACGroup);

  if (![0, 1].includes(rdgBranch)) throw new ApiError(400, "Please select a 'Branch'", "rdgBranch");
  if (![0, 1].includes(rdgBalance)) throw new ApiError(400, "Please select 'Balance'", "rdgBalance");

  const lkpBranch = String(body.lkpBranch ?? "").trim();
  const lkpYear = String(body.lkpYear ?? "").trim();
  const txtAccountLevel = Number(body.txtAccountLevel);

  // ---- the checks of the old form, in the order of the screen ----
  if (rdgBranch === 0 && lkpBranch === "") {
    throw new ApiError(400, "Please select a 'Branch'", "lkpBranch");
  }

  if (rdgBalance === 1 && lkpYear === "") {
    throw new ApiError(400, "Please select an 'Year'", "lkpYear");
  }

  if (!Number.isInteger(txtAccountLevel) || txtAccountLevel < 1 || txtAccountLevel > 4) {
    throw new ApiError(400, "Please select an 'Account Level'", "txtAccountLevel");
  }

  if (![0, 1].includes(lkpPrintACGroup)) {
    throw new ApiError(400, "Please select 'Print A/c Group'", "lkpPrintACGroup");
  }

  // a branch may only be one the user has a right to
  const allowed = await getBranches(PstrCoID, PstrUserID);

  if (rdgBranch === 0 && !allowed.some((b) => b.brId === lkpBranch)) {
    throw new ApiError(403, "This branch is not allowed", "lkpBranch");
  }

  // the year has to be one of the company's years
  if (rdgBalance === 1 && !(await getYears(PstrCoID)).includes(lkpYear)) {
    throw new ApiError(400, "This year is not found", "lkpYear");
  }

  const params: YearCloseBalParams = {
    PstrCoID,
    rdgBranch: rdgBranch as 0 | 1,
    lkpBranch,
    rdgBalance: rdgBalance as 0 | 1,
    lkpYear: rdgBalance === 1 ? Number(lkpYear) : 0,
    txtAccountLevel,
    lkpPrintACGroup: lkpPrintACGroup as 0 | 1,
  };

  const { lines, dtpDate, totals } = await getYearCloseBal(params);

  if (lines.length === 0) throw new ApiError(404, "No records found");

  const branchName = allowed.find((b) => b.brId === lkpBranch)?.brName || lkpBranch;
  const txtHeading =
    rdgBalance === 0 ? "Beginning Balance" : `Year Close Balance for the Year ${lkpYear}`;

  return {
    report: {
      txtCoName: await getCompanyName(PstrCoID),
      txtHeading,
      // the old report shows the branch only for One Branch
      txtBranch: rdgBranch === 0 ? `Branch : ${branchName}` : "",
      dtpDate: dtpDate ? ddmmmyyyy(dtpDate) : "",
      txtReportInfo: reportInfo(PstrUserID),
      txtAccountLevel,
      lines,
      totals,
    },
    fileBase: txtHeading,
  };
};

/* =========================================================
   POST /RptFinYearCloseBal/print  -> everything the preview, the printer and the PDF need
========================================================= */

export const getPrintData = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareReport(req);

    return res.status(200).json({ success: true, report, fileBase });
  } catch (error: unknown) {
    return sendError(res, error, "getPrintData");
  }
};

/* =========================================================
   POST /RptFinYearCloseBal/excel  -> the .xlsx file
========================================================= */

export const getExcel = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareReport(req);
    const buffer = await buildYearCloseBalWorkbook(report);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.xlsx"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    return sendError(res, error, "getExcel");
  }
};
