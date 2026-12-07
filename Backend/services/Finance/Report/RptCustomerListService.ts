// services/Finance/Report/RptCustomerListService.ts
// Data access for the Customer List REPORT page.
// Format 1 = SP dbo.sp_rptcustomerlist mode "S", Format 2 = mode "A".
import pool from "../../../DB/db.js";

export type TreeAccount = {
  accountId: string;
  accountName: string;
  accountGroupId: string | null;
  accountLevel: number;
};

export const getCustomerTree = async (coId: string): Promise<TreeAccount[]> => {
  const { rows } = await pool.query(
    `SELECT a.faccountid      AS "accountId",
            a.faccountname    AS "accountName",
            a.faccountgroupid AS "accountGroupId",
            a.faccountlevel   AS "accountLevel"
       FROM dbo.tblaccount a
       LEFT JOIN dbo.tblaccountcs b ON a.faccountid=b.fcsaccountid
      WHERE a.fcoid = $1 AND b.fcs= 'C'
      ORDER BY a.faccountlevel, a.faccountid`,
    [coId],
  );
  return rows;
};

// ---------- Customer List formats (SP_rptCustomerList modes S / A) ----------
export type ReportColumn = {
  key: string; // the column name the stored procedure returns
  label: string;
  type: "text" | "money" | "whole";
  width: number; // relative width (characters)
};
export type ReportCell = string | number | null;
export type CustomerListFormat = 1 | 2;

type Kind = "text" | "money" | "whole" | "bool" | "date";
type Def = [key: string, label: string, kind: Kind, width: number];

// Format 1 = mode "S" (the keys are the aliases used in the procedure)
const FORMAT1: Def[] = [
  ["CustomerID", "Customer ID", "text", 14],
  ["Customer Name", "Customer Name", "text", 40],
  ["Legal Name", "Legal Name", "text", 40],
  ["GL AccountID", "GL Account ID", "text", 14],
  ["VATNo", "VAT No.", "text", 18],
  ["Credit Limit", "Credit Limit", "money", 14],
  ["Credit Days", "Credit Days", "whole", 12],
];

// Format 2 = mode "A" (Customer ID and Name first: they repeat on every page)
const FORMAT2: Def[] = [
  ["fcsaccountid", "Customer ID", "text", 14],
  ["fcsaccountname", "Customer Name", "text", 40],
  ["fcsaccountname_leagal", "Legal Name", "text", 40],
  ["fcsaccountname_short", "Short Name", "text", 20],
  ["fgaccountid", "GL Account ID", "text", 14],
  ["fbussinesstype", "Business Type", "text", 12],
  ["fbuildingno", "Building No.", "text", 12],
  ["fstreetname", "Street", "text", 30],
  ["fdistrict", "District", "text", 22],
  ["fcity", "City", "text", 20],
  ["fcountryname", "Country", "text", 22],
  ["fcountryname_a", "Country (Arabic)", "text", 22],
  ["fpostalcode", "Postal Code", "text", 12],
  ["fadditionalno", "Additional No.", "text", 12],
  ["fcrno", "CR No.", "text", 18],
  ["fvatno", "VAT No.", "text", 18],
  ["faccountname_ar", "Name (Arabic)", "text", 36],
  ["fleagalaccountname_ar", "Legal Name (Arabic)", "text", 36],
  ["fbuildingno_ar", "Building No. (Ar)", "text", 12],
  ["fstreetname_ar", "Street (Ar)", "text", 30],
  ["fdistrict_ar", "District (Ar)", "text", 22],
  ["fcity_ar", "City (Ar)", "text", 20],
  ["fpostalcode_ar", "Postal Code (Ar)", "text", 12],
  ["fadditionalno_ar", "Additional No. (Ar)", "text", 12],
  ["fcrno_ar", "CR No. (Ar)", "text", 18],
  ["fvatno_ar", "VAT No. (Ar)", "text", 18],
  ["fcontact", "Contact", "text", 24],
  ["fphone", "Phone", "text", 18],
  ["femail", "Email", "text", 30],
  ["fhavedivision", "Has Division", "bool", 10],
  ["fbrid", "Branch ID", "text", 10],
  ["fcreditlimit", "Credit Limit", "money", 14],
  ["fcreditdays", "Credit Days", "whole", 12],
  ["fstatus", "Active", "bool", 10],
  ["fstatusreason", "Status Reason", "text", 24],
  ["ftitle", "Title", "text", 10],
  ["fintercompany", "Inter-company", "bool", 12],
  ["fexcludefromageing", "Exclude from Ageing", "bool", 14],
  ["fctacardtype", "CTA Card Type", "text", 12],
  ["fctacardno", "CTA Card No.", "text", 18],
  ["fshortctacardno", "Short CTA Card No.", "text", 14],
  ["fctaexpiry", "CTA Expiry", "text", 14],
  ["fstaffid", "Staff ID", "text", 10],
  ["fmisc", "Misc", "bool", 8],
];

const p2 = (n: number) => String(n).padStart(2, "0");

const toCell = (v: unknown, kind: Kind): ReportCell => {
  if (kind === "money" || kind === "whole") {
    if (v == null || v === "") return null;
    const n = Number(v); // pg can return numerics as strings
    return Number.isFinite(n) ? n : null;
  }
  if (v == null) return "";
  if (kind === "bool") return v ? "Yes" : "No";
  if (kind === "date" && v instanceof Date) {
    return `${p2(v.getDate())}/${p2(v.getMonth() + 1)}/${v.getFullYear()} ${p2(v.getHours())}:${p2(v.getMinutes())}`;
  }
  return String(v);
};

export const getCustomerReport = async (
  coId: string,
  userId: string,
  format: CustomerListFormat,
): Promise<{ columns: ReportColumn[]; rows: ReportCell[][] }> => {
  const defs = format === 1 ? FORMAT1 : FORMAT2;
  const mode = format === 1 ? "S" : "A";

  // the procedure returns a cursor, which only lives inside a transaction
  const client = await pool.connect();
  let data: Record<string, unknown>[];
  try {
    await client.query("BEGIN");
    await client.query(
      `CALL dbo.sp_rptcustomerlist($1::varchar, $2::varchar, $3::varchar, NULL::varchar, 'rptcustomerlist_cursor'::refcursor)`,
      [mode, userId, coId],
    );
    const res = await client.query(`FETCH ALL FROM rptcustomerlist_cursor`);
    data = res.rows;
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  const columns: ReportColumn[] = defs.map(([key, label, kind, width]) => ({
    key,
    label,
    width,
    type: kind === "money" || kind === "whole" ? kind : "text",
  }));
  const rows = data.map((r) => defs.map(([key, , kind]) => toCell(r[key], kind)));
  return { columns, rows };
};