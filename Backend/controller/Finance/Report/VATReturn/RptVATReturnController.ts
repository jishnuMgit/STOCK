import { Response } from "express";

import type { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import { getCompanyName } from "../../../../utils/companyName.js";
import {
  getBranches,
  getDefaultBranch,
  getVATReturn,
  getVATSubmission,
  type VATReturnParams,
  type VATSubmissionParams,
} from "../../../../services/Finance/Report/VATReturn/rptVATReturnService.js";
import {
  buildVATReturnWorkbook,
  buildVATSubmissionWorkbook,
  type VATReturnReport,
  type VATSubmissionReport,
} from "../../../../services/Finance/Report/VATReturn/rptVATReturnExcel.js";

// The VAT Return report screen (Finance > Reports > VAT Return), the old "VAT Submission". Sales and Purchase,
// Detail and Summary. The logged-in company and user come from the SESSION
// (authenticate), never from the request.
//
// The keys are the element ids of the page:
//   rdgBranch      0 One Branch, 1 All Branch
//   lkpBranch      the branch (One Branch)
//   rdgSOrP        0 Sales, 1 Purchase
//   dtpFromDate    yyyy-mm-dd
//   dtpToDate      yyyy-mm-dd
//   rdgDetOrSum    0 Detail, 1 Summary
// and, in the lookups:
//   txtBranchName, lkpDefaultBranch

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

// yyyy-mm-dd that is a real date
const isRealDate = (value: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;

  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));

  return (
    d.getFullYear() === Number(m[1]) &&
    d.getMonth() === Number(m[2]) - 1 &&
    d.getDate() === Number(m[3])
  );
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

  console.error(`rptVATReturn ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: "Failed to prepare the report",
    error: error instanceof Error ? error.message : String(error),
  });
};

/* =========================================================
   GET /RptVATReturn/lookups
   -> branches [{ lkpBranch, txtBranchName }], lkpDefaultBranch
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

    const [branches, defaultBranch] = await Promise.all([
      getBranches(PstrCoID, PstrUserID),
      getDefaultBranch(PstrCoID, PstrUserID),
    ]);

    return res.status(200).json({
      success: true,
      branches: branches.map((b) => ({ lkpBranch: b.brId, txtBranchName: b.brName })),
      lkpDefaultBranch: defaultBranch,
    });
  } catch (error: unknown) {
    return sendError(res, error, "getLookups");
  }
};

/* =========================================================
   THE REPORT: the checks of the screen, then the data. Print and Excel share it.
========================================================= */

type Prepared = { report: VATReturnReport; fileBase: string };

const prepareReport = async (req: AuthenticatedRequest): Promise<Prepared> => {
  if (!req.user) throw new ApiError(401, "Authentication required");

  const { CoID: PstrCoID, userId: PstrUserID } = req.user;
  const body = req.body ?? {};

  const rdgBranch = Number(body.rdgBranch);
  const rdgDetOrSum = Number(body.rdgDetOrSum);
  const lkpBranch = String(body.lkpBranch ?? "").trim();
  const rdgSOrP = Number(body.rdgSOrP);
  const dtpFromDate = String(body.dtpFromDate ?? "").trim();
  const dtpToDate = String(body.dtpToDate ?? "").trim();

  // ---- the checks, in the order of the screen ----
  if (![0, 1].includes(rdgBranch)) throw new ApiError(400, "Please select 'Branch'", "rdgBranch");

  if (rdgBranch === 0 && lkpBranch === "") {
    throw new ApiError(400, "Please select a 'Branch'", "lkpBranch");
  }

  if (![0, 1].includes(rdgSOrP)) throw new ApiError(400, "Please select 'Sales' or 'Purchase'", "rdgSOrP");

  if (dtpFromDate === "") throw new ApiError(400, "Please select 'From Date'", "dtpFromDate");
  if (!isRealDate(dtpFromDate)) {
    throw new ApiError(400, "'From Date' is not a valid date", "dtpFromDate");
  }

  if (dtpToDate === "") throw new ApiError(400, "Please select 'To Date'", "dtpToDate");
  if (!isRealDate(dtpToDate)) {
    throw new ApiError(400, "'To Date' is not a valid date", "dtpToDate");
  }

  // yyyy-mm-dd texts compare as dates
  if (dtpFromDate > dtpToDate) {
    throw new ApiError(400, "'To Date' should be greater than or equal to 'From Date'", "dtpToDate");
  }

  if (dtpFromDate.slice(0, 4) !== dtpToDate.slice(0, 4)) {
    throw new ApiError(400, "'From Date' and 'To Date' should be in the same year", "dtpToDate");
  }

  if (![0, 1].includes(rdgDetOrSum)) {
    throw new ApiError(400, "Please select 'Detail' or 'Summary'", "rdgDetOrSum");
  }

  // the branch must be one the user has a right to
  const allowed = await getBranches(PstrCoID, PstrUserID);
  const allowedIds = allowed.map((b) => b.brId);

  if (rdgBranch === 0 && !allowedIds.includes(lkpBranch)) {
    throw new ApiError(403, "This branch is not allowed", "lkpBranch");
  }

  const params: VATReturnParams = {
    PstrCoID,
    rdgBranch: rdgBranch as 0 | 1,
    lkpBranch,
    // All Branch: the branches the user has a right to - never a branch the user may not see
    userBranches: allowedIds,
    rdgSOrP: rdgSOrP as 0 | 1,
    rdgDetOrSum: rdgDetOrSum as 0 | 1,
    dtpFromDate,
    dtpToDate,
  };

  const { groups, breakdown, totals } = await getVATReturn(params);

  if (groups.length === 0) throw new ApiError(404, "No records found");

  const side = rdgSOrP === 0 ? "Sales" : "Purchase";
  const kind = rdgDetOrSum === 0 ? "Detail" : "Summary";

  return {
    report: {
      txtCoName: await getCompanyName(PstrCoID),
      // the old heading, with the screen's name
      txtHeading: `VAT Return (${side}) For The Period ${ddmmmyyyy(dtpFromDate)} To ${ddmmmyyyy(dtpToDate)}`,
      // "Branch : X" for one branch, nothing for All Branch
      txtBranch:
        rdgBranch === 0 ? `Branch : ${allowed.find((b) => b.brId === lkpBranch)?.brName || lkpBranch}` : "",
      txtReportInfo: reportInfo(PstrUserID),
      rdgSOrP: rdgSOrP as 0 | 1,
      rdgDetOrSum: rdgDetOrSum as 0 | 1,
      groups,
      breakdown,
      totals,
    },
    fileBase: `VAT Return ${side} ${kind} ${ddmmmyyyy(dtpFromDate)} to ${ddmmmyyyy(dtpToDate)}`,
  };
};

/* =========================================================
   POST /RptVATReturn/print  -> everything the preview, the printer and the PDF need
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
   POST /RptVATReturn/excel  -> the .xlsx file
========================================================= */

export const getExcel = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareReport(req);
    const buffer = await buildVATReturnWorkbook(report);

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

/* =========================================================
   THE SUBMISSION: the branch and the period only (the old one takes no notice of Sales / Purchase or Detail / Summary)
   POST /RptVATReturn/submission        -> the preview, the printer and the PDF
   POST /RptVATReturn/submissionExcel   -> the .xlsx file
========================================================= */

const prepareSubmission = async (
  req: AuthenticatedRequest
): Promise<{ report: VATSubmissionReport; fileBase: string }> => {
  if (!req.user) throw new ApiError(401, "Authentication required");

  const { CoID: PstrCoID, userId: PstrUserID } = req.user;
  const body = req.body ?? {};

  const rdgBranch = Number(body.rdgBranch);
  const lkpBranch = String(body.lkpBranch ?? "").trim();
  const dtpFromDate = String(body.dtpFromDate ?? "").trim();
  const dtpToDate = String(body.dtpToDate ?? "").trim();

  if (![0, 1].includes(rdgBranch)) throw new ApiError(400, "Please select 'Branch'", "rdgBranch");
  if (rdgBranch === 0 && lkpBranch === "") throw new ApiError(400, "Please select a 'Branch'", "lkpBranch");

  if (!isRealDate(dtpFromDate)) throw new ApiError(400, "Please select 'From Date'", "dtpFromDate");
  if (!isRealDate(dtpToDate)) throw new ApiError(400, "Please select 'To Date'", "dtpToDate");

  if (dtpFromDate > dtpToDate) {
    throw new ApiError(400, "'To Date' should be greater than or equal to 'From Date'", "dtpToDate");
  }

  if (dtpFromDate.slice(0, 4) !== dtpToDate.slice(0, 4)) {
    throw new ApiError(400, "'From Date' and 'To Date' should be in the same year", "dtpToDate");
  }

  const allowed = await getBranches(PstrCoID, PstrUserID);
  const allowedIds = allowed.map((b) => b.brId);

  if (rdgBranch === 0 && !allowedIds.includes(lkpBranch)) {
    throw new ApiError(403, "This branch is not allowed", "lkpBranch");
  }

  const params: VATSubmissionParams = {
    PstrCoID,
    rdgBranch: rdgBranch as 0 | 1,
    lkpBranch,
    userBranches: allowedIds,
    dtpFromDate,
    dtpToDate,
  };

  const rows = await getVATSubmission(params);

  // nothing but zeros: there is nothing to report
  if (!rows.some((r) => r.txtAmtExVat || r.txtVatAmt)) throw new ApiError(404, "No records found");

  const period = `${ddmmmyyyy(dtpFromDate)} To ${ddmmmyyyy(dtpToDate)}`;

  return {
    report: {
      txtCoName: await getCompanyName(PstrCoID),
      txtHeading: `VAT Submission For The Period ${period}`,
      txtBranch:
        rdgBranch === 0 ? `Branch : ${allowed.find((b) => b.brId === lkpBranch)?.brName || lkpBranch}` : "",
      txtReportInfo: reportInfo(PstrUserID),
      rows,
    },
    fileBase: `VAT Submission ${ddmmmyyyy(dtpFromDate)} to ${ddmmmyyyy(dtpToDate)}`,
  };
};

export const getSubmissionData = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareSubmission(req);

    return res.status(200).json({ success: true, report, fileBase });
  } catch (error: unknown) {
    return sendError(res, error, "getSubmissionData");
  }
};

export const getSubmissionExcel = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareSubmission(req);
    const buffer = await buildVATSubmissionWorkbook(report);

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.xlsx"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    return sendError(res, error, "getSubmissionExcel");
  }
};
