import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "./authMiddleware.js";
import type { ReceiptContext } from "./receiptContext.js";

/* For a route that uses the shared attachment controller, after `authenticate`:
   company and user come from the login session, the year from the x-year header,
   and only the route's own document type is accepted. */
export const attachmentContext =
  (docType: string) =>
  (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const pstrCoID = req.user?.CoID ?? "";
    const pstrUserID = req.user?.userId ?? "";
    const pstrYear = String(req.header("x-year") ?? "").trim();
    if (!pstrCoID || !pstrUserID || !pstrYear) {
      res.status(400).json({ success: false, message: "Company ID, financial year and user ID are required" });
      return;
    }

    const lkpType = req.method === "GET" ? req.query.lkpType : req.body?.lkpType;
    if (lkpType !== docType) {
      res.status(400).json({ success: false, message: `Document type must be ${docType}` });
      return;
    }

    res.locals.ctx = { pstrCoID, pstrYear, pstrUserID } as ReceiptContext;
    next();
  };
