import React, { useEffect, useMemo, useRef, useState } from "react";
import { saveFile } from "../../pages/Finance/Report/ChartOfAccount/saveFile";
import Header from "./Header";
import { countPdfPages, previewPageNumber, previewPrintedLine, printPdfBlob } from "./printHtml";
import { useMessageModal } from "../../hooks/useMessageModal";

// ============================================================
// THE PRINT PREVIEW (the same window as the Chart Of Account report)
// Opens after Print on a page: the report as it will be printed, with Print (the
// browser's print window), Download (Excel or PDF, the File Format chosen) and Close.
// The page gives it the report's HTML and the three things that need the report's
// own data: how to print it, how to make the PDF, how to get the Excel file.
// ============================================================

type Props = {
  // the report's HTML (the same page the printer gets)
  html: string;
  // the name of the downloaded file, without the extension
  fileBase: string;
  // Print: the browser's print window (the printer, or Save as PDF)
  onPrint: () => void;
  // the PDF file, made in the browser
  buildPdf: () => Blob | Promise<Blob>;
  // the Excel file made by the server (null after an error message)
  fetchExcel: () => Promise<Blob | null>;
  onClose: () => void;
  // false: no Close button (Esc / Alt+C still close the preview); the Purchase pages and the stock documents use it
  showClose?: boolean;
  // false: hide the Print button and Alt+P shortcut
  showPrint?: boolean;
  // false: a report with no Excel file (Balance Confirmation): the File Format box has PDF only
  showExcel?: boolean;
  width?:String
};

type FileFormat = "Excel" | "PDF";

type RadioProps = {
  name: string;
  value: string;
  label: string;
  checked: boolean;
  onChange: () => void;
};

const CustomRadio: React.FC<RadioProps> = ({ name, value, label, checked, onChange }) => (
  <label className="flex cursor-pointer items-center gap-2.5 whitespace-nowrap select-none">
    <input
      type="radio"
      name={name}
      value={value}
      checked={checked}
      onChange={onChange}
      className="sr-only"
    />
    <span
      className={`flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full border bg-white ${
        checked ? "border-[#64d96e]" : "border-[#cbd3dc]"
      }`}
    >
      <span
        className={`h-2.5 w-2.5 rounded-full bg-[#64d96e] ${
          checked ? "opacity-100" : "opacity-0"
        }`}
      />
    </span>
    <span className="text-[12px] font-normal text-[#35445a]">{label}</span>
  </label>
);

