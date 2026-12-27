import { Response,Request } from "express";
import { AuthenticatedRequest } from "../../../../middleware/authMiddleware.js";
import * as svc from "../../../../services/Finance/Transaction/Invoice/InvoiceService.js";
import { RptTaxInvPrint, ValidationError } from "../../../../services/Finance/Transaction/Invoice/Rpttaxinvprint.service.js";
import { mapInvoiceRows } from "../../../../utils/invoiceMapper.js";
import pool from "../../../../DB/db.js";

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

export const getInvoiceDivisions = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const data = await svc.getDivisions(ctxOf(req), req.query);
    return res.status(200).json({ success: true, data });
  } catch (e) {
    return fail(res, e, "getInvoiceDivisions", "Failed to fetch divisions");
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



export const deleteInvoiceLine = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { message, data } = await svc.deleteInvoiceLine(
      ctxOf(req),
      req.query as Record<string, string>,
    );
    return res.status(200).json({ success: true, message, data });
  } catch (e) {
    return fail(res, e, "deleteInvoiceLine", "Line not deleted, try again");
  }
};

export const getRptTaxInvPrint = async (req: Request, res: Response) => {
  try {
    const user = res.locals?.user as
      | { coId?: string; userId?: string }
      | undefined;
    const fCoID = user?.coId ?? String(req.query.fcoid ?? "");

    const rows = await RptTaxInvPrint(pool, {
      fCoID,
      fBrID: String(req.query.brId ?? ""),
      fDocType: String(req.query.docType ?? ""),
      fDocNo: String(req.query.docNo ?? ""),
    });

    if (rows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "Invoice not found." });
    }

    const result = await pool.query(
      `SELECT dbo.getcompanylogo($1) AS fcompanylogo`,
      [fCoID]
    );
    const logoBuffer = result.rows[0]?.fcompanylogo as Buffer | null | undefined;

    const data = mapInvoiceRows(rows as unknown as Record<string, unknown>[], {
      preparedBy: user?.userId,
    });

    /* the heading follows the Business Type of the customer (B2B: TAX INVOICE, B2C: SIMPLIFIED TAX INVOICE);
       no / unknown type: the default heading of the print is kept */
    const bt = await pool.query(
      `SELECT cs.fbussinesstype FROM dbo.tblinvoice i
         JOIN dbo.tblaccountcs cs ON cs.fcoid = i.fcoid AND cs.fcsaccountid = i.fcustomerid
        WHERE i.fcoid = $1 AND i.fbrid = $2 AND i.fdoctype = $3 AND i.fdocno = $4 LIMIT 1`,
      [fCoID, String(req.query.brId ?? ""), String(req.query.docType ?? ""), String(req.query.docNo ?? "").trim().toUpperCase()],
    );
    const businessType = String(bt.rows[0]?.fbussinesstype ?? "").trim().toUpperCase();
    const heading =
      businessType === "B2C"
        ? "SIMPLIFIED TAX INVOICE - فاتورة ضريبية مبسطة"
        : businessType === "B2B"
          ? "TAX INVOICE - فاتورة ضريبية"
          : undefined;

    return res.json({
      success: true,
      data: {
        ...data,
        ...(heading ? { heading } : {}),
        logoUrl: logoBuffer?.length
          ? `data:image/png;base64,${logoBuffer.toString("base64")}`
          : undefined,
      },
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return res.status(400).json({ success: false, message: error.message });
    }

    console.error("sp_rpttaxinvprint error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Could not load the tax invoice." });
  }
};