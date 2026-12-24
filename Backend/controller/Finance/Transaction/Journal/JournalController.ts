import type { Request, Response } from "express";

import pool from "../../../../DB/db.js";
import { copyWithOverwrite, targetDocumentExists } from "../../../../utils/copyOverwrite.js";
import { UserAudit } from "../../../../utils/UserAudit.js";

import type { ReceiptContext } from "../../../../middleware/receiptContext.js";

import {
    JournalError,
    JOURNAL_DOC_TYPE,
    getJournalService,
    getJournalTypesService,
    saveJournalService,
    updateJournalService,
    deleteJournalService,
    postJournalService,
} from "../../../../services/Finance/Transaction/Journal/JournalService.js";
import { getJournalPrintData } from "../../../../services/Finance/Transaction/Journal/JournalPrintService.js";

/* TODO: use the same way the receipt controller reads the context
   (company / year / user from the frontend localStorage values). */
function getCtx(res: Response): ReceiptContext {
    return res.locals.ctx as ReceiptContext;
}

/* the caption of the menu (the audit trail names the screen) */
const SCREEN_NAME = "Journal Voucher";

/* USER AUDIT: called only after the operation has actually succeeded. The document is already saved / deleted / posted,
   so an audit-logging problem is only logged - it never fails the request (as GL Beginning Balance). */
async function auditJournal(
    res: Response,
    lkpBranch: string,
    txtDocNo: string,
    action: "S" | "M" | "D" | "T",
    note: string,
) {
    try {
        const { pstrCoID, pstrYear, pstrUserID } = getCtx(res);

        await UserAudit(
            pstrCoID,
            String(pstrYear),
            lkpBranch,
            JOURNAL_DOC_TYPE,
            txtDocNo,
            SCREEN_NAME,
            action,
            pstrUserID,
            note,
        );
    } catch (auditError: unknown) {
        console.error(`UserAudit error (journal ${action}):`, auditError);
    }
}

function handleError(res: Response, error: unknown, fallback: string) {
    if (error instanceof JournalError) {
        return res.status(error.status).json({
            success: false,
            message: error.message,
        });
    }

    return res.status(500).json({
        success: false,
        message: error instanceof Error ? error.message : fallback,
    });
}

/* GET /api/journal/lookups  (same functions the receipt screen uses) */
export async function getJournalLookups(_req: Request, res: Response) {
    try {
        const { pstrCoID } = getCtx(res);

        const accountsResult = await pool.query(
            `SELECT * FROM dbo.filllookupaccountname($1)`,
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
        }

        return res.status(200).json({
            success: true,
            data: { accounts: accountsResult.rows || [], costCenters },
        });
    } catch (error: unknown) {
        return handleError(res, error, "Failed to load journal lookups");
    }
}

/* GET /api/journal/next-doc-no?brId=JD */
export async function getJournalDocNo(req: Request, res: Response) {
    try {
        const { pstrCoID, pstrYear } = getCtx(res);

        const brId = String(req.query.brId ?? "").trim();

        if (!brId) {
            return res
                .status(400)
                .json({ success: false, message: "Branch is required" });
        }

        const result = await pool.query(
            `SELECT * FROM dbo.getnextdocno($1, $2, $3, $4)`,
            [pstrCoID, pstrYear, brId, JOURNAL_DOC_TYPE],
        );

        const docNo = result.rows[0]?.fdocno;

        if (!docNo) {
            return res
                .status(500)
                .json({ success: false, message: "Failed to generate Journal No." });
        }

        return res.status(200).json({
            success: true,
            data: { docNo, docNoLen: Number(result.rows[0]?.fdocnolen) || 0 },
        });
    } catch (error: unknown) {
        return handleError(res, error, "Failed to generate Journal No.");
    }
}

/* GET /api/journal/types */
export async function getJournalTypes(_req: Request, res: Response) {
    try {
        const data = await getJournalTypesService(getCtx(res));

        return res.status(200).json({ success: true, data });
    } catch (error: unknown) {
        return handleError(res, error, "Failed to load journal types");
    }
}

