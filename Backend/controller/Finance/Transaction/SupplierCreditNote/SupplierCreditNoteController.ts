import { Response } from "express";
import { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import * as svc from "../../../../services/Finance/Transaction/SupplierCreditNote/SupplierCreditNoteService.js";
import { getSupplierCreditNotePrintData } from "../../../../services/Finance/Transaction/SupplierCreditNote/SupplierCreditNotePrintService.js";
import { ServiceError } from "../../../../services/Finance/Transaction/SupplierInvoice/SupplierInvoiceService.js";

const ctxOf = (req: AuthenticatedRequest): svc.Ctx => ({
  coId: req.user?.CoID,
  userId: req.user?.userId,
});

/* ServiceError -> its status/message; anything else -> 500 */
const fail = (
  res: Response,
  error: unknown,
  tag: string,
  fallback: string,
): Response => {
  if (error instanceof ServiceError)
    return res
      .status(error.status)
      .json({ success: false, message: error.message });

  console.error(`${tag} error:`, error);
  return res.status(500).json({ success: false, message: fallback });
};

export const getSupplierCreditNoteNextDocNo = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await svc.getNextDocNo(ctxOf(req), req.query);
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getSupplierCreditNoteNextDocNo", "Failed to get next entry no.");
  }
};

export const getSupplierCreditNote = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await svc.getSupplierCreditNote(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getSupplierCreditNote", "Failed to fetch supplier credit note");
  }
};

export const getSupplierCreditNotePrint = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await getSupplierCreditNotePrintData(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    if (!data)
      return res.status(404).json({
        success: false,
        message: "Supplier Credit Note not found. Save it before printing.",
      });
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getSupplierCreditNotePrint", "Failed to load the credit note for printing");
  }
};

export const saveSupplierCreditNote = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message, data } = await svc.saveSupplierCreditNote(ctxOf(req), req.body);
    return res.status(200).json({ success: true, message, data });
  } catch (e) {
    return fail(res, e, "saveSupplierCreditNote", "Not saved, try again");
  }
};

export const deleteSupplierCreditNote = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message } = await svc.deleteSupplierCreditNote(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    return res.status(200).json({ success: true, message });
  } catch (e) {
    return fail(res, e, "deleteSupplierCreditNote", "Document is not Deleted, try again");
  }
};

export const postSupplierCreditNote = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message, data } = await svc.postSupplierCreditNote(ctxOf(req), req.body);
    return res.status(200).json({ success: true, message, data });
  } catch (e) {
    return fail(res, e, "postSupplierCreditNote", "Document is not posted, try again");
  }
};

export const deleteSupplierCreditNoteLine = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message, data } = await svc.deleteSupplierCreditNoteLine(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    return res.status(200).json({ success: true, message, data });
  } catch (e) {
    return fail(res, e, "deleteSupplierCreditNoteLine", "Line not deleted, try again");
  }
};
