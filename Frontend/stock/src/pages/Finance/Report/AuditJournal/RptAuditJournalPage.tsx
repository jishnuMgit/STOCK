import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import React, { useEffect, useMemo, useState } from "react";
import CustomLinkedPairSelect, { type PairSelectOption } from "../../../../components/common/CustomLinkedPairSelect";
import { CustomRadio, RadioPanel, useReportCellFocus } from "../../../../components/common/ReportFormParts";
import {
  BranchFilter,
  FILTER_GAP,
  FilterRow,
  ReportDatePicker,
  ReportForm,
  ReportPrintRow,
} from "../../../../components/common/ReportFilters";
import { useAdvanceAfterSelect } from "../../../../hooks/useAdvanceAfterSelect";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";

// Audit Journal - UI only for now (no API). Laid out with the common report form template, like Statement Of Account.
// The Document ID / Name boxes are one CustomLinkedPairSelect. The lookups are empty / static for the moment; load them
// from the API later.

dayjs.extend(customParseFormat);

type Option = {
  value: string;
  label: string;
};

type BranchMode = "One Branch" | "All Branches";
type DocumentMode = "One Document" | "All Document";
type ByMode = "By Document No." | "By Document Date";

const DATE_FORMAT = "DD-MM-YYYY";

// the look of the From / To document number boxes (green outline on focus, like the other report forms)
const boxClass =
  "h-7 border border-[#B7C7D7] rounded-[4px] bg-white px-2 text-[14px] text-[#344054] outline-none " +
  "focus:outline-2 focus:-outline-offset-1 focus:outline-[#9fdfbc]";

