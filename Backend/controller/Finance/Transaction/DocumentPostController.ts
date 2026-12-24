import { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/authMiddleware.js";
import { UserAudit } from "../../../utils/UserAudit.js";
import { hasButtonRight } from "../../../utils/buttonRights.js";
import { validateDocumentPost, type PostBy } from "../../../validators/DocumentPostValidator.js";
import { getBranches, getDefaultBranch } from "../../../services/Sales/Transaction/stockDocumentPostService.js";
import { getDocumentPrefix, getDocuments, postDocuments as postDocumentsService } from "../../../services/Finance/Transaction/documentPostService.js";

// The Document Post screen (Finance > Transaction > Document Post, the old frmFinDocPost). The logged-in company and
// user come from the SESSION (authenticate), never from the request.
//
// The keys are the element ids of the page:
//   lkpBranch        the branch
//   chkAllDocuments  ticked = all the documents are posted (By Document Date only)
//   lkpDocument      the finance document (BR, CR, BP, CP, JV, DN, CN ...)
//   rdgPost          "ID" By Document No. | "Date" By Document Date | "BG" Beginning Balance
//   txtFromDocNo     the first Document No. (with its prefix: JD-26000011)
//   txtToDocNo       the last Document No. (empty = the first)
//   dtpFromDate      yyyy-mm-dd
//   dtpToDate        yyyy-mm-dd
//   PstrYear         the login year (the documents of this year are posted)

// dbo.tblmenu fmenuid of the Document Post page (mnuFinDocPost)
const MENU_ID = "110111";

const SCREEN_NAME = "Document Post";

const text = (value: unknown): string => String(value ?? "").trim();

// a long audit note ends with "..."
const cut = (note: string): string => (note.length > 2000 ? `${note.slice(0, 1997)}...` : note);

const sendError = (res: Response, error: unknown, what: string) => {
  console.error(`documentPost ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: error instanceof Error ? error.message : "Request failed",
  });
};

/* =========================================================
   GET /DocumentPost/lookups  -> what the screen needs to open
   branches            the branches the logged-in user has a right to
   lkpDefaultBranch    the user's default branch ("" when none is set)
   documents           the finance documents that are posted here (dbo.fillfindocpost: tbldocument, module FIN, To Be Post)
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
      documents: documents.map((d) => ({ lkpDocument: d.docType, txtDocumentName: d.docName })),
    });
  } catch (error: unknown) {
    return sendError(res, error, "getLookups");
  }
};

/* =========================================================
   GET /DocumentPost/prefix?PstrYear=&lkpBranch=&lkpDocument=  -> txtPrefix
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
   POST /DocumentPost/post   (the Post button, the old cmdPost_Click)
   body: { PstrYear, lkpBranch, chkAllDocuments, lkpDocument, rdgPost, txtFromDocNo, txtToDocNo, dtpFromDate, dtpToDate }
   Needs the Post right (T). The documents that are not posted yet, picked by the Document No. range, the Document
   Date range or the Beginning Balance, are posted in ONE transaction.
   -> txtPostedCount and the message ("<n> Document(s) Posted", "Beginning Balance Posted" ...)
========================================================= */

export const postDocuments = async (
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
        message: "You do not have permission to Post.",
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
          message: `'${lkpDocument}' cannot be posted here`,
          field: "lkpDocument",
        });
      }

      txtDocumentName = allowed.docName;
    }

    const txtFromDocNo = rdgPost === "ID" ? text(body.txtFromDocNo) : "";
    const txtToDocNo = rdgPost === "ID" ? text(body.txtToDocNo) || txtFromDocNo : "";
    const dtpFromDate = rdgPost === "Date" ? text(body.dtpFromDate) : null;
    const dtpToDate = rdgPost === "Date" ? text(body.dtpToDate) : null;

    let txtPostedCount: number;
    let txtSkippedCount = 0;
    let postedDocuments: string[] = [];

    try {
      const done = await postDocumentsService({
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
      txtPostedCount = done.posted;
      txtSkippedCount = done.skipped;
      postedDocuments = done.documents;
    } catch (error: unknown) {
      // the database's own message (e.g. "Invalid Document No.") is shown as it is
      console.error("documentPost post error:", error);

      return res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : "The documents could not be posted",
        field: rdgPost === "ID" ? "txtFromDocNo" : "lkpBranch",
      });
    }

    // USER AUDIT (only after the post has actually succeeded)
    if (txtPostedCount > 0) {
      try {
        const range =
          rdgPost === "ID"
            ? `No. ${txtFromDocNo} to ${txtToDocNo}`
            : rdgPost === "Date"
              ? `Date ${dtpFromDate} to ${dtpToDate}`
              : "";

        // one document posted: its type and number (saved as <type>/<Document No.>); more than one: the type only
        const [docType, docNo] =
          postedDocuments.length === 1
            ? [postedDocuments[0].slice(0, postedDocuments[0].indexOf("/")), postedDocuments[0].slice(postedDocuments[0].indexOf("/") + 1)]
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
          // then which documents were posted (fnote holds 2000)
          cut(`${`${txtPostedCount} ${txtDocumentName} document(s) posted ${range}`.trim()}\nDocuments : ${postedDocuments.join(", ")}`)
        );
      } catch (auditError: unknown) {
        // the documents are posted already - don't fail the request over an audit-logging problem
        console.error("UserAudit error (documentPost):", auditError);
      }
    }

    // the old messages
    const message =
      rdgPost === "BG"
        ? txtPostedCount > 0
          ? "Beginning Balance Posted Successfully"
          : "Beginning Balance already Posted"
        : txtPostedCount === 0 && txtSkippedCount > 0
          ? "All Document(s) already Posted" // every document of the range was done before
          : `${txtPostedCount} Document(s) Posted`;

    return res.status(200).json({
      success: true,
      message,
      txtPostedCount,
    });
  } catch (error: unknown) {
    return sendError(res, error, "postDocuments");
  }
};
