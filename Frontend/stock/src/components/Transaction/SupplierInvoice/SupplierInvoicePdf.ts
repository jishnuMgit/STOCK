import { buildInvoicePdf } from "../Invoice/InvoicePdf";

/* The PDF of the Supplier Invoice / Credit Note: the pages are laid out in a hidden
   iframe, away from the screen, and drawn by the Invoice PDF builder (the pages use
   the class names of the Invoice print). */
export const buildSupplierInvoicePdf = async (html: string): Promise<Blob> => {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0";
  document.body.appendChild(frame);

  /* html2canvas measures the text baseline with an <img> in this document; the app's
     "img { display: block }" would draw all text too low */
  const baselineFix = document.createElement("style");
  baselineFix.textContent = "body > div > img { display: inline-block !important; }";
  document.head.appendChild(baselineFix);

  try {
    const page = frame.contentDocument;
    if (!page) throw new Error("Could not lay out the page for the PDF.");
    page.open();
    page.write(html);
    page.close();
    await Promise.all(Array.from(page.images).map((image) => image.decode().catch(() => undefined)));

    const root = page.querySelector<HTMLElement>(".inv-preview-root");
    if (!root) throw new Error("Could not lay out the page for the PDF.");
    return await buildInvoicePdf(root);
  } finally {
    baselineFix.remove();
    frame.remove();
  }
};
