import { randomUUID } from "crypto";
import type { Pool } from "pg";
import type {
  SpRptTaxInvPrintParams,
  SpRptTaxInvPrintRow,
} from "../../../../types/RptTaxInvPrintRow.js";

/**
 * Whitelist + max length of every value that goes into p_strfilter.
 * The SP concatenates p_strfilter into dynamic SQL, so the filter must NEVER
 * come from the client as raw text. It is built here from validated values.
 */
const FIELD_RULES: Record<keyof SpRptTaxInvPrintParams, { max: number; label: string }> = {
  fCoID: { max: 3, label: "Company" },
  fBrID: { max: 3, label: "Branch" },
  fDocType: { max: 5, label: "Document type" },
  fDocNo: { max: 14, label: "Invoice number" },
};

const SAFE_VALUE = /^[A-Za-z0-9 _\-/.]+$/;

export class ValidationError extends Error {}

const quote = (v: string) => `'${v.replace(/'/g, "''")}'`;

export const buildTaxInvFilter = (p: SpRptTaxInvPrintParams): string => {
  const parts = (Object.keys(FIELD_RULES) as (keyof SpRptTaxInvPrintParams)[]).map(
    (key) => {
      const rule = FIELD_RULES[key];
      const value = String(p[key] ?? "").trim();

      if (!value) throw new ValidationError(`${rule.label} is required.`);
      if (value.length > rule.max)
        throw new ValidationError(`${rule.label} is too long.`);
      if (!SAFE_VALUE.test(value))
        throw new ValidationError(`${rule.label} contains invalid characters.`);

      return `${key} = ${quote(value)}`;
    }
  );

  return parts.join(" AND ");
};

/**
 * Calls dbo.sp_rpttaxinvprint and returns its rows.
 *
 * Requires the refcursor version of the SP (see sp_rpttaxinvprint.sql):
 *   dbo.sp_rpttaxinvprint(p_strfilter varchar, INOUT p_cursor refcursor)  -- see sp_rpttaxinvprint.sql
 * The call, FETCH and temp tables (ON COMMIT DROP) all live in one transaction.
 */
export const RptTaxInvPrint = async (
  pool: Pool,
  params: SpRptTaxInvPrintParams
): Promise<SpRptTaxInvPrintRow[]> => {
  const strFilter = buildTaxInvFilter(params);
  const cursor = `rpt_${randomUUID().replace(/-/g, "")}`; // safe: hex only

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("CALL dbo.sp_rpttaxinvrcnprint($1::varchar, $2::refcursor)", [strFilter, cursor]);
    const result = await client.query<SpRptTaxInvPrintRow>(
      `FETCH ALL FROM "${cursor}"`
    );
    await client.query("COMMIT");
    return result.rows;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};