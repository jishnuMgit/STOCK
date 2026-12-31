// controller/Tools/RptVerifyDocAccuracyController.ts
// Utility > Verify Document Accuracy (the old rptVerifyDocAccuracy). Routes are mounted as /RptVerifyDocAccuracy.
import type { Response } from "express";

import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { getCompanyName } from "../../utils/companyName.js";
import { getBranches, getDefaultBranch } from "../../services/Sales/Transaction/stockDocumentPostService.js";
import { getVerifyDocAccuracy, type RdgAccuracy } from "../../services/Tools/RptVerifyDocAccuracyService.js";

const text = (value: unknown) => String(value ?? "").trim();
const pad = (n: number) => String(n).padStart(2, "0");
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// yyyy-mm-dd -> dd-MMM-yyyy, as in the old heading
const ddmmmyyyy = (iso: string) => {
  const [year, month, day] = iso.split("-");
  return `${day}-${MONTHS[Number(month) - 1]}-${year}`;
};

// the old objCommon.ReportInfo: "<user>  dd/mm/yyyy hh:mm"
const reportInfo = (PstrUserID: string) => {
  const d = new Date();

  return `${PstrUserID}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

class ApiError extends Error {
  status: number;
  field?: string;

  constructor(status: number, message: string, field?: string) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

const sendError = (res: Response, error: unknown, what: string) => {
  if (error instanceof ApiError) {
    return res.status(error.status).json({ success: false, message: error.message, field: error.field });
  }

  console.error(`rptVerifyDocAccuracy ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: "Failed to prepare the report",
    error: error instanceof Error ? error.message : String(error),
  });
};

/* =========================================================
   GET /RptVerifyDocAccuracy/lookups   (the old FillCombos)
   -> branches [{ lkpBranch, txtBranchName }] (the user's branches), lkpDefaultBranch
========================================================= */

export const getLookups = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    if (!req.user) throw new ApiError(401, "Authentication required");

    const { CoID: PstrCoID, userId: PstrUserID } = req.user;

    const [branches, lkpDefaultBranch] = await Promise.all([
      getBranches(PstrCoID, PstrUserID),
      getDefaultBranch(PstrCoID, PstrUserID),
    ]);

    return res.status(200).json({
      success: true,
      branches: branches.map((b) => ({ lkpBranch: b.brId, txtBranchName: b.brName })),
      lkpDefaultBranch,
    });
  } catch (error: unknown) {
    return sendError(res, error, "getLookups");
  }
};

/* =========================================================
   POST /RptVerifyDocAccuracy/print   { rdgBranch, lkpBranch, rdgAccuracy, dtpFromDate, dtpToDate }
   -> everything the preview, the printer and the PDF need
========================================================= */

export const getPrintData = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    if (!req.user) throw new ApiError(401, "Authentication required");

    const { CoID: PstrCoID, userId: PstrUserID } = req.user;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const oneBranch = text(body.rdgBranch) === "One";
    const rdgAccuracy: RdgAccuracy = text(body.rdgAccuracy) === "Arithmetic" ? "Arithmetic" : "Posting";
    const dtpFromDate = text(body.dtpFromDate);
    const dtpToDate = text(body.dtpToDate);

    // the checks of the old form (ValidateMe)
    const lkpBranch = oneBranch ? text(body.lkpBranch) : "";

    if (oneBranch) {
      const branches = await getBranches(PstrCoID, PstrUserID);
      if (!branches.some((b) => b.brId === lkpBranch)) throw new ApiError(400, "Please select a 'Branch'", "lkpBranch");
    }

    if (!ISO_DATE.test(dtpFromDate)) throw new ApiError(400, "Please select 'From Date'", "dtpFromDate");
    if (!ISO_DATE.test(dtpToDate)) throw new ApiError(400, "Please select 'To Date'", "dtpToDate");
    if (dtpFromDate > dtpToDate) throw new ApiError(400, "'To Date' should be greater than 'From Date'", "dtpToDate");

    const branches = await getVerifyDocAccuracy({
      PstrCoID,
      PstrUserID,
      lkpBranch,
      dtpFromDate,
      dtpToDate,
      rdgAccuracy,
    });

    if (branches.length === 0) throw new ApiError(404, "Inaccurate documents not found");

    const what =
      rdgAccuracy === "Arithmetic" ? "Verify Document Accuracy In GL" : "Verify Document Posting Accuracy in A/R & A/P";

    return res.status(200).json({
      success: true,
      report: {
        txtCoName: await getCompanyName(PstrCoID),
        txtHeading: `${what} for the Period ${ddmmmyyyy(dtpFromDate)} to ${ddmmmyyyy(dtpToDate)}`,
        txtReportInfo: reportInfo(PstrUserID),
        rdgAccuracy,
        branches,
      },
      fileBase: "Verify Document Accuracy",
    });
  } catch (error: unknown) {
    return sendError(res, error, "getPrintData");
  }
};
