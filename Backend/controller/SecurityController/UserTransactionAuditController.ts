import { Response } from "express";

import type { AuthenticatedRequest } from "../../middleware/authMiddleware.js";
import { hasButtonRight } from "../../utils/buttonRights.js";
import { getUserStatus, idleUserMessage } from "../../validators/common.js";
import { getUserAuditCompanyNameService } from "../../services/SecurityServices/userAuditService.js";
import { getUserTransactionAuditListService } from "../../services/SecurityServices/userTransactionAuditService.js";
import { buildUserAuditWorkbook } from "../../services/SecurityServices/userAuditExcel.js";
import { mapRows, userAuditGridKeys } from "../../utils/responseKeys.js";

// dbo.tblmenu fmenuid of the User Transaction Audit page (its button is Print, letter P)
const MENU_ID = "9305";

/* =========================================================
   THE REPORT (what Print and the Excel download share)
   The same body and the same checks: idle user, the Document No./Key ID, the Print right.
   The logged-in user comes from the SESSION.
========================================================= */

type PreparedAudit =
  | {
      ok: true;
      companyName: string;
      // the line under the company name
      heading: string;
      data: ReturnType<typeof mapRows>;
      // "<user>  dd/mm/yyyy hh:mm"
      reportInfo: string;
    }
  | { ok: false; status: number; body: Record<string, unknown> };

const stop = (status: number, message: string, field?: string): PreparedAudit => ({
  ok: false,
  status,
  body: { success: false, message, field },
});

const prepareAudit = async (req: AuthenticatedRequest): Promise<PreparedAudit> => {
  const { PstrCoID } = req.body;
  const txtDocumentNo = String(req.body.txtDocumentNo ?? "").trim();

  if (!PstrCoID) return stop(400, "Company ID is required");
  if (!req.user) return stop(401, "Authentication required");
  if (!(await getUserStatus(req.user.userId))) return stop(403, idleUserMessage(req.user.userId), "txtDocumentNo");
  if (txtDocumentNo === "") return stop(400, "Please input 'Document No./Key ID'", "txtDocumentNo");

  // getting the report is the Print button: it needs the Print right
  if (!(await hasButtonRight(req.user, MENU_ID, "P"))) return stop(403, "You do not have permission to Print.", "btnPrint");

  const data = await getUserTransactionAuditListService({
    PstrCoID: String(PstrCoID),
    txtDocumentNo,
    PstrUserID: req.user.userId,
  });

  // one number found = that number as it is saved; several = what was typed
  const found = new Set(data.map((row) => String(row.fdocno ?? "").trim().toUpperCase()));

  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");

  return {
    ok: true,
    companyName: await getUserAuditCompanyNameService(String(PstrCoID)),
    heading: `User Transaction Audit For ${found.size === 1 ? String(data[0].fdocno).trim() : txtDocumentNo.toUpperCase()}`,
    data: mapRows(data, userAuditGridKeys),
    reportInfo: `${req.user.userId}  ${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
};

const failed = (res: Response, where: string, message: string, error: unknown): Response => {
  console.error(`${where} error:`, error);

  return res.status(500).json({ success: false, message, error: error instanceof Error ? error.message : String(error) });
};

/* =========================================================
   GET THE REPORT ROWS (the Print)
========================================================= */

export const getUserTransactionAuditList = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const prepared = await prepareAudit(req);

    if (!prepared.ok) return res.status(prepared.status).json(prepared.body);

    return res.status(200).json({
      success: true,
      txtCompanyName: prepared.companyName,
      txtReportInfo: prepared.reportInfo,
      txtHeading: prepared.heading,
      data: prepared.data,
    });
  } catch (error: unknown) {
    return failed(res, "getUserTransactionAuditList", "Failed to load the user transaction audit", error);
  }
};

/* =========================================================
   DOWNLOAD THE EXCEL FILE (the Download button of the Print Preview)
========================================================= */

export const downloadUserTransactionAuditExcel = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const prepared = await prepareAudit(req);

    if (!prepared.ok) return res.status(prepared.status).json(prepared.body);

    const buffer = await buildUserAuditWorkbook({
      companyName: prepared.companyName,
      txtHeading: prepared.heading,
      dtpFromDate: "",
      dtpToDate: "",
      reportInfo: prepared.reportInfo,
      rows: prepared.data as unknown as Parameters<typeof buildUserAuditWorkbook>[0]["rows"],
    });

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="UserTransactionAudit.xlsx"');
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    return failed(res, "downloadUserTransactionAuditExcel", "Failed to create the User Transaction Audit Excel file", error);
  }
};