/* GET /api/journal?lkpBranch=001&txtDocNo=JV0001 */
export async function getJournal(req: Request, res: Response) {
    try {
        const { lkpBranch, txtDocNo } = req.query as Record<string, string>;

        const result = await getJournalService(
            { lkpBranch, txtDocNo },
            getCtx(res),
        );

        return res.status(200).json({ success: true, ...result });
    } catch (error: unknown) {
        return handleError(res, error, "Failed to load journal");
    }
}

/* POST /api/journal */
export async function saveJournal(req: Request, res: Response) {
    try {
        const result = await saveJournalService(req.body, getCtx(res));

        await auditJournal(
            res,
            req.body.lkpBranch,
            req.body.txtDocNo,
            "S",
            `Journal No. : ${req.body.txtDocNo}; Date : ${req.body.dtpDate}; Lines : ${result.data?.rowCount}; Total Debit : ${Number(result.data?.totalDebit).toFixed(2)}; Total Credit : ${Number(result.data?.totalCredit).toFixed(2)}`,
        );

        return res.status(201).json({ success: true, ...result });
    } catch (error: unknown) {
        return handleError(res, error, "Failed to save journal");
    }
}

/* PUT /api/journal */
export async function updateJournal(req: Request, res: Response) {
    try {
        const result = await updateJournalService(req.body, getCtx(res));

        await auditJournal(
            res,
            req.body.lkpBranch,
            req.body.txtDocNo,
            "M",
            `Journal No. : ${req.body.txtDocNo}; Date : ${req.body.dtpDate}; Lines : ${result.data?.rowCount}; Total Debit : ${Number(result.data?.totalDebit).toFixed(2)}; Total Credit : ${Number(result.data?.totalCredit).toFixed(2)}`,
        );

        return res.status(200).json({ success: true, ...result });
    } catch (error: unknown) {
        return handleError(res, error, "Failed to modify journal");
    }
}

/* POST /api/journal/post */
export async function postJournal(req: Request, res: Response) {
    try {
        const { lkpBranch, txtDocNo } = req.body;

        const result = await postJournalService(
            { lkpBranch, txtDocNo },
            getCtx(res),
        );

        await auditJournal(
            res,
            lkpBranch,
            txtDocNo,
            "T",
            `Journal No. : ${txtDocNo} posted`,
        );

        return res.status(200).json({ success: true, ...result });
    } catch (error: unknown) {
        return handleError(res, error, "Failed to post journal");
    }
}

/* DELETE /api/journal?lkpBranch=001&txtDocNo=JV0001 */
export async function deleteJournal(req: Request, res: Response) {
    try {
        const { lkpBranch, txtDocNo } = req.query as Record<string, string>;

        /* what the journal holds is read first, for the audit note (it is gone after the delete) */
        let note = `Journal No. : ${txtDocNo}`;
        try {
            const before = await getJournalService({ lkpBranch, txtDocNo }, getCtx(res));
            if (before.header) {
                const sum = (field: string) =>
                    before.lines.reduce((t, l) => t + (Number(l[field]) || 0), 0);
                note = `Journal No. : ${txtDocNo}; Date : ${before.header.fdate}; Lines : ${before.lines.length}; Total Debit : ${sum("fdebit").toFixed(2)}; Total Credit : ${sum("fcredit").toFixed(2)}`;
            }
        } catch {
            /* the delete decides what the user sees; the note falls back to the number */
        }

        const result = await deleteJournalService(
            { lkpBranch, txtDocNo },
            getCtx(res),
        );

        await auditJournal(res, lkpBranch, txtDocNo, "D", note);

        return res.status(200).json({ success: true, ...result });
    } catch (error: unknown) {
        return handleError(res, error, "Failed to delete journal");
    }
}

