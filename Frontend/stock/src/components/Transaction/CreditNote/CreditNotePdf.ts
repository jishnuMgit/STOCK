import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const CONTENT_LEFT_MM = 12;
const CONTENT_TOP_MM = 5;
const CONTENT_WIDTH_MM = 190.5;
const CONTENT_HEIGHT_MM = 288;
const PIXELS_PER_MM = 96 / 25.4;

export const buildCreditNotePdf = async (
  previewRoot: HTMLElement,
  // optional (Document Print): pages done so far, for its progress bar
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> => {
  const sheets = Array.from(
    previewRoot.querySelectorAll<HTMLElement>(".inv-sheet"),
  );

  if (sheets.length === 0) {
    throw new Error("The credit note preview is not ready for PDF export.");
  }

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: [PAGE_WIDTH_MM, PAGE_HEIGHT_MM],
    compress: true,
  });

  for (const [index, sheet] of sheets.entries()) {
    if (onProgress) {
      onProgress(index, sheets.length);
      // let the screen show it before the page is captured
      await new Promise((resolve) => setTimeout(resolve, 30));
    }

    const page = sheet.querySelector<HTMLElement>(".inv-page");
    if (!page) throw new Error("A credit note page is missing from the preview.");

    const canvas = await html2canvas(page, {
      backgroundColor: "#ffffff",
      scale: 3,
      width: Math.ceil(CONTENT_WIDTH_MM * PIXELS_PER_MM),
      height: Math.ceil(CONTENT_HEIGHT_MM * PIXELS_PER_MM),
      useCORS: true,
      logging: false,
     onclone: (clonedDocument) => {
  const printLayout = clonedDocument.createElement("style");
  printLayout.textContent = `
    .inv-preview-root { width: 190.5mm !important; margin: 0 !important; padding: 0 !important; zoom: 1 !important; }
    .inv-doc { width: 190.5mm !important; background: #ffffff !important; }
    .inv-sheet { width: 190.5mm !important; height: 286mm !important; margin: 0 !important; overflow: hidden !important; border: 0 !important; box-shadow: none !important; }
    .inv-page { width: 190.5mm !important; margin: 0 !important; }

    /* html2canvas draws text ~1px low: move it up inside each cell */
    .inv-party td,
    .inv-info td,
    .inv-totals td,
    .inv-lines td,
    .inv-lines th,
    .inv-bank td,
    .inv-bank th {
      padding-top: 0.6mm !important;
      padding-bottom: 1.6mm !important;
      line-height: 1.3 !important;
    }
       /* title bar: lift text off the bottom edge */
  .inv-title {
    height: 10mm !important;
    padding-bottom: 1.8mm !important;
    line-height: 1.2 !important;
    align-items: center !important;
  }
  .inv-pageno {
    top: 42% !important;
  }

  /* "Total Amounts / إجمالي المبالغ" row */
  .inv-totals-head-row {
    align-items: center !important;
    padding-top: 0.5mm !important;
    padding-bottom: 2.5mm !important;
    line-height: 1.3 !important;
  }

  /* Buyer / المشترى header */
  .inv-party th {
    padding-top: 0.5mm !important;
    padding-bottom: 1.8mm !important;
    line-height: 1.3 !important;
  }
  `;
  clonedDocument.head.appendChild(printLayout);
},
    });

    if (index > 0) doc.addPage();

    doc.addImage(
      canvas.toDataURL("image/png"),
      "PNG",
      CONTENT_LEFT_MM,
      CONTENT_TOP_MM,
      CONTENT_WIDTH_MM,
      CONTENT_HEIGHT_MM,
      undefined,
      "FAST",
    );
    canvas.width = 0;
    canvas.height = 0;
  }

  onProgress?.(sheets.length, sheets.length);

  return doc.output("blob");
};
