import { Response } from "express";

import type { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import { getUserStatus, idleUserMessage } from "../../../../validators/common.js";
import {
  getCSBeginningBalanceListService,
  type CSBeginningBalanceListReport,
} from "../../../../services/Finance/Transaction/CSBeginningBalanceList/csBeginningBalanceListService.js";
import { buildCSBeginningBalanceListWorkbook } from "../../../../services/Finance/Transaction/CSBeginningBalanceList/csBeginningBalanceListExcel.js";
import {
  mapRows,
  mapKeys,
  csBeginningBalanceListHeaderKeys,
  csBeginningBalanceListLineKeys,
} from "../../../../utils/responseKeys.js";

const serverError = (res: Response, name: string, message: string, error: unknown): Response => {
  console.error(`${name} (C/S beginning balance list) error:`, error);

  return res.status(500).json({ success: false, message, error: error instanceof Error ? error.message : String(error) });
};

const pad = (n: number) => String(n).padStart(2, "0");

// "<user>  dd/mm/yyyy hh:mm" - "Printed By : ..." on the print
const reportInfoOf = (userId: string): string => {
  const d = new Date();

  return `${userId}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

type PreparedPrint =
  | { ok: true; report: CSBeginningBalanceListReport; reportInfo: string }
  | { ok: false; status: number; body: Record<string, unknown> };

// the checks and the data of Print and Excel. rdgAccount: "One" customer/supplier, a "Range" of them, or "All"
const preparePrint = async (req: AuthenticatedRequest): Promise<PreparedPrint> => {
  const PstrCoID = String(req.body.PstrCoID ?? "");
  const rdgCS = String(req.body.rdgCS ?? "");
  const rdgAccount = String(req.body.rdgAccount ?? "");
  const lkpCSAccountID = String(req.body.lkpCSAccountID ?? "");
  const lkpFromCSAccountID = String(req.body.lkpFromCSAccountID ?? "");
  const lkpToCSAccountID = String(req.body.lkpToCSAccountID ?? "");
  const party = rdgCS === "S" ? "Supplier" : "Customer";

  const stop = (status: number, message: string, field?: string): PreparedPrint => ({
    ok: false,
    status,
    body: { success: false, message, ...(field ? { field } : {}) },
  });

  if (!PstrCoID) return stop(400, "Company ID is required");
  if (!req.user) return stop(401, "Authentication required");
  if (rdgCS !== "C" && rdgCS !== "S") return stop(400, "Please select 'Customer' or 'Supplier'", "rdgCS");

  if (rdgAccount !== "One" && rdgAccount !== "Range" && rdgAccount !== "All") {
    return stop(400, `Please select One, Range or All ${party}`, "rdgAccount");
  }
  if (rdgAccount === "One" && !lkpCSAccountID) return stop(400, `Please select '${party}'`, "lkpCSAccountID");
  if (rdgAccount === "Range" && !lkpFromCSAccountID) return stop(400, `Please select 'From ${party} ID'`, "lkpFromCSAccountID");
  if (rdgAccount === "Range" && !lkpToCSAccountID) return stop(400, `Please select 'To ${party} ID'`, "lkpToCSAccountID");

  if (!(await getUserStatus(req.user.userId))) return stop(403, idleUserMessage(req.user.userId));

  const [fromId, toId] =
    rdgAccount === "One" ? [lkpCSAccountID, lkpCSAccountID]
    : rdgAccount === "Range" ? [lkpFromCSAccountID, lkpToCSAccountID]
    : ["", ""];

  const report = await getCSBeginningBalanceListService(PstrCoID, rdgCS, fromId, toId);

  if (report.lines.length === 0) return stop(404, `No ${party} found`, "rdgAccount");

  return { ok: true, report, reportInfo: reportInfoOf(req.user.userId) };
};

export const printBeginningBalanceList = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const prepared = await preparePrint(req);

    if (!prepared.ok) return res.status(prepared.status).json(prepared.body);

    return res.status(200).json({
      success: true,
      header: {
        ...mapKeys(prepared.report.header, csBeginningBalanceListHeaderKeys),
        txtReportInfo: prepared.reportInfo,
      },
      data: mapRows(prepared.report.lines, csBeginningBalanceListLineKeys),
    });
  } catch (error: unknown) {
    return serverError(res, "printBeginningBalanceList", "Failed to load the Beginning Balance List", error);
  }
};

export const downloadBeginningBalanceListExcel = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const prepared = await preparePrint(req);

    if (!prepared.ok) return res.status(prepared.status).json(prepared.body);

    const buffer = await buildCSBeginningBalanceListWorkbook(prepared.report, prepared.reportInfo);

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="CSBeginningBalanceList.xlsx"');
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    return serverError(res, "downloadBeginningBalanceListExcel", "Failed to create the Beginning Balance List Excel file", error);
  }
};
