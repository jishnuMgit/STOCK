import type { Response } from "express";
import type { AuthenticatedRequest } from "../../../middleware/authMiddleware.js";
import {
  getBatch,
  validateDocumentPrint,
  type PostStatus,
  type PrintBy,
} from "../../../validators/DocumentPrintValidator.js";
import {
  getDocumentNos,
  getDocuments,
  getPrintData,
  hasPrintLayout,
} from "../../../services/Finance/Transaction/documentPrintService.js";
import { getDocumentPrefix } from "../../../services/Finance/Transaction/documentPostService.js";
import {
  getBranches,
  getDefaultBranch,
} from "../../../services/Sales/Transaction/stockDocumentPostService.js";
import pool from "../../../DB/db.js";

/* =========================================================
   FINANCE > TRANSACTION > DOCUMENT PRINT
========================================================= */

const text = (value: unknown): string => String(value ?? "").trim();

const sendError = (res: Response, error: unknown, what: string) => {
  console.error(`documentPrint ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: error instanceof Error ? error.message : "Request failed",
  });
};

/* =========================================================
   GET /DocumentPrint/lookups  -> what the screen needs to open
     branches            the branches the user has a right to
     lkpDefaultBranch    the user's default branch ("" when none is set)
     documents           the finance documents, by Position No. (dbo.fillfindocprint)
========================================================= */

export const getLookups = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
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
   GET /DocumentPrint/prefix?PstrYear=&lkpBranch=&lkpDocument=  -> txtPrefix
   The From / To Document No. boxes start with it (the old SetPrefix).
========================================================= */

export const getPrefix = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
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
   POST /DocumentPrint/print   (the Print button, the old cmdPrint_Click)
   body: { PstrYear, lkpBranch, lkpDocument, rdgFilter, txtFromDocNo, txtToDocNo, dtpFromDate, dtpToDate,
           lkpPostStatus, txtBatchFrom, txtBatchTo }
   -> data: the print data of the documents of the batch, in Document No. order (the first 20 when no batch is given);
      txtBatchFrom, txtBatchTo: the batch that was read; txtBatchTotal: how many documents match
========================================================= */

export const printDocuments = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }

    const { CoID: PstrCoID, userId: PstrUserID } = req.user;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const PstrYear = text(body.PstrYear);
    const lkpBranch = text(body.lkpBranch);
    const lkpDocument = text(body.lkpDocument);
    const rdgFilter = text(body.rdgFilter) as PrintBy;
    const lkpPostStatus = text(body.lkpPostStatus) as PostStatus;
  const result = await pool.query(
      `SELECT dbo.getcompanylogo($1) AS fcompanylogo`,
      [PstrCoID]
    );
    const logoBuffer = result.rows[0]?.fcompanylogo as Buffer | null | undefined;

    const check = await validateDocumentPrint({
      PstrCoID,
      PstrYear,
      PstrUserID,
      lkpBranch,
      lkpDocument,
      rdgFilter,
      txtFromDocNo: body.txtFromDocNo,
      txtToDocNo: body.txtToDocNo,
      dtpFromDate: body.dtpFromDate,
      dtpToDate: body.dtpToDate,
      lkpPostStatus,
      txtBatchFrom: body.txtBatchFrom,
      txtBatchTo: body.txtBatchTo,
    });

    if (!check.valid) {
      return res.status(check.status).json({ success: false, message: check.message, field: check.field });
    }

    const document = (await getDocuments(PstrCoID)).find((d) => d.docType === lkpDocument);

    if (!document || !hasPrintLayout(lkpDocument)) {
      return res.status(400).json({
        success: false,
        message: document
          ? `The print of '${document.docName}' is not available yet`
          : `'${lkpDocument}' cannot be printed here`,
        field: "lkpDocument",
      });
    }

    const txtFromDocNo = rdgFilter === "ID" ? text(body.txtFromDocNo) : "";

    const docNos = await getDocumentNos({
      PstrCoID,
      PstrYear,
      lkpBranch,
      lkpDocument,
      rdgFilter,
      txtFromDocNo,
      txtToDocNo: rdgFilter === "ID" ? text(body.txtToDocNo) || txtFromDocNo : "",
      dtpFromDate: rdgFilter === "Date" ? text(body.dtpFromDate) : null,
      dtpToDate: rdgFilter === "Date" ? text(body.dtpToDate) : null,
      lkpPostStatus,
    });

    const batch = getBatch(body.txtBatchFrom, body.txtBatchTo);

    if (docNos.length > 0 && batch.from > docNos.length) {
      return res.status(400).json({
        success: false,
        message: `Only ${docNos.length} documents found`,
        field: "txtBatchFrom",
      });
    }

    const data = await getPrintData({
      PstrCoID,
      PstrYear,
      PstrUserID,
      lkpBranch,
      lkpDocument,
      docNos: docNos.slice(batch.from - 1, batch.to),
    });

    if (data.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No document found to print",
        field: rdgFilter === "ID" ? "txtFromDocNo" : "dtpFromDate",
      });
    }

  const logoUrl = logoBuffer?.length
  ? `data:image/png;base64,${logoBuffer.toString("base64")}`
  : undefined;

return res.json({
  success: true,
  data: (data as unknown as Record<string, unknown>[]).map((invoice) => ({
    ...invoice,
    logoUrl,
  })),
  txtBatchFrom: batch.from,
  txtBatchTo: Math.min(batch.to, docNos.length),
  txtBatchTotal: docNos.length,
});
  } catch (error: unknown) {
    // a message raised by dbo.sp_getfindocprint itself (e.g. "Invalid Document No.")
    if ((error as { code?: string }).code === "P0001") {
      return res.status(400).json({ success: false, message: (error as Error).message, field: "txtFromDocNo" });
    }

    return sendError(res, error, "printDocuments");
  }
};
