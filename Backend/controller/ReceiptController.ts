import { Request, Response } from "express";

import pool from "../DB/db.js";
import { copyWithOverwrite, targetDocumentExists } from "../utils/copyOverwrite.js";

import {
  deleteReceiptService,
  saveReceiptService,
  updateReceiptService,
} from "../services/receiptService.js";
import {
  cleanReceiptPayload,
  CheckISdividISccid,
  isActivePeriod,
} from "../utils/helper.js";
import { getReceiptPrintData } from "../services/receiptPrintService.js";
import { buildReceiptWorkbook } from "../services/Finance/Transaction/receiptExcel.js";
import { GetData } from "../services/GetDataService.js";
import { UserAudit } from "../utils/UserAudit.js";
import type { ReceiptContext } from "../middleware/receiptContext.js";
import { GetStrDocType } from "../utils/docType.js";
import { applyDocumentPosting } from "../utils/ApplyDocumentPosting.js";

/* Set by requireReceiptContext middleware (headers sent from localStorage). */
const getCtx = (res: Response): ReceiptContext =>
  res.locals.ctx as ReceiptContext;

/* the caption of the menu (the audit trail names the screen) */
const SCREEN_NAME = "Receipt";

/* the audit note of a Receipt: the same lines for Save, Modify and Delete */
const buildReceiptAuditNote = (data: any): string =>
  `Date : ${data?.header?.dtpDate ?? ""}\n` +
  `Cash/Bank Account Name: ${data?.header?.cbAccountName ?? ""}\n` +
  `Received From : ${data?.header?.receivedFrom ?? ""}\n` +
  `Amount : ${Number(data?.total ?? 0)}`;

/* USER AUDIT: called only after the operation has actually succeeded. The receipt is already saved / deleted / posted,
   so an audit-logging problem is only logged - it never fails the request (as GL Beginning Balance). */
const auditReceipt = async (
  coId: string,
  year: string,
  userId: string,
  lkpBranch: string,
  docType: string,
  txtDocNo: string,
  action: "S" | "M" | "D" | "T",
  note: string,
  screenName: string = SCREEN_NAME,
) => {
  try {
    await UserAudit(
      coId,
      year,
      lkpBranch,
      docType,
      txtDocNo,
      screenName,
      action,
      userId,
      note,
    );
  } catch (auditError: unknown) {
    console.error(`UserAudit error (receipt ${action}):`, auditError);
  }
};

/* =========================================================
   GET RECEIPT INITIAL DATA
========================================================= */

