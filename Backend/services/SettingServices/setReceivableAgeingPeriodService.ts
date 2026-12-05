import type { PoolClient } from "pg";
import pool from "../../DB/db.js";
import { resolveServerDate } from "../common/DateTimeService.js";

/* =========================================================
   SET RECEIVABLE AGEING PERIOD
   dbo.sp_pagesetreceivableageingperiod (G / S / M / D)
========================================================= */

export interface AgeingPeriodRowPayload {
  txtRptColumnID: number;
  txtFrom: number;
  txtTo: number;
}

const newCursorName = () =>
  `cur_ageingperiod_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

const CALL_SP = `
  CALL dbo.sp_pagesetreceivableageingperiod(
    $1::varchar, $2::varchar, $3::varchar, $4::varchar,
    $5::smallint, $6::smallint, $7::smallint, $8::smallint,
    $9::varchar, $10::timestamp, $11::refcursor
  )
`;

// mode G, inside an open transaction (the cursor lives only there)
const fetchRows = async (
  client: PoolClient,
  PstrCoID: string,
  lkpModule: string,
  lkpAgeingMode: string
): Promise<any[]> => {
  const cursorName = newCursorName();

  await client.query(CALL_SP, [
    "G", PstrCoID, lkpModule, lkpAgeingMode,
    0, 0, 0, 0,
    null, null, cursorName,
  ]);

  const result = await client.query(`FETCH ALL FROM "${cursorName}"`);

  return result.rows;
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

      await client.query(CALL_SP, [
        "D", PstrCoID, lkpModule, lkpAgeingMode,
        0, 0, 0, id,
        PstrUserID, serverDate, newCursorName(),
      ]);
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

      await client.query(CALL_SP, [
        before ? "M" : "S", PstrCoID, lkpModule, lkpAgeingMode,
        row.txtRptColumnID, row.txtFrom, row.txtTo, before ? row.txtRptColumnID : 0,
        PstrUserID, serverDate, newCursorName(),
      ]);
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
