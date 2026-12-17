import { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/authMiddleware.js";
import {
  getBranches,
  getDefaultBranch,
  getDocuments,
} from "../../../services/Sales/Transaction/stockDocumentPostService.js";
import { getDocumentPrefix } from "../../../services/Finance/Transaction/documentPostService.js";
import { documentTitle } from "./StockDocumentPostController.js";

// The Stock Document Un-Post screen (Sales > Transaction > Stock Document Un-Post, the old frmStDocUnPost). The
// logged-in company and user come from the SESSION (authenticate), never from the request.
// The lists are the Stock Document Post ones (the same branches, the same stock documents), so the two screens always
// offer the same choices. The keys are the element ids of the page:
//   lkpBranch      the branch
//   lkpDocument    the document type (PI, PR, SI, SR, ST, ADJ)
//   PstrYear       the login year

const text = (value: unknown): string => String(value ?? "").trim();

const sendError = (res: Response, error: unknown, what: string) => {
  console.error(`stockDocumentUnPost ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: error instanceof Error ? error.message : "Request failed",
  });
};

/* =========================================================
   GET /StockDocumentUnPost/lookups  -> what the screen needs to open
   branches            the branches the logged-in user has a right to
   lkpDefaultBranch    the user's default branch ("" when none is set)
   documents           the stock documents (the ones Stock Document Post posts)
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

    const [branches, defaultBranch, documents] = await Promise.all([
      getBranches(PstrCoID, PstrUserID),
      getDefaultBranch(PstrCoID, PstrUserID),
      getDocuments(PstrCoID),
    ]);

    return res.status(200).json({
      success: true,
      branches: branches.map((b) => ({ lkpBranch: b.brId, txtBranchName: b.brName })),
      lkpDefaultBranch: defaultBranch,
      documents: documents.map((d) => ({
        lkpDocument: d.docType,
        txtDocumentName: documentTitle(d.docType, d.docName),
      })),
    });
  } catch (error: unknown) {
    return sendError(res, error, "getLookups");
  }
};

/* =========================================================
   GET /StockDocumentUnPost/prefix?PstrYear=&lkpBranch=&lkpDocument=  -> txtPrefix
   The prefix of the Document Nos. of that document in that branch (e.g. "JD-26"); the From / To Document No. boxes start
   with it (the old SetPrefix). "" when the document has no prefix.
========================================================= */

export const getPrefix = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const txtPrefix = await getDocumentPrefix({
      PstrCoID: req.user.CoID,
      PstrYear: text(req.query.PstrYear),
      lkpBranch: text(req.query.lkpBranch),
      lkpDocument: text(req.query.lkpDocument),
    });

    return res.status(200).json({ success: true, txtPrefix });
  } catch (error: unknown) {
    return sendError(res, error, "getPrefix");
  }
};
