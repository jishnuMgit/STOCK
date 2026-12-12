import { Response } from "express";
import { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import * as svc from "../../../../services/Finance/Transaction/Invoice/InvoiceService.js";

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
  if (error instanceof svc.ServiceError)
    return res
      .status(error.status)
      .json({ success: false, message: error.message });

  console.error(`${tag} error:`, error);
  return res.status(500).json({ success: false, message: fallback });
};

export const getInvoiceCustomers = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await svc.getCustomers(ctxOf(req));
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getInvoiceCustomers", "Failed to fetch customers");
  }
};

export const getInvoiceVatSlabs = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await svc.getVatSlabs(ctxOf(req));
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getInvoiceVatSlabs", "Failed to fetch VAT slabs");
  }
};

export const getInvoiceNextDocNo = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await svc.getNextDocNo(ctxOf(req), req.query);
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getInvoiceNextDocNo", "Failed to get next invoice no.");
  }
};

export const getInvoice = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = await svc.getInvoice(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getInvoice", "Failed to fetch invoice");
  }
};

export const saveInvoice = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { message, data } = await svc.saveInvoice(ctxOf(req), req.body);
    return res.status(200).json({ success: true, message, data });
  } catch (e) {
    return fail(res, e, "saveInvoice", "Not saved, try again");
  }
};

export const deleteInvoice = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message } = await svc.deleteInvoice(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    return res.status(200).json({ success: true, message });
  } catch (e) {
    return fail(res, e, "deleteInvoice", "Not deleted, try again");
  }
};