export const getReceipt = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { pstrCoID, pstrYear, pstrUserID } = getCtx(res);

    const year = Number(pstrYear);

    /* B -> BR, C -> CR (GET request: type comes from the query string) */

    const receiptType = GetStrDocType(req.query.lkpType ?? "B");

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

    /* INITIAL RECEIPT NUMBER (getnextdocno expects BR / CR) */

    let receiptNo: string | number | null = null;

    if (defaultBranch) {
      const receiptNoResult = await pool.query(
        `SELECT * FROM dbo.getnextdocno($1, $2, $3, $4)`,
        [pstrCoID, year, defaultBranch, receiptType],
      );

      receiptNo =
        receiptNoResult.rows[0]?.getnextdocno ||
        receiptNoResult.rows[0]?.fdocno ||
        receiptNoResult.rows[0]?.docno ||
        null;
    } else {
      console.warn(
        "Default branch not found. Receipt number was not generated.",
      );
    }

    return res.status(200).json({
      success: true,

      message: "Receipt data loaded successfully",

      data: branchResult.rows || [],

      finparam: finparamResult.rows || [],

      accounts: accountsResult.rows || [],

      accountsortbyId: accountsidResult.rows || [],

      costCenters,

      defaultBranch,

      receiptNo,

      receiptType,
    });
  } catch (error: unknown) {
    console.error("ReceiptsControllers error:", error);

    return res.status(500).json({
      success: false,

      message: "Failed to load receipt data",

      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   GET RECEIPT TYPE (cash / bank accounts)
========================================================= */

export const getReceiptType = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { pstrCoID } = getCtx(res);

    const { lkpType } = req.body;

    if (!lkpType) {
      return res.status(400).json({
        success: false,
        message: "Type parameter is required",
      });
    }

    if (lkpType !== "C" && lkpType !== "B") {
      return res.status(400).json({
        success: false,
        message: "cashorbank parameter must be either 'C' or 'B'",
      });
    }

    const result = await pool.query(
      `SELECT * FROM dbo.filllookupcbaccountname($1,$2)`,
      [pstrCoID, lkpType],
    );

    return res.status(200).json({
      success: true,
      lkpType,
      data: result.rows,
    });
  } catch (error: unknown) {
    console.error("GetReceiptCashORBank error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load cash/bank accounts",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   COPY RECEIPT (DUMMY API)
========================================================= */




export const copyReceipt = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const payload = req.body ?? {};

    const {
      gstrCoID,
      PstrYear,
      strBrID,
      strDocNo,
      strSourceBrID,
      strDocType,
      strSourceDocNo,
      dtpDate,
      PstrUserID,
      strDocTypeNo,
      overwrite,
    } = payload;

    // Validate required fields
    if (
      !gstrCoID ||
      !PstrYear ||
      !strBrID ||
      !strDocNo ||
      !strSourceBrID ||
      !strDocType ||
      !strSourceDocNo ||
      !dtpDate ||
      !PstrUserID ||
      !String(strDocTypeNo ?? "").trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing required receipt copy fields",
      });
    }

    // Convert DD/MM/YYYY to PostgreSQL timestamp
    const dateParts = dtpDate.split("/");

    if (
      dateParts.length !== 3 ||
      !/^\d{2}$/.test(dateParts[0]) ||
      !/^\d{2}$/.test(dateParts[1]) ||
      !/^\d{4}$/.test(dateParts[2])
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid date format. Expected DD/MM/YYYY",
      });
    }

    const [day, month, year] = dateParts.map(Number);

    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid receipt date",
      });
    }

    const formattedDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")} 00:00:00`;

    const target = {
      coId: String(gstrCoID),
      year: PstrYear,
      brId: String(strBrID),
      docType: String(strDocType),
      docNo: String(strDocNo).trim(),
    };

    if (!overwrite && (await targetDocumentExists(target))) {
      return res.status(409).json({
        success: false,
        exists: true,
        message: "Receipt No. already exists",
      });
    }

    // Execute PostgreSQL procedure (overwrite removes the existing target first, same transaction)
    const outcome = await copyWithOverwrite(target, Boolean(overwrite), false, async (client) => {
    await client.query(
      `CALL dbo.sp_pagervscopy(
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10, $11
      )`,
      [
        gstrCoID,
        Number(PstrYear),
        strBrID,
        strDocNo,
        strSourceBrID,
        strDocType,
        strSourceDocNo,
        formattedDate,
        PstrUserID,
        null,
        // fdoctypeno of the copy: built by the frontend (getDocTypeNo), passed unchanged
        String(strDocTypeNo).trim(),
      ],
    );
    });

    if (outcome.posted) {
      return res.status(409).json({
        success: false,
        message: "Receipt No. is posted and cannot be overwritten",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Receipt copied successfully",
      data: {
        strBrID,
        strDocNo,
        strSourceBrID,
        strSourceDocNo,
        strDocType,
        dtpDate,
      },
    });
  } catch (error: any) {
    console.error("Receipt copy error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to copy receipt",
    });
  }
};


/* =========================================================
   GET DOCUMENT NUMBER
========================================================= */

