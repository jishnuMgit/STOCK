import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import React, { useEffect, useState } from "react";
import { getLoginYearDate } from "../../../../../utils/loginYearDate";
import CommonTableSelect, { type TableSelectOption } from "../../../../../components/common/CommonTableSelect";
import { CustomRadio, RadioPanel, useReportCellFocus } from "../../../../../components/common/ReportFormParts";
import {
  BranchFilter,
  FILTER_GAP,
  FilterRow,
  ReportDatePicker,
  ReportForm,
  ReportPrintRow,
} from "../../../../../components/common/ReportFilters";
import ReportPreview from "../../../../../components/common/ReportPreview";
import {
  buildHtml,
  printAuditJournalReport,
  type PrintReport,
} from "../../../../../components/Finance/Report/RptAuditJournal/RptAuditJournalRpt";
import { buildAuditJournalPdf } from "../../../../../components/Finance/Report/RptAuditJournal/RptAuditJournalPdf";
import { useAdvanceAfterSelect } from "../../../../../hooks/useAdvanceAfterSelect";
import { useMessageModal } from "../../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../../hooks/useEnterAsTab";

// Audit Journal (Finance, the old rptAuditJournal) - the posted lines of a branch / all branches and a document / all documents,
// by Document No. or by Document Date, in one Print Preview. Laid out with the common report form template, like Statement Of Account.
// One Document uses a single react-select with Document Name and Document ID columns; the Document list is the Stock and Finance
// documents with To Be Post ticked (the server sends it).

dayjs.extend(customParseFormat);

type Option = {
  value: string;
  label: string;
};

type BranchMode = "One Branch" | "All Branches";
type DocumentMode = "One Document" | "All Documents";
type ByMode = "By Document No." | "By Document Date";

const DATE_FORMAT = "DD-MM-YYYY";

const api = import.meta.env.VITE_API_URL;

// dd-mm-yyyy of the box -> yyyy-mm-dd ("" when it is not a date)
const toIsoDate = (value: string): string =>
  dayjs(value, DATE_FORMAT, true).isValid() ? dayjs(value, DATE_FORMAT).format("YYYY-MM-DD") : "";

// the look of the From / To document number boxes (green outline on focus, like the other report forms)
// the most a Document No. can hold: the database column (tblfintrans.fdocno) is 14 characters, e.g. JD-26000001
const DOC_NO_MAX_LENGTH = 14;

const boxClass =
  "h-7 border border-[#B7C7D7] rounded-[4px] bg-white px-2 text-[14px] text-[#344054] outline-none " +
  "focus:outline-2 focus:-outline-offset-1 focus:outline-[#9fdfbc]";

// the Document column is as wide as the box above it (250 px): the divider stays under the right edge of the box on every
// screen (a width taken from the scrollbar moved it, the scrollbar is the browser's and differs from screen to screen)
const DOCUMENT_COLUMNS = [
  { key: "label", label: "Document ", width: "249px" },
  { key: "value", label: " ID", width: "1fr", align: "right" as const },
];

const filterDocument = (
  option: { label: string; value: string },
  input: string,
) => {
  const text = input.trim().toLowerCase();
  return !text || option.label.toLowerCase().includes(text) || option.value.toLowerCase().includes(text);
};

// One Document uses one react-select dropdown with Document Name and Document ID columns.
const DocumentSelect: React.FC<{
  options: TableSelectOption[];
  value: TableSelectOption | null;
  onChange: (option: TableSelectOption | null) => void;
}> = ({ options, value, onChange }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  return (
    <div className={`mt-1.5 w-62.5 max-w-full ${cellFocus}`} onKeyDown={(event) => advanceOnEnter(event)}>
      <CommonTableSelect
        inputId="lkpDocumentID"
        options={options}
        value={value}
        onChange={(option) => {
          onChange(option);
          if (option) advanceAfterPick("lkpDocumentID");
        }}
        columns={DOCUMENT_COLUMNS}
        width="250px"
        menuWidth="336px"
        menuMaxHeight="451px"
        placeholder="Select Document"
        filterOption={filterDocument}
        menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
        noOptionsMessage={() => "No Document Found"}
      />
    </div>
  );
};

