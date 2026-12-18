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
   STOCK DOCUMENT UN-POST - validations (the old frmStDocUnPost.ValidateMe)

   Same shape as the other screens' validators: the FIRST rule that fails is
   returned, with the field to put the cursor on (the same name as the element
   id on the page: lkpBranch, lkpDocument, txtFromDocNo, txtToDocNo,
   dtpFromDate, dtpToDate).

   rdgPost: "ID" By Document No. | "Date" By Document Date
========================================================= */

export type UnPostBy = "ID" | "Date";

export interface StockDocumentUnPostData {
  PstrCoID?: unknown;
  // the login year
  PstrYear?: unknown;
  // the logged-in user - from the session, not from the request body
  PstrUserID?: unknown;
  lkpBranch?: unknown;
  lkpDocument?: unknown;
  rdgPost?: unknown;
  txtFromDocNo?: unknown;
  txtToDocNo?: unknown;
  dtpFromDate?: unknown;
  dtpToDate?: unknown;
}

const text = (value: unknown): string => String(value ?? "").trim();

// yyyy-mm-dd, and a real date
const isRealDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const parsed = new Date(`${value}T00:00:00Z`);

  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export async function validateStockDocumentUnPost(
  data: StockDocumentUnPostData
): Promise<ValidationResult> {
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

  // 3. Branch and Document are chosen
  if (isNullOrEmpty(lkpBranch)) {
    return failed("Please select 'Branch'", "lkpBranch");
  }

  if (isNullOrEmpty(data.lkpDocument)) {
    return failed("Please select 'Document'", "lkpDocument");
  }

  // 4. the way the documents are picked
  const rdgPost = text(data.rdgPost);

  if (rdgPost !== "ID" && rdgPost !== "Date") {
    return failed("Please select 'By Document No.' or 'By Document Date'", "rdgPost");
  }

  if (rdgPost === "ID") {
    if (isNullOrEmpty(data.txtFromDocNo)) {
      return failed("Please enter 'From Document No.'", "txtFromDocNo");
    }
  } else {
    const from = text(data.dtpFromDate);
    const to = text(data.dtpToDate);

    if (from === "") {
      return failed("Please select 'From Date'", "dtpFromDate");
    }

    if (to === "") {
      return failed("Please select 'To Date'", "dtpToDate");
    }

    if (!isRealDate(from)) {
      return failed("'From Date' is not a valid date", "dtpFromDate");
    }

    if (!isRealDate(to)) {
      return failed("'To Date' is not a valid date", "dtpToDate");
    }

    if (from > to) {
      return failed("'To Date' should be greater than or equal to 'From Date'", "dtpToDate");
    }
  }

  // 5. the user has a right to the branch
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
