import pool from "../DB/db.js";
import {
  type ValidationResult,
  passed,
  failed,
  isNullOrEmpty,
  getUserStatus,
  idleUserMessage,
} from "./common.js";

/* =========================================================
   DOCUMENT PRINT (Finance) - validations (the old frmFinDocPrint.ValidateMe)

   Same shape as the other screens' validators: the FIRST rule that fails is
   returned, with the field to put the cursor on (the same name as the element
   id on the page: lkpBranch, lkpDocument, txtFromDocNo, txtToDocNo, dtpFromDate,
   dtpToDate, lkpPostStatus).

   rdgFilter:  "ID"    By Document No.
               "Date"  By Document Date
========================================================= */

// one Print Preview shows a batch of the matching documents (their place in the list, 1 = the first)
export const BATCH_SIZE = 20;
export const BATCH_MAX = 50;

export type PrintBy = "ID" | "Date";
export type PostStatus = "ALL" | "POSTED" | "UNPOSTED";

export interface DocumentPrintData {
  PstrCoID?: unknown;
  // the login year (the documents of this year are printed)
  PstrYear?: unknown;
  // the logged-in user - from the session, not from the request body
  PstrUserID?: unknown;
  lkpBranch?: unknown;
  lkpDocument?: unknown;
  rdgFilter?: unknown;
  txtFromDocNo?: unknown;
  txtToDocNo?: unknown;
  // yyyy-mm-dd
  dtpFromDate?: unknown;
  dtpToDate?: unknown;
  lkpPostStatus?: unknown;
  // "" = the first batch
  txtBatchFrom?: unknown;
  txtBatchTo?: unknown;
}

// the batch that was asked for; NaN for what is not a whole number
export const getBatch = (txtBatchFrom: unknown, txtBatchTo: unknown): { from: number; to: number } => {
  const number = (value: unknown, otherwise: number) => {
    const typed = String(value ?? "").trim();
    return typed === "" ? otherwise : /^\d{1,7}$/.test(typed) ? Number(typed) : Number.NaN;
  };

  const from = number(txtBatchFrom, 1);

  return { from, to: number(txtBatchTo, from + BATCH_SIZE - 1) };
};

const text = (value: unknown): string => String(value ?? "").trim();

// a real calendar date written yyyy-mm-dd
const isIsoDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export async function validateDocumentPrint(data: DocumentPrintData): Promise<ValidationResult> {
  // 1. the user must not be idle
  const userId = text(data.PstrUserID);

  if (!(await getUserStatus(userId))) {
    return failed(idleUserMessage(userId), "lkpBranch", 403);
  }

  const PstrCoID = text(data.PstrCoID);
  const lkpBranch = text(data.lkpBranch);

  // 2. the Branch and the Document are chosen
  if (isNullOrEmpty(lkpBranch)) {
    return failed("Please select a 'Branch'", "lkpBranch");
  }

  if (isNullOrEmpty(data.lkpDocument)) {
    return failed("Please select a 'Document'", "lkpDocument");
  }

  const rdgFilter = text(data.rdgFilter);

  if (rdgFilter !== "ID" && rdgFilter !== "Date") {
    return failed("Please select how to print the documents", "lkpDocument");
  }

  // 3. By Document No.
  if (rdgFilter === "ID" && isNullOrEmpty(data.txtFromDocNo)) {
    return failed("Please input 'From Document No.'", "txtFromDocNo");
  }

  // 4. By Document Date
  if (rdgFilter === "Date") {
    const from = text(data.dtpFromDate);
    const to = text(data.dtpToDate);

    if (from === "") {
      return failed("Please select 'From Document Date'", "dtpFromDate");
    }

    if (to === "") {
      return failed("Please select 'To Document Date'", "dtpToDate");
    }

    if (!isIsoDate(from)) {
      return failed("'From Document Date' is not a valid date", "dtpFromDate");
    }

    if (!isIsoDate(to)) {
      return failed("'To Document Date' is not a valid date", "dtpToDate");
    }

    if (from > to) {
      return failed("'To Document date' should be greater than 'From Document Date'", "dtpToDate");
    }
  }

  // 5. the Post Status
  if (!["ALL", "POSTED", "UNPOSTED"].includes(text(data.lkpPostStatus))) {
    return failed("Please select the 'Post Status'", "lkpPostStatus");
  }

  if (!/^\d{4}$/.test(text(data.PstrYear))) {
    return failed("Login 'Year' is not valid", "lkpBranch");
  }

  // the documents of the batch
  const batch = getBatch(data.txtBatchFrom, data.txtBatchTo);

  if (!(batch.from >= 1)) {
    return failed("'Documents From' should be 1 or more", "txtBatchFrom");
  }

  if (!(batch.to >= batch.from)) {
    return failed("'Documents To' should not be less than 'From'", "txtBatchTo");
  }

  if (batch.to - batch.from + 1 > BATCH_MAX) {
    return failed(`Only ${BATCH_MAX} documents can be printed at a time`, "txtBatchTo");
  }

  // 6. the user has a right to the branch
  const branchResult = await pool.query(
    `SELECT dbo.userbranches($1, $2, $3) AS "hasAccess"
       FROM dbo.tblbranch WHERE fcoid = $1 AND fbrid = $3`,
    [PstrCoID, userId, lkpBranch]
  );

  if (branchResult.rowCount === 0) {
    return failed(`Branch '${lkpBranch}' not found`, "lkpBranch");
  }

  if (!branchResult.rows[0]?.hasAccess) {
    return failed(
      `The user '${userId}' don't have the Right to access the Branch : ${lkpBranch}`,
      "lkpBranch",
      403
    );
  }

  return passed;
}
