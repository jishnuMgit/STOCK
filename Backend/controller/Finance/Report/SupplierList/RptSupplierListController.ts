// controller/Finance/Report/SupplierList/RptSupplierListController.ts
import { Response } from "express";
import { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import {
  getSupplierReport,
  type SupplierListFormat,
} from "../../../../services/Finance/Report/SupplierList/RptSupplierListService.js";
import {
  buildSupplierListWorkbook,
  type SupplierListReport,
} from "../../../../services/Finance/Report/SupplierList/RptSupplierListExcel.js";
// the company name lookup is shared with the other reports
import { getCompanyName } from "../../../../services/Finance/Report/ChartOfAccount/RptChartOfAccountService.js";

type Session = { coId: string; userId: string; coName: string };

const pick = (...values: unknown[]): string => {
  for (const v of values) {
    const s = String(v ?? "").trim();
    if (s !== "") return s;
  }
  return "";
};

// Company and user come from the logged-in user (auth middleware).
// STOPGAP: if the session is empty, the values the page sends are used.
const getSession = (req: AuthenticatedRequest): Session => {
  const u = (req.user ?? {}) as Record<string, unknown>;
  const src = { ...(req.query ?? {}), ...(req.body ?? {}) } as Record<
    string,
    unknown
  >;

  return {
    coId: pick(u.CoID, u.coId, u.CoId, u.coID, src.coId),
    userId: pick(u.userId, u.UserID, u.userID, u.UserId, src.userId),
    coName: pick(u.CoName, u.coName, src.coName),
  };
};

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

// VB objCommon.ReportInfo - assumed: "<user>  DD-MM-YYYY hh:mm"
const reportInfo = (userId: string) => {
  const d = new Date();
  return `${userId}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// The data of the report. Used by Print (preview / printer / PDF) and Excel.
type Prepared = { report: SupplierListReport; fileBase: string };

const prepareReport = async (req: AuthenticatedRequest): Promise<Prepared> => {
  const { coId, userId, coName: sessionCoName } = getSession(req);
  if (!coId) throw new ApiError(401, "Company not found in session");
  if (!userId) throw new ApiError(401, "User not found in session");

  const format = Number(req.body?.format);
  if (format !== 1 && format !== 2) {
    throw new ApiError(400, "Select Format 1 or Format 2");
  }

  const coName = sessionCoName || (await getCompanyName(coId));
  const { columns, rows } = await getSupplierReport(
    coId,
    userId,
    format as SupplierListFormat,
  );

  if (rows.length === 0) throw new ApiError(400, "No suppliers found");

  // date + time, so a new download never has the name of a file that is still open
  const d = new Date();
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

  return {
    report: {
      coName,
      heading: "Supplier List",
      reportInfo: reportInfo(userId),
      format: format as SupplierListFormat,
      columns,
      rows,
    },
    fileBase: `SupplierList_Format${format}_${stamp}`,
  };
};

const sendError = (res: Response, error: unknown, what: string) => {
  if (error instanceof ApiError) {
    return res
      .status(error.status)
      .json({ success: false, message: error.message });
  }
  console.error(`rptSupplierList ${what} error:`, error);
  // the database message is included so a missing procedure / column is easy to see
  const detail = error instanceof Error ? error.message : String(error);
  return res
    .status(500)
    .json({ success: false, message: `Failed to prepare the report: ${detail}` });
};

// POST /api/RptSupplierList/print   body: { format: 1 | 2 }
export const getPrintData = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { report, fileBase } = await prepareReport(req);
    return res.status(200).json({ success: true, report, fileBase });
  } catch (error) {
    return sendError(res, error, "getPrintData");
  }
};

// POST /api/RptSupplierList/excel  (same body as /print) -> the .xlsx file
export const getExcel = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { report, fileBase } = await prepareReport(req);
    const buffer = await buildSupplierListWorkbook(report);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileBase}.xlsx"`,
    );
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
    return res.status(200).send(buffer);
  } catch (error) {
    return sendError(res, error, "getExcel");
  }
};
