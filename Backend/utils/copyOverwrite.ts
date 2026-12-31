import type { PoolClient } from "pg";
import pool from "../DB/db.js";

/* Shared by Receipt / Payment / Journal copy.
   The copy procedures only INSERT, so "overwrite" = remove the target document's rows
   first, in the same transaction as the CALL. Nothing is removed for a posted target. */

interface Target {
  coId: string;
  year: string | number;
  brId: string;
  docType: string;
  docNo: string;
}

export const targetDocumentExists = async (t: Target): Promise<boolean> => {
  const r = await pool.query(
    `SELECT 1 FROM dbo.tblfintrans
      WHERE fcoid = $1 AND fyear::text = $2 AND fbrid = $3
        AND fdoctype = $4 AND fdocno = $5
      LIMIT 1`,
    [t.coId, String(t.year), t.brId, t.docType, t.docNo],
  );
  return r.rows.length > 0;
};

/** Runs `copy(client)` in one transaction; with `overwrite` the existing target is deleted first. */
export const copyWithOverwrite = async (
  t: Target,
  overwrite: boolean,
  withAttachments: boolean,
  copy: (client: PoolClient) => Promise<void>,
): Promise<{ posted: boolean }> => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    if (overwrite) {
      const key = [t.coId, String(t.year), t.brId, t.docType, t.docNo];
      const posted = await client.query(
        `SELECT 1 FROM dbo.tblfintrans
          WHERE fcoid = $1 AND fyear::text = $2 AND fbrid = $3
            AND fdoctype = $4 AND fdocno = $5 AND fpost = TRUE
          LIMIT 1`,
        key,
      );
      if (posted.rows.length > 0) {
        await client.query("ROLLBACK");
        return { posted: true };
      }

      await client.query(
        `DELETE FROM dbo.tblfintrans
          WHERE fcoid = $1 AND fyear::text = $2 AND fbrid = $3 AND fdoctype = $4 AND fdocno = $5`,
        key,
      );
      await client.query(
        `DELETE FROM dbo.tblarap
          WHERE fcoid = $1 AND fyear::text = $2 AND fbrid = $3 AND fdoctype = $4 AND fdocno = $5`,
        key,
      );
      if (withAttachments) {
        await client.query(
          `DELETE FROM dbo.tblfindocumentattach
            WHERE "fCoID" = $1 AND "fYear"::text = $2 AND "fBrID" = $3
              AND "fDocType" = $4 AND "fDocNo" = $5`,
          key,
        );
      }
    }

    await copy(client);
    await client.query("COMMIT");
    return { posted: false };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};
