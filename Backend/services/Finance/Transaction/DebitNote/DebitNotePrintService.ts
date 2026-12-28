import { randomUUID } from "crypto";
import pool from "../../../../DB/db.js";
import { amountToWords } from "../../../../utils/invoiceMapper.js";
import { ServiceError } from "../Invoice/InvoiceService.js";
import {
  DOC_TYPE,
  requireBranch,
  type Ctx,
  type DocKeyInput,
} from "./DebitNoteService.js";

/* =========================================================
   DEBIT NOTE PRINT  (old rptTaxDNPrint)
   dbo.sp_rpt_tax_dn_print hands back a cursor in p_result, fetched on
   the same connection inside one transaction.
   The header logo is tblcompany.fcologo (dbo.getcompanylogo).
========================================================= */

const HEADING = "DEBIT NOTE - إشعار مدين";
/* every value goes into the procedure's dynamic SQL filter */
const SAFE_VALUE = /^[A-Za-z0-9/-]+$/;

const text = (v: unknown): string => (v == null ? "" : String(v).trim());
const toNumber = (v: unknown): number => Number(v) || 0;
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const quote = (v: string) => `'${v.replace(/'/g, "''")}'`;

async function runPrintProcedure(filter: string): Promise<Record<string, unknown>[]> {
  const cursor = `rpt_${randomUUID().replace(/-/g, "")}`; // safe: hex only
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `CALL dbo.sp_rpt_tax_dn_print($1::varchar, $2::text, $3::refcursor)`,
      [DOC_TYPE, filter, cursor],
    );
    const rows = await client.query(`FETCH ALL FROM "${cursor}"`);
    await client.query(`CLOSE "${cursor}"`);
    await client.query("COMMIT");
    return rows.rows;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

const logoUrlOf = async (coId: string): Promise<string> => {
  const r = await pool.query(`SELECT dbo.getcompanylogo($1) AS fcompanylogo`, [coId]);
  const logo = r.rows[0]?.fcompanylogo as Buffer | null | undefined;
  return logo?.length ? `data:image/png;base64,${logo.toString("base64")}` : "";
};

/* "label value" lines of the company header; a line without a value is left out */
const line = (label: string, value: unknown) => (text(value) ? `${label}${text(value)}` : "");
const joined = (...values: unknown[]) => values.map(text).filter(Boolean).join(" , ");

/* null when the document does not exist */
export async function getDebitNotePrintData(ctx: Ctx, q: Partial<DocKeyInput>) {
  const { coId, userId } = ctx;
  if (!coId || !userId) throw new ServiceError(401, "Authentication required");

  const year = text(q.year);
  const brId = text(q.brId);
  const docNo = text(q.docNo).toUpperCase();
  if (!/^\d{4}$/.test(year) || !brId || !docNo)
    throw new ServiceError(400, "year, brId and docNo are required");
  if (!SAFE_VALUE.test(brId) || !SAFE_VALUE.test(docNo))
    throw new ServiceError(400, "Branch or Debit Note No. contains invalid characters");
  await requireBranch(coId, userId, brId);

  /* old clsDN.GeneratePrintFilter: the entered lines only (fOrigin = 'UI') */
  const rows = await runPrintProcedure(
    `fcoid = ${quote(coId)} AND fyear = ${quote(year)} AND fbrid = ${quote(brId)}` +
      ` AND fdoctype = ${quote(DOC_TYPE)} AND fdocno = ${quote(docNo)} AND forigin = 'UI'`,
  );
  if (rows.length === 0) return null;

  const h = rows[0];
  const sum = (key: string) => round2(rows.reduce((t, r) => t + toNumber(r[key]), 0));
  const totalDue = sum("fdebit");

  const seller = {
    name: text(h.fconame),
    nameAr: text(h.fconame_a),
    buildingNo: text(h.fbuildingno),
    streetName: text(h.fstreetname),
    streetNameAr: text(h.fstreetname_a),
    district: text(h.fdistrict),
    districtAr: text(h.fdistrict_a),
    city: text(h.fcity),
    cityAr: text(h.fcity_a),
    country: text(h.fcountry),
    countryAr: text(h.fcountry_a),
    postalCode: text(h.fpostalcode),
    additionalNo: text(h.fadditionalno),
    vatNumber: text(h.fcovatno),
    otherId: text(h.fcrno),
  };

  return {
    heading: HEADING,
    logoUrl: await logoUrlOf(coId),

    seller,
    buyer: {
      name: text(h.faccountname),
      nameAr: text(h.faccountname_a),
      buildingNo: text(h.fcustbuildingno),
      streetName: text(h.fcuststreetname),
      streetNameAr: text(h.fcuststreetname_a),
      district: text(h.fcustdistrict),
      districtAr: text(h.fcustdistrict_a),
      city: text(h.fcustcity),
      cityAr: text(h.fcustcity_a),
      country: text(h.fcustcountryname),
      countryAr: text(h.fcustcountryname_a),
      postalCode: text(h.fcustpostalcode),
      additionalNo: text(h.fcustadditionalno),
      vatNumber: text(h.fvatno),
      otherId: text(h.fcustcrno),
    },

    company: {
      nameEn: seller.name,
      nameAr: seller.nameAr,
      addressEn: [
        joined(h.fbuildingno, h.fstreetname, h.fadditionalno),
        joined(line("Postal Code : ", h.fpostalcode), h.fdistrict, h.fcity, h.fcountry),
        joined(line("VAT Number : ", h.fcovatno), line("CR No. : ", h.fcrno)),
        joined(line("License No. : ", h.ftourismlicenseno), line("Activity : ", h.fcategory)),
        line("Telephone : ", h.fbrphone),
      ],
      addressAr: [
        joined(h.fbuildingno_a, h.fstreetname_a, h.fadditionalno_a),
        joined(line("رمز بريدي : ", h.fpostalcode_a), h.fdistrict_a, h.fcity_a, h.fcountry_a),
        joined(
          line("رقم الضريبة : ", h.fcovatno_a || h.fcovatno),
          line("سجل تجاري : ", h.fcrno_a),
        ),
        joined(
          line("رقم الترخيص : ", h.ftourismlicenseno_a),
          line("النشاط : ", h.fcategory_a),
        ),
        line("هاتف : ", h.fbrphone),
      ],
    },

    invoiceNo: text(h.fdocno),
    issueDate: text(h.fdate),
    issueDate_ar: text(h.fdate_h),
    issueTime: text(h.fsuserdate),
    issueTime_ar: text(h.fsuserdate_h),
    fnote: text(h.fnote),
    fcuserid: text(h.fsuserid),
    qrText: text(h.fqrdetails).replace(/\s+/g, "") || undefined,

    rows: rows.map((r, i) => ({
      lineNo: toNumber(r.fslno) || i + 1,
      description: text(r.fdescription),
      totalExclVat: toNumber(r.ftaxableamt),
      vatPercent: toNumber(r.fvatper),
      vatAmount: toNumber(r.fvatamt),
      totalInclVat: toNumber(r.fdebit),
    })),

    taxableAmt0Per: sum("ftaxableamt0per"),
    taxableAmt15Per: sum("ftaxableamt15per"),
    totalExclVat: sum("ftaxableamt"),
    totalVat: sum("fvatamt"),
    totalDue,
    currency: "SAR",
    amountInWords: amountToWords(totalDue),
  };
}
