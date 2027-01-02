// Document Export: every document of the list as its OWN PDF ("Invoice_JD-2700001.pdf"). Each one is the PDF that its own
// screen makes: the same print data (its /print route), the same print component and the same PDF builder. Nothing of the
// print design is here.
import { createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";

import InvoicePrint from "../../../../components/Transaction/Invoice/InvoicePrint";
import CreditNotePrint from "../../../../components/Transaction/CreditNote/CreditNotePrint";
import DebitNotePrint from "../../../../components/Transaction/DebitNote/DebitNotePrint";
import { buildHtml as buildSupplierHtml } from "../../../../components/Transaction/SupplierInvoice/SupplierInvoicePrint";
import { buildInvoicePdf } from "../../../../components/Transaction/Invoice/InvoicePdf";
import { buildCreditNotePdf } from "../../../../components/Transaction/CreditNote/CreditNotePdf";
import { buildSupplierInvoicePdf } from "../../../../components/Transaction/SupplierInvoice/SupplierInvoicePdf";
import { apiFetch } from "../../../../utils/session";

export type ExportDocument = {
  lkpDocument: "INV" | "DN" | "INVR" | "SINV" | "SCN";
  lkpBranch: string;
  txtDocNo: string;
};

const DOCUMENTS = {
  INV: { name: "Invoice", path: "invoice" },
  DN: { name: "Debit Note", path: "debit-note" },
  INVR: { name: "Credit Note", path: "credit-note" },
  SINV: { name: "Supplier Invoice", path: "supplier-invoice" },
  SCN: { name: "Supplier Credit Note", path: "supplier-credit-note" },
} as const;

const API_URL = import.meta.env.VITE_API_URL;

// how long one document's page may take to get its images and QR code
const PAGE_WAIT_MS = 20000;

const noop = () => undefined;

// the print data, asked for as the document's own screen asks; null when there is nothing to print
const fetchPrintData = async (document: ExportDocument, PstrCoID: string, PstrYear: string) => {
  const { lkpDocument, lkpBranch: brId, txtDocNo: docNo } = document;
  const params = new URLSearchParams(
    lkpDocument === "INV"
      ? { brId, docType: "INV", docNo, fcoid: PstrCoID }
      : lkpDocument === "INVR"
        ? { brId, docNo, fcoid: PstrCoID }
        : { year: PstrYear, brId, docNo },
  );
  const response = await apiFetch(`${API_URL}/${DOCUMENTS[lkpDocument].path}/print?${params}`);
  const result = await response.json().catch(() => ({}));

  if (response.status === 404) return null;
  if (!response.ok || !result.success || !result.data) throw new Error(result.message || "Request failed");
  return result.data;
};

// the preview of a print component, once everything on its pages has arrived
const waitForPreview = async (host: HTMLElement): Promise<HTMLElement> => {
  const started = Date.now();
  let readyCount = 0;

  while (Date.now() - started < PAGE_WAIT_MS) {
    await new Promise((resolve) => setTimeout(resolve, 100));

    const page = host.querySelector("iframe")?.contentDocument;
    const preview = page?.querySelector<HTMLElement>(".inv-preview-root");
    const ready =
      !!page &&
      !!preview?.querySelector(".inv-sheet") &&
      !page.querySelector("[data-image-pending]") &&
      Array.from(page.images).every((image) => image.complete);

    // ready three times in a row, as the print previews themselves wait
    readyCount = ready ? readyCount + 1 : 0;
    if (preview && readyCount >= 3) return preview;
  }

  throw new Error("The page took too long to load");
};

// draws a print component off the screen, makes its PDF and removes it
const pdfOfPreview = async (
  element: ReactElement,
  buildPdf: (previewRoot: HTMLElement) => Promise<Blob>,
): Promise<Blob> => {
  const host = window.document.createElement("div");
  // the print preview is position: fixed; the transform keeps it inside this box, which is off the screen
  host.style.cssText = "position:fixed;left:-20000px;top:0;width:1200px;height:900px;overflow:hidden;transform:translateZ(0)";
  host.inert = true; // its buttons never take the cursor
  window.document.body.appendChild(host);
  const root = createRoot(host);

  try {
    root.render(element);
    return await buildPdf(await waitForPreview(host));
  } finally {
    root.unmount();
    host.remove();
  }
};

/* eslint-disable @typescript-eslint/no-explicit-any */
const pdfOfDocument = (lkpDocument: ExportDocument["lkpDocument"], data: any, footerUrl: string | null) => {
  switch (lkpDocument) {
    case "INV":
      return pdfOfPreview(
        createElement(InvoicePrint, { data, fileBase: "", buildPdf: buildInvoicePdf, onClose: noop }),
        buildInvoicePdf,
      );
    case "INVR":
      return pdfOfPreview(
        createElement(CreditNotePrint, { data, fileBase: "", buildPdf: buildCreditNotePdf, onClose: noop }),
        buildCreditNotePdf,
      );
    case "DN":
      return pdfOfPreview(
        createElement(DebitNotePrint, { data, fileBase: "", buildPdf: buildCreditNotePdf, onClose: noop }),
        buildCreditNotePdf,
      );
    default:
      return buildSupplierInvoicePdf(buildSupplierHtml(data, footerUrl));
  }
};
/* eslint-enable @typescript-eslint/no-explicit-any */

// the optional footer image of the supplier documents, found as their print finds it
const findFooter = () =>
  new Promise<string | null>((resolve) => {
    const url = `${API_URL}images/Footer.jpg`;
    const image = new Image();
    image.onload = () => resolve(url);
    image.onerror = () => resolve(null);
    image.src = url;
  });

// each PDF is handed to save() as soon as it is made; skipped: documents with nothing to print
export const buildExportPdfs = async (p: {
  documents: ExportDocument[];
  PstrCoID: string;
  PstrYear: string;
  save: (fileName: string, pdf: Blob) => Promise<void>;
  onProgress: (done: number) => void;
  isStopped: () => boolean;
}): Promise<{ exported: number; skipped: string[] }> => {
  const footerUrl = await findFooter();
  const skipped: string[] = [];
  const used = new Set<string>();
  let exported = 0;

  for (const [index, document] of p.documents.entries()) {
    if (p.isStopped()) break;
    p.onProgress(index);

    const label = `${DOCUMENTS[document.lkpDocument].name} ${document.txtDocNo}`;
    let blob: Blob;

    try {
      const data = await fetchPrintData(document, p.PstrCoID, p.PstrYear);
      if (!data) {
        skipped.push(label);
        continue;
      }

      blob = await pdfOfDocument(document.lkpDocument, data, footerUrl);
    } catch (error) {
      // one document that cannot be made stops the export: a folder with a document missing would look complete
      throw new Error(`${label}: ${error instanceof Error ? error.message : "could not be printed"}`, { cause: error });
    }

    // "Invoice_JD-2700001.pdf"; the branch is added only if two branches have the same number
    const name = `${DOCUMENTS[document.lkpDocument].name}_${document.txtDocNo}`.replace(/[\\/:*?"<>|]/g, "-");
    const fileName = `${used.has(name) ? `${name}_${document.lkpBranch}` : name}.pdf`;
    used.add(name);

    await p.save(fileName, blob);
    exported += 1;
  }

  return { exported, skipped };
};
