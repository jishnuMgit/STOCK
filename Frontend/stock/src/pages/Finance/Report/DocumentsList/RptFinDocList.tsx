import React, { useEffect, useRef, useState } from "react";
import { getLoginYearDate } from "../../../../utils/loginYearDate";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { useAltShortcuts } from "../../../../hooks/useAltShortcuts";
import { useCtrlShortcuts } from "../../../../hooks/useCtrlShortcuts";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useAdvanceAfterSelect } from "../../../../hooks/useAdvanceAfterSelect";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import CommonTableSelect from "../../../../components/common/CommonTableSelect";
import ReportPreview from "../../../../components/common/ReportPreview";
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
import {
  buildHtml,
  printFinDocListReport,
  type PrintReport,
} from "../../../../components/Finance/Report/RptFinDocList/RptFinDocListRpt";
import { buildFinDocListPdf } from "../../../../components/Finance/Report/RptFinDocList/RptFinDocListPdf";

dayjs.extend(customParseFormat);

// Document List (Finance, the old frmRptFinDocList) - the Receipts, Payments, Journals, Credit and Debit Notes of a branch,
// by Document No. or by Document Date, in one Print Preview. Laid out with the common template of the report forms
// (components/common/ReportFilters.tsx), like every other report page.

type Option = { value: string; label: string };

const DATE_FORMAT = "DD-MM-YYYY";

const api = import.meta.env.VITE_API_URL;

const postStatusOptions: Option[] = [
  { value: "ALL", label: "All" },
  { value: "POSTED", label: "Posted" },
  { value: "UNPOSTED", label: "Not Posted" },
];

// the Document box lists "Document | ID" (the ID is the document type, BR, CR ... ); the ID column is 70 px, as on the Document Print screen
const documentColumns = [
  { key: "label", label: "Document", width: "1fr" },
  { key: "value", label: "ID", width: "70px", align: "right" as const },
];

// the Document No. boxes: the same size as the date boxes beside them (154 px, 30 px high)
// the most a Document No. can hold: the database column (tblfintrans.fdocno) is 14 characters, e.g. JD-26000001
const DOC_NO_MAX_LENGTH = 14;

const docNoInputClass =
  "h-7.5 w-38.5 rounded-sm border border-gray-300 bg-white px-2 text-[14px] text-[#172b43] outline-none";

// dd-mm-yyyy of the box -> yyyy-mm-dd ("" when it is not a date)
const toIsoDate = (value: string): string =>
  dayjs(value, DATE_FORMAT, true).isValid() ? dayjs(value, DATE_FORMAT).format("YYYY-MM-DD") : "";