/* Add to your journal controller file.
   Import: import { getJournalPrintData } from "./journalPrint.service.js";  (adjust path) */

export const getJournalPrint = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { pstrCoID, pstrYear } = getCtx(res);

    const asText = (value: unknown): string =>
      typeof value === "string" ? value.trim() : "";

    const strbranch = asText(req.query.lkpBranch);
    const strdocNo = asText(req.query.txtDocNo);

    if (!strbranch || !strdocNo) {
      return res.status(400).json({
        success: false,
        message: "Branch and journal number are required",
      });
    }

    const data = await getJournalPrintData({
      coId: pstrCoID,
      year: pstrYear,
      branch: strbranch,
      docNo: strdocNo,
    });
     const result = await pool.query(
      `SELECT dbo.getcompanylogo($1) AS fcompanylogo`,
      [pstrCoID]
    );
    const logoBuffer = result.rows[0]?.fcompanylogo as Buffer | null | undefined;


    console.log("data==",data)
    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Journal not found. Save the journal before printing.",
      });
    }

 return res.status(200).json({
      success: true,
      data:{
        ...data,
        logoUrl: logoBuffer?.length? `data:image/png;base64,${logoBuffer.toString("base64")}`
          : undefined,
      },
    });  } catch (error: unknown) {
    console.error("getJournalPrint error:", error);

    const message =
      error instanceof Error ? error.message : "Failed to load journal for printing";

    const isClientError =
      error instanceof Error && error.message.startsWith("Invalid value for");

    return res.status(isClientError ? 400 : 500).json({ success: false, message });
  }
};

/* Route:  router.get("/journal/print", getJournalPrint); */
/* POST /api/journal/copy  (dbo.sp_pagejvcopy, same flow as Receipt copy)
   body: { strBrID, strDocNo, strSourceBrID, strSourceDocNo,
           dtpDate (DD/MM/YYYY or DD-MM-YYYY) } */
export async function copyJournal(req: Request, res: Response) {
    try {
        const { pstrCoID, pstrYear, pstrUserID } = getCtx(res);
        const { strBrID, strDocNo, strSourceBrID, strSourceDocNo, dtpDate, strDocTypeNo, overwrite } =
            req.body ?? {};

        if (
            !strBrID ||
            !strDocNo ||
            !strSourceBrID ||
            !strSourceDocNo ||
            !dtpDate ||
            !String(strDocTypeNo ?? "").trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Missing required journal copy fields",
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
                message: "Invalid journal date. Expected DD/MM/YYYY",
            });
        }

        const formattedDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")} 00:00:00`;
        const targetNo = String(strDocNo).trim();
        const digits = targetNo.match(/(\d{1,9})$/);

        const target = {
            coId: String(pstrCoID),
            year: pstrYear,
            brId: String(strBrID),
            docType: JOURNAL_DOC_TYPE,
            docNo: targetNo,
        };

        if (!overwrite && (await targetDocumentExists(target))) {
            return res.status(409).json({
                success: false,
                exists: true,
                message: "Journal No. already exists",
            });
        }

        const outcome = await copyWithOverwrite(target, Boolean(overwrite), true, async (client) => {
        await client.query(
            `CALL dbo.sp_pagejvcopy($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
                pstrCoID,
                Number(pstrYear),
                strBrID,
                targetNo,
                digits ? parseInt(digits[1], 10) : 0,
                strSourceBrID,
                String(strSourceDocNo).trim(),
                formattedDate,
                pstrUserID,
                "Journal",
                // fdoctypeno of the copy: built by the frontend (getDocTypeNo), passed unchanged
                String(strDocTypeNo).trim(),
            ],
        );
        });

        if (outcome.posted) {
            return res.status(409).json({
                success: false,
                message: "Journal No. is posted and cannot be overwritten",
            });
        }

        return res.status(200).json({
            success: true,
            message: "Journal copied successfully",
        });
    } catch (error) {
        return handleError(res, error, "Failed to copy journal");
    }
}
