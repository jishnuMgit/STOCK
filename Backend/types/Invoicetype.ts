export interface InvoiceParty {
  name: string;
  nameAr: string;
  buildingNo: string;
  streetName: string;
  streetNameAr: string;
  district: string;
  districtAr: string;
  city: string;
  cityAr: string;
  country: string;
  countryAr: string;
  postalCode: string;
  additionalNo: string;
  vatNumber: string;
  otherId: string;
}

export interface InvoicePrintRow {
  lineNo: number | string;
  description: string;
  totalExclVat: number;
  vatPercent: number;
  vatAmount: number;
  totalInclVat: number;
}

export interface InvoiceBank {
  bank: string;
  iban: string;
  accountNumber: string;
  branch: string;
  beneficiary: string;
}
export interface InvoiceCompany {
  nameEn: string;
  nameAr: string;
  addressEn: string[];
  addressAr: string[];
}


export interface InvoicePrintData {
  heading?: string;            // default "TAX INVOICE - فاتورة ضريبية"
  invoiceNo: string;
  issueTime: string;    
  issueDate_ar:string;       // 2026-02-01 14:27:54
  issueTime_ar:string;
  fnote :string;
  freference:string,
  fpaymentterms:string,
  fcuserid:string,
  issueDate: string;   
  company?: InvoiceCompany;         // 2026-01-31
  seller: InvoiceParty;
  buyer: InvoiceParty;
  rows: InvoicePrintRow[];
  totalExclVat: number;
  totalVat: number;

   // VAT taxable amount split
  taxableAmt0Per: number;
  taxableAmt15Per: number;

  totalDue: number;
  currency: string;            // SAR
  amountInWords: string;       // SIX THOUSAND ONLY
  bank?: InvoiceBank;
  preparedBy?: string;
  /** Optional: pass a ready QR text/base64; otherwise a ZATCA QR is generated. */
  qrText?: string;
}