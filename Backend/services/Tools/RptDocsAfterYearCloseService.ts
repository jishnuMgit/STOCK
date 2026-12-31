// services/Tools/RptDocsAfterYearCloseService.ts
// Utility > Documents After Year Close: the lines of dbo.sp_rptdocsafteryearclose, grouped by branch, and the years of
// the Year box. The database columns stop here: everything above uses the screen names.
import pool from "../../DB/db.js";

export type DocsAfterYearCloseLine = {
  txtDocType: string;
  txtDocNo: string;
  txtDate: string;
  txtDebit: number;
  txtCredit: number;
  txtUserID: string;
  txtUserDate: string;
};

export type DocsAfterYearCloseBranch = {
  lkpBranch: string;
  txtBranchName: string;
  lines: DocsAfterYearCloseLine[];
  txtTotalDebit: number;
  txtTotalCredit: number;
};

export type DocsAfterYearCloseYear = { lkpBranch: string; lkpYear: string; txtStatus: string };

const text = (value: unknown) => String(value ?? "").trim();

// yyyy-mm-dd... -> dd-mm-yy, so the column stays narrow
const ddmmyy = (value: unknown) => {
  const [year, month, day] = text(value).slice(0, 10).split("-");
  return day ? `${day}-${month}-${year.slice(2)}` : "";
};

// the User Date with its time: dd-mm-yy hh:mm
const ddmmyyTime = (value: unknown) => [ddmmyy(value), text(value).slice(11, 16)].filter(Boolean).join(" ");

// added in cents, so long columns do not collect rounding errors
const add = (total: number, amount: number) => (Math.round(total * 100) + Math.round(amount * 100)) / 100;

// the years of the company with their Year Close status, one row per branch, the newest first
export const getDocsAfterYearCloseYears = async (PstrCoID: string): Promise<DocsAfterYearCloseYear[]> => {
  const { rows } = await pool.query(
    `SELECT fbrid, fyear::varchar AS fyear, fyearclosestatus
       FROM dbo.tblyear
      WHERE fcoid = $1
      ORDER BY fyear DESC, fbrid`,
    [PstrCoID]
  );

  return rows.map((r) => ({ lkpBranch: text(r.fbrid), lkpYear: text(r.fyear), txtStatus: text(r.fyearclosestatus) }));
};

export const getDocsAfterYearClose = async (params: {
  PstrCoID: string;
  PstrUserID: string;
  lkpBranch: string; // "" = all the user's branches
  lkpYear: string;
}): Promise<DocsAfterYearCloseBranch[]> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(
      `CALL dbo.sp_rptdocsafteryearclose($1::varchar, $2::varchar, $3::varchar, $4::varchar,
                                         'rptdocsafteryearclose'::refcursor)`,
      [params.PstrCoID, params.PstrUserID, params.lkpBranch, params.lkpYear]
    );
    // the dates come back as text, so no time zone can move them to another day
    const { rows } = await client.query({ text: `FETCH ALL IN "rptdocsafteryearclose"`, types: { getTypeParser: () => (v: string) => v } });
    await client.query("COMMIT");

    const branches: DocsAfterYearCloseBranch[] = [];

    for (const row of rows as Record<string, string | null>[]) {
      const lkpBranch = text(row.fbrid);
      let branch = branches[branches.length - 1];

      if (!branch || branch.lkpBranch !== lkpBranch) {
        branch = { lkpBranch, txtBranchName: text(row.fbrname) || lkpBranch, lines: [], txtTotalDebit: 0, txtTotalCredit: 0 };
        branches.push(branch);
      }

      // the Document No. = fdoctypeno, e.g. BR/JD-26000001; when it has no type or is empty, "type/number" (as in the General Ledger)
      const docType = text(row.fdoctype);
      const docTypeNo = text(row.fdoctypeno);
      const line: DocsAfterYearCloseLine = {
        txtDocType: docType,
        txtDocNo:
          docTypeNo && docTypeNo.startsWith(docType) ? docTypeNo : [docType, text(row.fdocno)].filter(Boolean).join("/"),
        txtDate: ddmmyy(row.fdate),
        txtDebit: Number(row.fdebit ?? 0),
        txtCredit: Number(row.fcredit ?? 0),
        txtUserID: text(row.fuserid),
        txtUserDate: ddmmyyTime(row.fuserdate),
      };

      branch.txtTotalDebit = add(branch.txtTotalDebit, line.txtDebit);
      branch.txtTotalCredit = add(branch.txtTotalCredit, line.txtCredit);
      branch.lines.push(line);
    }

    return branches;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};
