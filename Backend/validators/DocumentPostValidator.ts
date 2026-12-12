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
   DOCUMENT POST (Finance) - validations (the old frmFinDocPost.ValidateMe)

   Same shape as the other screens' validators: the FIRST rule that fails is
   returned, with the field to put the cursor on (the same name as the element
   id on the page: lkpBranch, lkpDocument, txtFromDocNo, txtToDocNo, dtpFromDate,
   dtpToDate).

   rdgPost:  "ID"    By Document No.
             "Date"  By Document Date
             "BG"    Beginning Balance
========================================================= */

export type PostBy = "ID" | "Date" | "BG";

export interface DocumentPostData {
  PstrCoID?: unknown;
  // the login year (the documents of this year are posted)
  PstrYear?: unknown;
  // the logged-in user - from the session, not from the request body
  PstrUserID?: unknown;
  lkpBranch?: unknown;
  // ticked = all the documents (the Document box is not used)
  chkAllDocuments?: unknown;
  lkpDocument?: unknown;
  rdgPost?: unknown;
  txtFromDocNo?: unknown;
  txtToDocNo?: unknown;
  // yyyy-mm-dd
  dtpFromDate?: unknown;
  dtpToDate?: unknown;
}

const text = (value: unknown): string => String(value ?? "").trim();

// a real calendar date written yyyy-mm-dd
const isIsoDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export async function validateDocumentPost(data: DocumentPostData): Promise<ValidationResult> {
  // 1. the user must not be idle
  const userId = text(data.PstrUserID);

  if (!(await getUserStatus(userId))) {
    return failed(idleUserMessage(userId), "lkpBranch", 403);
  }

  const PstrCoID = text(data.PstrCoID);
  const PstrYear = text(data.PstrYear);
  const lkpBranch = text(data.lkpBranch);

  // 2. the login year must not be permanently closed (the old YearCloseStatusID = "P")
  if (lkpBranch !== "" && /^\d+$/.test(PstrYear)) {
    const yearResult = await pool.query(
      `SELECT fyearclosestatusid FROM dbo.tblyear WHERE fcoid = $1 AND fyear = $2 AND fbrid = $3`,
      [PstrCoID, Number(PstrYear), lkpBranch]
    );

    if (yearResult.rows[0]?.fyearclosestatusid === "P") {
      return failed(
        "'Login Year' has permanently closed.\nSo, you can't Save/Modify any document with this 'Year'",
        "lkpBranch"
      );
    }
  }

  // 3. the Branch is chosen
  if (isNullOrEmpty(lkpBranch)) {
    return failed("Please select a 'Branch'", "lkpBranch");
  }

  const rdgPost = text(data.rdgPost);

  if (rdgPost !== "ID" && rdgPost !== "Date" && rdgPost !== "BG") {
    return failed("Please select how to post the documents", "lkpBranch");
  }

  const all = data.chkAllDocuments === true || data.chkAllDocuments === "true";

  // 4. the Document is chosen (not for the Beginning Balance, nor when all the documents are posted)
  if (rdgPost !== "BG" && !all && isNullOrEmpty(data.lkpDocument)) {
    return failed("Please select a 'Document'", "lkpDocument");
  }

  // 5. By Document No.
  if (rdgPost === "ID") {
    if (all) {
      return failed("Please select 'By Document Date' to post all the documents", "dtpFromDate");
    }

    if (isNullOrEmpty(data.txtFromDocNo)) {
      return failed("Please input 'From Document No.'", "txtFromDocNo");
    }
  }

  // 6. By Document Date
  if (rdgPost === "Date") {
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

  if (!/^\d{4}$/.test(PstrYear)) {
    return failed("Login 'Year' is not valid", "lkpBranch");
  }

  // 7. the user has a right to the branch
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

  // 8. Beginning Balance: there is one (the old IsRecordExist "tblFinTrans", "fDocType='BG'")
  if (rdgPost === "BG") {
    const bgResult = await pool.query(
      `SELECT 1 FROM dbo.tblfintrans WHERE fcoid = $1 AND fyear = $2 AND fbrid = $3 AND fdoctype = 'BG' LIMIT 1`,
      [PstrCoID, PstrYear, lkpBranch]
    );

    if (bgResult.rowCount === 0) {
      return failed("'Beginning Balance' not found", "lkpBranch");
    }
  }

  return passed;
}
