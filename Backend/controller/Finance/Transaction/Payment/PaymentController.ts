import { Request, Response } from "express";

import pool from "../../../../DB/db.js";
import { copyWithOverwrite, targetDocumentExists } from "../../../../utils/copyOverwrite.js";

import {
    deletePaymentService,
    savePaymentService,
    updatePaymentService,
} from "../../../../services/Finance/Transaction/Payment/PaymentService.js";
import { GetPaymentData } from "../../../../services/Finance/Transaction/Payment/GetPaymentDataService.js"
import {
    cleanReceiptPayload,
    CheckISdividISccid,
    isActivePeriod,
} from "../../../../utils/helper.js";
import { UserAudit } from "../../../../utils/UserAudit.js";
import type { ReceiptContext } from "../../../../middleware/receiptContext.js";
import { GetPaymentDocType } from "../../../../utils/PaymentDocType.js"
import { getReceiptPrintData } from "../../../../services/receiptPrintService.js";
import { GetStrDocType } from "../../../../utils/docType.js";
import { getPaymentPrintData } from "../../../../services/Finance/Transaction/Payment/PaymentPrintService.js";

/* Set by requireReceiptContext middleware (headers sent from localStorage). */
const getCtx = (res: Response): ReceiptContext =>
    res.locals.ctx as ReceiptContext;

/* the caption of the menu (the audit trail names the screen) */
const SCREEN_NAME = "Payment";

/* the audit note of a Payment: the same lines for Save, Modify and Delete */
const buildPaymentAuditNote = (data: any): string =>
    `Date : ${data?.header?.dtpDate ?? ""}\n` +
    `Cash/Bank Account Name: ${data?.header?.cbAccountName ?? ""}\n` +
    `Paid To : ${data?.header?.paidTo ?? ""}\n` +
    `Amount : ${Number(data?.total ?? 0)}`;

/* USER AUDIT: called only after the operation has actually succeeded. The payment is already saved / modified / deleted,
   so an audit-logging problem is only logged - it never fails the request (as GL Beginning Balance).
   (Posting goes through applyReceiptPost, which audits it under the Payment screen for BP / CP.) */
const auditPayment = async (
    ctx: ReceiptContext,
    lkpBranch: string,
    docType: string,
    txtDocNo: string,
    action: "S" | "M" | "D",
    note: string,
) => {
    try {
        await UserAudit(
            ctx.pstrCoID,
            ctx.pstrYear,
            lkpBranch,
            docType,
            txtDocNo,
            SCREEN_NAME,
            action,
            ctx.pstrUserID,
            note,
        );
    } catch (auditError: unknown) {
        console.error(`UserAudit error (payment ${action}):`, auditError);
    }
};

/* =========================================================
   GET PAYMENT INITIAL DATA
========================================================= */

export const getPayment = async (
    req: Request,
    res: Response,
): Promise<Response> => {
    try {
        const { pstrCoID, pstrYear, pstrUserID } = getCtx(res);

        const year = Number(pstrYear);

        /* B -> BP, C -> CP */
        const paymentType = GetPaymentDocType(req.query.lkpType ?? "B");

        const branchResult = await pool.query(
            `SELECT * FROM dbo.filluserbranch($1, $2)`,
            [pstrCoID, pstrUserID],
        );

        const defaultBranchResult = await pool.query(
            `SELECT * FROM dbo.filldefaultbranch($1, $2)`,
            [pstrCoID, pstrUserID],
        );

        const defaultBranch =
            defaultBranchResult.rows[0]?.fbrid ||
            defaultBranchResult.rows[0]?.filldefaultbranch ||
            null;

        const finparamResult = await pool.query(`SELECT * FROM dbo.fillfinparam()`);

        const accountsResult = await pool.query(
            `SELECT * FROM dbo.filllookupaccountname($1)`,
            [pstrCoID],
        );

        const accountsidResult = await pool.query(
            `SELECT * FROM dbo.filllookupaccountid($1)`,
            [pstrCoID],
        );

        let costCenters: any[] = [];

        try {
            const costCenterResult = await pool.query(
                `SELECT * FROM dbo.fillcostcenters($1)`,
                [pstrCoID],
            );

            costCenters = costCenterResult.rows;
        } catch (error: unknown) {
            console.warn(
                "Cost center loading failed:",
                error instanceof Error ? error.message : String(error),
            );

            costCenters = [];
        }

        let paymentNo: string | number | null = null;

        if (defaultBranch) {
            try {
                const paymentNoResult = await pool.query(
                    `SELECT * FROM dbo.getnextdocno($1, $2, $3, $4)`,
                    [pstrCoID, year, defaultBranch, paymentType],
                );

                paymentNo =
                    paymentNoResult.rows[0]?.getnextdocno ||
                    paymentNoResult.rows[0]?.fdocno ||
                    paymentNoResult.rows[0]?.docno ||
                    null;
            } catch (error: unknown) {
                console.warn(
                    "Payment number generation failed:",
                    error instanceof Error ? error.message : String(error),
                );
            }
        }

        return res.status(200).json({
            success: true,

            message: "Payment data loaded successfully",

            data: branchResult.rows || [],

            finparam: finparamResult.rows || [],

            accounts: accountsResult.rows || [],

            accountsortbyId: accountsidResult.rows || [],

            costCenters,

            defaultBranch,

            paymentNo,

            /* kept so the page can reuse the receipt reset logic */
            receiptNo: paymentNo,

            paymentType,
        });
    } catch (error: unknown) {
        console.error("PaymentController getPayment error:", error);

        return res.status(500).json({
            success: false,

            message: "Failed to load payment data",

            error: error instanceof Error ? error.message : String(error),
        });
    }
};

