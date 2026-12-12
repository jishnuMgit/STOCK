import type { PoolClient } from "pg";
import pool from "../../../DB/db.js";

/* =========================================================
   DOCUMENT UN-POST (Finance) - calls dbo.sp_getfinunpost (finds the posted documents)
   and dbo.sp_finunpost (un-posts one document). The lookups (branches, documents, the prefix) are the Document Post ones:
   services/Finance/Transaction/documentPostService.ts
========================================================= */

const text = (value: unknown): string => String(value ?? "");

const cursorName = () => `cur_finunpost_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

/* ---------------------------------------------------------
   UN-POST (the old cmdUnPost_Click -> clsFinDocUnPost.Apply)
   1. sp_getfinunpost finds the documents that are posted (by Document No., by Document Date or the Beginning Balance)
   2. sp_finunpost un-posts them one by one
   all in ONE transaction, or nothing changes.
   rdgPost  "ID" By Document No.   "Date" By Document Date   "BG" Beginning Balance
   lkpDocument  "" = all the documents (By Document Date only); "BG" for the Beginning Balance
   -> the number of documents posted
--------------------------------------------------------- */

export const unPostDocuments = async (p: {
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
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. the documents to un-post
    const cursor = cursorName();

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
        p.rdgPost === "ID" ? 0 : p.rdgPost === "Date" ? 1 : 2,
        p.txtFromDocNo,
        p.txtToDocNo,
        p.dtpFromDate,
        p.dtpToDate,
        cursor,
      ]
    );

    const { rows: documents } = await client.query(`FETCH ALL FROM "${cursor}"`);

    // 2. un-post them, one by one
    let txtUnPostedCount = 0;

    for (const document of documents) {
      const { rows } = await client.query(
        `
        CALL dbo.sp_finunpost(
          p_pstrcoid   => $1::varchar,
          p_pstryear   => $2::varchar,
          p_strbrid    => $3::varchar,
          p_strdoctype => $4::varchar,
          p_strdocno   => $5::varchar
        )
        `,
        [p.PstrCoID, p.PstrYear, p.lkpBranch, text(document.fdoctype), text(document.fdocno)]
      );

      txtUnPostedCount += Number(rows[0]?.p_intunpostedcount ?? 0);
    }

    await client.query("COMMIT");

    return txtUnPostedCount;
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};