export const getDocNo = async (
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
      [pstrCoID, Number(pstrYear), lkpBranch, GetStrDocType(strDocType)],
    );

    return res.status(200).json({
      success: true,
      data: result.rows,
    });
  } catch (error: unknown) {
    console.error("GetReceipt No.  error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to generate Receipt No.",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   GET CUSTOMER DIVISION
========================================================= */

export const getDivID = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { pstrCoID } = getCtx(res);

    const { accountId } = req.body;

    if (!accountId) {
      return res.status(400).json({
        success: false,
        message: "Account ID is required",
      });
    }

    const result = await pool.query(
      `SELECT * FROM dbo.fillcustomerdivisions($1, $2)`,
      [pstrCoID, accountId],
    );

    return res.status(200).json({
      success: true,
      message: "Customer divisions loaded successfully",
      data: result.rows || [],
    });
  } catch (error: unknown) {
    console.error("GetCustomerDivisions error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load customer divisions",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

/* =========================================================
   SAVE RECEIPT
========================================================= */

export const saveReceipt = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const ctx = getCtx(res);

    const payload = cleanReceiptPayload(req.body);

    const docType = GetStrDocType(req.body.lkpType);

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

    const existing = await GetData({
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

      const newReceiptNo = next.rows[0]?.getnextdocno;

      if (!newReceiptNo || String(newReceiptNo) === String(txtDocNo)) {
        throw new Error("Unable to generate a new Receipt No");
      }

      return res.status(409).json({
        success: false,
        receiptNoChanged: true,
        oldReceiptNo: txtDocNo,
        newReceiptNo,
        message: `Receipt No ${txtDocNo} is already used`,
      });
    }

    const result = await saveReceiptService(payload, ctx);

    // USER AUDIT (only after the save has actually succeeded)
    const savedDocNo = String(result.data?.txtDocNo ?? txtDocNo);
    await auditReceipt(
      ctx.pstrCoID,
      ctx.pstrYear,
      ctx.pstrUserID,
      String(lkpBranch),
      docType,
      savedDocNo,
      "S",
      buildReceiptAuditNote(
        await GetData({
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
    console.error("ReceiptsControllers error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error ? error.message : "Receipt could not be saved",
    });
  }
};

/* =========================================================
   MODIFY RECEIPT
========================================================= */

export const modifyReceipt = async (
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

    const result = await updateReceiptService(payload, ctx);

    // USER AUDIT (only after the modify has actually succeeded)
    const modType = GetStrDocType(req.body.lkpType);
    const modDocNo = String(req.body.txtDocNo ?? "");
    await auditReceipt(
      ctx.pstrCoID,
      ctx.pstrYear,
      ctx.pstrUserID,
      String(req.body.lkpBranch),
      modType,
      modDocNo,
      "M",
      buildReceiptAuditNote(
        await GetData({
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
    console.error("updateReceipt error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Receipt could not be modified",
    });
  }
};

/* =========================================================
   TEST GET
========================================================= */

export const testget = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    return res.status(200).json({
      success: true,
      message: "Test GET endpoint is working",
    });
  } catch (error: unknown) {
    console.error("testget error:", error);
  }
};

/* =========================================================
   GET RECEIPT FOR MODIFY
========================================================= */

export async function GetDatas(req: Request, res: Response): Promise<Response> {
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
        message: "Receipt type is required",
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

    const result = await GetData({
      pstrCoID,
      pstrYear,
      lkpBranch: String(lkpBranch),
      lkpType: GetStrDocType(lkpType),
      txtDocNo: String(txtDocNo),
    });

    if (!result || result.exists === false) {
      return res.status(404).json(
        result || {
          exists: false,
          header: null,
          rows: [],
          message: "Receipt not found",
        },
      );
    }

    return res.status(200).json(result);
  } catch (error: unknown) {
    console.error("GetDatas error:", error);

    return res.status(500).json({
      exists: false,
      header: null,
      rows: [],
      message:
        error instanceof Error ? error.message : "Failed to load receipt",
    });
  }
}

/* =========================================================
   DELETE RECEIPT
========================================================= */

export const DeleteReceipt = async (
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

    const docType = GetStrDocType(lkpType);

    // GET EXISTING RECEIPT BEFORE DELETE
    const receiptData = await GetData({
      pstrCoID: ctx.pstrCoID,
      pstrYear: ctx.pstrYear,
      lkpBranch,
      lkpType: docType,
      txtDocNo,
    });

    // DATA REQUIRED FOR AUDIT (read first: the receipt is gone after the delete)
    const gstrUserAuditNote = buildReceiptAuditNote(receiptData);

    const result = await deleteReceiptService(
      { lkpBranch, lkpType: docType, txtDocNo },
      ctx,
    );

    // USER AUDIT (only after the delete has actually succeeded)
    await auditReceipt(
      ctx.pstrCoID,
      ctx.pstrYear,
      ctx.pstrUserID,
      lkpBranch,
      docType,
      txtDocNo,
      "D",
      gstrUserAuditNote,
    );

    return res.status(200).json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error: unknown) {
    console.error("DeleteReceipt error:", error);

    return res.status(400).json({
      success: false,
      message:
        error instanceof Error ? error.message : "Receipt could not be deleted",
    });
  }
};

/* =========================================================
   PRINT RECEIPT
========================================================= */

export const getReceiptPrint = async (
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
        message: "Branch, receipt type and receipt number are required",
      });
    }
    const result = await pool.query(
      `SELECT dbo.getcompanylogo($1) AS fcompanylogo`,
      [pstrCoID]
    );
    const logoBuffer = result.rows[0]?.fcompanylogo as Buffer | null | undefined;


    const data = await getReceiptPrintData({
      coId: pstrCoID,
      year: pstrYear,
      branch: strbranch,
      lkpType,
      docNo: strdocNo,
    });

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Receipt not found. Save the receipt before printing.",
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
    console.error("getReceiptPrint error:", error);

    return res.status(500).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Failed to load receipt for printing",
    });
  }
};

