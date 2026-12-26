import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";

/* =========================================================
   AUDIT JOURNAL (Finance) - the old rptAuditJournal
     dbo.fillauditjournaldoc   the Document list: the Stock and Finance documents with To Be Post ticked
     dbo.sp_rptauditjournal    the posted lines, by Document No. or by Document Date
   The keys of what is sent to the page are the names of the page's elements (txt...), never the column names.
========================================================= */

const text = (value: unknown): string => String(value ?? "").trim();

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

// the amounts are kept to 2 decimals so the additions do not drag float noise along
const round2 = (value: number): number => Math.round(value * 100) / 100;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// dd-MMM-yy (17-Dec-26, as the other reports' lines) of a date the database sent (a Date or a yyyy-mm-dd text)
const ddmmmyy = (value: unknown): string => {
  const d = value instanceof Date ? value : new Date(`${text(value).slice(0, 10)}T00:00:00`);

  if (Number.isNaN(d.getTime())) return "";

  return `${String(d.getDate()).padStart(2, "0")}-${MONTHS[d.getMonth()]}-${String(d.getFullYear()).slice(-2)}`;
};

export type DocumentType = { docType: string; docName: string };

// the Document list: the Stock and Finance documents that are posted (To Be Post)
export const getDocuments = async (PstrCoID: string): Promise<DocumentType[]> => {
  const { rows } = await pool.query(`SELECT fdoctype, fdocname FROM dbo.fillauditjournaldoc($1)`, [PstrCoID]);

  return rows.map((r) => ({ docType: text(r.fdoctype), docName: text(r.fdocname) }));
};

export type AuditJournalLine = {
  // dd-MMM-yy
  txtDate: string;
  // the document type and number as saved, e.g. BR/JD-26000001 (fdoctypeno)
  txtDocNo: string;
  // the line of the document as saved (fslno)
  txtLine: string;
  txtAccountID: string;
  txtAccountName: string;
  txtDescription: string;
  txtDivID: string;
  txtCCID: string;
  txtDebit: number;
  txtCredit: number;
};

export type AuditJournalParams = {
  PstrCoID: string;
  PstrYear: string;
  // "" = all branches
  lkpBranch: string;
  // "" = all documents
  lkpDocument: string;
  // "ID" By Document No., "Date" By Document Date
  rdgFilter: "ID" | "Date";
  txtFromDocNo: string;
  txtToDocNo: string;
  dtpFromDate: string | null;
  dtpToDate: string | null;
};

export const getAuditJournal = async (p: AuditJournalParams): Promise<AuditJournalLine[]> => {
  const client: PoolClient = await pool.connect();
  let rows: Record<string, unknown>[];

  try {
    // CALL and FETCH must run in ONE transaction
    await client.query("BEGIN");

    const cursor = `cur_rptauditjournal_${process.pid}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    await client.query(
      `
      CALL dbo.sp_rptauditjournal(
        p_pstrcoid      => $1::varchar,
        p_pstryear      => $2::varchar,
        p_strbrid       => $3::varchar,
        p_strdoctype    => $4::varchar,
        p_rdgbyidordate => $5::smallint,
        p_strfromdocno  => $6::varchar,
        p_strtodocno    => $7::varchar,
        p_dtpfromdate   => $8::date,
        p_dtptodate     => $9::date,
        p_result        => $10::refcursor
      )
      `,
      [
        p.PstrCoID,
        p.PstrYear,
        p.lkpBranch,
        p.lkpDocument,
        p.rdgFilter === "ID" ? 0 : 1,
        p.txtFromDocNo,
        p.txtToDocNo,
        p.dtpFromDate,
        p.dtpToDate,
        cursor,
      ]
    );

    ({ rows } = await client.query(`FETCH ALL FROM "${cursor}"`));

    await client.query("COMMIT");
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  return rows.map((r) => ({
    txtDate: ddmmmyy(r.fdate),
    // the older procedure (before fdoctypeno) still returns the type and the number: shown the same way
    txtDocNo: text(r.fdoctypeno) || `${text(r.fdoctype)}/${text(r.fdocno)}`,
    txtLine: text(r.fslno),
    txtAccountID: text(r.faccountid),
    txtAccountName: text(r.faccountname),
    txtDescription: text(r.fdescription),
    txtDivID: text(r.fdivid),
    txtCCID: text(r.fccid),
    txtDebit: round2(num(r.fdebit)),
    txtCredit: round2(num(r.fcredit)),
  }));
};

export const totalsOf = (lines: AuditJournalLine[]) => ({
  txtTotalDebit: round2(lines.reduce((sum, l) => sum + l.txtDebit, 0)),
  txtTotalCredit: round2(lines.reduce((sum, l) => sum + l.txtCredit, 0)),
});
