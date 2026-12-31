// services/Finance/Report/A_RandA_P/RptBalConfirmationService.ts
// Data access for the Balance Confirmation REPORT page (port of rptCustBalance + FinBL.rptCustomerbalance +
// SP_rptCustBalance -> dbo.sp_rptcustbalance).
import { readFile } from "node:fs/promises";
import path from "node:path";
import pool from "../../../../DB/db.js";

// the radio of the page: 0 = One Customer, 1 = One GL Account, 2 = All Customers (the procedure's p_rdaccount)
export type BalConfirmationMode = 0 | 1 | 2;

export type BalConfirmationParams = {
  coId: string;
  mode: BalConfirmationMode;
  customerId: string; // One Customer
  glGroupId: string; // One GL Account: the GL Account Group ID of the GL account
  glAccountId: string; // One GL Account: the GL Account ID
  asOnDate: string; // DD/MM/YYYY
};

// one confirmation letter
export type BalConfirmationRow = {
  accountId: string;
  accountName: string;
  address: string;
  balance: number; // debit - credit: positive = Dr (owed by the customer), negative = Cr
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DbRow = Record<string, any>;

const text = (v: unknown): string => String(v ?? "").trim();

// numeric columns come back from pg as strings
const money = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

// CALL + FETCH must run in ONE transaction (the cursor lives until it ends)
let cursorSeq = 0;

const callCursor = async (name: string, args: unknown[], casts: string[]): Promise<DbRow[]> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const cur = `cur_${name}_${process.pid}_${++cursorSeq}`.toLowerCase();
    const list = casts.map((c, i) => `$${i + 1}::${c}`).join(", ");

    await client.query(`CALL dbo.${name}(${list}, $${args.length + 1}::refcursor)`, [...args, cur]);
    const { rows } = await client.query(`FETCH ALL FROM "${cur}"`);
    await client.query("COMMIT");
    return rows;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    client.release();
  }
};

// the GL Account Group ID of a GL account (the same lookup as the Receivables report: the GL Account and its Group go to the procedure separately)
export const getGlGroupId = async (coId: string, glId: string): Promise<string> => {
  const { rows } = await pool.query(
    `SELECT faccountgroupid FROM dbo.tblaccount WHERE fcoid = $1 AND faccountid = $2`,
    [coId, glId],
  );
  return text(rows[0]?.faccountgroupid);
};

// the customer must exist (tblaccountcs, fcs = 'C')
export const customerExists = async (coId: string, customerId: string): Promise<boolean> => {
  const { rows } = await pool.query(
    `SELECT 1 FROM dbo.tblaccountcs WHERE fcoid = $1 AND fcsaccountid = $2 AND fcs = 'C'`,
    [coId, customerId],
  );
  return rows.length > 0;
};

// the VB loaded Images\Header_<CoID>.jpg from the application folder; here it is read from the SERVER (the folder of the
// Statement of Account: SOA_IMAGE_DIR in .env, or an "Images" folder next to the backend). "" when there is no file.
const IMAGE_DIR = process.env.SOA_IMAGE_DIR || path.join(process.cwd(), "Images");

export const loadHeaderLogo = async (coId: string): Promise<string> => {
  try {
    const buf = await readFile(path.join(IMAGE_DIR, `Header_${coId}.jpg`));
    return `data:image/jpeg;base64,${buf.toString("base64")}`;
  } catch {
    return "";
  }
};

// the letterhead (as the Receipt E-Print header): company names from tblcompany, the address lines of the company's first
// branch from tblbranch (the report has no branch of its own). Same columns / line order as the invoice and receipt prints.
export type CompanyHeader = {
  nameEn: string;
  nameAr: string;
  addressEn: string[];
  addressAr: string[];
};

// The letterhead always shows the HEAD OFFICE address: the branch with tblbranch.fho = true (if none is flagged, the first
// branch in the branch-list order: fpositionno, fbrid).
export const getCompanyHeader = async (coId: string): Promise<CompanyHeader> => {
  const { rows } = await pool.query(
    `SELECT e.fconame, e.fconame_ar,
            c.fbraddress1, c.fbraddress2, c.fbraddress3, c.fbraddress4,
            c.fbraddress1_ar, c.fbraddress2_ar, c.fbraddress3_ar, c.fbraddress4_ar
       FROM dbo.tblcompany e
       LEFT JOIN LATERAL (
              SELECT b.* FROM dbo.tblbranch b WHERE b.fcoid = e.fcoid
               ORDER BY COALESCE(b.fho, false) DESC, b.fpositionno, b.fbrid
               LIMIT 1
            ) c ON TRUE
      WHERE e.fcoid = $1`,
    [coId],
  );
  const r: DbRow = rows[0] ?? {};
  const lines = (...v: unknown[]) => v.map(text).filter((x) => x !== "");

  // the same address lines as the Statement of Account header; the VB header lists address 1, 2, 4, 3
  return {
    nameEn: text(r.fconame),
    nameAr: text(r.fconame_ar),
    addressEn: lines(r.fbraddress1, r.fbraddress2, r.fbraddress4, r.fbraddress3),
    addressAr: lines(r.fbraddress1_ar, r.fbraddress2_ar, r.fbraddress4_ar, r.fbraddress3_ar),
  };
};

// the auditor of the company (Set Auditor Info: dbo.tblcompany.fauditorname / fauditoremail); "" when not set
export type AuditorInfo = { name: string; email: string };

export const getAuditorInfo = async (coId: string): Promise<AuditorInfo> => {
  const { rows } = await pool.query(
    `SELECT fauditorname, fauditoremail FROM dbo.tblcompany WHERE fcoid = $1`,
    [coId],
  );
  return { name: text(rows[0]?.fauditorname), email: text(rows[0]?.fauditoremail) };
};

// ------------------------------------------------------------
// THE REPORT - dbo.sp_rptcustbalance (PROCEDURE with an INOUT refcursor)
//   p_rdaccount: 0 = One Customer, 1 = One GL Account, 2 = All Customers
//   p_strgroupid / p_straccountid: the GL Account Group ID / the GL Account ID (One GL Account), or null / the Customer ID (One Customer)
//   p_strasondate: DD/MM/YYYY
//   columns: fcoid, faccountid, fdate, fdrcr, faccountname, faddress1
// ------------------------------------------------------------
export const getBalConfirmation = async (p: BalConfirmationParams): Promise<BalConfirmationRow[]> => {
  const rows = await callCursor(
    "sp_rptcustbalance",
    [
      p.coId,
      p.mode,
      p.mode === 1 ? p.glGroupId || null : null, // p_strgroupid
      p.mode === 0 ? p.customerId : p.mode === 1 ? p.glAccountId : null, // p_straccountid
      p.asOnDate, // p_strasondate
    ],
    ["varchar", "smallint", "varchar", "varchar", "varchar"],
  );

  return rows.map((r) => ({
    accountId: text(r.faccountid),
    accountName: text(r.faccountname),
    address: text(r.faddress1),
    balance: money(r.fdrcr),
  }));
};
