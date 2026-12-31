import type { PoolClient } from "pg";
import pool from "../../../DB/db.js";

/* =========================================================
   DOCUMENT POST (Finance) - calls dbo.sp_getfinpost (the old SP_GetFinPost: finds the documents)
   and dbo.sp_finpost (the old SP_FinPost: posts one document)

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

// the prefix of the Document Nos. of a document in a branch and year (tbldocumentno.fdocnoprefix, e.g. "JD-26"): the old
// objCommon.SetPrefix filled it in the From / To Document No. boxes. "" when the document has no prefix (DN, CN, BG).
export const getDocumentPrefix = async (p: {
  PstrCoID: string;
  PstrYear: string;
  lkpBranch: string;
  lkpDocument: string;
}): Promise<string> => {
  const { rows } = await pool.query(
    `SELECT fdocnoprefix FROM dbo.tbldocumentno WHERE fcoid = $1 AND fyear = $2 AND fbrid = $3 AND fdoctype = $4`,
    [p.PstrCoID, p.PstrYear, p.lkpBranch, p.lkpDocument]
  );

  return text(rows[0]?.fdocnoprefix).trim();
};

const cursorName = () => `cur_finpost_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

// how many documents of the same range are posted already (they are skipped): the other finder (sp_getfinunpost) lists exactly those.
// Counted BEFORE the documents are changed here. Only for By Document No. / By Document Date; if it fails, no count (0).
const countSkipped = async (client: PoolClient, p: {
  PstrCoID: string;
  PstrYear: string;
  lkpBranch: string;
  lkpDocument: string;
  rdgPost: "ID" | "Date" | "BG";
  txtFromDocNo: string;
  txtToDocNo: string;
  dtpFromDate: string | null;
  dtpToDate: string | null;
}): Promise<number> => {
  if (p.rdgPost === "BG") return 0;

  try {
    await client.query("SAVEPOINT skipped_count");
    const cursor = `cur_skipped_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    await client.query(
      `
      CALL dbo.sp_getfinunpost(
        p_pstrcoid      => $1::varchar,
        p_pstryear      => $2::varchar,
        p_strbrid       => $3::varchar,
        p_strdoctype    => $4::varchar,
        p_rdgbyidordate => $5::smallint,
        p_strfromdocno  => $6::varchar,
        p_strtodocno    => $7::varchar,
        p_dtpfromdate   => $8::date,
        p_dtptodate     => $9::date,
        p_result_cursor => $10::refcursor
      )
      `,
      [
        p.PstrCoID,
        p.PstrYear,
        p.lkpBranch,
        p.lkpDocument,
        p.rdgPost === "ID" ? 0 : 1,
        p.txtFromDocNo,
        p.txtToDocNo,
        p.dtpFromDate,
        p.dtpToDate,
        cursor,
      ]
    );

    const { rowCount } = await client.query(`FETCH ALL FROM "${cursor}"`);
    await client.query("RELEASE SAVEPOINT skipped_count");

    return rowCount ?? 0;
  } catch {
    await client.query("ROLLBACK TO SAVEPOINT skipped_count").catch(() => undefined);
    return 0;
  }
};

/* ---------------------------------------------------------
   POST (the old cmdPost_Click -> clsFinDocPost.Apply)
   1. sp_getfinpost finds the documents that are not posted yet (by Document No., by Document Date or the Beginning Balance)
   2. sp_finpost posts them one by one
   all in ONE transaction, or nothing changes.
   rdgPost  "ID" By Document No.   "Date" By Document Date   "BG" Beginning Balance
   lkpDocument  "" = all the documents (By Document Date only); "BG" for the Beginning Balance
   -> the number of documents posted, how many of the range were posted already (skipped), and the posted documents
      as <type>/<Document No.> (for the user audit)
--------------------------------------------------------- */

export const postDocuments = async (p: {
  PstrCoID: string;
  PstrYear: string;
  lkpBranch: string;
  lkpDocument: string;
  rdgPost: "ID" | "Date" | "BG";
  txtFromDocNo: string;
  txtToDocNo: string;
  dtpFromDate: string | null;
  dtpToDate: string | null;
}): Promise<{ posted: number; skipped: number; documents: string[] }> => {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    // the documents of the range that are posted already
    const skipped = await countSkipped(client, p);

    // 1. the documents to post
    const cursor = cursorName();

    await client.query(
      `
      CALL dbo.sp_getfinpost(
        p_pstrcoid      => $1::varchar,
        p_pstryear      => $2::varchar,
        p_strbrid       => $3::varchar,
        p_strdoctype    => $4::varchar,
        p_rdgbyidordate => $5::smallint,
        p_strfromdocno  => $6::varchar,
        p_strtodocno    => $7::varchar,
        p_dtpfromdate   => $8::date,
        p_dtptodate     => $9::date,
        p_result_cursor => $10::refcursor
      )
      `,
      [
        p.PstrCoID,
        p.PstrYear,
        p.lkpBranch,
        p.lkpDocument,
        p.rdgPost === "ID" ? 0 : p.rdgPost === "Date" ? 1 : 2,
        p.txtFromDocNo,
        p.txtToDocNo,
        p.dtpFromDate,
        p.dtpToDate,
        cursor,
      ]
    );

    const { rows: documents } = await client.query(`FETCH ALL FROM "${cursor}"`);

    // 2. post them, one by one
    let txtPostedCount = 0;
    const postedDocuments: string[] = [];

    for (const document of documents) {
      const { rows } = await client.query(
        `
        CALL dbo.sp_finpost(
          p_pstrcoid   => $1::varchar,
          p_pstryear   => $2::varchar,
          p_strbrid    => $3::varchar,
          p_strdoctype => $4::varchar,
          p_strdocno   => $5::varchar
        )
        `,
        [p.PstrCoID, p.PstrYear, p.lkpBranch, text(document.fdoctype), text(document.fdocno)]
      );

      const count = Number(rows[0]?.p_intpostedcount ?? 0);
      txtPostedCount += count;
      if (count > 0) postedDocuments.push(`${text(document.fdoctype).trim()}/${text(document.fdocno).trim()}`);
    }

    await client.query("COMMIT");

    return { posted: txtPostedCount, skipped, documents: postedDocuments };
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};