// the box the cursor is in gets the green outline of the grid cells, as the common boxes do (<ReportForm cellFocus>)
const CellFocusBox: React.FC<{ className: string; children: React.ReactNode; onKeyDown?: React.KeyboardEventHandler<HTMLDivElement> }> = ({
  className,
  children,
  onKeyDown,
}) => {
  const cellFocus = useReportCellFocus();

  return (
    <div className={`${className} ${cellFocus}`} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
};

const RptFinDocList: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal("Document List");
  const handleEnterAsTab = useEnterAsTab();
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();

  // the cursor starts in the Branch box when the page opens
  useInitialFocus(true, "lkpBranch");

  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [documentOptions, setDocumentOptions] = useState<Option[]>([]);

  const [lkpBranch, setLkpBranch] = useState<Option | null>(null);
  const [lkpDocument, setLkpDocument] = useState<Option | null>(null);

  const [rdgFilter, setRdgFilter] = useState<"ID" | "Date">("ID");
  const [txtPrefix, setTxtPrefix] = useState("");
  const [txtFromDocNo, setTxtFromDocNo] = useState("");
  const [txtToDocNo, setTxtToDocNo] = useState("");
  const [dtpFromDate, setDtpFromDate] = useState(getLoginYearDate("-"));
  const [dtpToDate, setDtpToDate] = useState(getLoginYearDate("-"));

  // "Posted" to begin with, as the old form
  const [lkpPostStatus, setLkpPostStatus] = useState<Option | null>(postStatusOptions[0]);

  // the Print Preview (after Print) and the Print button while the server makes the report
  const [printing, setPrinting] = useState(false);
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    params: Record<string, string>;
  } | null>(null);

  const byDocNo = rdgFilter === "ID";
  const fromDateRef = useRef<HTMLDivElement>(null);

  // the Branch list (the branches the user has a right to) and the documents
  useEffect(() => {
    const loadLookups = async () => {
      try {
        const response = await fetch(`${api}/RptFinDocList/lookups`, { credentials: "include" });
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
        notify.error("Cannot connect to the Document List API.");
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
          const response = await fetch(`${api}/RptFinDocList/prefix?${query.toString()}`, { credentials: "include" });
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

  // the checks of the old form, in the order of the screen (the server checks them again)
  const validate = (): boolean => {
    const fail = (message: string, field: string) => {
      notify.warning(message);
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

  // Print (the old cmdPrint): the checks, then the server sends the report and the Print Preview opens
  // (Print = the browser's print window, Download = Excel / PDF)
  const handlePrint = async () => {
    if (printing || preview || !validate() || !lkpBranch || !lkpDocument || !lkpPostStatus) return;

    const params: Record<string, string> = {
      PstrYear: localStorage.getItem("PstrYear") ?? "",
      lkpBranch: lkpBranch.value,
      lkpDocument: lkpDocument.value,
      rdgFilter,
      txtFromDocNo: byDocNo ? txtFromDocNo.trim() : "",
      txtToDocNo: byDocNo ? (typedNo(txtToDocNo) ? txtToDocNo.trim() : txtFromDocNo.trim()) : "",
      dtpFromDate: byDocNo ? "" : toIsoDate(dtpFromDate),
      dtpToDate: byDocNo ? "" : toIsoDate(dtpToDate),
      lkpPostStatus: lkpPostStatus.value,
    };

    setPrinting(true);

    try {
      const response = await fetch(`${api}/RptFinDocList/print`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.warning(result.message || "The Document List could not be printed.");
        if (result.field) setTimeout(() => document.getElementById(result.field)?.focus(), 0);
        return;
      }

      setPreview({ report: result.report, fileBase: result.fileBase, params });
    } catch (error: unknown) {
      console.error("rptFinDocList print error:", error);
      notify.error("Cannot connect to the Document List API.");
    } finally {
      setPrinting(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    const response = await fetch(`${api}/RptFinDocList/excel`, {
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

  // Alt+P -> Print (the underlined letter on the button)
  useAltShortcuts({ p: () => void handlePrint() });

  // Ctrl+P -> Print (the old form's Ctrl+P). With the Print Preview open it prints the report that is shown.
  useCtrlShortcuts({ p: () => (preview ? printFinDocListReport(preview.report) : void handlePrint()) });

  return (
    <div className="w-full h-full bg-white flex justify-center items-start">
      <div className="w-138">
        <ReportForm
          title="Document List"
          labelWidth={176}
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            // the Print Preview (after Print)
            preview && (
              <ReportPreview
                showClose={false}
                html={buildHtml(preview.report)}
                fileBase={preview.fileBase}
                onPrint={() => printFinDocListReport(preview.report)}
                buildPdf={() => buildFinDocListPdf(preview.report)}
                fetchExcel={fetchExcel}
                onClose={() => setPreview(null)}
              />
            )
          }
        >
          {messageDialog}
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
                menuMaxHeight="340px"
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
              <RadioPanel id="rdgFilter" className="h-17.5 w-[var(--filter-panel,9.5rem)]">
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
                      autoComplete="off"
                      maxLength={DOC_NO_MAX_LENGTH}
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
                      autoComplete="off"
                      maxLength={DOC_NO_MAX_LENGTH}
                      value={txtToDocNo}
                      onChange={(event) => setTxtToDocNo(event.target.value.toUpperCase())}
                      className={docNoInputClass}
                    />
                  </CellFocusBox>
                </>
              ) : (
                <div
                  className="mt-9 flex gap-[5px]"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      // to the To date - unless Enter-as-Tab has already put the cursor there. Focusing #dtpToDate itself
                      // would land on the picker's hidden input, from where the next Enter cannot leave the box, so the
                      // day part of the To date gets the cursor
                      window.setTimeout(() => {
                        const toInput = document.getElementById("dtpToDate");
                        const toBox = toInput?.parentElement;
                        if (toBox?.contains(document.activeElement)) return;
                        (toBox?.querySelector<HTMLElement>('[role="spinbutton"]') ?? toInput)?.focus();
                      }, 0);
                    }
                  }}
                >
                  <div ref={fromDateRef} className="w-38.5">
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

          <ReportPrintRow onPrint={() => void handlePrint()} disabled={printing} />
        </ReportForm>
      </div>
    </div>
  );
};

export default RptFinDocList;
