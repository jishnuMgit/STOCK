import type { PoolClient } from "pg";
import pool from "../../../DB/db.js";
import { getReceiptPrintData } from "../../receiptPrintService.js";
import { getPaymentPrintData } from "./Payment/PaymentPrintService.js";
import { getJournalPrintData } from "./Journal/JournalPrintService.js";
import { RptTaxInvPrint } from "./Invoice/Rpttaxinvprint.service.js";
import { mapInvoiceRows } from "../../../utils/invoiceMapper.js";
import type { PostStatus, PrintBy } from "../../../validators/DocumentPrintValidator.js";

/* =========================================================
   DOCUMENT PRINT (Finance)
     dbo.fillfindocprint    the Document list
     dbo.sp_getfindocprint  the Document Nos. to print
   The pages of each document are the ones of its own screen: the print data of Receipt, Payment, Journal and Invoice
   is read with THEIR services, one document at a time, so the two prints can never differ.
========================================================= */

const text = (value: unknown): string => String(value ?? "").trim();

export type DocumentType = { docType: string; docName: string };

export const getDocuments = async (PstrCoID: string): Promise<DocumentType[]> => {
  const { rows } = await pool.query(`SELECT fdoctype, fdocname FROM dbo.fillfindocprint($1)`, [PstrCoID]);

  return rows.map((r) => ({ docType: text(r.fdoctype), docName: text(r.fdocname) }));
};

// which screen's print a document uses; a type that is not here has no print yet
const PRINT_LAYOUTS: Record<string, "receipt" | "payment" | "journal" | "invoice"> = {
  BR: "receipt",
  CR: "receipt",
  BP: "payment",
  CP: "payment",
  JV: "journal",
  INV: "invoice",
};

export const hasPrintLayout = (lkpDocument: string): boolean => lkpDocument in PRINT_LAYOUTS;

export const getDocumentNos = async (p: {
  PstrCoID: string;
  PstrYear: string;
  lkpBranch: string;
  lkpDocument: string;
  rdgFilter: PrintBy;
  txtFromDocNo: string;
  txtToDocNo: string;
  dtpFromDate: string | null;
  dtpToDate: string | null;
  lkpPostStatus: PostStatus;
}): Promise<string[]> => {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    const cursor = `cur_findocprint_${Date.now()}_${Math.floor(Math.random() * 100000)}`;

    await client.query(
      `
      CALL dbo.sp_getfindocprint(
        p_pstrcoid      => $1::varchar,
        p_pstryear      => $2::varchar,
        p_strbrid       => $3::varchar,
        p_strdoctype    => $4::varchar,
        p_rdgbyidordate => $5::smallint,
        p_strfromdocno  => $6::varchar,
        p_strtodocno    => $7::varchar,
        p_dtpfromdate   => $8::date,
        p_dtptodate     => $9::date,
        p_strpoststatus => $10::varchar,
        p_result_cursor => $11::refcursor
      )
      `,
      [
        p.PstrCoID,
        p.PstrYear,
        p.lkpBranch,
        p.lkpDocument,
        p.rdgFilter === "ID" ? 0 : 1,
        p.txtFromDocNo,
        p.txtToDocNo,
        p.dtpFromDate,
        p.dtpToDate,
        p.lkpPostStatus,
        cursor,
      ]
    );

    const { rows } = await client.query(`FETCH ALL FROM "${cursor}"`);

    await client.query("COMMIT");

    return rows.map((r) => text(r.fdocno));
  } catch (error: unknown) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

// the print data of every document, in the order given; a document with nothing to print is left out
export const getPrintData = async (p: {
  PstrCoID: string;
  PstrYear: string;
  PstrUserID: string;
  lkpBranch: string;
  lkpDocument: string;
  docNos: string[];
}): Promise<unknown[]> => {
  const layout = PRINT_LAYOUTS[p.lkpDocument];
  const data: unknown[] = [];

  for (const docNo of p.docNos) {
    const doc = { coId: p.PstrCoID, year: p.PstrYear, branch: p.lkpBranch, docNo };

    if (layout === "receipt") {
      const receipt = await getReceiptPrintData({ ...doc, lkpType: p.lkpDocument });
      if (receipt) data.push(receipt);
    } else if (layout === "payment") {
      const payment = await getPaymentPrintData({ ...doc, lkpType: p.lkpDocument });
      if (payment) data.push(payment);
    } else if (layout === "journal") {
      const journal = await getJournalPrintData(doc);
      if (journal) data.push(journal);
    } else if (layout === "invoice") {
      const rows = await RptTaxInvPrint(pool, {
        fCoID: p.PstrCoID,
        fBrID: p.lkpBranch,
        fDocType: p.lkpDocument,
        fDocNo: docNo,
      });

      if (rows.length > 0) {
        data.push(mapInvoiceRows(rows as unknown as Record<string, unknown>[], { preparedBy: p.PstrUserID }));
      }
    }
  }

  return data;
};
