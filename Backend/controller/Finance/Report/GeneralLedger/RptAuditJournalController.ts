import type { Response } from "express";

import type { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import { getCompanyName } from "../../../../utils/companyName.js";
import { getDocumentPrefix } from "../../../../services/Finance/Transaction/documentPostService.js";
import { getBranches, getDefaultBranch } from "../../../../services/Sales/Transaction/stockDocumentPostService.js";
import { getAuditJournal, getDocuments, totalsOf } from "../../../../services/Finance/Report/GeneralLedger/rptAuditJournalService.js";
import { buildAuditJournalWorkbook, type AuditJournalReport } from "../../../../services/Finance/Report/GeneralLedger/rptAuditJournalExcel.js";

/* =========================================================
   FINANCE > REPORTS > AUDIT JOURNAL (the old rptAuditJournal)

   The logged-in company and user come from the SESSION (authenticate), never from the request.
   The keys are the element ids of the page:
     PstrYear       the login year
     rdgBranch      "One" One Branch, "All" All Branches
     lkpBranch      the branch (One Branch)
     rdgDocument    "One" One Document, "All" All Documents
     lkpDocument    the document (One Document): BR, SI ...
     rdgFilter      "ID" By Document No., "Date" By Document Date
     txtFromDocNo, txtToDocNo     the Document Nos.
     dtpFromDate, dtpToDate       yyyy-mm-dd
   and, in the lookups: txtBranchName, lkpDefaultBranch, txtDocumentName; in the prefix: txtPrefix
========================================================= */

const text = (value: unknown): string => String(value ?? "").trim();

const pad = (n: number) => String(n).padStart(2, "0");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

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

  // a message raised by dbo.sp_rptauditjournal itself (e.g. "Invalid Document No.")
  if ((error as { code?: string }).code === "P0001") {
    return res.status(400).json({ success: false, message: (error as Error).message, field: "txtFromNo" });
  }

  console.error(`rptAuditJournal ${what} error:`, error);

  return res.status(500).json({
    success: false,
    message: "Failed to prepare the report",
    error: error instanceof Error ? error.message : String(error),
  });
};

/* =========================================================
   GET /RptAuditJournal/lookups   (the old FillCombos)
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
   GET /RptAuditJournal/prefix?PstrYear=&lkpBranch=&lkpDocument=  -> txtPrefix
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
  const oneBranch = text(body.rdgBranch) === "One";
  const oneDocument = text(body.rdgDocument) === "One";
  const rdgFilter = text(body.rdgFilter) === "ID" ? "ID" : "Date";

  if (!PstrYear) throw new ApiError(400, "The year is not known. Please login again");

  // ---- Branch ----
  const branches = await getBranches(PstrCoID, PstrUserID);
  const branch = oneBranch ? branches.find((b) => b.brId === text(body.lkpBranch)) : undefined;

  if (oneBranch && !branch) throw new ApiError(400, "Please select a 'Branch'", "lkpBranch");

  // ---- Document ----
  const documents = await getDocuments(PstrCoID);
  const document = oneDocument ? documents.find((d) => d.docType === text(body.lkpDocument)) : undefined;

  if (oneDocument && !document) throw new ApiError(400, "Please select a 'Document'", "lkpDocumentID");

  // ---- By Document No. (the prefix of the Document Nos. is the one of a branch and a document) ----
  const txtFromDocNo = rdgFilter === "ID" ? text(body.txtFromDocNo) : "";
  const txtToDocNo = rdgFilter === "ID" ? text(body.txtToDocNo) || txtFromDocNo : "";
  const dtpFromDate = rdgFilter === "Date" ? text(body.dtpFromDate) : "";
  const dtpToDate = rdgFilter === "Date" ? text(body.dtpToDate) : "";

  if (rdgFilter === "ID") {
    if (!oneBranch) throw new ApiError(400, "Please select One Branch to print By Document No.", "lkpBranch");
    if (!oneDocument) throw new ApiError(400, "Please select One Document to print By Document No.", "lkpDocumentID");
    if (!txtFromDocNo) throw new ApiError(400, "Please enter 'From Document No.'", "txtFromNo");
  } else {
    if (!ISO_DATE.test(dtpFromDate)) throw new ApiError(400, "Please select 'From Date'", "dtpFromDate");
    if (!ISO_DATE.test(dtpToDate)) throw new ApiError(400, "Please select 'To Date'", "dtpToDate");
    if (dtpFromDate > dtpToDate) throw new ApiError(400, "'To Date' should be greater than 'From Date'", "dtpToDate");
  }

  const lines = await getAuditJournal({
    PstrCoID,
    PstrYear,
    lkpBranch: branch?.brId ?? "",
    lkpDocument: document?.docType ?? "",
    rdgFilter,
    txtFromDocNo,
    txtToDocNo,
    dtpFromDate: dtpFromDate || null,
    dtpToDate: dtpToDate || null,
  });

  if (lines.length === 0) throw new ApiError(404, "No records found");

  // the old heading: "Audit Journal For The Period <from> To <to>"; By Document No. has its own numbers
  const txtHeading =
    rdgFilter === "ID"
      ? `Audit Journal From ${txtFromDocNo} To ${txtToDocNo}`
      : `Audit Journal For The Period ${ddmmmyyyy(dtpFromDate)} To ${ddmmmyyyy(dtpToDate)}`;

  const report: AuditJournalReport = {
    txtCoName: await getCompanyName(PstrCoID),
    txtHeading,
    txtBranch: branch ? `Branch : ${branch.brName}` : "",
    txtReportInfo: reportInfo(PstrUserID),
    lines,
    ...totalsOf(lines),
  };

  return { report, fileBase: "Audit Journal" };
};

/* =========================================================
   POST /RptAuditJournal/print  -> everything the preview, the printer and the PDF need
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
   POST /RptAuditJournal/excel  -> the .xlsx file
========================================================= */

export const getExcel = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const { report, fileBase } = await prepareReport(req);
    const buffer = await buildAuditJournalWorkbook(report);

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.xlsx"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    return sendError(res, error, "getExcel");
  }
};
