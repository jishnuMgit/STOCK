import type {
  InvoicePrintData,
  InvoiceParty,
} from "../types/Invoicetype.js";

/*
 * Maps the rows returned by dbo.sp_rpttaxinvprint to InvoicePrintData.
 * The SP returns one row per invoice line (header values repeat on every row).
 * PostgreSQL returns unquoted column names in lower case (fdocno, fcoid ...),
 * so every key is lower-cased first and the mapper reads lower-case keys.
 */

type Raw = Record<string, unknown>;

const lower = (row: Raw): Raw =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]));

const str = (v: unknown) => (v == null ? "" : String(v).trim());
const num = (v: unknown) => Number(v ?? 0) || 0;

/* ---------- amount in words (English) ---------- */
const ONES = [
  "", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE",
  "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN",
  "SEVENTEEN", "EIGHTEEN", "NINETEEN",
];
const TENS = ["", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY"];
const SCALES = ["", " THOUSAND", " MILLION", " BILLION"];

const below1000 = (n: number): string => {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} HUNDRED`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(" ");
};

const integerToWords = (n: number): string => {
  if (n === 0) return "ZERO";
  const parts: string[] = [];
  let i = 0;
  while (n > 0) {
    const chunk = n % 1000;
    if (chunk) parts.unshift(below1000(chunk) + SCALES[i]);
    n = Math.floor(n / 1000);
    i += 1;
  }
  return parts.join(" ");
};

export const amountToWords = (amount: number, subunit = "HALALAS"): string => {
  const total = Math.round(Math.abs(amount) * 100);
  const whole = Math.floor(total / 100);
  const frac = total % 100;
  return (
    integerToWords(whole) +
    (frac ? ` AND ${integerToWords(frac)} ${subunit}` : "") +
    "  ONLY"
  );
};

/* ---------- mapper ---------- */
export const mapInvoiceRows = (
  rawRows: Raw[],
  opts: { preparedBy?: string; currency?: string } = {}
): InvoicePrintData => {
  if (!rawRows?.length) throw new Error("No invoice data returned.");

const seen = new Set<string>();
const rows = rawRows.map(lower).filter((r) => {
  const key = str(r.fslno);
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});  const h = rows[0];
  const currency = opts.currency || "SAR";
const taxableAmt0Per = rows.reduce(
  (sum, r) => sum + num(r.ftaxableamt0per),
  0
);

const taxableAmt15Per = rows.reduce(
  (sum, r) => sum + num(r.ftaxableamt15per),
  0
);
  const seller: InvoiceParty = {
    name: str(h.fconame),
    nameAr: str(h.fconame_a),
    buildingNo: str(h.fbuildingno),
    streetName: str(h.fstreetname),
    streetNameAr: str(h.fstreetname_a),
    district: str(h.fdistrict),
    districtAr: str(h.fdistrict_a),
    city: str(h.fcity),
    cityAr: str(h.fcity_a),
    country: str(h.fcountry),
    countryAr: str(h.fcountry_a),
    postalCode: str(h.fpostalcode),
    additionalNo: str(h.fadditionalno),
    vatNumber: str(h.fcovatno),
    otherId: str(h.fcrno),
  };

  const buyer: InvoiceParty = {
    name: str(h.faccountname),
    nameAr: str(h.faccountname_a),
    buildingNo: str(h.fcustbuildingno),
    streetName: str(h.fcuststreetname),
    streetNameAr: str(h.fcuststreetname_a),
    district: str(h.fcustdistrict),
    districtAr: str(h.fcustdistrict_a),
    city: str(h.fcustcity),
    cityAr: str(h.fcustcity_a),
    country: str(h.fcustcountryname),
    countryAr: str(h.fcustcountryname_a),
    postalCode: str(h.fcustpostalcode),
    additionalNo: str(h.fcustadditionalno),
    vatNumber: str(h.fvatno),
    otherId: str(h.fcustcrno),
  };
    const company = {
    nameEn: str(h.fconame),
    nameAr: str(h.fconame_a),
    addressEn: [
      str(h.fcombinedaddress1),
      str(h.fcombinedaddress2),
      str(h.fcombinedaddress3),
      str(h.fcombinedaddress4),
    ],
    addressAr: [
      str(h.fcombinedaddress1_a),
      str(h.fcombinedaddress2_a),
      str(h.fcombinedaddress3_a),
      str(h.fcombinedaddress4_a),
    ],
  };

  const lines = rows.map((r) => ({
    lineNo: num(r.fslno),
    description: str(r.fitemdescription),
    totalExclVat: num(r.ftotalprice),
    vatPercent: num(r.fvatper),
    vatAmount: num(r.fitemvatamt),
    totalInclVat: num(r.finvamtinclvat),
  }));

  const totalExclVat = num(h.fnetdocamtwovat);
  const totalDue = num(h.fnetamt);
  const totalVat =
    h.ftotvatamt != null
      ? num(h.ftotvatamt)
      : Math.round((totalDue - totalExclVat) * 100) / 100;

  return {
  invoiceNo: str(h.fdocno),
  issueTime: str(h.finvdatetime),
  issueDate: str(h.fdate),
  issueDate_ar: str(h.fdate_ar),
  issueTime_ar: str(h.finvdatetime_ar),
  fnote:str(h.fnote),
  freference:str(h.freference),
  fpaymentterms:str(h.fpaymentterms),
  fcuserid:str(h.fcuserid),

  seller,
  buyer,
  company,
  rows: lines,

  totalExclVat,
  totalVat,
  totalDue,

  // VAT taxable amounts
  taxableAmt0Per,
  taxableAmt15Per,

  currency,
  amountInWords: amountToWords(totalDue),

  bank: {
    bank: str(h.fbankname),
    iban: str(h.fibanno),
    accountNumber: str(h.fbankaccountno),
    branch: str(h.fbankbranch),
    beneficiary: str(h.fbeneficiaryname),
  },

  preparedBy: opts.preparedBy,
  qrText: str(h.finvqrdetails) || undefined,
};
};
