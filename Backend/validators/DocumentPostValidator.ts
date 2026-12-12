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
   id on the page: lkpBranch, dtpAsOnDate).

   Used by the list (GetData) and by the Post button.
========================================================= */

export interface DocumentPostData {
  PstrCoID?: unknown;
  // the login year (the documents of this year are listed and posted)
  PstrYear?: unknown;
  // the logged-in user - from the session, not from the request body
  PstrUserID?: unknown;
  lkpBranch?: unknown;
  // yyyy-mm-dd
  dtpAsOnDate?: unknown;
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

  // 3. Branch and As On Date are chosen
  if (isNullOrEmpty(lkpBranch)) {
    return failed("Please select a 'Branch'", "lkpBranch");
  }

  if (isNullOrEmpty(data.dtpAsOnDate)) {
    return failed("Please enter 'As On Date'", "dtpAsOnDate");
  }

  if (!isIsoDate(text(data.dtpAsOnDate))) {
    return failed("'As On Date' is not a valid date", "dtpAsOnDate");
  }

  if (!/^\d{4}$/.test(PstrYear)) {
    return failed("Login 'Year' is not valid", "lkpBranch");
  }

  // 4. the user has a right to the branch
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
