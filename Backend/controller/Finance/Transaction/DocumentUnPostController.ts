import { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/authMiddleware.js";
import { UserAudit } from "../../../utils/UserAudit.js";
import { hasButtonRight } from "../../../utils/buttonRights.js";
import { validateDocumentPost, type PostBy } from "../../../validators/DocumentPostValidator.js";
import { getDocuments } from "../../../services/Finance/Transaction/documentPostService.js";
import { unPostDocuments as unPostDocumentsService } from "../../../services/Finance/Transaction/documentUnPostService.js";

// The Document Un-Post screen (Finance > Transaction > Document Un-Post, the old frmFinDocUnPost). The logged-in company and
// user come from the SESSION (authenticate), never from the request. The lookups (branches, documents, the prefix of the
// Document Nos.) are the Document Post ones - DocumentPostController.getLookups / getPrefix - and the keys are the same:
//   lkpBranch, lkpDocument, rdgPost ("ID" By Document No. | "Date" By Document Date | "BG" Beginning Balance),
//   txtFromDocNo, txtToDocNo, dtpFromDate, dtpToDate (yyyy-mm-dd), PstrYear (the login year)
// chkAllDocuments ticked = all the documents (By Document Date only), as on Document Post.

// dbo.tblmenu fmenuid of the Document Un-Post page (mnuFinDocUnPost)
const MENU_ID = "110112";

const SCREEN_NAME = "Document Un-Post";

const text = (value: unknown): string => String(value ?? "").trim();

// a long audit note ends with "..."
const cut = (note: string): string => (note.length > 2000 ? `${note.slice(0, 1997)}...` : note);

const sendError = (res: Response, error: unknown, what: string) => {
  console.error(`documentUnPost ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: error instanceof Error ? error.message : "Request failed",
  });
};

/* =========================================================
   POST /UnPostDocuments/unpost   (the Un-Post button, the old cmdUnPost_Click)
   body: { PstrYear, lkpBranch, chkAllDocuments, lkpDocument, rdgPost, txtFromDocNo, txtToDocNo, dtpFromDate, dtpToDate }
   Needs the Un-Post right (T). The documents that are posted, picked by the Document No. range, the Document
   Date range or the Beginning Balance, are un-posted in ONE transaction.
   -> txtUnPostedCount and the message ("<n> Document(s) Un-Posted", "'Beginning Balance' Un-Posted" ...)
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
    // the validator below refuses anything but ID, Date or BG
    const rdgPost = text(body.rdgPost) as PostBy;
    const chkAllDocuments = body.chkAllDocuments === true || body.chkAllDocuments === "true";

    const check = await validateDocumentPost({
      PstrCoID,
      PstrYear,
      PstrUserID,
      lkpBranch,
      chkAllDocuments,
      lkpDocument: body.lkpDocument,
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

    // the document type: BG for the Beginning Balance, "" for all the documents, else the chosen one - which has to be
    // one of those posted here (the Document screen's "To Be Post" ones)
    let lkpDocument = "";
    let txtDocumentName = "All Documents";

    if (rdgPost === "BG") {
      lkpDocument = "BG";
      txtDocumentName = "Beginning Balance";
    } else if (!chkAllDocuments) {
      lkpDocument = text(body.lkpDocument);

      const allowed = (await getDocuments(PstrCoID)).find((d) => d.docType === lkpDocument);

      if (!allowed) {
        return res.status(400).json({
          success: false,
          message: `'${lkpDocument}' cannot be un-posted here`,
          field: "lkpDocument",
        });
      }

      txtDocumentName = allowed.docName;
    }

    const txtFromDocNo = rdgPost === "ID" ? text(body.txtFromDocNo) : "";
    const txtToDocNo = rdgPost === "ID" ? text(body.txtToDocNo) || txtFromDocNo : "";
    const dtpFromDate = rdgPost === "Date" ? text(body.dtpFromDate) : null;
    const dtpToDate = rdgPost === "Date" ? text(body.dtpToDate) : null;

    let txtUnPostedCount: number;
    let txtSkippedCount = 0;
    let unPostedDocuments: string[] = [];

    try {
      const done = await unPostDocumentsService({
        PstrCoID,
        PstrYear,
        lkpBranch,
        lkpDocument,
        rdgPost,
        txtFromDocNo,
        txtToDocNo,
        dtpFromDate,
        dtpToDate,
      });
      txtUnPostedCount = done.unPosted;
      txtSkippedCount = done.skipped;
      unPostedDocuments = done.documents;
    } catch (error: unknown) {
      // the database's own message (e.g. "Invalid Document No.") is shown as it is
      console.error("documentUnPost unpost error:", error);

      return res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : "The documents could not be un-posted",
        field: rdgPost === "ID" ? "txtFromDocNo" : "lkpBranch",
      });
    }

    // USER AUDIT (only after the post has actually succeeded)
    if (txtUnPostedCount > 0) {
      try {
        const range =
          rdgPost === "ID"
            ? `No. ${txtFromDocNo} to ${txtToDocNo}`
            : rdgPost === "Date"
              ? `Date ${dtpFromDate} to ${dtpToDate}`
              : "";

        // one document un-posted: its type and number (saved as <type>/<Document No.>); more than one: the type only
        const [docType, docNo] =
          unPostedDocuments.length === 1
            ? [unPostedDocuments[0].slice(0, unPostedDocuments[0].indexOf("/")), unPostedDocuments[0].slice(unPostedDocuments[0].indexOf("/") + 1)]
            : [lkpDocument === "" ? "ALL" : lkpDocument, null];

        await UserAudit(
          PstrCoID,
          PstrYear,
          lkpBranch,
          docType,
          docNo,
          SCREEN_NAME,
          "T",
          PstrUserID,
          // then which documents were un-posted (fnote holds 2000)
          cut(`${`${txtUnPostedCount} ${txtDocumentName} document(s) un-posted ${range}`.trim()}\nDocuments : ${unPostedDocuments.join(", ")}`)
        );
      } catch (auditError: unknown) {
        // the documents are posted already - don't fail the request over an audit-logging problem
        console.error("UserAudit error (documentUnPost):", auditError);
      }
    }

    // the old messages
    const message =
      rdgPost === "BG"
        ? txtUnPostedCount > 0
          ? "Beginning Balance Un-Posted Successfully"
          : "Beginning Balance already Un-Posted"
        : txtUnPostedCount === 0 && txtSkippedCount > 0
          ? "All Document(s) already Un-Posted" // every document of the range was done before
          : `${txtUnPostedCount} Document(s) Un-Posted`;

    return res.status(200).json({
      success: true,
      message,
      txtUnPostedCount,
    });
  } catch (error: unknown) {
    return sendError(res, error, "unPostDocuments");
  }
};
