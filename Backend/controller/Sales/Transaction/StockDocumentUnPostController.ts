import { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/authMiddleware.js";
import { UserAudit } from "../../../utils/UserAudit.js";
import { hasButtonRight } from "../../../utils/buttonRights.js";
import { validateStockDocumentUnPost, type UnPostBy } from "../../../validators/StockDocumentUnPostValidator.js";
import {
  getBranches,
  getDefaultBranch,
  getDocumentName,
  getDocuments,
} from "../../../services/Sales/Transaction/stockDocumentPostService.js";
import { unPostStockDocuments } from "../../../services/Sales/Transaction/stockDocumentUnPostService.js";
import { getDocumentPrefix } from "../../../services/Finance/Transaction/documentPostService.js";
import { documentTitle } from "./StockDocumentPostController.js";

// The Stock Document Un-Post screen (Sales > Transaction > Stock Document Un-Post, the old frmStDocUnPost). The
// logged-in company and user come from the SESSION (authenticate), never from the request.
// The lists are the Stock Document Post ones (the same branches, the same stock documents), so the two screens always
// offer the same choices. The keys are the element ids of the page:
//   lkpBranch      the branch
//   lkpDocument    the document type (PI, PR, SI, SR, ST, ADJ)
//   PstrYear       the login year

// dbo.tblmenu fmenuid of the Stock Document Un-Post page (mnuStkDocumentUnPost)
const MENU_ID = "020106";

const SCREEN_NAME = "Stock Document Un-Post";

// the documents dbo.sp_pagestockdocumentunpost can un-post; a Purchase Return and a Sales Return have no post procedure
// yet, so there is nothing to reverse
const UNPOST_BUILT = ["PI", "SI", "ST", "ADJ"];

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

/* =========================================================
   POST /StockDocumentUnPost/unpost   (the Un-Post button, the old cmdUnPost_Click)
   body: { PstrYear, lkpBranch, lkpDocument, rdgPost, txtFromDocNo, txtToDocNo, dtpFromDate, dtpToDate, dtpServerDate }
   Needs the Un-Post right (T). The documents that are posted, picked by the Document No. range or the Document Date
   range, are un-posted in ONE transaction (dbo.sp_pagestockdocumentunpost), the newest posting first. The database
   refuses (and nothing changes) when a document posted after one of them, for the same item in the same branch, is
   not in the range: its message is shown as it is.
   -> txtUnPostedCount and the message ("<n> Document(s) Un-Posted" ...)
========================================================= */

export const unPostDocuments = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const { CoID: PstrCoID, userId: PstrUserID } = req.user;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const PstrYear = text(body.PstrYear);
    const lkpBranch = text(body.lkpBranch);
    const lkpDocument = text(body.lkpDocument);
    // the validator below refuses anything but ID or Date
    const rdgPost = text(body.rdgPost) as UnPostBy;

    const check = await validateStockDocumentUnPost({
      PstrCoID,
      PstrYear,
      PstrUserID,
      lkpBranch,
      lkpDocument,
      rdgPost,
      txtFromDocNo: body.txtFromDocNo,
      txtToDocNo: body.txtToDocNo,
      dtpFromDate: body.dtpFromDate,
      dtpToDate: body.dtpToDate,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    if (!(await hasButtonRight(req.user, MENU_ID, "T"))) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to Un-Post.",
        field: "lkpBranch",
      });
    }

    // the document has to be one of those posted here
    const dbDocName = await getDocumentName(PstrCoID, lkpDocument);

    if (dbDocName === "") {
      return res.status(400).json({
        success: false,
        message: `'${lkpDocument}' cannot be un-posted here`,
        field: "lkpDocument",
      });
    }

    const docName = documentTitle(lkpDocument, dbDocName);

    if (!UNPOST_BUILT.includes(lkpDocument)) {
      return res.status(400).json({
        success: false,
        message: `The un-post of ${docName} is not available yet`,
        field: "lkpDocument",
      });
    }

    const txtFromDocNo = rdgPost === "ID" ? text(body.txtFromDocNo) : "";
    const txtToDocNo = rdgPost === "ID" ? text(body.txtToDocNo) || txtFromDocNo : "";
    const dtpFromDate = rdgPost === "Date" ? text(body.dtpFromDate) : null;
    const dtpToDate = rdgPost === "Date" ? text(body.dtpToDate) : null;

    let txtUnPostedCount: number;
    let txtSkippedCount: number;

    try {
      const done = await unPostStockDocuments({
        PstrCoID,
        PstrYear,
        PstrUserID,
        lkpBranch,
        lkpDocument,
        rdgPost,
        txtFromDocNo,
        txtToDocNo,
        dtpFromDate,
        dtpToDate,
        dtpServerDate: body.dtpServerDate,
      });
      txtUnPostedCount = done.unPosted;
      txtSkippedCount = done.skipped;
    } catch (error: unknown) {
      // the database's own message (e.g. "Cannot un-post ST JD-2600002. ST JD-2600001 was posted after it ...") is
      // shown as it is
      console.error("stockDocumentUnPost unpost error:", error);

      return res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : "The documents could not be un-posted",
        field: rdgPost === "ID" ? "txtFromDocNo" : "dtpFromDate",
      });
    }

    // USER AUDIT (only after the un-post has actually succeeded)
    if (txtUnPostedCount > 0) {
      try {
        const range =
          rdgPost === "ID"
            ? `No. ${txtFromDocNo} to ${txtToDocNo}`
            : `Date ${dtpFromDate} to ${dtpToDate}`;

        await UserAudit(
          PstrCoID,
          PstrYear,
          lkpBranch,
          lkpDocument,
          rdgPost === "ID" ? txtFromDocNo : null,
          SCREEN_NAME,
          "T",
          PstrUserID,
          `${txtUnPostedCount} ${docName} document(s) un-posted ${range}`
        );
      } catch (auditError: unknown) {
        // the documents are un-posted already - don't fail the request over an audit-logging problem
        console.error("UserAudit error (stockDocumentUnPost):", auditError);
      }
    }

    // the old messages
    const message =
      txtUnPostedCount > 0
        ? `${txtUnPostedCount} Document(s) Un-Posted`
        : txtSkippedCount > 0
          ? "All Document(s) already Un-Posted" // every document of the range was done before
          : "No documents to Un-Post";

    return res.status(200).json({
      success: true,
      message,
      txtUnPostedCount,
    });
  } catch (error: unknown) {
    return sendError(res, error, "unPostDocuments");
  }
};
