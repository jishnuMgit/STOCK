import pool from "../DB/db.js";
import {
  type ValidationResult,
  passed,
  failed,
  getUserStatus,
  idleUserMessage,
} from "./common.js";
import { toAmount } from "./GLBeginningBalanceValidator.js";

/* =========================================================
   CUSTOMER/SUPPLIER BEGINNING BALANCE - validations (the old form's ValidateMe + ValidateGrid)

   The first rule that fails is returned, with the field to put the cursor on (the element id
   on the page: lkpCSAccountID, lkpBranch-<row>, txtDocNo-<row>, dtpDate-<row>, txtDebit-<row>).
   txtGridRow is the line's position in the grid (0 = first row).
========================================================= */

// tblarap: fdocno varchar(14) fdescription varchar(250), fdebit / fcredit numeric(18,2)
const MAX_DOCNO = 14;
const MAX_DESCRIPTION = 60;
// numeric(18,2) holds 16 digits before the dot; a number is exact only up to 13
const AMOUNT = /^-?\d{0,13}(\.\d{0,2})?$/;

const text = (value: unknown): string => String(value ?? "").trim();

// a real calendar date written yyyy-mm-dd
const isRealDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00Z`);

  // the calendar's years: a half typed year (0026) is not a date
  const year = Number(value.slice(0, 4));

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && year >= 1900 && year <= 2099
  );
};

// the user is not idle, and the customer/supplier exists
export async function validateCSAccount(data: {
  PstrCoID: string;
  PstrUserID: string;
  lkpCSAccountID: unknown;
}): Promise<ValidationResult> {
  if (!(await getUserStatus(data.PstrUserID))) {
    return failed(idleUserMessage(data.PstrUserID), "lkpCSAccountID", 403);
  }

  const lkpCSAccountID = text(data.lkpCSAccountID);

  if (lkpCSAccountID === "") {
    return failed("Please select 'Customer/Supplier'", "lkpCSAccountID");
  }

  const account = await pool.query(
    `SELECT 1 FROM dbo.tblaccountcs WHERE fcoid = $1 AND fcsaccountid = $2`,
    [data.PstrCoID, lkpCSAccountID]
  );

  if (account.rowCount === 0) {
    return failed(`Customer/Supplier '${lkpCSAccountID}' not found`, "lkpCSAccountID");
  }

  return passed;
}

/* ---------------------------------------------------------
   Save, Modify, Delete and Post: nothing posted, and no line in a branch the user has no right to
   (every action works on ALL the customer's lines).
--------------------------------------------------------- */

export async function validateCSChange(data: {
  PstrCoID: string;
  PstrUserID: string;
  lkpCSAccountID: string;
  // "" = the lines without a division: only the division being changed is looked at
  lkpDivID: string;
}): Promise<ValidationResult> {
  const result = await pool.query(
    `
    SELECT
      EXISTS (SELECT 1 FROM dbo.tblarap WHERE fcoid = $1 AND fdoctype = 'BG' AND fcsaccountid = $2
                AND coalesce(trim(fdivid), '') = $4 AND fpost) AS "posted",
      (SELECT string_agg(DISTINCT fbrid, ', ') FROM dbo.tblarap
        WHERE fcoid = $1 AND fdoctype = 'BG' AND fcsaccountid = $2 AND coalesce(trim(fdivid), '') = $4
          AND NOT dbo.userbranches($1, $3, fbrid)) AS "otherBranches"
    `,
    [data.PstrCoID, data.lkpCSAccountID, data.PstrUserID, data.lkpDivID]
  );

  if (result.rows[0]?.posted) {
    return failed("The Beginning Balance is already posted", "lkpCSAccountID");
  }

  if (result.rows[0]?.otherBranches) {
    return failed(
      `There are lines of Branch : ${result.rows[0].otherBranches}, which the user '${data.PstrUserID}' don't have the Right to access`,
      "lkpCSAccountID",
      403
    );
  }

  return passed;
}

