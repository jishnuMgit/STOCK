import type { ReactNode } from "react";

export interface CreditNoteParty {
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

export interface CreditNotePrintRow {
  lineNo: number | string;
  description: string;
  totalExclVat: number;
  vatPercent: number;
  vatAmount: number;
  totalInclVat: number;
}

export interface CreditNoteBank {
  bank: string;
  iban: string;
  accountNumber: string;
  branch: string;
  beneficiary: string;
}
export interface CreditNoteCompany {
  nameEn: string;
  nameAr: string;
  addressEn: string[];
  addressAr: string[];
}


export interface CreditNotePrintData {
  fcuserid: ReactNode;
  fnote: ReactNode;
  freference?: string | null;
  fpaymentterms?: string | null;
  logoUrl: string;
  taxableAmt0Per: number;
  taxableAmt15Per: number;
  issueDate_ar: any;
  issueTime_ar: any;
  note: ReactNode;
  heading?: string;            // default "TAX INVOICE - فاتورة ضريبية"
  invoiceNo: string;
  issueTime: string;           // 2026-02-01 14:27:54
  issueDate: string;           // 2026-01-31
  seller: CreditNoteParty;
  company?: CreditNoteCompany; 
  buyer: CreditNoteParty;
  rows: CreditNotePrintRow[];
  totalExclVat: number;
  totalVat: number;
  totalDue: number;
  currency: string;            // SAR
  amountInWords: string;       // SIX THOUSAND ONLY
  bank?: CreditNoteBank;
  preparedBy?: string;
  /** Optional: pass a ready QR text/base64; otherwise a ZATCA QR is generated. */
  qrText?: string;
}