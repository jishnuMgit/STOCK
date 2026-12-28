import { Response } from "express";
import { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import * as svc from "../../../../services/Finance/Transaction/CreditNote/CreditNoteService.js";
/* plain lookups (customers, VAT slabs) are the same lists the Invoice screen uses */
import {
  ServiceError,
  getCustomers,
  getVatSlabs,
} from "../../../../services/Finance/Transaction/Invoice/InvoiceService.js";
import pool from "../../../../DB/db.js";
import { RptTaxInvPrint, ValidationError } from "../../../../services/Finance/Transaction/Invoice/Rpttaxinvprint.service.js";
import { mapInvoiceRows } from "../../../../utils/invoiceMapper.js";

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


export const getCreditNotePrint = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const fCoID = req.user?.CoID ?? String(req.query.fcoid ?? "");

    const rows = await RptTaxInvPrint(pool, {
      fCoID,
      fBrID: String(req.query.brId ?? ""),
      fDocType: "INVR",
      fDocNo: String(req.query.docNo ?? ""),
    });

    if (rows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Credit note not found." });
    }

    // Company logo
    const logoResult = await pool.query(
      `SELECT dbo.getcompanylogo($1) AS fcompanylogo`,
      [fCoID],
    );

    const logoBuffer = logoResult.rows[0]?.fcompanylogo as
      | Buffer
      | null
      | undefined;

    // Map invoice rows
    const data = mapInvoiceRows(
      rows as unknown as Record<string, unknown>[],
      { preparedBy: req.user?.userId },
    );

    // Get business type directly from stored procedure result
    const businessType = String(
      (rows[0] as unknown as Record<string, unknown>)?.fbussinesstype ?? "",
    )
      .trim()
      .toUpperCase();

    // Credit note heading
    console.log("businessType",businessType)
    const heading =
      businessType === "B2C"
        ? "SIMPLIFIED TAX REFUND NOTE - مذكرة مبسطة لاسترداد الضرائب"
        : businessType === "B2B"
          ? "TAX CREDIT NOTE - REFUND - إشعار دائن ضريبي"
          : "CREDIT NOTE - إشعار دائن";

    return res.json({
      success: true,
      data: {
        ...data,
        heading,
        logoUrl: logoBuffer?.length
          ? `data:image/png;base64,${logoBuffer.toString("base64")}`
          : undefined,
      },
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Credit note print error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not load the credit note.",
    });
  }
};