/* =========================================================
   GET DOCUMENT NUMBER
========================================================= */

export const getPaymentDocNo = async (
    req: Request,
    res: Response,
): Promise<Response> => {
    try {
        const { pstrCoID, pstrYear } = getCtx(res);

        const { strDocType, lkpBranch } = req.body;

        if (!strDocType) {
            return res.status(400).json({
                success: false,
                message: "Document type is required",
            });
        }

        const result = await pool.query(
            `SELECT * FROM dbo.getnextdocno($1, $2, $3, $4)`,
            [pstrCoID, Number(pstrYear), lkpBranch, GetPaymentDocType(strDocType)],
        );

        return res.status(200).json({
            success: true,
            data: result.rows,
        });
    } catch (error: unknown) {
        console.error("getPaymentDocNo error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to generate Payment No.",
            error: error instanceof Error ? error.message : String(error),
        });
    }
};

/* =========================================================
   SAVE PAYMENT
========================================================= */

export const savePayment = async (
    req: Request,
    res: Response,
): Promise<Response> => {
    try {
        const ctx = getCtx(res);

        const payload = cleanReceiptPayload(req.body);

        const docType = GetPaymentDocType(req.body.lkpType);

        // CHECK CC ID AND DIVISION BEFORE SAVE
        await CheckISdividISccid(payload, pool, ctx.pstrCoID);

        const active = await isActivePeriod(
            ctx.pstrCoID,
            payload?.lkpBranch,
            payload?.dtpDate,
        );

        if (!active) {
            return res.status(400).json({
                success: false,
                message: "'Date' must be within the Active Period",
            });
        }

        const { lkpBranch, txtDocNo } = req.body;

        const existing = await GetPaymentData({
            pstrCoID: ctx.pstrCoID,
            pstrYear: ctx.pstrYear,
            lkpBranch: String(lkpBranch),
            lkpType: docType,
            txtDocNo: String(txtDocNo),
        });

        if (existing?.exists) {
            const next = await pool.query(
                `SELECT * FROM dbo.getnextdocno($1, $2, $3, $4)`,
                [ctx.pstrCoID, Number(ctx.pstrYear), lkpBranch, docType],
            );

            const newPaymentNo = next.rows[0]?.getnextdocno;

            if (!newPaymentNo || String(newPaymentNo) === String(txtDocNo)) {
                throw new Error("Unable to generate a new Payment No");
            }

            return res.status(409).json({
                success: false,
                receiptNoChanged: true,
                oldReceiptNo: txtDocNo,
                newReceiptNo: newPaymentNo,
                message: `Payment No ${txtDocNo} is already used`,
            });
        }

        const result = await savePaymentService(payload, ctx);

        // USER AUDIT (only after the save has actually succeeded)
        const savedDocNo = String(result.data?.txtDocNo ?? txtDocNo);
        await auditPayment(
            ctx,
            String(lkpBranch),
            docType,
            savedDocNo,
            "S",
            buildPaymentAuditNote(
                await GetPaymentData({
                    pstrCoID: ctx.pstrCoID,
                    pstrYear: ctx.pstrYear,
                    lkpBranch: String(lkpBranch),
                    lkpType: docType,
                    txtDocNo: savedDocNo,
                }).catch(() => null),
            ),
        );

        return res.status(200).json({
            success: true,
            message: result.message,
            data: result.data,
        });
    } catch (error: unknown) {
        console.error("savePayment error:", error);

        return res.status(400).json({
            success: false,
            message:
                error instanceof Error ? error.message : "Payment could not be saved",
        });
    }
};

/* =========================================================
   MODIFY PAYMENT
========================================================= */

