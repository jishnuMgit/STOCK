import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

/* The PDF of the Supplier Invoice: every sheet (A4 landscape) of the printed page is
   captured as the browser draws it, so the Arabic text is shaped correctly. The page
   is laid out in a hidden iframe, away from the screen. */
export const buildSupplierInvoicePdf = async (html: string): Promise<Blob> => {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;left:-10000px;top:0;width:1200px;height:900px;border:0";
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

    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
    const sheets = Array.from(page.querySelectorAll<HTMLElement>(".si-sheet"));

    for (const [index, sheet] of sheets.entries()) {
      const canvas = await html2canvas(sheet, {
        backgroundColor: "#ffffff",
        scale: 3,
        useCORS: true,
        logging: false,
      });

      if (index > 0) doc.addPage();
      doc.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 297, 210, undefined, "FAST");

      // release the canvas memory
      canvas.width = 0;
      canvas.height = 0;
    }

    return doc.output("blob");
  } finally {
    baselineFix.remove();
    frame.remove();
  }
};
