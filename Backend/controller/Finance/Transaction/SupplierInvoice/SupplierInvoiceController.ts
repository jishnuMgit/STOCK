import { Response } from "express";
import { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import * as svc from "../../../../services/Finance/Transaction/SupplierInvoice/SupplierInvoiceService.js";
import { getSupplierInvoicePrintData } from "../../../../services/Finance/Transaction/SupplierInvoice/SupplierInvoicePrintService.js";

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

const lookup =
  (
    load: (ctx: svc.Ctx) => Promise<unknown>,
    tag: string,
    fallback: string,
  ) =>
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const data = await load(ctxOf(req));
      return res.status(200).json({ success: true, data });
    } catch (e) {
      return fail(res, e, tag, fallback);
    }
  };

export const getSupplierInvoiceSuppliers = lookup(
  svc.getSuppliers,
  "getSupplierInvoiceSuppliers",
  "Failed to fetch suppliers",
);
export const getSupplierInvoiceMiscSuppliers = lookup(
  svc.getMiscSuppliers,
  "getSupplierInvoiceMiscSuppliers",
  "Failed to fetch misc. suppliers",
);
export const getSupplierInvoiceAccounts = lookup(
  svc.getAccounts,
  "getSupplierInvoiceAccounts",
  "Failed to fetch accounts",
);
export const getSupplierInvoiceCostCenters = lookup(
  svc.getCostCenters,
  "getSupplierInvoiceCostCenters",
  "Failed to fetch cost centers",
);
export const getSupplierInvoiceVatSlabs = lookup(
  svc.getVatSlabs,
  "getSupplierInvoiceVatSlabs",
  "Failed to fetch VAT slabs",
);

export const getSupplierInvoiceNextDocNo = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await svc.getNextDocNo(ctxOf(req), req.query);
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getSupplierInvoiceNextDocNo", "Failed to get next entry no.");
  }
};

export const getSupplierInvoice = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await svc.getSupplierInvoice(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getSupplierInvoice", "Failed to fetch supplier invoice");
  }
};

export const getSupplierInvoicePrint = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await getSupplierInvoicePrintData(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    if (!data)
      return res.status(404).json({
        success: false,
        message: "Supplier Invoice not found. Save it before printing.",
      });
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getSupplierInvoicePrint", "Failed to load the invoice for printing");
  }
};

export const saveSupplierInvoice = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message, data } = await svc.saveSupplierInvoice(ctxOf(req), req.body);
    return res.status(200).json({ success: true, message, data });
  } catch (e) {
    return fail(res, e, "saveSupplierInvoice", "Not saved, try again");
  }
};

export const deleteSupplierInvoice = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message } = await svc.deleteSupplierInvoice(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    return res.status(200).json({ success: true, message });
  } catch (e) {
    return fail(res, e, "deleteSupplierInvoice", "Document is not Deleted, try again");
  }
};

export const postSupplierInvoice = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message, data } = await svc.postSupplierInvoice(ctxOf(req), req.body);
    return res.status(200).json({ success: true, message, data });
  } catch (e) {
    return fail(res, e, "postSupplierInvoice", "Document is not posted, try again");
  }
};

export const deleteSupplierInvoiceLine = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message, data } = await svc.deleteSupplierInvoiceLine(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    return res.status(200).json({ success: true, message, data });
  } catch (e) {
    return fail(res, e, "deleteSupplierInvoiceLine", "Line not deleted, try again");
  }
};
