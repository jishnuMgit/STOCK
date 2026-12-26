import { Response } from "express";
import { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import * as svc from "../../../../services/Finance/Transaction/CreditNote/CreditNoteService.js";
/* plain lookups (customers, VAT slabs) are the same lists the Invoice screen uses */
import {
  ServiceError,
  getCustomers,
  getVatSlabs,
} from "../../../../services/Finance/Transaction/Invoice/InvoiceService.js";

const ctxOf = (req: AuthenticatedRequest): svc.Ctx => ({
  coId: req.user?.CoID,
  userId: req.user?.userId,
});

/* ServiceError -> its status/message; anything else -> 500 */
const handle =
  (
    tag: string,
    fallback: string,
    fn: (req: AuthenticatedRequest) => Promise<object>,
  ) =>
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      return res.status(200).json({ success: true, ...(await fn(req)) });
    } catch (error) {
      if (error instanceof ServiceError)
        return res
          .status(error.status)
          .json({ success: false, message: error.message });

      console.error(`${tag} error:`, error);
      return res.status(500).json({ success: false, message: fallback });
    }
  };

const query = (req: AuthenticatedRequest) =>
  req.query as Record<string, string>;

export const getCreditNoteCustomers = handle(
  "getCreditNoteCustomers",
  "Failed to fetch customers",
  async (req) => ({ data: await getCustomers(ctxOf(req)) }),
);

export const getCreditNoteVatSlabs = handle(
  "getCreditNoteVatSlabs",
  "Failed to fetch VAT slabs",
  async (req) => ({ data: await getVatSlabs(ctxOf(req)) }),
);

export const getCreditNoteNextDocNo = handle(
  "getCreditNoteNextDocNo",
  "Failed to get next credit note no.",
  async (req) => ({ data: await svc.getNextDocNo(ctxOf(req), req.query) }),
);

export const getSourceInvoice = handle(
  "getSourceInvoice",
  "Failed to fetch invoice",
  async (req) => ({ data: await svc.getSourceInvoice(ctxOf(req), query(req)) }),
);

export const getCreditNote = handle(
  "getCreditNote",
  "Failed to fetch credit note",
  async (req) => ({ data: await svc.getCreditNote(ctxOf(req), query(req)) }),
);

export const saveCreditNote = handle(
  "saveCreditNote",
  "Not saved, try again",
  async (req) => svc.saveCreditNote(ctxOf(req), req.body),
);

export const deleteCreditNote = handle(
  "deleteCreditNote",
  "Not deleted, try again",
  async (req) => svc.deleteCreditNote(ctxOf(req), query(req)),
);
