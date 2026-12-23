import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import { useAltShortcuts } from "../../../../hooks/useAltShortcuts";
import { useCtrlShortcuts } from "../../../../hooks/useCtrlShortcuts";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import React, { useRef, useEffect, useState } from "react";
import { getLoginYearDate } from "../../../../utils/loginYearDate";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { CustomRadio, RadioPanel, useReportCellFocus } from "../../../../components/common/ReportFormParts";
import {
  BranchOnlyFilter,
  FILTER_GAP,
  FilterLabel,
  FilterRow,
  PostStatusFilter,
  ReportDatePicker,
  ReportForm,
  ReportPrintRow,
} from "../../../../components/common/ReportFilters";
import CommonTableSelect from "../../../../components/common/CommonTableSelect";
import { useAdvanceAfterSelect } from "../../../../hooks/useAdvanceAfterSelect";
import ReceiptPrint from "../../../../components/Transaction/Receipt/save/Receipt.print";
import PaymentPrint from "../../../../components/Transaction/Receipt/save/Payment.print";
import JournalPrint, { type JournalPrintData } from "../../../../components/Transaction/Journal/JournalPrint";
import InvoicePrint from "../../../../components/Transaction/Invoice/InvoicePrint";
import { buildReceiptPdf } from "../../../../components/Transaction/Receipt/save/ReceiptPdf";
import { buildInvoicePdf } from "../../../../components/Transaction/Invoice/InvoicePdf";
import type { ReceiptPrintData } from "../../../../types/receiptypes";
import type { InvoicePrintData } from "../../../../types/invoicetypes";

dayjs.extend(customParseFormat);

// Document Print (Finance, the old frmFinDocPrint) - every document of the chosen kind, by Document No. or by Document
// Date, in one Print Preview. Each page is the one that Receipt, Payment, Journal and Invoice print themselves.
// More than 20 documents are printed in batches: the preview shows one batch, its bottom bar goes to the others.

type Option = { value: string; label: string };

type Preview =
  | { kind: "receipt"; data: ReceiptPrintData[] }
  | { kind: "payment"; data: ReceiptPrintData[] }
  | { kind: "journal"; data: JournalPrintData[] }
  | { kind: "invoice"; data: InvoicePrintData[] };

const PREVIEW_KINDS: Record<string, Preview["kind"]> = {
  BR: "receipt",
  CR: "receipt",
  BP: "payment",
  CP: "payment",
  JV: "journal",
  INV: "invoice",
};

// what was printed with: the next batches are of the same search
type PrintFilter = Record<string, string> & { lkpDocument: string };

// the batch on screen: the place of its documents in the list (1 = the first)
type Batch = { filter: PrintFilter; txtBatchFrom: number; txtBatchTo: number; txtBatchTotal: number };

// the same as the server's first batch
const BATCH_SIZE = 20;

const batchInputClass =
  "h-7.5 w-16 rounded-sm border border-gray-300 bg-white px-2 text-center text-[14px] text-[#172b43] outline-none focus:outline-2 focus:outline-[#9fdfbc]";

const api = import.meta.env.VITE_API_URL;

// the most a Document No. can hold: the database column (tblfintrans.fdocno) is 14 characters, e.g. JD-26000001
const DOC_NO_MAX_LENGTH = 14;
const DATE_FORMAT = "DD-MM-YYYY";

const toIsoDate = (value: string): string => {
  const date = dayjs(value, DATE_FORMAT, true);
  return date.isValid() ? date.format("YYYY-MM-DD") : value;
};

const postStatusOptions: Option[] = [
  { value: "ALL", label: "All" },
  { value: "POSTED", label: "Posted" },
  { value: "UNPOSTED", label: "Not Posted" },
];

// the Previous / Next arrows: a square button (btn-style alone is at least 80 px wide)
const arrowButtonStyle: React.CSSProperties = { minWidth: 35, width: 35, padding: 0, fontSize: 18, lineHeight: 1 };

