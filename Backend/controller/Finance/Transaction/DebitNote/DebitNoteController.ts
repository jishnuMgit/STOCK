import { Response } from "express";
import { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import * as svc from "../../../../services/Finance/Transaction/DebitNote/DebitNoteService.js";
import { getDebitNotePrintData } from "../../../../services/Finance/Transaction/DebitNote/DebitNotePrintService.js";
/* the customer list the Invoice and Credit Note screens use */
import { getCustomers } from "../../../../services/Finance/Transaction/Invoice/InvoiceService.js";
import { ServiceError } from "../../../../services/Finance/Transaction/Invoice/InvoiceService.js";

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

export const getDebitNoteCustomers = handle(
  "getDebitNoteCustomers",
  "Failed to fetch customers",
  async (req) => ({ data: await getCustomers(ctxOf(req)) }),
);

export const getDebitNoteRevenueAccounts = handle(
  "getDebitNoteRevenueAccounts",
  "Failed to fetch accounts",
  async (req) => ({ data: await svc.getRevenueAccounts(ctxOf(req)) }),
);

export const getDebitNoteCostCenters = handle(
  "getDebitNoteCostCenters",
  "Failed to fetch cost centers",
  async (req) => ({ data: await svc.getCostCenters(ctxOf(req)) }),
);

export const getDebitNoteNextDocNo = handle(
  "getDebitNoteNextDocNo",
  "Failed to get next debit note no.",
  async (req) => ({ data: await svc.getNextDocNo(ctxOf(req), req.query) }),
);

export const getDebitNote = handle(
  "getDebitNote",
  "Failed to fetch debit note",
  async (req) => ({ data: await svc.getDebitNote(ctxOf(req), query(req)) }),
);

export const getDebitNotePrint = handle(
  "getDebitNotePrint",
  "Failed to fetch debit note print data",
  async (req) => {
    const data = await getDebitNotePrintData(ctxOf(req), query(req));
    if (!data) throw new ServiceError(404, "Debit Note not found");
    return { data };
  },
);

export const saveDebitNote = handle(
  "saveDebitNote",
  "Not saved, try again",
  async (req) => svc.saveDebitNote(ctxOf(req), req.body),
);

export const deleteDebitNote = handle(
  "deleteDebitNote",
  "Not deleted, try again",
  async (req) => svc.deleteDebitNote(ctxOf(req), query(req)),
);

export const postDebitNote = handle(
  "postDebitNote",
  "Not posted, try again",
  async (req) => svc.postDebitNote(ctxOf(req), req.body),
);
