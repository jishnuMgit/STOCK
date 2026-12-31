import type { PoolClient } from "pg";
import pool from "../../DB/db.js";
import { resolveServerDate } from "../common/DateTimeService.js";

/* =========================================================
   SET RECEIVABLE AGEING PERIOD
========================================================= */

export interface AgeingPeriodRowPayload {
  txtRptColumnID: number;
  txtFrom: number;
  txtTo: number;
}

const fetchRows = async (
  client: PoolClient,
  PstrCoID: string,
  lkpModule: string,
  lkpAgeingMode: string
): Promise<any[]> => {
  const { rows } = await client.query(
    `SELECT frptcolumnid, ffrom, fto
       FROM dbo.tblageingperiod
      WHERE fcoid = $1
        AND fmoduleid = $2
        AND fageingtype = $3
      ORDER BY frptcolumnid`,
    [PstrCoID, lkpModule, lkpAgeingMode],
  );
  return rows;
};

export async function getAgeingPeriodListService(
  PstrCoID: string,
  lkpModule: string,
  lkpAgeingMode: string
): Promise<any[]> {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    const rows = await fetchRows(client, PstrCoID, lkpModule, lkpAgeingMode);

    await client.query("COMMIT");

    return rows;
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    console.error("getAgeingPeriodListService error:", error);
    throw error;
  } finally {
    client.release();
  }
}

/* =========================================================
   SAVE: the grid is the whole list of a Module + Ageing Mode.
   Compared with what is saved, by the row number:
   new -> S, changed -> M, gone -> D, the same -> nothing.
   All in one transaction.
========================================================= */

export async function saveAgeingPeriodListService(
  PstrCoID: string,
  lkpModule: string,
  lkpAgeingMode: string,
  PstrUserID: string,
  rows: AgeingPeriodRowPayload[],
  // the time the page got from /datetime/server-date (checked here; the server's own time when it is missing or wrong)
  dtpServerDate?: string
): Promise<void> {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    // one time for every row of this save
    const serverDate = await resolveServerDate(client, dtpServerDate);

    const saved = await fetchRows(client, PstrCoID, lkpModule, lkpAgeingMode);
    const savedById = new Map(saved.map((r) => [Number(r.frptcolumnid), r]));
    const wantedIds = new Set(rows.map((r) => r.txtRptColumnID));

    for (const row of saved) {
      const id = Number(row.frptcolumnid);
      if (wantedIds.has(id)) continue;

      await client.query(
        `DELETE FROM dbo.tblageingperiod
          WHERE fcoid = $1
            AND fmoduleid = $2
            AND fageingtype = $3
            AND frptcolumnid = $4`,
        [PstrCoID, lkpModule, lkpAgeingMode, id],
      );
    }

    for (const row of rows) {
      const before = savedById.get(row.txtRptColumnID);

      if (
        before &&
        Number(before.ffrom) === row.txtFrom &&
        Number(before.fto) === row.txtTo
      ) {
        continue;
      }

      if (before) {
        await client.query(
          `UPDATE dbo.tblageingperiod
              SET frptcolumnid = $4,
                  ffrom = $5,
                  fto = $6,
                  fmuserid = $7,
                  fmuserdate = $8
            WHERE fcoid = $1
              AND fmoduleid = $2
              AND fageingtype = $3
              AND frptcolumnid = $9`,
          [
            PstrCoID, lkpModule, lkpAgeingMode, row.txtRptColumnID, row.txtFrom,
            row.txtTo, PstrUserID, serverDate, row.txtRptColumnID,
          ],
        );
      } else {
        await client.query(
          `INSERT INTO dbo.tblageingperiod (
              fcoid, fmoduleid, fageingtype, frptcolumnid, ffrom, fto, fcuserid, fcuserdate
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            PstrCoID, lkpModule, lkpAgeingMode, row.txtRptColumnID, row.txtFrom,
            row.txtTo, PstrUserID, serverDate,
          ],
        );
      }
    }

    await client.query("COMMIT");
  } catch (error: unknown) {
    await client.query("ROLLBACK");
    console.error("saveAgeingPeriodListService error:", error);
    throw error;
  } finally {
    client.release();
  }
}