export const modifyPayment = async (
    req: Request,
    res: Response,
): Promise<Response> => {
    try {
        const ctx = getCtx(res);

        const payload = cleanReceiptPayload(req.body);

        // CHECK CC ID AND DIVISION BEFORE SAVE
        await CheckISdividISccid(payload, pool, ctx.pstrCoID);

        const active = await isActivePeriod(
            ctx.pstrCoID,
            payload?.lkpBranch,
            payload?.dtpDate,
        );

        if (!active) {
            return res.status(400).json({
                success: false,
                message: "'Date' must be within the Active Period",
            });
        }

        const result = await updatePaymentService(payload, ctx);

        // USER AUDIT (only after the modify has actually succeeded)
        const modType = GetPaymentDocType(req.body.lkpType);
        const modDocNo = String(req.body.txtDocNo ?? "");
        await auditPayment(
            ctx,
            String(req.body.lkpBranch),
            modType,
            modDocNo,
            "M",
            buildPaymentAuditNote(
                await GetPaymentData({
                    pstrCoID: ctx.pstrCoID,
                    pstrYear: ctx.pstrYear,
                    lkpBranch: String(req.body.lkpBranch),
                    lkpType: modType,
                    txtDocNo: modDocNo,
                }).catch(() => null),
            ),
        );

        return res.status(200).json({
            success: true,
            message: result.message,
            data: result.data,
        });
    } catch (error: unknown) {
        console.error("modifyPayment error:", error);

        return res.status(400).json({
            success: false,
            message:
                error instanceof Error
                    ? error.message
                    : "Payment could not be modified",
        });
    }
};

/* =========================================================
   GET PAYMENT FOR MODIFY
========================================================= */

export async function GetPaymentDatas(
    req: Request,
    res: Response,
): Promise<Response> {
    try {
        const { lkpBranch, lkpType, txtDocNo } = req.query;

        const { pstrCoID, pstrYear } = getCtx(res);

        const isBlank = (value: unknown): boolean =>
            value === undefined || value === null || String(value).trim() === "";

        if (isBlank(lkpBranch)) {
            return res.status(400).json({
                exists: false,
                header: null,
                rows: [],
                message: "Branch is required",
            });
        }

        if (isBlank(lkpType)) {
            return res.status(400).json({
                exists: false,
                header: null,
                rows: [],
                message: "Payment type is required",
            });
        }

        if (isBlank(txtDocNo)) {
            return res.status(400).json({
                exists: false,
                header: null,
                rows: [],
                message: "Document number is required",
            });
        }

        const result = await GetPaymentData({
            pstrCoID,
            pstrYear,
            lkpBranch: String(lkpBranch),
            lkpType: GetPaymentDocType(lkpType),
            txtDocNo: String(txtDocNo),
        });

        if (!result || result.exists === false) {
            return res.status(404).json(
                result || {
                    exists: false,
                    header: null,
                    rows: [],
                    message: "Payment not found",
                },
            );
        }

        return res.status(200).json(result);
    } catch (error: unknown) {
        console.error("GetPaymentDatas error:", error);

        return res.status(500).json({
            exists: false,
            header: null,
            rows: [],
            message:
                error instanceof Error ? error.message : "Failed to load payment",
        });
    }
}

/* =========================================================
   DELETE PAYMENT
========================================================= */

export const DeletePayment = async (
    req: Request,
    res: Response,
): Promise<Response> => {
    try {
        const ctx = getCtx(res);

        const { lkpBranch, lkpType, txtDocNo } = req.body;

        if (!lkpBranch) {
            return res.status(400).json({ message: "branch is required" });
        }

        if (!lkpType) {
            return res.status(400).json({ message: "type is required" });
        }

        if (!txtDocNo) {
            return res.status(400).json({ message: "Doc.No is required" });
        }

        const docType = GetPaymentDocType(lkpType);

        // GET EXISTING PAYMENT BEFORE DELETE (for audit)
        const paymentData = await GetPaymentData({
            pstrCoID: ctx.pstrCoID,
            pstrYear: ctx.pstrYear,
            lkpBranch,
            lkpType: docType,
            txtDocNo,
        });

        const gstrUserAuditNote = buildPaymentAuditNote(paymentData);

        const result = await deletePaymentService(
            { lkpBranch, lkpType: docType, txtDocNo },
            ctx,
        );

        // USER AUDIT (only after the delete has actually succeeded)
        await auditPayment(ctx, lkpBranch, docType, txtDocNo, "D", gstrUserAuditNote);

        return res.status(200).json({
            success: true,
            message: result.message,
            data: result.data,
        });
    } catch (error: unknown) {
        console.error("DeletePayment error:", error);

        return res.status(400).json({
            success: false,
            message:
                error instanceof Error ? error.message : "Payment could not be deleted",
        });
    }
};


