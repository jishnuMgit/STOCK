import type { Response } from "express";

import type { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import { getCompanyName } from "../../../../utils/companyName.js";
import { validateDocumentPrint, type PostStatus, type PrintBy } from "../../../../validators/DocumentPrintValidator.js";
import { getDocumentPrefix } from "../../../../services/Finance/Transaction/documentPostService.js";
import { getBranches, getDefaultBranch } from "../../../../services/Sales/Transaction/stockDocumentPostService.js";
import { getDocuments, getFinDocList, getKind } from "../../../../services/Finance/Report/DocumentList/rptFinDocListService.js";
import { buildFinDocListWorkbook, type FinDocListReport } from "../../../../services/Finance/Report/DocumentList/rptFinDocListExcel.js";

/* =========================================================
   FINANCE > REPORTS > DOCUMENT LIST (the old frmRptFinDocList)

   The logged-in company and user come from the SESSION (authenticate), never from the request.
   The keys are the element ids of the page:
     PstrYear       the login year
     lkpBranch      the branch
     lkpDocument    the document: BR, CR, BP, CP, JV, CN, DN
     rdgFilter      "ID" By Document No., "Date" By Document Date
     txtFromDocNo, txtToDocNo     the Document Nos. (with the prefix)
     dtpFromDate, dtpToDate       yyyy-mm-dd
     lkpPostStatus  "ALL" | "POSTED" | "UNPOSTED"
   and, in the lookups: txtBranchName, lkpDefaultBranch, txtDocumentName, txtPrefix
========================================================= */

const text = (value: unknown): string => String(value ?? "").trim();

const pad = (n: number) => String(n).padStart(2, "0");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// the Post Status text of the heading (the old cboPostStatus text)
const POST_STATUS_TEXT: Record<PostStatus, string> = {
  ALL: "All",
  POSTED: "Posted",
  UNPOSTED: "Non Posted",
};

// dd-MMM-yyyy of a yyyy-mm-dd text
const ddmmmyyyy = (value: string) => {
  const [year, month, day] = value.split("-");
  return `${day}-${MONTHS[Number(month) - 1]}-${year}`;
};

// the old objCommon.ReportInfo: "<user>  dd/mm/yyyy hh:mm"
const reportInfo = (PstrUserID: string) => {
  const d = new Date();

  return `${PstrUserID}  ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

class ApiError extends Error {
  status: number;
  field?: string;

  constructor(status: number, message: string, field?: string) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

const sendError = (res: Response, error: unknown, what: string) => {
  if (error instanceof ApiError) {
    return res.status(error.status).json({ success: false, message: error.message, field: error.field });
  }

  // a message raised by dbo.sp_rptfindoclist itself (e.g. "Invalid Document No.")
  if ((error as { code?: string }).code === "P0001") {
    return res.status(400).json({ success: false, message: (error as Error).message, field: "txtFromDocNo" });
  }

  console.error(`rptFinDocList ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: "Failed to prepare the report",
    error: error instanceof Error ? error.message : String(error),
  });
};

/* =========================================================
   GET /RptFinDocList/lookups   (the old FillCombos)
   -> branches [{ lkpBranch, txtBranchName }], lkpDefaultBranch, documents [{ lkpDocument, txtDocumentName }]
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
   GET /RptFinDocList/prefix?PstrYear=&lkpBranch=&lkpDocument=  -> txtPrefix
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
   THE REPORT: the checks of the old form, then the data. Print and Excel share it.
========================================================= */

const prepareReport = async (req: AuthenticatedRequest) => {
  if (!req.user) throw new ApiError(401, "Authentication required");

  const { CoID: PstrCoID, userId: PstrUserID } = req.user;
  const body = (req.body ?? {}) as Record<string, unknown>;

  const PstrYear = text(body.PstrYear);
  const lkpBranch = text(body.lkpBranch);
  const lkpDocument = text(body.lkpDocument);
  const rdgFilter = text(body.rdgFilter) as PrintBy;
  const lkpPostStatus = text(body.lkpPostStatus) as PostStatus;

  // the rules of the old form are the same as the ones of Document Print (its batch is left empty: there is none here)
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
  });

  if (!check.valid) throw new ApiError(check.status, check.message, check.field);

  const kind = getKind(lkpDocument);
  const document = (await getDocuments(PstrCoID)).find((d) => d.docType === lkpDocument);

  if (!kind || !document) throw new ApiError(400, "This document is not found", "lkpDocument");

  const txtFromDocNo = rdgFilter === "ID" ? text(body.txtFromDocNo) : "";
  const txtToDocNo = rdgFilter === "ID" ? text(body.txtToDocNo) || txtFromDocNo : "";
  const dtpFromDate = rdgFilter === "Date" ? text(body.dtpFromDate) : "";
  const dtpToDate = rdgFilter === "Date" ? text(body.dtpToDate) : "";

  const documents = await getFinDocList({
    PstrCoID,
    PstrYear,
    lkpBranch,
    lkpDocument,
    rdgFilter,
    txtFromDocNo,
    txtToDocNo,
    dtpFromDate: dtpFromDate || null,
    dtpToDate: dtpToDate || null,
    lkpPostStatus,
  });

  if (documents.length === 0) throw new ApiError(404, "No records found");

  // the old heading: "<Document> From <from> To <to> (<Post Status>)" or "<Document> For The Period <from> To <to> (<Post Status>)"
  const txtHeading =
    rdgFilter === "ID"
      ? `${document.docName} From ${txtFromDocNo} To ${txtToDocNo} (${POST_STATUS_TEXT[lkpPostStatus]})`
      : `${document.docName} For The Period ${ddmmmyyyy(dtpFromDate)} To ${ddmmmyyyy(dtpToDate)} (${POST_STATUS_TEXT[lkpPostStatus]})`;

  const report: FinDocListReport & { txtLayout: string } = {
    txtCoName: await getCompanyName(PstrCoID),
    txtHeading,
    txtBranch: "",
    txtReportInfo: reportInfo(PstrUserID),
    txtLayout: kind,
    documents,
  };

  return { report, fileBase: `${document.docName} List` };
};

/* =========================================================
   POST /RptFinDocList/print  -> everything the preview, the printer and the PDF need
========================================================= */

export const getPrintData = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareReport(req);

    return res.status(200).json({ success: true, report, fileBase });
  } catch (error: unknown) {
    return sendError(res, error, "getPrintData");
  }
};

/* =========================================================
   POST /RptFinDocList/excel  -> the .xlsx file
========================================================= */

export const getExcel = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareReport(req);
    const buffer = await buildFinDocListWorkbook(report);

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.xlsx"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    return sendError(res, error, "getExcel");
  }
};
