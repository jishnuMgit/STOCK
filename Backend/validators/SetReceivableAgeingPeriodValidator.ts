import {
  type ValidationResult,
  passed,
  failed,
  isNullOrEmpty,
  getUserStatus,
  idleUserMessage,
} from "./common.js";

/* =========================================================
   SET RECEIVABLE AGEING PERIOD - validations

   The rules of the old frmAgeingPeriod (ValidateMe). The FIRST
   rule that fails is returned, with the field to put the cursor
   on (the same name as the element id on the page).
========================================================= */

export const AGEING_MODES = ["Month", "Days"];
export const MIN_ROWS = 5;
export const MAX_ROWS = 12;

const isSmallInt = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 32767;

export interface SetReceivableAgeingPeriodData {
  PstrUserID?: unknown;
  lkpModule?: unknown;
  lkpAgeingMode?: unknown;
  rows?: unknown;
}

export async function validateSetReceivableAgeingPeriod(
  data: SetReceivableAgeingPeriodData
): Promise<ValidationResult> {
  // 1. the user must not be idle
  const userId = String(data.PstrUserID ?? "").trim();

  if (!(await getUserStatus(userId))) {
    return failed(idleUserMessage(userId), "lkpModule", 403);
  }

  // 2. Module and Ageing Mode are chosen
  if (isNullOrEmpty(data.lkpModule)) {
    return failed("Please select 'Module'", "lkpModule");
  }

  const mode = String(data.lkpAgeingMode ?? "");

  if (!AGEING_MODES.includes(mode)) {
    return failed("Please select 'Ageing Mode'", "lkpAgeingMode");
  }

  // 3. the rows
  const rows = Array.isArray(data.rows) ? data.rows : [];

  if (rows.length < MIN_ROWS) {
    return failed("Please input minimum 5 rows", "");
  }

  if (rows.length > MAX_ROWS) {
    return failed(`Not more than ${MAX_ROWS} rows are allowed`, "");
  }

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    // the rows are numbered 1, 2, 3 ... as on the page
    if (
      row?.txtRptColumnID !== i + 1 ||
      !isSmallInt(row?.txtFrom) ||
      !isSmallInt(row?.txtTo)
    ) {
      return failed(`Row ${i + 1} is not valid`, "");
    }

    const isLast = i === rows.length - 1;

    if (!isLast && row.txtTo <= row.txtFrom) {
      return failed(`'${mode}' must be greater than ${row.txtFrom}`, "");
    }
  }

  if (rows[rows.length - 1].txtTo !== 0) {
    return failed("Last row (Ageing Period) must end with '0'", "");
  }

  return passed;
}
