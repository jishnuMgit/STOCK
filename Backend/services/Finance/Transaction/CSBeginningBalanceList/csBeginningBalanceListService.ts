import type { PoolClient } from "pg";
import pool from "../../../../DB/db.js";

/* =========================================================
   C/S BEGINNING BALANCE LIST - calls dbo.sp_rptcsbeginningbalancelist
   (sreerenjini-sql/rptcsbeginningbalancelist)
========================================================= */

export type CSBeginningBalanceListLine = {
  fcsaccountid: string;
  fcsaccountname: string;
  fdivid: string;
  // credit minus debit: positive = Cr, negative = Dr
  fbalance: string;
};

export type CSBeginningBalanceListReport = {
  header: { fconame: string; fcs: "C" | "S" };
  lines: CSBeginningBalanceListLine[];
};

// lkpCSAccountID "" = all the customers / suppliers
export async function getCSBeginningBalanceListService(
  PstrCoID: string,
  rdgCS: "C" | "S",
  lkpCSAccountID: string
): Promise<CSBeginningBalanceListReport> {
  const client: PoolClient = await pool.connect();
  let lines: CSBeginningBalanceListLine[] = [];

  try {
    await client.query("BEGIN");

    const cursor = `cur_csbglist_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    await client.query(
      `
      CALL dbo.sp_rptcsbeginningbalancelist(
        p_pstrcoid        => $1::varchar,
        p_rdgcs           => $2::varchar,
        p_strcsaccountid  => $3::varchar,
        p_result_cursor   => $4::refcursor
      )
      `,
      [PstrCoID, rdgCS, lkpCSAccountID, cursor]
    );

    lines = (await client.query(`FETCH ALL FROM "${cursor}"`)).rows;
    await client.query("COMMIT");
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  const company = await pool.query(`SELECT fconame FROM dbo.tblcompany WHERE fcoid = $1`, [PstrCoID]);

  return {
    header: { fconame: String(company.rows[0]?.fconame ?? "").trim(), fcs: rdgCS },
    lines,
  };
}