export const getReceiptExcel = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { pstrCoID, pstrYear } = getCtx(res);

    const asText = (value: unknown): string =>
      typeof value === "string" ? value.trim() : "";

    const branch = asText(req.query.lkpBranch);
    const lkpType = GetStrDocType(asText(req.query.lkpType));
    const docNo = asText(req.query.txtDocNo);

    if (!branch || !lkpType || !docNo) {
      return res.status(400).json({
        success: false,
        message: "Branch, receipt type and receipt number are required",
      });
    }

    const data = await getReceiptPrintData({
      coId: pstrCoID,
      year: pstrYear,
      branch,
      lkpType,
      docNo,
    });

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Receipt not found. Save the receipt before downloading.",
      });
    }

    const buffer = await buildReceiptWorkbook(data);
    const fileName = `Receipt-${branch}-${docNo.replace(/[^A-Za-z0-9._-]/g, "_")}.xlsx`;

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);

    return res.status(200).send(buffer);
  } catch (error: unknown) {
    console.error("getReceiptExcel error:", error);

    return res.status(500).json({
      success: false,
      message:
        error instanceof Error ? error.message : "Failed to create receipt Excel file",
    });
  }
};

/* =========================================================
   ATTACHMENTS
========================================================= */

const mimeOf = (ext: string | null): string =>
  (
    ({
      pdf: "application/pdf",
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      txt: "text/plain",
      csv: "text/csv",
      xlsx:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }) as Record<string, string>
  )[(ext ?? "").toLowerCase()] ?? "application/octet-stream";

const asText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

/* LIST (no file bytes) */
export const getAttachments = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { pstrCoID, pstrYear } = getCtx(res);

    const lkpBranch = asText(req.query.lkpBranch);
    const lkpType = GetStrDocType(asText(req.query.lkpType));
    const txtDocNo = asText(req.query.txtDocNo);

    if (!lkpBranch || !lkpType || !txtDocNo) {
      return res.status(400).json({
        success: false,
        message: "Branch, receipt type and receipt number are required",
      });
    }

    const { rows } = await pool.query(
      `SELECT "fSlNo", "fNote", "fDoxName", "fDoxType"
         FROM dbo.tblfindocumentattach
        WHERE "fCoID" = $1 AND "fYear" = $2 AND "fBrID" = $3
          AND "fDocType" = $4 AND "fDocNo" = $5
        ORDER BY "fSlNo"`,
      [pstrCoID, Number(pstrYear), lkpBranch, lkpType, txtDocNo],
    );

    return res.status(200).json({
      success: true,
      data: rows.map((r) => ({
        slNo: r.fSlNo,
        note: r.fNote,
        fileName: r.fDoxName,
        fileType: r.fDoxType,
        mimeType: mimeOf(r.fDoxType),
        dox: null,
      })),
    });
  } catch (error: unknown) {
    console.error("getAttachments error:", error);
    return res.status(500).json({
      success: false,
      message:
        error instanceof Error ? error.message : "Failed to load attachments",
    });
  }
};

/* FILE (for preview) */
export const getAttachmentFile = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  try {
    const { pstrCoID, pstrYear } = getCtx(res);

    const lkpBranch = asText(req.query.lkpBranch);
    const lkpType = GetStrDocType(asText(req.query.lkpType));
    const txtDocNo = asText(req.query.txtDocNo);
    const slNo = Number(req.query.slNo);

    const { rows } = await pool.query(
      `SELECT "fDox", "fDoxType"
         FROM dbo.tblfindocumentattach
        WHERE "fCoID" = $1 AND "fYear" = $2 AND "fBrID" = $3
          AND "fDocType" = $4 AND "fDocNo" = $5 AND "fSlNo" = $6`,
      [pstrCoID, Number(pstrYear), lkpBranch, lkpType, txtDocNo, slNo],
    );

    if (!rows[0]?.fDox) {
      return res
        .status(404)
        .json({ success: false, message: "File not found" });
    }

    res.setHeader("Content-Type", mimeOf(rows[0].fDoxType));
    return res.status(200).send(rows[0].fDox);
  } catch (error: unknown) {
    console.error("getAttachmentFile error:", error);
    return res.status(500).json({
      success: false,
      message:
        error instanceof Error ? error.message : "Failed to load the file",
    });
  }
};