export const getPaymentPrint = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { pstrCoID, pstrYear } = getCtx(res);

    const asText = (value: unknown): string =>
      typeof value === "string" ? value.trim() : "";

    const strbranch = asText(req.query.lkpBranch);
    const lkpType = GetStrDocType(asText(req.query.lkpType));
    const strdocNo = asText(req.query.txtDocNo);

    if (!strbranch || !lkpType || !strdocNo) {
      return res.status(400).json({
        success: false,
        message: "Branch, payment type and payment number are required",
      });
    }

     const result = await pool.query(
      `SELECT dbo.getcompanylogo($1) AS fcompanylogo`,
      [pstrCoID]
    );
    const logoBuffer = result.rows[0]?.fcompanylogo as Buffer | null | undefined;

    const data = await getPaymentPrintData({
      coId: pstrCoID,
      year: pstrYear,
      branch: strbranch,
      lkpType,
      docNo: strdocNo,
    });

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Payment not found. Save the payment before printing.",
      });
    }

    return res.status(200).json({
      success: true,
      data:{
        ...data,
        logoUrl: logoBuffer?.length
          ? `data:image/png;base64,${logoBuffer.toString("base64")}`
          : undefined,
      },
    });
  } catch (error: unknown) {
    console.error("getPaymentPrint error:", error);

    const message =
      error instanceof Error
        ? error.message
        : "Failed to load payment for printing";

    /* Bad input rejected by the service is a client error, not a server error */
    const isClientError =
      error instanceof Error &&
      (error.message.startsWith("Unsupported document type") ||
        error.message.startsWith("Invalid value for"));

    return res.status(isClientError ? 400 : 500).json({
      success: false,
      message,
    });
  }
};
/* =========================================================
   COPY PAYMENT  (dbo.sp_pagepvscopy, same flow as Receipt copy)
   body: { strBrID, strDocNo, strSourceBrID, strSourceDocNo,
           strDocType (B / C), dtpDate (DD/MM/YYYY or DD-MM-YYYY) }
========================================================= */

export const copyPayment = async (
    req: Request,
    res: Response,
): Promise<Response> => {
    try {
        const { pstrCoID, pstrYear, pstrUserID } = getCtx(res);
        const {
            strBrID,
            strDocNo,
            strSourceBrID,
            strSourceDocNo,
            strDocType,
            dtpDate,
            strDocTypeNo,
            overwrite,
        } = req.body ?? {};

        if (
            !strBrID ||
            !strDocNo ||
            !strSourceBrID ||
            !strSourceDocNo ||
            !strDocType ||
            !dtpDate ||
            !String(strDocTypeNo ?? "").trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Missing required payment copy fields",
            });
        }

        const parts = String(dtpDate).split(/[/-]/);
        const [day, month, year] = parts.map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));

        if (
            parts.length !== 3 ||
            !/^\d{4}$/.test(parts[2]) ||
            date.getUTCFullYear() !== year ||
            date.getUTCMonth() !== month - 1 ||
            date.getUTCDate() !== day
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment date. Expected DD/MM/YYYY",
            });
        }

        const formattedDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")} 00:00:00`;
        const docType = GetPaymentDocType(strDocType);
        const targetNo = String(strDocNo).trim();
        const digits = targetNo.match(/(\d{1,9})$/);

        const target = {
            coId: String(pstrCoID),
            year: pstrYear,
            brId: String(strBrID),
            docType,
            docNo: targetNo,
        };

        if (!overwrite && (await targetDocumentExists(target))) {
            return res.status(409).json({
                success: false,
                exists: true,
                message: "Payment No. already exists",
            });
        }

        const outcome = await copyWithOverwrite(target, Boolean(overwrite), true, async (client) => {
        await client.query(
            `CALL dbo.sp_pagepvscopy($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [
                pstrCoID,
                Number(pstrYear),
                strBrID,
                targetNo,
                digits ? parseInt(digits[1], 10) : 0,
                strSourceBrID,
                docType,
                String(strSourceDocNo).trim(),
                formattedDate,
                pstrUserID,
                "Payment",
                // fdoctypeno of the copy: built by the frontend (getDocTypeNo), passed unchanged
                String(strDocTypeNo).trim(),
            ],
        );
        });

        if (outcome.posted) {
            return res.status(409).json({
                success: false,
                message: "Payment No. is posted and cannot be overwritten",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Payment copied successfully",
        });
    } catch (error: unknown) {
        console.error("Payment copy error:", error);

        return res.status(500).json({
            success: false,
            message:
                error instanceof Error ? error.message : "Failed to copy payment",
        });
    }
};