type RptAuditJournalPageProps = {
  onClose?: () => void;
};

const RptAuditJournalPage: React.FC<RptAuditJournalPageProps> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const handleEnterAsTab = useEnterAsTab();

  // radios
  const [branchMode, setBranchMode] = useState<BranchMode>("One Branch");
  const [documentMode, setDocumentMode] = useState<DocumentMode>("All Documents");
  const [byMode, setByMode] = useState<ByMode>("By Document Date");

  // lookups (the user's branches and the documents, from the server)
  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [documentOptions, setDocumentOptions] = useState<TableSelectOption[]>([]);

  // selections
  const [branch, setBranch] = useState<Option | null>(null);
  const [documentId, setDocumentId] = useState("");
  const [document, setDocument] = useState<TableSelectOption | null>(null);
  const [fromNo, setFromNo] = useState("");
  const [toNo, setToNo] = useState("");
  const [fromDate, setFromDate] = useState(getLoginYearDate("-")); // DD-MM-YYYY
  const [toDate, setToDate] = useState(getLoginYearDate("-"));
  // the prefix of the Document Nos. of the branch and document chosen (the From / To Document No. boxes start with it)
  const [txtPrefix, setTxtPrefix] = useState("");

  // the Print Preview (after Print) and the Print button while the server makes the report
  const [printing, setPrinting] = useState(false);
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    params: Record<string, string>;
  } | null>(null);

  // the Branch list (the branches the user has a right to) and the documents
  useEffect(() => {
    const loadLookups = async () => {
      try {
        const response = await fetch(`${api}/RptAuditJournal/lookups`, { credentials: "include" });
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load the lookups");
          return;
        }

        const branches: Option[] = result.branches.map(
          (b: { lkpBranch: string; txtBranchName: string }) => ({ value: b.lkpBranch, label: b.txtBranchName }),
        );
        const documents: TableSelectOption[] = result.documents.map(
          (d: { lkpDocument: string; txtDocumentName: string }) => ({ value: d.lkpDocument, label: d.txtDocumentName }),
        );

        setBranchOptions(branches);
        setDocumentOptions(documents);
        // the user's default branch (when one is set)
        setBranch(branches.find((b) => b.value === result.lkpDefaultBranch) ?? null);
      } catch {
        notify.error("Cannot connect to the Audit Journal API.");
      }
    };

    void loadLookups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the old SetPrefix: once One Branch and One Document are chosen, the From / To Document No. start with the prefix
  useEffect(() => {
    let cancelled = false;

    const loadPrefix = async () => {
      let prefix = "";

      if (branchMode === "One Branch" && branch && documentMode === "One Document" && documentId) {
        try {
          const query = new URLSearchParams({
            PstrYear: localStorage.getItem("PstrYear") ?? "",
            lkpBranch: branch.value,
            lkpDocument: documentId,
          });
          const response = await fetch(`${api}/RptAuditJournal/prefix?${query.toString()}`, { credentials: "include" });
          const result = await response.json();

          prefix = response.ok && result.success ? String(result.txtPrefix ?? "") : "";
        } catch {
          prefix = "";
        }
      }

      if (cancelled) return;

      setTxtPrefix(prefix);
      setFromNo(prefix);
      setToNo(prefix);
    };

    void loadPrefix();

    return () => {
      cancelled = true;
    };
  }, [branchMode, branch, documentMode, documentId]);

  // what is typed after the prefix
  const typedNo = (value: string): string => {
    const text = value.trim();
    return txtPrefix && text.startsWith(txtPrefix) ? text.slice(txtPrefix.length) : text;
  };

  // the old txtFromDocNo_Leave: To starts with From
  const copyFromToTo = () => {
    if (typedNo(fromNo)) setToNo(fromNo);
  };

  // the cursor starts in the Branch box on loading
  useEffect(() => {
    window.document.getElementById("lkpBranch")?.focus();
  }, []);

  const handleClose = () => onClose?.();

  const validate = (): string | null => {
    if (branchMode === "One Branch" && !branch) return "Please select a 'Branch'";
    if (documentMode === "One Document" && !documentId) return "Please select a 'Document'";

    if (byMode === "By Document No.") {
      // the prefix of the Document Nos. is the one of a branch and a document
      if (branchMode !== "One Branch") return "Please select One Branch to print By Document No.";
      if (documentMode !== "One Document") return "Please select One Document to print By Document No.";
      if (!typedNo(fromNo)) return "Please enter 'From Document No.'";
    } else {
      if (!fromDate) return "Please select 'From Date'";
      if (!toDate) return "Please select 'To Date'";
      if (dayjs(fromDate, DATE_FORMAT).isAfter(dayjs(toDate, DATE_FORMAT)))
        return "'To Date' should be greater than 'From Date'";
    }
    return null;
  };

  // Print (the old cmdPrint): the checks, then the server sends the report and the Print Preview opens
  // (Print = the browser's print window, Download = Excel / PDF)
  const handlePrint = async () => {
    if (printing || preview) return;

    const problem = validate();
    if (problem) {
      notify.warning(problem);
      return;
    }

    const byNo = byMode === "By Document No.";
    const params: Record<string, string> = {
      PstrYear: localStorage.getItem("PstrYear") ?? "",
      rdgBranch: branchMode === "One Branch" ? "One" : "All",
      lkpBranch: branchMode === "One Branch" ? (branch?.value ?? "") : "",
      rdgDocument: documentMode === "One Document" ? "One" : "All",
      lkpDocument: documentMode === "One Document" ? documentId : "",
      rdgFilter: byNo ? "ID" : "Date",
      txtFromDocNo: byNo ? fromNo.trim() : "",
      txtToDocNo: byNo ? (typedNo(toNo) ? toNo.trim() : fromNo.trim()) : "",
      dtpFromDate: byNo ? "" : toIsoDate(fromDate),
      dtpToDate: byNo ? "" : toIsoDate(toDate),
    };

    setPrinting(true);

    try {
      const response = await fetch(`${api}/RptAuditJournal/print`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.warning(result.message || "The Audit Journal could not be printed.");
        if (result.field) window.setTimeout(() => window.document.getElementById(result.field)?.focus(), 0);
        return;
      }

      setPreview({ report: result.report, fileBase: result.fileBase, params });
    } catch (error: unknown) {
      console.error("rptAuditJournal print error:", error);
      notify.error("Cannot connect to the Audit Journal API.");
    } finally {
      setPrinting(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    const response = await fetch(`${api}/RptAuditJournal/excel`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preview.params),
    });

    // an error comes back as JSON, the file as a blob
    if (!response.ok) {
      let message = "Could not create the Excel file";

      try {
        const result = await response.json();
        message = result.message || message;
      } catch {
        message = `Could not create the Excel file (error ${response.status})`;
      }

      notify.error(message);
      return null;
    }

    return response.blob();
  };

  // Alt+P prints, Escape closes. Re-attached every render so it always sees the latest state.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleClose();
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyP") {
        event.preventDefault();
        void handlePrint();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const changeByMode = (m: ByMode) => {
    setByMode(m);
    setFromNo(m === "By Document No." ? txtPrefix : "");
    setToNo(m === "By Document No." ? txtPrefix : "");
    const date = m === "By Document Date" ? getLoginYearDate("-") : "";
    setFromDate(date);
    setToDate(date);
    window.setTimeout(() => {
      const from = window.document.getElementById(m === "By Document No." ? "txtFromNo" : "dtpFromDate");
      const spinbutton = from?.parentElement?.querySelector('[role="spinbutton"]') as HTMLElement | null;
      (spinbutton ?? from)?.focus();
      if (from instanceof HTMLInputElement) from.setSelectionRange(from.value.length, from.value.length);
    }, 0);
  };

  const oneDocument = documentMode === "One Document";

  return (
    <div className="w-full min-h-full bg-white flex justify-center items-start">
      <div className="w-134">
        <ReportForm
          title="Audit Journal"
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            // the Print Preview (after Print)
            preview && (
              <ReportPreview
                showClose={false}
                width="1280" // the wide preview window: the whole table shows without a scrollbar
                html={buildHtml(preview.report)}
                fileBase={preview.fileBase}
                onPrint={() => printAuditJournalReport(preview.report)}
                buildPdf={() => buildAuditJournalPdf(preview.report)}
                fetchExcel={fetchExcel}
                onClose={() => setPreview(null)}
              />
            )
          }
        >
          {messageDialog}

          {/* Branch */}
          <BranchFilter
            mode={branchMode}
            onModeChange={(mode) => setBranchMode(mode === "One Branch" ? "One Branch" : "All Branches")}
            options={branchOptions}
            width="w-30`}"
            value={branch}
            onChange={setBranch}
          />

          {/* Document: One / All, with the Document ID and Name boxes beside the panel */}
          <FilterRow
            panel={
              <RadioPanel id="rdgDocument" className="h-18.5 gap-1 w-[var(--filter-panel,10.5rem)]">
                <CustomRadio
                  name="rdgDocument"
                  value="One Document"
                  label="One Document"
                  checked={oneDocument}
                  onChange={() => {
                    setDocumentMode("One Document");
                    window.setTimeout(() => globalThis.document.getElementById("lkpDocumentID")?.focus(), 0);
                  }}
                />
                <CustomRadio
                  name="rdgDocument"
                  value="All Documents"
                  label="All Documents"
                  checked={!oneDocument}
                  onChange={() => {
                    setDocumentMode("All Documents");
                    setDocumentId("");
                    setDocument(null);
                  }}
                />
              </RadioPanel>
            }
          >
            {oneDocument && (
              <div className="ml-3">
                <DocumentSelect
                  options={documentOptions}
                  value={document}
                  onChange={(option) => {
                    setDocument(option);
                    setDocumentId(option?.value ?? "");
                  }}
                />
              </div>
            )}
          </FilterRow>

          {/* By Document No. / By Document Date, with the From / To boxes beside the panel */}
          <FilterRow
            panel={
              <RadioPanel id="rdgBy" className="h-18.5 gap-1 w-[var(--filter-panel,10.5rem)]">
                <CustomRadio
                  name="rdgBy"
                  value="By Document No."
                  label="By Document No."
                  checked={byMode === "By Document No."}
                  onChange={() => changeByMode("By Document No.")}
                />
                <CustomRadio
                  name="rdgBy"
                  value="By Document Date"
                  label="By Document Date"
                  checked={byMode === "By Document Date"}
                  onChange={() => changeByMode("By Document Date")}
                />
              </RadioPanel>
            }
          >
            <div className="mt-2 flex flex-nowrap items-center ml-3" style={{ gap: FILTER_GAP }}>
              {byMode === "By Document No." ? (
                <>
                  <input
                    id="txtFromNo"
                    type="text"
                    aria-label="From Document No."
                    maxLength={DOC_NO_MAX_LENGTH}
                    className={`${boxClass} w-38.5`}
                    value={fromNo}
                    onChange={(e) => setFromNo(e.target.value)}
                    onBlur={copyFromToTo}
                  />
                  <input
                    id="txtToNo"
                    type="text"
                    aria-label="To Document No."
                    maxLength={DOC_NO_MAX_LENGTH}
                    className={`${boxClass} w-38.5`}
                    value={toNo}
                    onChange={(e) => setToNo(e.target.value)}
                  />
                </>
              ) : (
                <div className="mt-8 flex gap-[5px]">
                  <div className="w-38.5">
                    <ReportDatePicker id="dtpFromDate" label="From Date" value={fromDate} onChange={setFromDate} />
                  </div>
                  <div className="w-38.5">
                    <ReportDatePicker id="dtpToDate" label="To Date" value={toDate} onChange={setToDate} />
                  </div>
                </div>
              )}
            </div>
          </FilterRow>

          <ReportPrintRow onPrint={() => void handlePrint()} />
        </ReportForm>
      </div>
    </div>
  );
};

export default RptAuditJournalPage;