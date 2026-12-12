import type { PoolClient } from "pg";
import pool from "../../../DB/db.js";

/* =========================================================
   DOCUMENT POST (Finance) - calls dbo.sp_pagegetfindocpost
   (the port of the old SP_GetFinPost - mode G - and SP_FinPost - mode P)

   The branches and the user's default branch are the same lookups as the Stock Document Post screen
   (getBranches / getDefaultBranch in services/Sales/Transaction/stockDocumentPostService.ts).
========================================================= */

const text = (value: unknown): string => String(value ?? "");

/* ---------------------------------------------------------
   LOOKUPS
--------------------------------------------------------- */

export type DocumentType = { docType: string; docName: string };

// the finance documents that are posted here (dbo.fillfindocpost)
export const getDocuments = async (PstrCoID: string): Promise<DocumentType[]> => {
  const { rows } = await pool.query(`SELECT fdoctype, fdocname FROM dbo.fillfindocpost($1)`, [
    PstrCoID,
  ]);

  return rows.map((r) => ({ docType: text(r.fdoctype).trim(), docName: text(r.fdocname).trim() }));
};

/* ---------------------------------------------------------
   THE LIST (GetData): the documents that are not posted yet
--------------------------------------------------------- */

export type UnpostedDocument = {
  docType: string;
  docNo: string;
  date: string;
  accountId: string;
  docAmt: number;
};

const cursorName = () => `cur_findocpost_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

export const getUnpostedDocuments = async (p: {
  PstrCoID: string;
  PstrYear: string;
  lkpBranch: string;
  dtpAsOnDate: string;
}): Promise<UnpostedDocument[]> => {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    const cursor = cursorName();

    await client.query(
      `
      CALL dbo.sp_pagegetfindocpost(
        p_strmode     => 'G',
        p_pstrcoid    => $1::varchar,
        p_pstryear    => $2::varchar,
        p_strbrid     => $3::varchar,
        p_dtpasondate => $4::date,
        p_result_cursor => $5::refcursor
      )
      `,
      [p.PstrCoID, p.PstrYear, p.lkpBranch, p.dtpAsOnDate, cursor]
    );

    const { rows } = await client.query(`FETCH ALL FROM "${cursor}"`);

    await client.query("COMMIT");

    return rows.map((r) => ({
      docType: text(r.fdoctype).trim(),
      docNo: text(r.fdocno).trim(),
      date: text(r.fdate),
      accountId: text(r.faccountid).trim(),
      docAmt: Number(r.fdocamt ?? 0),
    }));
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("getUnpostedDocuments (finance) error:", error);
    throw error;
  } finally {
    client.release();
  }
};

/* ---------------------------------------------------------
   IS THE DOCUMENT POSTED ALREADY?
   exists = the document has lines; posted = all its lines are posted
--------------------------------------------------------- */

export const getDocumentStatus = async (p: {
  PstrCoID: string;
  PstrYear: string;
  lkpBranch: string;
  lkpDocument: string;
  txtDocNo: string;
}): Promise<{ exists: boolean; posted: boolean }> => {
  const { rows } = await pool.query(
    `
    SELECT COUNT(*)                         AS "lines",
           COALESCE(BOOL_AND(fpost), false) AS "posted"
      FROM dbo.tblfintrans
     WHERE fcoid = $1 AND fyear = $2 AND fbrid = $3 AND fdoctype = $4 AND fdocno = $5
    `,
    [p.PstrCoID, p.PstrYear, p.lkpBranch, p.lkpDocument, p.txtDocNo]
  );

  return { exists: Number(rows[0]?.lines ?? 0) > 0, posted: rows[0]?.posted === true };
};

/* ---------------------------------------------------------
   POST ONE DOCUMENT (the old clsFinDocPost.Apply, one document): one transaction, or nothing changes
--------------------------------------------------------- */

export const postDocument = async (p: {
  PstrCoID: string;
  PstrYear: string;
  lkpBranch: string;
  lkpDocument: string;
  txtDocNo: string;
}): Promise<number> => {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    const { rows } = await client.query(
      `
      CALL dbo.sp_pagegetfindocpost(
        p_strmode    => 'P',
        p_pstrcoid   => $1::varchar,
        p_pstryear   => $2::varchar,
        p_strbrid    => $3::varchar,
        p_strdoctype => $4::varchar,
        p_strdocno   => $5::varchar
      )
      `,
      [p.PstrCoID, p.PstrYear, p.lkpBranch, p.lkpDocument, p.txtDocNo]
    );

    await client.query("COMMIT");

    return Number(rows[0]?.p_intpostedcount ?? 1);
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};