// the Document list: the same two columns as the Branch list. 320 px = the 250 px box + the 70 px ID column, so the ID
// column starts where the box ends; 360 px high shows all the Finance documents without a scrollbar
const documentColumns = [
  { key: "label", label: "Document", width: "1fr" },
  { key: "value", label: "ID", width: "70px", align: "right" as const },
];

// the Document No. boxes: the same size as the date boxes beside them (154 px, 30 px high)
const docNoInputClass =
  "h-7.5 w-38.5 rounded-sm border border-gray-300 bg-white px-2 text-[14px] text-[#172b43] outline-none";

// the box the cursor is in gets the green outline of the grid cells, as the common boxes do (<ReportForm cellFocus>): for the
// boxes made on this page (Document, From / To Document No.)
const CellFocusBox: React.FC<{
  className: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
  children: React.ReactNode;
}> = ({ className, onKeyDown, children }) => {
  const cellFocus = useReportCellFocus();

  return (
    <div className={`${className} ${cellFocus}`} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
};

// shown while the PDF of the pages on screen is made (Download): above the Print Preview, so nothing under it can be clicked
type PdfProgress = { done: number; total: number };

const PdfLoader: React.FC<PdfProgress> = ({ done, total }) => (
  <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/40 p-3">
    <div role="status" className="w-full max-w-80 overflow-hidden rounded-[3px] border border-[#91a7bb] bg-white shadow-lg">
      <div className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] px-2.5">
        <h2 className="text-[17px] font-semibold text-slate-800">Download</h2>
      </div>
      <div className="flex flex-col items-center gap-3 px-5 py-5">
        <span aria-hidden="true" className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#00a83b]" />
        <p className="text-center text-[14px] font-semibold text-[#172b43]">Downloading in progress, please wait</p>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-[#00a83b]"
            style={{ width: `${total ? (done / total) * 100 : 0}%` }}
          />
        </div>
        {/* the page being made now */}
        <p className="text-[13px] text-slate-600">{total ? `${Math.min(done + 1, total)} of ${total}` : "Starting..."}</p>
      </div>
    </div>
  </div>
);

const RptDocumentPrintPage: React.FC = () => {
  // the cursor starts here when the page opens
  useInitialFocus(true, "lkpBranch");

  const { notify, dialog: messageDialog } = useMessageModal("Document Print");
  const handleEnterAsTab = useEnterAsTab();
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();

  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [documentOptions, setDocumentOptions] = useState<Option[]>([]);

  const [lkpBranch, setLkpBranch] = useState<Option | null>(null);
  const [lkpDocument, setLkpDocument] = useState<Option | null>(null);

  const [rdgFilter, setRdgFilter] = useState<"ID" | "Date">("ID");
  const [txtPrefix, setTxtPrefix] = useState("");
  const [txtFromDocNo, setTxtFromDocNo] = useState("");
  const [txtToDocNo, setTxtToDocNo] = useState("");
  const [dtpFromDate, setDtpFromDate] = useState("");
  const [dtpToDate, setDtpToDate] = useState("");

  // "Posted" to begin with, as the old form
  const [lkpPostStatus, setLkpPostStatus] = useState<Option | null>(postStatusOptions[0]);

  const [preview, setPreview] = useState<(Preview & Batch) | null>(null);
  const [busy, setBusy] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<PdfProgress | null>(null);

  // the batch bar of the preview; batchSize: how many Previous / Next go on
  const [txtBatchFrom, setTxtBatchFrom] = useState("");
  const [txtBatchTo, setTxtBatchTo] = useState("");
  const [batchSize, setBatchSize] = useState(BATCH_SIZE);
  // why a range was refused, shown in the bar: the message boxes are behind the Print Preview
  const [batchError, setBatchError] = useState("");

  const byDocNo = rdgFilter === "ID";
  const fromDateRef = useRef<HTMLDivElement>(null);

  // the Branch list (the branches the user has a right to) and the Finance documents
  useEffect(() => {
    const loadLookups = async () => {
      try {
        const response = await fetch(`${api}/DocumentPrint/lookups`, { credentials: "include" });
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load the lookups");
          return;
        }

        const branches: Option[] = result.branches.map(
          (b: { lkpBranch: string; txtBranchName: string }) => ({ value: b.lkpBranch, label: b.txtBranchName }),
        );
        const documents: Option[] = result.documents.map(
          (d: { lkpDocument: string; txtDocumentName: string }) => ({ value: d.lkpDocument, label: d.txtDocumentName }),
        );

        setBranchOptions(branches);
        setDocumentOptions(documents);
        // the user's default branch (when one is set)
        setLkpBranch(branches.find((b) => b.value === result.lkpDefaultBranch) ?? null);
      } catch {
        notify.error("Cannot connect to Document Print API.");
      }
    };

    void loadLookups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the old SetPrefix: once the Branch and the Document are chosen, the From / To Document No. start with the prefix
  useEffect(() => {
    let cancelled = false;

    const loadPrefix = async () => {
      let prefix = "";

      if (lkpBranch && lkpDocument) {
        try {
          const query = new URLSearchParams({
            PstrYear: localStorage.getItem("PstrYear") ?? "",
            lkpBranch: lkpBranch.value,
            lkpDocument: lkpDocument.value,
          });
          const response = await fetch(`${api}/DocumentPrint/prefix?${query.toString()}`, { credentials: "include" });
          const result = await response.json();

          prefix = response.ok && result.success ? String(result.txtPrefix ?? "") : "";
        } catch {
          prefix = "";
        }
      }

      if (cancelled) return;

      setTxtPrefix(prefix);
      setTxtFromDocNo(prefix);
      setTxtToDocNo(prefix);
    };

    void loadPrefix();

    return () => {
      cancelled = true;
    };
  }, [lkpBranch, lkpDocument]);

  // the old rdgByIDOrDate change: the boxes are cleared (By Document No. starts again with the prefix)
  const changeFilter = (next: "ID" | "Date") => {
    setRdgFilter(next);
    setTxtFromDocNo(next === "ID" ? txtPrefix : "");
    setTxtToDocNo(next === "ID" ? txtPrefix : "");
    const date = next === "Date" ? getLoginYearDate("-") : "";
    setDtpFromDate(date);
    setDtpToDate(date);
  };

  // picking "By Document No." or "By Document Date" puts the cursor in its From box (after the prefix / on the day)
  const focusFrom = (filter: string) => {
    setTimeout(() => {
      if (filter === "ID") {
        const input = document.getElementById("txtFromDocNo") as HTMLInputElement | null;
        input?.focus();
        input?.setSelectionRange(input.value.length, input.value.length);
      } else {
        fromDateRef.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
      }
    }, 0);
  };

  // what is typed after the prefix
  const typedNo = (value: string): string => {
    const text = value.trim();
    return txtPrefix && text.startsWith(txtPrefix) ? text.slice(txtPrefix.length) : text;
  };

  // the old txtFromDocNo_Leave: To starts with From
  const copyFromToTo = () => {
    if (typedNo(txtFromDocNo)) setTxtToDocNo(txtFromDocNo);
  };

  const validate = (): boolean => {
    const fail = (message: string, field: string) => {
      notify.error(message);
      setTimeout(() => document.getElementById(field)?.focus(), 0);
      return false;
    };

    if (!lkpBranch) return fail("Please select a 'Branch'", "lkpBranch");
    if (!lkpDocument) return fail("Please select a 'Document'", "lkpDocument");

    if (byDocNo) {
      if (!typedNo(txtFromDocNo)) return fail("Please input 'From Document No.'", "txtFromDocNo");
    } else {
      if (!dtpFromDate) return fail("Please select 'From Document Date'", "dtpFromDate");
      if (!dtpToDate) return fail("Please select 'To Document Date'", "dtpToDate");
      if (dayjs(dtpFromDate, DATE_FORMAT).isAfter(dayjs(dtpToDate, DATE_FORMAT))) {
        return fail("'To Document date' should be greater than 'From Document Date'", "dtpToDate");
      }
    }

    if (!lkpPostStatus) return fail("Please select the 'Post Status'", "lkpPostStatus");

    return true;
  };

  // one batch of the documents, with its print data (POST /DocumentPrint/print); "" = shown, else the message
  const loadBatch = async (filter: PrintFilter, from: string, to: string): Promise<string> => {
    setBusy(true);

    try {
      const response = await fetch(`${api}/DocumentPrint/print`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...filter, txtBatchFrom: from, txtBatchTo: to }),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        return result.message || "Failed to print the documents";
      }

      // the server gives a print only for the documents in PREVIEW_KINDS
      setPreview({
        kind: PREVIEW_KINDS[filter.lkpDocument],
        data: result.data,
        filter,
        txtBatchFrom: result.txtBatchFrom,
        txtBatchTo: result.txtBatchTo,
        txtBatchTotal: result.txtBatchTotal,
      } as Preview & Batch);
      setTxtBatchFrom(String(result.txtBatchFrom));
      setTxtBatchTo(String(result.txtBatchTo));
      return "";
    } catch {
      return "Cannot connect to Document Print API.";
    } finally {
      setBusy(false);
    }
  };

  // the Print button: the first batch of the documents found
  const handlePrint = async () => {
    if (busy || preview || !validate() || !lkpBranch || !lkpDocument || !lkpPostStatus) return;

    setBatchSize(BATCH_SIZE);
    setBatchError("");

    const error = await loadBatch(
      {
        PstrYear: localStorage.getItem("PstrYear") ?? "",
        lkpBranch: lkpBranch.value,
        lkpDocument: lkpDocument.value,
        rdgFilter,
        txtFromDocNo: byDocNo ? txtFromDocNo.trim() : "",
        txtToDocNo: byDocNo ? (typedNo(txtToDocNo) ? txtToDocNo.trim() : txtFromDocNo.trim()) : "",
        dtpFromDate: byDocNo ? "" : toIsoDate(dtpFromDate),
        dtpToDate: byDocNo ? "" : toIsoDate(dtpToDate),
        lkpPostStatus: lkpPostStatus.value,
      },
      "",
      "",
    );

    if (error) notify.error(error);
  };

  // Show, Previous and Next of the batch bar
  const showBatch = async (from: string, to: string): Promise<boolean> => {
    if (busy || !preview) return false;

    setBatchError("");
    const error = await loadBatch(preview.filter, from, to);
    setBatchError(error);
    return !error;
  };

  // the typed range; Previous / Next then go on in steps of the same size
  const showTypedBatch = async () => {
    const size = Number(txtBatchTo) - Number(txtBatchFrom) + 1;
    // the new step only when the range was shown (a refused one changes nothing)
    if (await showBatch(txtBatchFrom || "0", txtBatchTo || "0")) setBatchSize(size);
  };

  const showPreviousBatch = () => {
    if (!preview) return;
    void showBatch(String(Math.max(1, preview.txtBatchFrom - batchSize)), String(preview.txtBatchFrom - 1));
  };

  const showNextBatch = () => {
    if (!preview) return;
    void showBatch(String(preview.txtBatchTo + 1), String(preview.txtBatchTo + batchSize));
  };

  // Alt+P and Ctrl+P -> Print (the underlined letter on the button; the old form's Ctrl+P)
  useAltShortcuts({ p: () => void handlePrint() });
  useCtrlShortcuts({ p: () => void handlePrint() });

  const closePreview = () => setPreview(null);

  // the batch bar is there only when the documents do not fit one batch
  const inBatches = !!preview && preview.txtBatchTotal > BATCH_SIZE;

  const fileName = [lkpDocument?.label ?? "Document", lkpBranch?.value ?? ""];
  if (preview && inBatches) fileName.push(String(preview.txtBatchFrom), String(preview.txtBatchTo));
  const fileBase = fileName.join("-").replace(/[^\w.-]+/g, "_");

  // Download: the loader stays up while the pages are turned into the PDF, and counts them
  const withLoader =
    (build: (root: HTMLElement, onProgress: (done: number, total: number) => void) => Promise<Blob>) =>
    async (root: HTMLElement) => {
      setPdfProgress({ done: 0, total: 0 });
      try {
        return await build(root, (done, total) => setPdfProgress({ done, total }));
      } finally {
        setPdfProgress(null);
      }
    };

  const batchInput = (id: string, label: string, value: string, onChange: (value: string) => void) => (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      aria-label={label}
      autoComplete="off"
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        void showTypedBatch();
      }}
      className={batchInputClass}
    />
  );

  // for the bottom bar of the preview: Documents [From] to [To] of N, Previous, Show, Next
  const batchProps =
    preview && inBatches
      ? {
          toolbarExtra: (
            // Previous and Next (arrows) on the two sides of the range: Documents « [From] to [To] » of N
            <div className="flex flex-wrap items-center gap-2 text-[14px] text-[#172b43]">
              <span>Documents</span>
              <button
                id="btnPrevious"
                type="button"
                title="Previous"
                aria-label="Previous"
                style={arrowButtonStyle}
                className="btn-style disabled:cursor-not-allowed disabled:opacity-40"
                onClick={showPreviousBatch}
                disabled={busy || preview.txtBatchFrom <= 1}
              >
                &laquo;
              </button>
              {batchInput("txtBatchFrom", "Documents From", txtBatchFrom, setTxtBatchFrom)}
              <span>to</span>
              {batchInput("txtBatchTo", "Documents To", txtBatchTo, setTxtBatchTo)}
              <button
                id="btnNext"
                type="button"
                title="Next"
                aria-label="Next"
                style={arrowButtonStyle}
                className="btn-style disabled:cursor-not-allowed disabled:opacity-40"
                onClick={showNextBatch}
                disabled={busy || preview.txtBatchTo >= preview.txtBatchTotal}
              >
                &raquo;
              </button>
              <span>of {preview.txtBatchTotal}</span>
              {/* the loader of the next batch; its place is kept, so nothing moves */}
              <span
                role="status"
                aria-label={busy ? "Loading" : undefined}
                className={`h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-300 border-t-[#00a83b] ${busy ? "" : "invisible"}`}
              />
              <button
                id="btnShow"
                type="button"
                className="btn-style disabled:cursor-not-allowed disabled:opacity-40"
                onClick={() => void showTypedBatch()}
                disabled={busy}
              >
                Show
              </button>
              {batchError && <span className="text-red-600">{batchError}</span>}
            </div>
          ),
        }
      : {};

  // after Download, without a message: the preview stays open in batches (for the next one), else it closes
  const onDownloaded = inBatches ? () => setBatchError("") : closePreview;

  // a new preview for every batch, from its first page
  const previewKey = preview ? `${preview.txtBatchFrom}-${preview.txtBatchTo}` : "";

  return (
    <div className="w-full h-full bg-white flex justify-center items-start">
      <div className="w-146">
        <ReportForm
          title="Document Print"
          labelWidth={164}
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            // no underline on the D of the preview Download button (on this page only: the previews are shared)
            <div className="contents [&_.receipt-preview-overlay_button:last-of-type>u]:no-underline">
              {preview?.kind === "receipt" && (
                <ReceiptPrint
                  key={previewKey}
                  data={preview.data}
                  fileBase={fileBase}
                  buildPdf={withLoader(buildReceiptPdf)}
                  onClose={closePreview}
                  {...batchProps}
                  onDownloaded={onDownloaded}
                />
              )}
              {preview?.kind === "payment" && (
                <PaymentPrint
                  key={previewKey}
                  data={preview.data}
                  fileBase={fileBase}
                  buildPdf={withLoader(buildReceiptPdf)}
                  onClose={closePreview}
                  {...batchProps}
                  onDownloaded={onDownloaded}
                />
              )}
              {preview?.kind === "journal" && (
                <JournalPrint
                  key={previewKey}
                  data={preview.data}
                  fileBase={fileBase}
                  buildPdf={withLoader(buildReceiptPdf)}
                  onClose={closePreview}
                  {...batchProps}
                  onDownloaded={onDownloaded}
                />
              )}
              {preview?.kind === "invoice" && (
                <InvoicePrint
                  key={previewKey}
                  data={preview.data}
                  fileBase={fileBase}
                  buildPdf={withLoader(buildInvoicePdf)}
                  onClose={closePreview}
                  {...batchProps}
                  onDownloaded={onDownloaded}
                />
              )}
              {pdfProgress && <PdfLoader {...pdfProgress} />}
              {messageDialog}
            </div>
          }
        >
          <BranchOnlyFilter options={branchOptions} value={lkpBranch} onChange={setLkpBranch} />

          {/* the Document box: "Document | ID" (its own box here: the common SingleFilter shows names only) */}
          <FilterRow panel={<FilterLabel>Document :</FilterLabel>}>
            <CellFocusBox className="w-62.5 max-w-full" onKeyDown={(event) => advanceOnEnter(event)}>
              <CommonTableSelect
                inputId="lkpDocument"
                options={documentOptions}
                value={lkpDocument}
                onChange={(option) => {
                  setLkpDocument(option);
                  if (option) advanceAfterPick("lkpDocument");
                }}
                columns={documentColumns}
                width="250px"
                menuWidth="320px"
                menuMaxHeight="360px"
                placeholder=""
                filterOption={(option, input) =>
                  `${option.label} ${option.value}`.toLowerCase().includes(input.trim().toLowerCase())
                }
                menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
                noOptionsMessage={() => "No Document Found"}
              />
            </CellFocusBox>
          </FilterRow>

          {/* Filter mode: by document number or by document date */}
          <FilterRow
            panel={
              <RadioPanel id="rdgFilter" className="h-17.5 w-41">
                {/* a click or an arrow key (also on the choice already picked) */}
                <div
                  className="contents"
                  onClick={(event) => {
                    const radio = event.target as HTMLInputElement;
                    if (radio.type === "radio") focusFrom(radio.value);
                  }}
                >
                  <CustomRadio
                    name="rdgFilter"
                    value="ID"
                    label="By Document No."
                    checked={byDocNo}
                    onChange={() => changeFilter("ID")}
                  />
                  <CustomRadio
                    name="rdgFilter"
                    value="Date"
                    label="By Document Date"
                    checked={!byDocNo}
                    onChange={() => changeFilter("Date")}
                  />
                </div>
              </RadioPanel>
            }
          >
            <div className="flex min-w-0 flex-wrap items-center" style={{ gap: FILTER_GAP }}>
              {byDocNo ? (
                <>
                  <CellFocusBox className="flex rounded-sm">
                    <input
                      id="txtFromDocNo"
                      type="text"
                      aria-label="From Document No."
                      maxLength={DOC_NO_MAX_LENGTH}
                      autoComplete="off"
                      value={txtFromDocNo}
                      onChange={(event) => setTxtFromDocNo(event.target.value.toUpperCase())}
                      onBlur={copyFromToTo}
                      className={docNoInputClass}
                    />
                  </CellFocusBox>
                  <CellFocusBox className="flex rounded-sm">
                    <input
                      id="txtToDocNo"
                      type="text"
                      aria-label="To Document No."
                      maxLength={DOC_NO_MAX_LENGTH}
                      autoComplete="off"
                      value={txtToDocNo}
                      onChange={(event) => setTxtToDocNo(event.target.value.toUpperCase())}
                      className={docNoInputClass}
                    />
                  </CellFocusBox>
                </>
              ) : (
                <div className="mt-9 flex gap-[5px]">
                  <div ref={fromDateRef} className="w-38.5 ">
                    <ReportDatePicker id="dtpFromDate" label="From Date" value={dtpFromDate} onChange={setDtpFromDate} />
                  </div>
                  <div className="w-38.5">
                    <ReportDatePicker id="dtpToDate" label="To Date" value={dtpToDate} onChange={setDtpToDate} />
                  </div>
                </div>
              )}
            </div>
          </FilterRow>

          <PostStatusFilter options={postStatusOptions} value={lkpPostStatus} onChange={setLkpPostStatus} />

          <ReportPrintRow onPrint={() => void handlePrint()} disabled={busy} />
        </ReportForm>
      </div>
    </div>
  );
};

export default RptDocumentPrintPage;