// a chosen Division must be one of the customer's (or one that was removed and still has lines)
export async function validateCSDivision(data: {
  PstrCoID: string;
  lkpCSAccountID: string;
  lkpDivID: string;
}): Promise<ValidationResult> {
  if (data.lkpDivID === "") return passed;

  const division = await pool.query(
    `SELECT 1 FROM dbo.fillcustomerdivisions($1, $2) WHERE trim(fdivid) = $3
     UNION ALL
     SELECT 1 FROM dbo.tblarap WHERE fcoid = $1 AND fdoctype = 'BG' AND fcsaccountid = $2 AND trim(fdivid) = $3
     LIMIT 1`,
    [
    data.PstrCoID,
    data.lkpCSAccountID,
    data.lkpDivID,
  ]);

  if (division.rowCount === 0) return failed(`Division '${data.lkpDivID}' not found`, "lkpDivID");

  return passed;
}

// the lines of a Save / Modify
export async function validateCSRows(data: {
  PstrCoID: string;
  PstrYear: string;
  PstrUserID: string;
  rows: unknown;
}): Promise<ValidationResult> {
  const rows = Array.isArray(data.rows) ? data.rows : [];

  if (rows.length === 0) {
    return failed("Please enter at least one line", "lkpBranch-0");
  }

  const checked = new Set<string>();

  for (const [index, row] of rows.entries()) {
    const line = Number(row?.txtGridRow ?? index);
    const fail = (message: string, id: string, status?: number) =>
      failed(`Line : ${line + 1} - ${message}`, `${id}-${line}`, status);

    const lkpBranch = text(row?.lkpBranch);
    const txtDocNo = text(row?.txtDocNo);
    const debit = toAmount(row?.txtDebit);
    const credit = toAmount(row?.txtCredit);

    if (lkpBranch === "") return fail("Please select 'Branch'", "lkpBranch");

    if (!checked.has(lkpBranch)) {
      const branch = await pool.query(
        `SELECT dbo.userbranches($1, $2, $3) AS "hasAccess" FROM dbo.tblbranch WHERE fcoid = $1 AND fbrid = $3`,
        [data.PstrCoID, data.PstrUserID, lkpBranch]
      );

      if (branch.rowCount === 0) return fail(`Branch '${lkpBranch}' not found`, "lkpBranch");

      if (!branch.rows[0]?.hasAccess) {
        return fail(`The user '${data.PstrUserID}' don't have the Right to access the Branch : ${lkpBranch}`, "lkpBranch", 403);
      }

      // a permanently closed login year of the branch takes no change
      const year = await pool.query(
        `SELECT fyearclosestatusid FROM dbo.tblyear WHERE fcoid = $1 AND fyear = $2 AND fbrid = $3`,
        [data.PstrCoID, Number(data.PstrYear), lkpBranch]
      );

      if (year.rows[0]?.fyearclosestatusid === "P") {
        return fail("'Login Year' has permanently closed.\nSo, you can't Save/Modify any document with this 'Year'", "lkpBranch");
      }

      checked.add(lkpBranch);
    }

    if (txtDocNo === "") return fail("Please enter 'Document No.'", "txtDocNo");
    if (txtDocNo.length > MAX_DOCNO) return fail(`'Document No.' cannot be longer than ${MAX_DOCNO} characters`, "txtDocNo");
    if (text(row?.txtDocTypeNo) === "") return fail("'Doc. Type No.' is missing. Refresh the page and try again", "txtDocNo");
    if (!isRealDate(text(row?.dtpDate))) return fail("Please enter a valid 'Date'", "dtpDate");

    const fits = (value: unknown) => AMOUNT.test(text(value).replace(/,/g, ""));

    if (!(debit >= 0 && fits(row?.txtDebit))) {
      return fail("Please enter a valid 'Debit Amt.' (13 digits and 2 decimals)", "txtDebit");
    }
    if (!(credit >= 0 && fits(row?.txtCredit))) {
      return fail("Please enter a valid 'Credit Amt.' (13 digits and 2 decimals)", "txtCredit");
    }
    if (debit === 0 && credit === 0) return fail("Please enter 'Debit Amt.' or 'Credit Amt.'", "txtDebit");

    if (text(row?.txtDescription).length > MAX_DESCRIPTION) {
      return fail(`'Description' cannot be longer than ${MAX_DESCRIPTION} characters`, "txtDescription");
    }
  }

  return passed;
}
