import type { Response } from "express";

import type { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import {
  getExportDocuments,
  getExportPath,
  saveExportPath,
} from "../../../../services/Finance/Report/rptDocumentExportService.js";

/* =========================================================
   FINANCE > REPORTS > DOCUMENT EXPORT
========================================================= */

// dbo.tblappsetting.fdocexportpath is 100 characters
const EXPORT_PATH_MAX_LENGTH = 100;

const text = (value: unknown): string => String(value ?? "").trim();

const isIsoDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

const sendError = (res: Response, error: unknown, what: string) => {
  console.error(`documentExport ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: error instanceof Error ? error.message : "Request failed",
  });
};

/* =========================================================
   POST /RptDocumentExport/list  body: { PstrYear, dtpFromDate, dtpToDate }  (dates YYYY-MM-DD)
     documents   { lkpDocument, lkpBranch, txtDocNo } in the order they come in the PDF
========================================================= */

export const getDocumentExportList = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const PstrYear = text(req.body?.PstrYear);
    const dtpFromDate = text(req.body?.dtpFromDate);
    const dtpToDate = text(req.body?.dtpToDate);

    if (!PstrYear || !isIsoDate(dtpFromDate) || !isIsoDate(dtpToDate) || dtpFromDate > dtpToDate) {
      return res.status(400).json({ success: false, message: "Please select valid dates." });
    }

    const documents = await getExportDocuments({
      PstrCoID: req.user.CoID,
      PstrYear,
      PstrUserID: req.user.userId,
      dtpFromDate,
      dtpToDate,
    });

    return res.status(200).json({ success: true, documents });
  } catch (error: unknown) {
    return sendError(res, error, "list");
  }
};

/* =========================================================
   GET  /RptDocumentExport/exportPath                      -> txtExportPath
   POST /RptDocumentExport/exportPath  { txtExportPath }   -> txtExportPath
========================================================= */

export const getDocumentExportPath = async (_req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    return res.status(200).json({ success: true, txtExportPath: await getExportPath() });
  } catch (error: unknown) {
    return sendError(res, error, "getExportPath");
  }
};

export const saveDocumentExportPath = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const txtExportPath = text(req.body?.txtExportPath).slice(0, EXPORT_PATH_MAX_LENGTH);

    if (!txtExportPath) {
      return res.status(400).json({ success: false, message: "Please select an export folder." });
    }

    return res.status(200).json({ success: true, txtExportPath: await saveExportPath(txtExportPath) });
  } catch (error: unknown) {
    return sendError(res, error, "saveExportPath");
  }
};
