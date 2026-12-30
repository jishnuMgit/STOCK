import type { PoolClient } from "pg";

import pool from "../../../DB/db.js";
import { getBranches } from "../../Sales/Transaction/stockDocumentPostService.js";

/* =========================================================
   FINANCE > REPORTS > DOCUMENT EXPORT
     dbo.sp_getfindocprint     the Document Nos. of a period (as Document Print)
     dbo.sp_pagedocumentexport the Export Path
   The print data of each document comes from that document's own /print route.
========================================================= */

// the documents exported, in the order they come in the PDF
const EXPORT_DOC_TYPES = ["INV", "DN", "INVR", "SINV", "SCN"] as const;

export type ExportDocument = { lkpDocument: string; lkpBranch: string; txtDocNo: string };

const text = (value: unknown): string => String(value ?? "").trim();

// runs a procedure that opens a cursor, and returns its rows
const callProcedure = async (
  sql: (cursor: string) => { query: string; values: unknown[] },
): Promise<Record<string, unknown>[]> => {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    const cursor = `cur_docexport_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const { query, values } = sql(cursor);

    await client.query(query, values);

    const { rows } = await client.query(`FETCH ALL FROM "${cursor}"`);

    await client.query("COMMIT");

    return rows;
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

/* every Invoice, Debit Note, Credit Note, Supplier Invoice and Supplier Credit Note dated in the period, posted or not,
   of all the branches the user has a right to: by document, then date, then Document No. */
export const getExportDocuments = async (p: {
  PstrCoID: string;
  PstrYear: string;
  PstrUserID: string;
  dtpFromDate: string;
  dtpToDate: string;
}): Promise<ExportDocument[]> => {
  const branches = await getBranches(p.PstrCoID, p.PstrUserID);
  const documents: ExportDocument[] = [];

  for (const lkpDocument of EXPORT_DOC_TYPES) {
    const found: (ExportDocument & { date: number })[] = [];

    for (const branch of branches) {
      const rows = await callProcedure((cursor) => ({
        // p_rdgbyidordate 1 = by Document Date
        query: `CALL dbo.sp_getfindocprint($1::varchar, $2::varchar, $3::varchar, $4::varchar, 1::smallint,
                  ''::varchar, ''::varchar, $5::date, $6::date, 'ALL'::varchar, $7::refcursor)`,
        values: [p.PstrCoID, p.PstrYear, branch.brId, lkpDocument, p.dtpFromDate, p.dtpToDate, cursor],
      }));

      for (const row of rows) {
        found.push({
          lkpDocument,
          lkpBranch: branch.brId,
          txtDocNo: text(row.fdocno),
          date: new Date(row.fdate as string | Date).getTime(),
        });
      }
    }

    found.sort((a, b) => a.date - b.date || a.txtDocNo.localeCompare(b.txtDocNo));
    documents.push(...found.map(({ lkpBranch, txtDocNo }) => ({ lkpDocument, lkpBranch, txtDocNo })));
  }

  return documents;
};

// p_mode G = get, S = save
const exportPath = async (mode: "G" | "S", txtExportPath: string): Promise<string> => {
  const rows = await callProcedure((cursor) => ({
    query: `CALL dbo.sp_pagedocumentexport($1::varchar, $2::varchar, $3::refcursor)`,
    values: [mode, txtExportPath, cursor],
  }));

  return text(rows[0]?.fdocexportpath);
};

export const getExportPath = (): Promise<string> => exportPath("G", "");

export const saveExportPath = (txtExportPath: string): Promise<string> => exportPath("S", txtExportPath);
