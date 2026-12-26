// services/Tools/RptVerifyDocAccuracyService.ts
// Utility > Verify Document Accuracy: the lines of dbo.sp_rptverifydocaccuracy, grouped by branch.
// The database columns stop here: everything above uses the screen names.
import pool from "../../DB/db.js";

export type RdgAccuracy = "Posting" | "Arithmetic";

export type VerifyDocAccuracyLine = {
  txtDocType: string;
  txtDocNo: string;
  txtDate: string;
  // Arithmetic (GL)
  txtDebit?: number;
  txtCredit?: number;
  txtDrCr?: number;
  // Posting (A/R & A/P): in tblfintrans and in tblarap
  txtFinDebit?: number;
  txtFinCredit?: number;
  txtARAPDebit?: number;
  txtARAPCredit?: number;
};

export type VerifyDocAccuracyAmount = Exclude<keyof VerifyDocAccuracyLine, "txtDocType" | "txtDocNo" | "txtDate">;

export type VerifyDocAccuracyBranch = {
  lkpBranch: string;
  txtBranchName: string;
  lines: VerifyDocAccuracyLine[];
  totals: Partial<Record<VerifyDocAccuracyAmount, number>>;
};

// screen name <- database column
const AMOUNTS: Record<RdgAccuracy, [VerifyDocAccuracyAmount, string][]> = {
  Arithmetic: [
    ["txtDebit", "fdebit"],
    ["txtCredit", "fcredit"],
    ["txtDrCr", "fdrcr"],
  ],
  Posting: [
    ["txtFinDebit", "fgl_arapdebit"],
    ["txtFinCredit", "fgl_arapcredit"],
    ["txtARAPDebit", "farap_arapdebit"],
    ["txtARAPCredit", "farap_arapcredit"],
  ],
};

const text = (value: unknown) => String(value ?? "").trim();

export const getVerifyDocAccuracy = async (params: {
  PstrCoID: string;
  PstrUserID: string;
  lkpBranch: string; // "" = all the user's branches
  dtpFromDate: string; // yyyy-mm-dd
  dtpToDate: string;
  rdgAccuracy: RdgAccuracy;
}): Promise<VerifyDocAccuracyBranch[]> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(
      `CALL dbo.sp_rptverifydocaccuracy($1::varchar, $2::varchar, $3::varchar, $4::date, $5::date, $6::varchar,
                                        'rptverifydocaccuracy'::refcursor)`,
      [params.PstrCoID, params.PstrUserID, params.lkpBranch, params.dtpFromDate, params.dtpToDate, params.rdgAccuracy]
    );
    // the date comes back as text, so no time zone can move it to another day
    const { rows } = await client.query({ text: `FETCH ALL IN "rptverifydocaccuracy"`, types: { getTypeParser: () => (v: string) => v } });
    await client.query("COMMIT");

    const branches: VerifyDocAccuracyBranch[] = [];

    for (const row of rows as Record<string, string | null>[]) {
      const lkpBranch = text(row.fbrid);
      let branch = branches[branches.length - 1];

      if (!branch || branch.lkpBranch !== lkpBranch) {
        branch = { lkpBranch, txtBranchName: text(row.fbrname) || lkpBranch, lines: [], totals: {} };
        branches.push(branch);
      }

      const [year, month, day] = text(row.fdate).slice(0, 10).split("-");
      // the Document No. = fdoctypeno, e.g. BR/JD-26000001; when it has no type or is empty, "type/number" (as in the General Ledger)
      const docType = text(row.fdoctype);
      const docTypeNo = text(row.fdoctypeno);
      const line: VerifyDocAccuracyLine = {
        txtDocType: docType,
        txtDocNo:
          docTypeNo && docTypeNo.startsWith(docType) ? docTypeNo : [docType, text(row.fdocno)].filter(Boolean).join("/"),
        txtDate: day ? `${day}-${month}-${year.slice(2)}` : "", // dd-mm-yy, so the column stays narrow
      };

      for (const [name, column] of AMOUNTS[params.rdgAccuracy]) {
        const amount = Number(row[column] ?? 0);
        line[name] = amount;
        // added in cents, so long columns do not collect rounding errors
        branch.totals[name] = (Math.round((branch.totals[name] ?? 0) * 100) + Math.round(amount * 100)) / 100;
      }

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
