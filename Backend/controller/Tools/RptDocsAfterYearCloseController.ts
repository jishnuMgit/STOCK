// controller/Tools/RptDocsAfterYearCloseController.ts
// Utility > Documents After Year Close (the old rptDocAfterYearClose). Routes are mounted as /RptDocsAfterYearClose.
import type { Response } from "express";

import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { getCompanyName } from "../../utils/companyName.js";
import { getBranches, getDefaultBranch } from "../../services/Sales/Transaction/stockDocumentPostService.js";
import {
  getDocsAfterYearClose,
  getDocsAfterYearCloseYears,
} from "../../services/Tools/RptDocsAfterYearCloseService.js";
import {
  buildDocsAfterYearCloseWorkbook,
  type DocsAfterYearCloseReport,
} from "../../services/Tools/RptDocsAfterYearCloseExcel.js";

const text = (value: unknown) => String(value ?? "").trim();
const pad = (n: number) => String(n).padStart(2, "0");
const FILE_BASE = "Documents After Year Close";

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

  console.error(`rptDocsAfterYearClose ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: "Failed to prepare the report",
    error: error instanceof Error ? error.message : String(error),
  });
};

/* =========================================================
   GET /RptDocsAfterYearClose/lookups   (the old FillCombos)
   -> branches [{ lkpBranch, txtBranchName }] (the user's branches), lkpDefaultBranch,
      years [{ lkpBranch, lkpYear, txtStatus }] (the years of those branches)
========================================================= */

export const getLookups = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    if (!req.user) throw new ApiError(401, "Authentication required");

    const { CoID: PstrCoID, userId: PstrUserID } = req.user;

    const [branches, lkpDefaultBranch, years] = await Promise.all([
      getBranches(PstrCoID, PstrUserID),
      getDefaultBranch(PstrCoID, PstrUserID),
      getDocsAfterYearCloseYears(PstrCoID),
    ]);

    return res.status(200).json({
      success: true,
      branches: branches.map((b) => ({ lkpBranch: b.brId, txtBranchName: b.brName })),
      lkpDefaultBranch,
      years: years.filter((y) => branches.some((b) => b.brId === y.lkpBranch)),
    });
  } catch (error: unknown) {
    return sendError(res, error, "getLookups");
  }
};

/* =========================================================
   THE REPORT: the checks of the old form, then the data. Print and Excel share it.
   { rdgBranch, lkpBranch, lkpYear }
========================================================= */

const prepareReport = async (req: AuthenticatedRequest): Promise<DocsAfterYearCloseReport> => {
  if (!req.user) throw new ApiError(401, "Authentication required");

  const { CoID: PstrCoID, userId: PstrUserID } = req.user;
  const body = (req.body ?? {}) as Record<string, unknown>;

  const oneBranch = text(body.rdgBranch) === "One";
  const lkpBranch = oneBranch ? text(body.lkpBranch) : "";
  const lkpYear = text(body.lkpYear);

  const userBranches = await getBranches(PstrCoID, PstrUserID);

  if (oneBranch && !userBranches.some((b) => b.brId === lkpBranch)) {
    throw new ApiError(400, "Please select a 'Branch'", "lkpBranch");
  }

  const years = await getDocsAfterYearCloseYears(PstrCoID);
  const yearFound = years.some(
    (y) => y.lkpYear === lkpYear && (oneBranch ? y.lkpBranch === lkpBranch : userBranches.some((b) => b.brId === y.lkpBranch))
  );

  if (!yearFound) throw new ApiError(400, "Please select a 'Year'", "lkpYear");

  const branches = await getDocsAfterYearClose({ PstrCoID, PstrUserID, lkpBranch, lkpYear });

  if (branches.length === 0) throw new ApiError(404, "Documents not found");

  return {
    txtCoName: await getCompanyName(PstrCoID),
    txtHeading: `Documents Entered/Posted After Closing the Year ${lkpYear}`,
    txtReportInfo: reportInfo(PstrUserID),
    branches,
  };
};

/* =========================================================
   POST /RptDocsAfterYearClose/print  -> everything the preview, the printer and the PDF need
========================================================= */

export const getPrintData = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const report = await prepareReport(req);

    return res.status(200).json({ success: true, report, fileBase: FILE_BASE });
  } catch (error: unknown) {
    return sendError(res, error, "getPrintData");
  }
};

/* =========================================================
   POST /RptDocsAfterYearClose/excel  -> the .xlsx file
========================================================= */

export const getExcel = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const buffer = await buildDocsAfterYearCloseWorkbook(await prepareReport(req));

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${FILE_BASE}.xlsx"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    return sendError(res, error, "getExcel");
  }
};
