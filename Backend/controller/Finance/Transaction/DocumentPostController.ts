import { Response } from "express";

import type { AuthenticatedRequest } from "../../../middleware/authMiddleware.js";
import { UserAudit } from "../../../utils/UserAudit.js";
import { hasButtonRight } from "../../../utils/buttonRights.js";
import { validateDocumentPost } from "../../../validators/DocumentPostValidator.js";
import { getBranches, getDefaultBranch } from "../../../services/Sales/Transaction/stockDocumentPostService.js";
import {
  getDocumentStatus,
  getDocuments,
  getUnpostedDocuments,
  postDocument,
} from "../../../services/Finance/Transaction/documentPostService.js";

// The Document Post screen (Finance > Transaction > Document Post, the old frmFinDocPost). The logged-in company and
// user come from the SESSION (authenticate), never from the request.
//
// The keys are the element ids of the page:
//   lkpBranch      the branch
//   lkpDocument    the finance document (BR, CR, BP, CP, JV, DN, CN ...)
//   dtpAsOnDate    the As On Date (yyyy-mm-dd): the documents up to it are listed
//   PstrYear       the login year (the documents of this year are listed and posted)
//   documents      [{ lkpDocument, txtDocNo }] the documents that are ticked (POST /post)

// dbo.tblmenu fmenuid of the Document Post page (mnuFinDocPost)
const MENU_ID = "110109";

const SCREEN_NAME = "Document Post";

const text = (value: unknown): string => String(value ?? "").trim();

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
   GET /DocumentPost/list?lkpBranch=&dtpAsOnDate=&PstrYear=
   (the old GetData) -> the documents that are not posted yet, up to the As On Date:
   lkpDocument, txtDocNo, txtDate (yyyy-mm-dd), txtAccountID, txtDocAmt
========================================================= */

export const getList = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<Response> => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const { CoID: PstrCoID, userId: PstrUserID } = req.user;
    const q = req.query as Record<string, string | undefined>;

    const check = await validateDocumentPost({
      PstrCoID,
      PstrYear: q.PstrYear,
      PstrUserID,
      lkpBranch: q.lkpBranch,
      dtpAsOnDate: q.dtpAsOnDate,
    });

    if (!check.valid) {
      return res.status(check.status).json({
        success: false,
        message: check.message,
        field: check.field,
      });
    }

    const documents = await getUnpostedDocuments({
      PstrCoID,
      PstrYear: text(q.PstrYear),
      lkpBranch: text(q.lkpBranch),
      dtpAsOnDate: text(q.dtpAsOnDate),
    });

    return res.status(200).json({
      success: true,
      rows: documents.map((d) => ({
        lkpDocument: d.docType,
        txtDocNo: d.docNo,
        txtDate: d.date,
        txtAccountID: d.accountId,
        txtDocAmt: d.docAmt,
      })),
    });
  } catch (error: unknown) {
    return sendError(res, error, "getList");
  }
};

/* =========================================================
   POST /DocumentPost/post   (the Post button, the old cmdPost_Click)
   body: { PstrYear, lkpBranch, dtpAsOnDate, documents: [{ lkpDocument, txtDocNo }] }
   Needs the Post right (T). Every ticked document is posted on its own, one transaction each. A document that is
   posted already (the list on the screen was old, or another user posted it) is not posted again and not counted.
   -> txtPostedCount, txtAlreadyPostedCount, txtErrorMessage, and the message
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
    const body = (req.body ?? {}) as {
      PstrYear?: unknown;
      lkpBranch?: unknown;
      dtpAsOnDate?: unknown;
      documents?: { lkpDocument?: unknown; txtDocNo?: unknown }[];
    };

    const PstrYear = text(body.PstrYear);
    const lkpBranch = text(body.lkpBranch);

    const check = await validateDocumentPost({
      PstrCoID,
      PstrYear,
      PstrUserID,
      lkpBranch,
      dtpAsOnDate: body.dtpAsOnDate,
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

    const requested = (Array.isArray(body.documents) ? body.documents : [])
      .map((d) => ({ lkpDocument: text(d.lkpDocument), txtDocNo: text(d.txtDocNo) }))
      .filter((d) => d.txtDocNo !== "");

    if (requested.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please select a Document to post",
        field: "lkpBranch",
      });
    }

    // the documents that can be posted here (the Document screen's "To Be Post" ones)
    const allowed = await getDocuments(PstrCoID);

    let postedCount = 0;
    let alreadyPostedCount = 0;
    // the documents the database refused to post, with its reason (one line each)
    const failedMessages: string[] = [];

    for (const { lkpDocument, txtDocNo } of requested) {
      const docName = allowed.find((d) => d.docType === lkpDocument)?.docName;

      if (docName === undefined) {
        failedMessages.push(`Doc. No.: ${lkpDocument}  ${txtDocNo}: '${lkpDocument}' cannot be posted here`);
        continue;
      }

      const doc = { PstrCoID, PstrYear, lkpBranch, lkpDocument, txtDocNo };
      const status = await getDocumentStatus(doc);

      // posted already, or not there any more
      if (!status.exists || status.posted) {
        alreadyPostedCount += 1;
        continue;
      }

      try {
        postedCount += await postDocument(doc);
      } catch (error: unknown) {
        // a document that could not be posted: the others go on, as the old form did
        console.error(`documentPost post ${lkpDocument} ${txtDocNo} error:`, error);
        failedMessages.push(
          `Doc. No.: ${lkpDocument}  ${txtDocNo}: ${error instanceof Error ? error.message : String(error)}`
        );
        continue;
      }

      // USER AUDIT (only after the post has actually succeeded)
      try {
        await UserAudit(
          PstrCoID,
          PstrYear,
          lkpBranch,
          lkpDocument,
          txtDocNo,
          SCREEN_NAME,
          "T",
          PstrUserID,
          `${docName} No. ${txtDocNo} posted`
        );
      } catch (auditError: unknown) {
        // the document is already posted - don't fail the request over an audit-logging problem
        console.error("UserAudit error (documentPost):", auditError);
      }
    }

    const lines: string[] = [];

    if (postedCount > 0) {
      lines.push(`${SCREEN_NAME} posted successfully`);
    }

    if (alreadyPostedCount > 0) {
      lines.push(`${alreadyPostedCount} Document(s) were already posted`);
    }

    const message = lines.length > 0 ? lines.join("\n") : `${SCREEN_NAME} could not be posted`;

    return res.status(200).json({
      success: true,
      message,
      txtPostedCount: postedCount,
      txtAlreadyPostedCount: alreadyPostedCount,
      txtErrorMessage: failedMessages.join("\n"),
    });
  } catch (error: unknown) {
    return sendError(res, error, "postDocuments");
  }
};