const ReportPreview: React.FC<Props> = ({
  html,
  fileBase,
  onPrint,
  buildPdf,
  fetchExcel,
  onClose,
  showClose = true,
  showPrint = true,
  showExcel = true,
  width,
}) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const [rdgReportFile, setRdgReportFile] = useState<FileFormat>(showExcel ? "Excel" : "PDF");
  const [busy, setBusy] = useState(false);

  // a double click must not start two saves (state is not updated yet on the second
  // click, so a ref is used)
  const downloading = useRef(false);

  // 40px left / 20px right margin and a 5px gap under the "Print Preview" bar, for the preview only (not the print, PDF or Excel)
  const previewHtml = useMemo(() => {
    // the user and the time at the bottom right (a browser draws the page margin box only when it prints)
    const printed = previewPrintedLine(html);
    // "Page x of y" at the right end of the Branch line
    const pageNo = previewPageNumber(html);

    return html
      .replace(
        "</head>",
        `<style>html{padding-top:5px}body{padding-left:40px;padding-right:20px}${printed.css}${pageNo.css}</style></head>`,
      )
      .replace("</body>", `${printed.line}${pageNo.label}${pageNo.script}</body>`);
  }, [html]);

  // the real number of pages: the PDF of the report is made once (the same page as Print and Download) and its pages counted;
  // until then the label says "Page 1 of 1"
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const pageCountRef = useRef(1);

  const showPageCount = () => {
    const label = frameRef.current?.contentDocument?.querySelector(".preview-page");
    if (label) label.textContent = `Page 1 of ${pageCountRef.current}`;
  };

  // the File Format box ends where the last column of the report ends: the space from the table to the right edge of
  // the preview (its 20px margin, and the scrollbar of a long report)
  const [fileBoxRight, setFileBoxRight] = useState(20);

  // the report that is already drawn in the preview (the page count waits for it)
  const [drawnHtml, setDrawnHtml] = useState("");

  const onPreviewLoad = () => {
    setDrawnHtml(previewHtml);
    showPageCount();

    const frame = frameRef.current;
    const table = frame?.contentDocument?.querySelector("table");
    if (!frame || !table) return;

    const space = frame.clientWidth - table.getBoundingClientRect().right;
    if (space >= 0) setFileBoxRight(space);
  };

  // counting the pages builds the whole PDF, which holds the screen for a moment (a long report: a second or more). So it
  // is done only after the report is drawn - otherwise the preview stays blank meanwhile - and only when the preview shows
  // the "Page x of y" label (the General Ledger draws its own page numbers and hides it)
  useEffect(() => {
    pageCountRef.current = 1;

    const label = frameRef.current?.contentDocument?.querySelector(".preview-page");
    const view = label?.ownerDocument.defaultView;
    if (!drawnHtml || !label || !view || view.getComputedStyle(label).display === "none") return;

    let active = true;
    const timer = window.setTimeout(() => {
      Promise.resolve()
        .then(() => buildPdf())
        .then(countPdfPages)
        .then((pages) => {
          if (!active || pages < 1) return;
          pageCountRef.current = pages;
          showPageCount();
        })
        .catch(() => {
          /* the label stays "Page 1 of 1" */
        });
    }, 50); // the browser paints the report first

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawnHtml]);

  // Print: the PDF of the report goes to the browser's print window - the same page as Download (the page number on
  // the branch line, the report info at the bottom). When the PDF cannot be made or opened, the web page is printed.
  const handlePrint = async () => {
    if (busy || downloading.current) return;
    downloading.current = true;

    setBusy(true);
    try {
      await printPdfBlob(await buildPdf());
    } catch {
      try {
        onPrint();
      } catch {
        notify.error("Could not open the print view");
      }
    } finally {
      downloading.current = false;
      setBusy(false);
    }
  };

  // Download: saves the chosen file ("Save as" window, so the browser does not open
  // it afterwards)
  const handleDownload = async () => {
    if (busy || downloading.current) return;
    downloading.current = true;

    const asPdf = rdgReportFile === "PDF";

    setBusy(true);
    try {
      const blob = asPdf ? await buildPdf() : await fetchExcel();
      if (!blob) return; // the error is already shown

      const kind = asPdf ? "pdf" : "xlsx";
      const saved = await saveFile(blob, `${fileBase}.${kind}`, kind);

      if (saved) {
        notify.success(asPdf ? "PDF file downloaded" : "Excel file downloaded");
        onClose();
      }
      // a cancelled "Save as": the preview stays
    } catch {
      notify.error(
        asPdf ? "Could not create the PDF file" : "Could not create the Excel file",
      );
    } finally {
      downloading.current = false;
      setBusy(false);
    }
  };

  // Alt+P Print, Alt+D Download, Alt+C or Esc Close. The page's own shortcuts must be
  // off while the preview is open, so Alt+D cannot delete anything. Re-attached every
  // render so it always sees the latest state.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.code === "KeyP") {
        if (!showPrint) return;
        event.preventDefault();
        handlePrint();
      } else if (event.code === "KeyD") {
        event.preventDefault();
        handleDownload();
      } else if (event.code === "KeyC") {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/40 p-4">
      {messageDialog}
      <div className={`flex h-[90vh] ${width ? "w-320" :"w-full max-w-250"}   flex-col overflow-hidden border border-gray-400 bg-white shadow-xl `}>
        <Header Name="Print Preview" onClose={onClose} />

        <iframe
          id="frmPrintPreview"
          ref={frameRef}
          title="Print Preview"
          srcDoc={previewHtml}
          onLoad={onPreviewLoad}
          className="min-h-0 flex-1 border-0 bg-white"
        />

        {/* Print / Download in the middle, the File Format box under the end of the last column (on a narrow screen it stays beside the buttons) */}
        <footer className="relative flex shrink-0 flex-wrap items-center justify-center gap-4 border-t border-[#e0e5ea] px-3 py-4">
         
          <div className="flex gap-3">
            {showPrint && (
              <button
                id="btnPreviewPrint"
                type="button"
                onClick={handlePrint}
                disabled={busy}
                className="btn-style focus-visible:ring-2 focus-visible:ring-[#64d96e] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <u>P</u>rint
              </button>
            )}
            <button
              id="btnPreviewDownload"
              type="button"
              autoFocus
              onClick={handleDownload}
              disabled={busy}
              className="btn-style focus-visible:ring-2 focus-visible:ring-[#64d96e] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Download
            </button>
            {showClose && (
              <button
                id="btnPreviewClose"
                type="button"
                onClick={onClose}
                disabled={busy}
                className="btn-style focus-visible:ring-2 focus-visible:ring-[#64d96e] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <u>C</u>lose
              </button>
            )}
          </div>

          {/* File Format: what Download saves (a report with no Excel file has only the PDF: no box, Download saves the PDF) */}
          {showExcel && (
            <div
              id="rdgReportFile"
              className="relative flex items-center gap-3 border border-[#e0e5ea] bg-white px-3 py-2.5 md:absolute md:right-(--file-box-right) md:top-1/2 md:-translate-y-1/2"
              style={{ "--file-box-right": `${fileBoxRight}px` } as React.CSSProperties}
            >
              <span className="absolute -top-2.5 left-2.5 bg-white px-1 text-[13px] text-[#405066]">
                File Format
              </span>
              <CustomRadio
                name="rdgReportFile"
                value="Excel"
                label="Excel"
                checked={rdgReportFile === "Excel"}
                onChange={() => setRdgReportFile("Excel")}
              />
              <CustomRadio
                name="rdgReportFile"
                value="PDF"
                label="PDF"
                checked={rdgReportFile === "PDF"}
                onChange={() => setRdgReportFile("PDF")}
              />
            </div>
          )}
        </footer>
      </div>
    </div>
  );
};

export default ReportPreview;
