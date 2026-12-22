// controller/Finance/Report/A_RandA_P/RptBalConfirmationController.ts
import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import {
  customerExists,
  getAuditorInfo,
  getBalConfirmation,
  getCompanyHeader,
  getGlGroupId,
  loadHeaderLogo,
  type BalConfirmationMode,
} from "../../../../services/Finance/Report/A_RandA_P/RptBalConfirmationService.js";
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
// STOPGAP (as the other reports): if the session is empty, the values the page sends are used.
const getSession = (req: AuthenticatedRequest): Session => {
  const u = (req.user ?? {}) as Record<string, unknown>;
  const src = { ...(req.query ?? {}), ...(req.body ?? {}) } as Record<string, unknown>;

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

// "<user>  DD/MM/YYYY hh:mm"
const reportInfo = (userId: string) => {
  const d = new Date();
  return `${userId}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "DD/MM/YYYY" -> { d, mo, y } or null when it is not a real date
const parseDMY = (s: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return { d, mo, y };
};

const ACCOUNT_ID_MAX = 12; // VB: @strAccountID / @strGroupID varchar(12)

const MODES: Record<string, BalConfirmationMode> = { customer: 0, gl: 1, all: 2 };

// ------------------------------------------------------------
// POST /api/RptBalConfirmation/print
// body: { mode: "customer" | "all" | "gl",
//         customerId?: string,                (One Customer)
//         glAccountId?: string,               (One GL Account; its GL Account Group is found here and sent to the procedure separately)
//         asOnDate: "DD/MM/YYYY" }
// -> everything the preview / printer / PDF needs: one letter per customer
// ------------------------------------------------------------
export const getPrintData = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { coId, userId, coName: sessionCoName } = getSession(req);
    if (!coId) throw new ApiError(401, "Company not found in session");
    if (!userId) throw new ApiError(401, "User not found in session");

    const body = req.body ?? {};
    const mode = MODES[String(body.mode ?? "")];
    if (mode === undefined) throw new ApiError(400, "Invalid selection");

    const customerId = String(body.customerId ?? "").trim();
    const glAccountId = String(body.glAccountId ?? "").trim();
    const asOnText = String(body.asOnDate ?? "").trim();

    // VB ValidateMe
    if (mode === 0) {
      if (!customerId) throw new ApiError(400, "Please select 'Customer'");
      if (customerId.length > ACCOUNT_ID_MAX) throw new ApiError(400, "Invalid 'Customer'");
      if (!(await customerExists(coId, customerId))) throw new ApiError(400, "Invalid 'Customer'");
    }
    if (mode === 1) {
      if (!glAccountId) throw new ApiError(400, "Please select 'GL Account'");
      if (glAccountId.length > ACCOUNT_ID_MAX) throw new ApiError(400, "Invalid 'GL Account'");
    }
    if (!asOnText) throw new ApiError(400, "Please Select 'As on Date'");
    const asOn = parseDMY(asOnText);
    if (!asOn) throw new ApiError(400, "Date must be DD/MM/YYYY");

    // One GL Account: the GL Account Group ID and the GL Account ID go to the procedure as two parameters
    const glGroupId = mode === 1 ? await getGlGroupId(coId, glAccountId) : "";

    const rows = await getBalConfirmation({
      coId,
      mode,
      customerId: mode === 0 ? customerId : "",
      glGroupId,
      glAccountId: mode === 1 ? glAccountId : "",
      asOnDate: asOnText,
    });

    if (rows.length === 0) throw new ApiError(404, "No records found");

    const [coName, logo, company, auditor] = await Promise.all([
      sessionCoName ? Promise.resolve(sessionCoName) : getCompanyName(coId),
      loadHeaderLogo(coId),
      getCompanyHeader(coId),
      getAuditorInfo(coId),
    ]);

    const d = new Date();
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

    return res.status(200).json({
      success: true,
      report: {
        coName,
        auditor, // { name, email } from Set Auditor Info ("" when not set)
        company, // letterhead: { nameEn, nameAr, addressEn[], addressAr[] }
        logo, // data: URI of Header_<CoID>.jpg ("" when the file is missing)
        asOnDate: `${pad(asOn.d)}-${MONTHS[asOn.mo - 1]}-${asOn.y}`, // dd-MMM-yyyy, as the VB prints it
        currency: "SAR", // as the VB letter
        reportInfo: reportInfo(userId),
        letters: rows,
      },
      fileBase: `BalanceConfirmation_${asOn.y}${pad(asOn.mo)}${pad(asOn.d)}_${stamp}`,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error("rptBalConfirmation getPrintData error:", error);
    return res.status(500).json({ success: false, message: "Failed to prepare the report" });
  }
};
