import { Request, Response } from "express";

import type { ReceiptContext } from "../../middleware/receiptContext.js";
import {
  getAuditorInfoService,
  updateAuditorInfoService,
} from "../../services/SettingServices/setAuditorInfoService.js";

const NAME_MAX = 100; // dbo.tblcompany.fauditorname varchar(100)
const EMAIL_MAX = 50; // dbo.tblcompany.fauditoremail varchar(50)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* =========================================================
   GET AUDITOR INFO of the logged-in company (prefill the form)
   The company always comes from the session (x-co-id header via
   requireReceiptContext), never from the request body.
========================================================= */

export const getAuditorInfo = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const coId = (res.locals.ctx as ReceiptContext).pstrCoID;

    const data = await getAuditorInfoService(coId);

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    return res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    console.error("getAuditorInfo error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load auditor info",
    });
  }
};

/* =========================================================
   SAVE AUDITOR INFO of the logged-in company only
========================================================= */

export const saveAuditorInfo = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const coId = (res.locals.ctx as ReceiptContext).pstrCoID;
    const auditorName = String(req.body?.txtAuditorName ?? "").trim();
    const auditorEmail = String(req.body?.txtAuditorEmail ?? "").trim();

    const fail = (status: number, message: string, field?: string) =>
      res.status(status).json({ success: false, message, field });

    if (auditorName.length > NAME_MAX)
      return fail(400, `'Auditor Name' can be at most ${NAME_MAX} characters`, "txtAuditorName");
    if (auditorEmail.length > EMAIL_MAX)
      return fail(400, `'Auditor Email' can be at most ${EMAIL_MAX} characters`, "txtAuditorEmail");
    if (auditorEmail && !EMAIL_RE.test(auditorEmail))
      return fail(400, "Please enter a valid 'Auditor Email'", "txtAuditorEmail");

    const updated = await updateAuditorInfoService(coId, auditorName, auditorEmail);

    if (!updated) return fail(404, "Company not found");

    return res.status(200).json({
      success: true,
      message: "Set Auditor Info saved successfully",
    });
  } catch (error: unknown) {
    console.error("saveAuditorInfo error:", error);

    return res.status(500).json({
      success: false,
      message: "Auditor info could not be saved",
    });
  }
};
