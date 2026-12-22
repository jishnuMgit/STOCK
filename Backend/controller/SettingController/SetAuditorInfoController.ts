import { Request, Response } from "express";

import {
  getAuditorInfoService,
  updateAuditorInfoService,
} from "../../services/SettingServices/setAuditorInfoService.js";

const NAME_MAX = 100; // dbo.tblcompany.fauditorname varchar(100)
const EMAIL_MAX = 50; // dbo.tblcompany.fauditoremail varchar(50)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* =========================================================
   GET AUDITOR INFO of the selected company (prefill the form)
========================================================= */

export const getAuditorInfo = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const coId = String(req.body?.lkpCoName ?? "").trim();

    if (!coId) {
      return res.status(400).json({
        success: false,
        message: "Please select a 'Company'",
        field: "lkpCoName",
      });
    }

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
   SAVE AUDITOR INFO of the selected company
========================================================= */

export const saveAuditorInfo = async (
  req: Request,
  res: Response
): Promise<Response> => {
  try {
    const coId = String(req.body?.lkpCoName ?? "").trim();
    const auditorName = String(req.body?.txtAuditorName ?? "").trim();
    const auditorEmail = String(req.body?.txtAuditorEmail ?? "").trim();

    const fail = (status: number, message: string, field?: string) =>
      res.status(status).json({ success: false, message, field });

    if (!coId) return fail(400, "Please select a 'Company'", "lkpCoName");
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