/* SAVE (added / modified rows only) */
export const saveAttachments = async (
  req: Request,
  res: Response,
): Promise<Response> => {
  const client = await pool.connect();

  try {
    const { pstrCoID, pstrYear, pstrUserID } = getCtx(res);

    const lkpBranch = asText(req.body.lkpBranch);
    const lkpType = GetStrDocType(asText(req.body.lkpType));
    const txtDocNo = asText(req.body.txtDocNo);
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];

    if (!lkpBranch || !lkpType || !txtDocNo) {
      return res.status(400).json({
        success: false,
        message: "Branch, receipt type and receipt number are required",
      });
    }

    const key = [pstrCoID, Number(pstrYear), lkpBranch, lkpType, txtDocNo];

    await client.query("BEGIN");

    for (const r of rows) {
      const note = r.note ? String(r.note).trim() : null;
      const fileName = r.fileName ? String(r.fileName).trim() : null;
      const fileType = r.fileType ? String(r.fileType).trim() : null;

      if (note && note.length > 100)
        throw new Error("Note cannot exceed 100 characters.");
      if (fileName && fileName.length > 100)
        throw new Error(`File name is too long (max 100): ${fileName}`);
      if (fileType && fileType.length > 5)
        throw new Error(`File type is too long (max 5): ${fileType}`);

      // no file and no note -> delete the line (SP mode D1)
      if (!fileName && !note) {
        if (r.originalSlNo) {
          await client.query(
            `DELETE FROM dbo.tblfindocumentattach
              WHERE "fCoID"=$1 AND "fYear"=$2 AND "fBrID"=$3
                AND "fDocType"=$4 AND "fDocNo"=$5 AND "fSlNo"=$6`,
            [...key, r.originalSlNo],
          );
        }
        continue;
      }

      const bytes = r.dox ? Buffer.from(r.dox, "base64") : null;

      if (r.originalSlNo) {
        // existing line (SP mode M1): keep old bytes unless a new file was sent
        await client.query(
          `UPDATE dbo.tblfindocumentattach
              SET "fNote"      = $7::varchar,
                  "fDoxName"   = $8::varchar,
                  "fDoxType"   = $9::varchar,
                  "fDox"       = CASE WHEN $8::varchar IS NULL THEN NULL
                                      ELSE COALESCE($10::bytea, "fDox") END,
                  "fMUserID"   = $11,
                  "fMUserDate" = now()
            WHERE "fCoID"=$1 AND "fYear"=$2 AND "fBrID"=$3
              AND "fDocType"=$4 AND "fDocNo"=$5 AND "fSlNo"=$6`,
          [...key, r.originalSlNo, note, fileName, fileType, bytes, pstrUserID],
        );
      } else {
        // new line (SP mode S)
        await client.query(
          `INSERT INTO dbo.tblfindocumentattach
             ("fCoID","fYear","fBrID","fDocType","fDocNo","fSlNo",
              "fNote","fDoxName","fDox","fDoxType","fcUserID","fcUserDate")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())`,
          [...key, r.slNo, note, fileName, bytes, fileType, pstrUserID],
        );
      }
    }

    await client.query("COMMIT");

    return res
      .status(200)
      .json({ success: true, message: "Attachments saved successfully" });
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    console.error("saveAttachments error:", error);
    return res.status(400).json({
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Attachments could not be saved",
    });
  } finally {
    client.release();
  }
};

export const applyReceiptPost = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const {
      PstrCoID,
      PstrYear,
      lkpBranch,
      lkpDocType,
      txtDocNo,
      dtpDate,
      PstrUserID
    } = req.body;

    const result = await applyDocumentPosting(
      PstrCoID,
      PstrYear,
      lkpBranch,
      lkpDocType,
      0,
      txtDocNo,
      dtpDate,
      PstrUserID

    );

    // USER AUDIT (only after the post has actually succeeded). Payment posts through this handler too
    // (lkpDocType BP / CP), so the screen is named from the document type.
    const postType = String(lkpDocType ?? "").toUpperCase();
    await auditReceipt(
      PstrCoID,
      String(PstrYear),
      PstrUserID,
      lkpBranch,
      postType,
      txtDocNo,
      "T",
      `Document No. : ${txtDocNo} posted`,
      postType === "BP" || postType === "CP" ? "Payment" : SCREEN_NAME,
    );

    res.status(200).json({
      success: true,
      message: "Receipt posting completed successfully",
      intDocPostCount: result.intDocPostCount
    });

  } catch (error) {
    console.error("Receipt posting error:", error);

    res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
};