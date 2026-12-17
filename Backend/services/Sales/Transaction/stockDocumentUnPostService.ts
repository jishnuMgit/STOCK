import type { PoolClient } from "pg";
import pool from "../../../DB/db.js";
import { resolveServerDate } from "../../common/DateTimeService.js";

/* =========================================================
   STOCK DOCUMENT UN-POST - calls dbo.sp_pagestockdocumentunpost
   (sreerenjini-sql/stockdocumentunpost/sp_pagestockdocumentunpost.sql).

   The procedure finds the posted documents of the range, refuses when a document posted AFTER one of them (same
   item, same branch) is not in the range, and un-posts them newest posting first. It runs in ONE transaction here:
   any message of the procedure (RAISE EXCEPTION) leaves nothing changed, and is passed on as it is.

   rdgPost  "ID" By Document No.   "Date" By Document Date
   -> the number of documents un-posted, and how many of the range were not posted (skipped)
========================================================= */

export const unPostStockDocuments = async (p: {
  PstrCoID: string;
  PstrYear: string;
  PstrUserID: string;
  lkpBranch: string;
  lkpDocument: string;
  rdgPost: "ID" | "Date";
  txtFromDocNo: string;
  txtToDocNo: string;
  dtpFromDate: string | null;
  dtpToDate: string | null;
  // the time the page got from /datetime/server-date (checked by resolveServerDate)
  dtpServerDate?: unknown;
}): Promise<{ unPosted: number; skipped: number }> => {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    // ONE time for every row of this un-post
    const serverDate = await resolveServerDate(client, p.dtpServerDate);

    const { rows } = await client.query(
      `
      CALL dbo.sp_pagestockdocumentunpost(
        p_pstrcoid          => $1::varchar,
        p_pstryear          => $2::varchar,
        p_strbrid           => $3::varchar,
        p_strdoctype        => $4::varchar,
        p_rdgbyidordate     => $5::smallint,
        p_strfromdocno      => $6::varchar,
        p_strtodocno        => $7::varchar,
        p_dtpfromdate       => $8::date,
        p_dtptodate         => $9::date,
        p_pstruserid        => $10::varchar,
        p_dtpserverdate     => $11::timestamp,
        p_intunpostedcount  => 0,
        p_intskippedcount   => 0
      )
      `,
      [
        p.PstrCoID,
        p.PstrYear,
        p.lkpBranch,
        p.lkpDocument,
        p.rdgPost === "ID" ? 0 : 1,
        p.rdgPost === "ID" ? p.txtFromDocNo : null,
        p.rdgPost === "ID" ? p.txtToDocNo : null,
        p.rdgPost === "Date" ? p.dtpFromDate : null,
        p.rdgPost === "Date" ? p.dtpToDate : null,
        p.PstrUserID,
        serverDate,
      ]
    );

    await client.query("COMMIT");

    return {
      unPosted: Number(rows[0]?.p_intunpostedcount ?? 0),
      skipped: Number(rows[0]?.p_intskippedcount ?? 0),
    };
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};