// the Document ID / Name boxes: a small component of its own, because the green outline (useReportCellFocus) only works
// inside ReportForm
const DocumentPair: React.FC<{
  options: PairSelectOption[]; // { value: id, firstLabel: id, secondLabel: name }
  nameOptions: PairSelectOption[]; // the same records in the order of the Name box
  value: string;
  onChange: (id: string) => void;
}> = ({ options, nameOptions, value, onChange }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  const firstId = "lkpDocumentID";
  const secondId = "lkpDocumentName";

  return (
    <div
      className="mt-1.5 w-fit max-w-full"
      // Enter on a closed box moves on; from the ID box it skips the Name box
      onKeyDown={(event) =>
        advanceOnEnter(event, (event.target as HTMLElement).id === firstId ? [secondId] : undefined)
      }
    >
      <CustomLinkedPairSelect
        firstInputId={firstId}
        secondInputId={secondId}
        options={options}
        secondOptions={nameOptions}
        firstValue={value || null}
        secondValue={value || null}
        firstHeader="Document ID"
        secondHeader="Document Name"
        firstWidth={142}
        secondWidth={498}
        gap={FILTER_GAP}
        boxClassName={cellFocus}
        optionRowHeight={28}
        maxVisibleRows={15}
        nameDividerAtBoxEnd
        menuZIndex={999999}
        menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
        headerFontSize="12px"
        onChange={(option) => {
          onChange(option?.value ?? "");
          if (option) advanceAfterPick(secondId);
        }}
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
  const [documentMode, setDocumentMode] = useState<DocumentMode>("One Document");
  const [byMode, setByMode] = useState<ByMode>("By Document Date");

  // lookups (to be loaded from the API later)
  const [branchOptions] = useState<Option[]>([{ value: "JED", label: "JEDDAH" }]);
  const [documentOptions] = useState<PairSelectOption[]>([]);

  const documentNameOptions = useMemo(
    () =>
      [...documentOptions].sort((a, b) =>
        a.secondLabel.localeCompare(b.secondLabel, undefined, { sensitivity: "base" }),
      ),
    [documentOptions],
  );

  // selections
  const [branch, setBranch] = useState<Option | null>(branchOptions[0] ?? null);
  const [documentId, setDocumentId] = useState("");
  const [fromNo, setFromNo] = useState("");
  const [toNo, setToNo] = useState("");
  const [fromDate, setFromDate] = useState(""); // DD-MM-YYYY
  const [toDate, setToDate] = useState("");

  // the cursor starts in the Branch box on loading
  useEffect(() => {
    document.getElementById("lkpBranch")?.focus();
  }, []);

  const handleClose = () => onClose?.();

  const validate = (): string | null => {
    if (branchMode === "One Branch" && !branch) return "Please select a 'Branch'";
    if (documentMode === "One Document" && !documentId) return "Please select a 'Document'";

    if (byMode === "By Document No.") {
      if (!fromNo.trim()) return "Please enter 'From Document No.'";
      if (!toNo.trim()) return "Please enter 'To Document No.'";
    } else {
      if (!fromDate) return "Please select 'From Date'";
      if (!toDate) return "Please select 'To Date'";
      if (dayjs(fromDate, DATE_FORMAT).isAfter(dayjs(toDate, DATE_FORMAT)))
        return "'To Date' should be greater than 'From Date'";
    }
    return null;
  };

  const handlePrint = () => {
    const problem = validate();
    if (problem) {
      notify.warning(problem);
      return;
    }
    // TODO: send { branchMode, branch, documentMode, documentId, byMode, fromNo, toNo, fromDate, toDate } to the API
    // and show the Print Preview
    notify.info("Audit Journal is not connected to the server yet");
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
        handlePrint();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const changeByMode = (m: ByMode) => {
    setByMode(m);
    setFromNo("");
    setToNo("");
    setFromDate("");
    setToDate("");
    window.setTimeout(() => {
      const from = document.getElementById(m === "By Document No." ? "txtFromNo" : "dtpFromDate");
      (from?.parentElement?.querySelector<HTMLElement>('[role="spinbutton"]') ?? from)?.focus();
    }, 0);
  };

  const oneDocument = documentMode === "One Document";

  return (
    <div className="w-full min-h-full bg-white flex justify-center items-start">
      <div className="w-217">
        <ReportForm title="Audit Journal" onKeyDown={handleEnterAsTab} cellFocus>
          {messageDialog}

          {/* Branch */}
          <BranchFilter
            mode={branchMode}
            onModeChange={(mode) => setBranchMode(mode === "One Branch" ? "One Branch" : "All Branches")}
            options={branchOptions}
            width="w-[var(--filter-panel,10rem)]`}"
            value={branch}
            onChange={setBranch}
          />

          {/* Document: One / All, with the Document ID and Name boxes beside the panel */}
          <FilterRow
            panel={
              <RadioPanel id="rdgDocument" className="h-18.5 gap-1 w-[var(--filter-panel,10rem)]">
                <CustomRadio
                  name="rdgDocument"
                  value="One Document"
                  label="One Document"
                  checked={oneDocument}
                  onChange={() => {
                    setDocumentMode("One Document");
                    window.setTimeout(() => document.getElementById("lkpDocumentID")?.focus(), 0);
                  }}
                />
                <CustomRadio
                  name="rdgDocument"
                  value="All Document"
                  label="All Document"
                  checked={!oneDocument}
                  onChange={() => {
                    setDocumentMode("All Document");
                    setDocumentId("");
                  }}
                />
              </RadioPanel>
            }
          >
            {oneDocument && (
              <div className="ml-3">
                <DocumentPair
                options={documentOptions}
                nameOptions={documentNameOptions}
                value={documentId}
                onChange={setDocumentId}
              />
              </div>
            )}
          </FilterRow>

          {/* By Document No. / By Document Date, with the From / To boxes beside the panel */}
          <FilterRow
            panel={
              <RadioPanel id="rdgBy" className="h-18.5 gap-1 w-[var(--filter-panel,10rem)]">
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
                    className={`${boxClass} w-38.5`}
                    value={fromNo}
                    onChange={(e) => setFromNo(e.target.value)}
                  />
                  <input
                    id="txtToNo"
                    type="text"
                    aria-label="To Document No."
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

          <ReportPrintRow onPrint={handlePrint}>
            <button type="button" onClick={handleClose} className="btn-style">
              Close
            </button>
          </ReportPrintRow>
        </ReportForm>
      </div>
    </div>
  );
};

export default RptAuditJournalPage;