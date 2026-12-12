// controller/Finance/Report/GeneralLedger/RptGLGroupController.ts
import { Response } from "express";
import { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import {
  getUserBranches,
  getAccountGroups,
  getGLGroup,
} from "../../../../services/Finance/Report/GeneralLedger/RptGLGroupService.js";
import {
  buildGLGroupWorkbook,
  type GLGroupReport,
  type GLGroupTotals,
} from "../../../../services/Finance/Report/GeneralLedger/RptGLGroupExcel.js";
import { getCompanyName } from "../../../../utils/companyName.js";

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

// "<user>  dd/mm/yyyy hh:mm" - bottom right of every page
const reportInfo = (userId: string) => {
  const d = new Date();
  return `${userId}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// "DD/MM/YYYY" -> { d, mo, y, time } or null when it is not a real date
const parseDMY = (s: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
    return null;
  }
  return { d, mo, y, time: dt.getTime() };
};

// dd-MMM-yyyy
const dmmy = (x: { d: number; mo: number; y: number }) =>
  `${pad(x.d)}-${MONTHS[x.mo - 1]}-${x.y}`;

const round2 = (n: number) => Number(n.toFixed(2));

// HHMMSS - keeps every download's name different from a file still open
const timeStamp = () => {
  const d = new Date();
  return `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
};

// ------------------------------------------------------------
// VB ValidateMe + the data of the report. Used by Print and Excel.
// ------------------------------------------------------------
type Prepared = { report: GLGroupReport; fileName: string };

const prepareReport = async (req: AuthenticatedRequest): Promise<Prepared> => {
  const { coId, userId, coName: sessionCoName } = getSession(req);
  if (!coId) throw new ApiError(401, "Company not found in session");
  if (!userId) throw new ApiError(401, "User not found in session");

  const body = req.body ?? {};
  const allBranches = body.allBranches === true;
  const branchId = String(body.branchId ?? "").trim();
  const accountGroupId = String(body.accountGroupId ?? "").trim();
  const period = body.period === true;
  const fromText = String(body.fromDate ?? "").trim();
  const toText = String(body.toDate ?? "").trim();
  const postStatus = Number(body.postStatus ?? 2);
  const print0Bal = body.print0Bal === true;

  if (!allBranches && !branchId) {
    throw new ApiError(400, "Please select a 'Branch'");
  }
  if (!accountGroupId) {
    throw new ApiError(400, "Please select an 'Account Group ID'");
  }
  if (!fromText) {
    throw new ApiError(400, period ? "Please select 'From Date'" : "Please select 'As On Date'");
  }

  const from = parseDMY(fromText);
  if (!from) {
    throw new ApiError(400, `${period ? "From Date" : "As On Date"} must be DD/MM/YYYY`);
  }

  let to = from;
  if (period) {
    if (!toText) throw new ApiError(400, "Please select 'To Date'");
    const parsed = parseDMY(toText);
    if (!parsed) throw new ApiError(400, "To Date must be DD/MM/YYYY");
    to = parsed;

    if (from.y !== to.y) {
      throw new ApiError(400, "'From Date' and 'To Date' must be in the same year");
    }
    if (from.time > to.time) {
      throw new ApiError(400, "'To Date' should be greater than 'From Date'");
    }
  }

  if (![0, 1, 2].includes(postStatus)) {
    throw new ApiError(400, "Invalid 'Post Status'");
  }

  // a branch may only be one the user has
  let branchName = "";
  if (!allBranches) {
    const branches = await getUserBranches(coId, userId);
    const branch = branches.find((b) => b.brId === branchId);
    if (!branch) throw new ApiError(403, "This branch is not allowed");
    branchName = branch.brName;
  }

  // the account must be one of the company's account groups
  const groups = await getAccountGroups(coId);
  const group = groups.find((g) => g.accountId === accountGroupId);
  if (!group) throw new ApiError(400, "Invalid 'Account Group ID'");

  const data = await getGLGroup({
    coId,
    allBranches,
    branchId,
    accountGroupId,
    period,
    fromDate: fromText,
    toDate: toText,
    postStatus: postStatus as 0 | 1 | 2,
    print0Bal,
  });

  if (data.rows.length === 0) throw new ApiError(404, "No records found");

  // VB report: the Balance column is a running total of the rows' closing (Dr +, Cr -)
  let running = 0;
  const rows = data.rows.map((r) => {
    running += r.closing;
    return {
      accountId: r.accountId,
      accountName: r.accountName,
      opening: r.opening,
      debit: r.debit,
      credit: r.credit,
      balance: round2(running),
    };
  });

  const totals: GLGroupTotals = {
    opening: round2(data.rows.reduce((s, r) => s + r.opening, 0)),
    debit: round2(data.rows.reduce((s, r) => s + r.debit, 0)),
    credit: round2(data.rows.reduce((s, r) => s + r.credit, 0)),
    balance: round2(running),
  };

  const coName = sessionCoName || (await getCompanyName(coId));

  const heading = period
    ? `General Ledger  Group For The Period ${dmmy(from)} To ${dmmy(to)}`
    : `General Ledger  Group As On ${dmmy(from)}`;

  const fileDates = period
    ? `${from.y}${pad(from.mo)}${pad(from.d)}_${to.y}${pad(to.mo)}${pad(to.d)}`
    : `${from.y}${pad(from.mo)}${pad(from.d)}`;

  return {
    report: {
      coName,
      heading,
      branch: allBranches ? "" : `Branch : ${branchName}`,
      group: `Account Group :  ${group.accountId}        ${group.accountName}`,
      reportInfo: reportInfo(userId),
      period,
      rows,
      totals,
    },
    fileName: `GLGroup_${accountGroupId}_${fileDates}_${timeStamp()}.xlsx`,
  };
};

const sendError = (res: Response, error: unknown, what: string) => {
  if (error instanceof ApiError) {
    return res
      .status(error.status)
      .json({ success: false, message: error.message });
  }
  console.error(`rptGLGroup ${what} error:`, error);
  return res
    .status(500)
    .json({ success: false, message: "Failed to prepare the report" });
};

// ------------------------------------------------------------
// GET /api/RptGLGroup/lookups  -> the user's branches + the account groups
// ------------------------------------------------------------
export const getLookups = async (req: AuthenticatedRequest, res: Response) => {
  const { coId, userId } = getSession(req);
  if (!coId) {
    return res
      .status(401)
      .json({ success: false, message: "Company not found in session" });
  }
  if (!userId) {
    return res
      .status(401)
      .json({ success: false, message: "User not found in session" });
  }

  try {
    const [branches, accountGroups] = await Promise.all([
      getUserBranches(coId, userId),
      getAccountGroups(coId),
    ]);
    return res.status(200).json({ success: true, branches, accountGroups });
  } catch (error) {
    console.error("rptGLGroup getLookups error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to load the lookups" });
  }
};

// ------------------------------------------------------------
// POST /api/RptGLGroup/print
// body: { allBranches: boolean, branchId?: string, accountGroupId: string,
//         period: boolean (false = As On Date),
//         fromDate: "DD/MM/YYYY" (the As On Date when period is false),
//         toDate?: "DD/MM/YYYY",
//         postStatus: 0 not posted | 1 posted | 2 all,
//         print0Bal: boolean }
// -> everything the printed page needs
// ------------------------------------------------------------
export const getPrintData = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { report } = await prepareReport(req);
    return res.status(200).json({ success: true, report });
  } catch (error) {
    return sendError(res, error, "getPrintData");
  }
};

// ------------------------------------------------------------
// POST /api/RptGLGroup/excel  (same body as /print) -> the .xlsx file
// ------------------------------------------------------------
export const getExcel = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { report, fileName } = await prepareReport(req);
    const buffer = await buildGLGroupWorkbook(report);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
    return res.status(200).send(buffer);
  } catch (error) {
    return sendError(res, error, "getExcel");
  }
};
