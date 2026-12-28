import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import React, { useEffect, useState } from "react";
import { CustomRadio, RadioPanel } from "../../components/common/ReportFormParts";
import {
  BranchFilter,
  FilterRow,
  PeriodFilter,
  ReportForm,
  ReportPrintRow,
} from "../../components/common/ReportFilters";
import ReportPreview from "../../components/common/ReportPreview";
import {
  buildHtml,
  printVerifyDocAccuracyReport,
  type PrintReport,
} from "../../components/Utility/RptVerifyDocAccuracy/RptVerifyDocAccuracyRpt";
import { buildVerifyDocAccuracyPdf } from "../../components/Utility/RptVerifyDocAccuracy/RptVerifyDocAccuracyPdf";
import { useEnterAsTab } from "../../hooks/useEnterAsTab";
import { useMessageModal } from "../../hooks/useMessageModal";
import { apiFetch } from "../../utils/session";

// Utility > Verify Document Accuracy (the old rptVerifyDocAccuracy): the documents that are not right, for one branch or all
// branches and a period, in a Print Preview. Posting = posting accuracy in A/R & A/P, Arithmetic = arithmetic accuracy in GL.

dayjs.extend(customParseFormat);

type Option = { value: string; label: string };
type RdgAccuracy = PrintReport["rdgAccuracy"];

const DATE_FORMAT = "DD-MM-YYYY";
const api = import.meta.env.VITE_API_URL ?? "";

// dd-mm-yyyy of the box -> yyyy-mm-dd ("" when it is not a date)
const toIsoDate = (value: string): string =>
  dayjs(value, DATE_FORMAT, true).isValid() ? dayjs(value, DATE_FORMAT).format("YYYY-MM-DD") : "";

// puts the cursor in a box; a date box takes it in its day part
const focusBox = (id: string) => {
  const box = document.getElementById(id);
  const spinbutton = box?.parentElement?.querySelector<HTMLElement>('[role="spinbutton"]');
  (spinbutton ?? box)?.focus();
};

const RptVerifyDocAccuracyPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const handleEnterAsTab = useEnterAsTab();

  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [branchMode, setBranchMode] = useState("One Branch"); // rdgBranch
  const [branch, setBranch] = useState<Option | null>(null); // lkpBranch

  const [accuracyMode, setAccuracyMode] = useState<RdgAccuracy>("Arithmetic"); // rdgAccuracy
  const [fromDate, setFromDate] = useState(""); // dtpFromDate
  const [toDate, setToDate] = useState(""); // dtpToDate

  const [printing, setPrinting] = useState(false);
  const [preview, setPreview] = useState<{ report: PrintReport; fileBase: string } | null>(null);

  // the branches the user has a right to, the default one chosen
  useEffect(() => {
    let cancelled = false;

    const loadLookups = async () => {
      try {
        const response = await apiFetch(`${api}/RptVerifyDocAccuracy/lookups`);
        const result = await response.json();
        if (cancelled) return;

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load branches");
          return;
        }

        const options: Option[] = result.branches.map((b: { lkpBranch: string; txtBranchName: string }) => ({
          value: b.lkpBranch,
          label: b.txtBranchName,
        }));

        setBranchOptions(options);
        setBranch(options.find((o) => o.value === result.lkpDefaultBranch) ?? options[0] ?? null);
        // the cursor starts in the Branch box
        window.setTimeout(() => focusBox("lkpBranch"), 0);
      } catch {
        if (!cancelled) notify.error("Cannot connect to the Verify Document Accuracy API.");
      }
    };

    void loadLookups();
    return () => {
      cancelled = true;
    };
  }, [notify]);

  // the checks of the old form: [the message, the box it belongs to]
  const validate = (): [string, string] | null => {
    if (branchMode === "One Branch" && !branch) return ["Please select a 'Branch'", "lkpBranch"];
    if (!toIsoDate(fromDate)) return ["Please select 'From Date'", "dtpFromDate"];
    if (!toIsoDate(toDate)) return ["Please select 'To Date'", "dtpToDate"];
    if (toIsoDate(fromDate) > toIsoDate(toDate)) return ["'To Date' should be greater than 'From Date'", "dtpToDate"];
    return null;
  };

  const handlePrint = async () => {
    if (printing || preview) return;

    const problem = validate();
    if (problem) {
      notify.warning(problem[0]);
      focusBox(problem[1]);
      return;
    }

    setPrinting(true);

    try {
      const response = await apiFetch(`${api}/RptVerifyDocAccuracy/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rdgBranch: branchMode === "One Branch" ? "One" : "All",
          lkpBranch: branchMode === "One Branch" ? (branch?.value ?? "") : "",
          rdgAccuracy: accuracyMode,
          dtpFromDate: toIsoDate(fromDate),
          dtpToDate: toIsoDate(toDate),
        }),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.warning(result.message || "The report could not be printed.");
        if (result.field) window.setTimeout(() => focusBox(result.field), 0);
        return;
      }

      setPreview({ report: result.report, fileBase: result.fileBase });
    } catch (error: unknown) {
      console.error("rptVerifyDocAccuracy print error:", error);
      notify.error("Cannot connect to the Verify Document Accuracy API.");
    } finally {
      setPrinting(false);
    }
  };

  // Ctrl+P (as in the old form) and Alt+P (as on the button) print. Re-attached every render so it always sees the latest state.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "KeyP" && (event.altKey || event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void handlePrint();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    // "Posting Accuracy in A/R & A/P" is much longer than the usual 150 px label column: the whole form gets a 250 px one
    // (every panel and label ends at the same place), so all its boxes still line up. The form is only as wide as its widest
    // row (the two date boxes), so the space on the left and on the right is the same
    <div className="w-full h-full bg-white flex justify-center items-start">
      <div className="w-156.5">
        <ReportForm
          title="Verify Posting Accuracy"
          labelWidth={250}
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            preview && (
              <ReportPreview
                showClose={false}
                showExcel={false}
                html={buildHtml(preview.report)}
                fileBase={preview.fileBase}
                onPrint={() => printVerifyDocAccuracyReport(preview.report)}
                buildPdf={() => buildVerifyDocAccuracyPdf(preview.report)}
                fetchExcel={async () => null}
                onClose={() => setPreview(null)}
              />
            )
          }
        >
          {messageDialog}
          <BranchFilter
            mode={branchMode}
            onModeChange={setBranchMode}
            options={branchOptions}
            value={branch}
            onChange={setBranch}
          />

          {/* Accuracy type */}
          <FilterRow
            panel={
              <RadioPanel id="rdgAccuracy" className="h-17.5 w-[var(--filter-panel,9.5rem)]">
                <CustomRadio
                  name="rdgAccuracy"
                  value="Arithmetic"
                  label="Arithmetic Accuracy in GL"
                  checked={accuracyMode === "Arithmetic"}
                  onChange={() => setAccuracyMode("Arithmetic")}
                />
                <CustomRadio
                  name="rdgAccuracy"
                  value="Posting"
                  label="Posting Accuracy in A/R & A/P"
                  checked={accuracyMode === "Posting"}
                  onChange={() => setAccuracyMode("Posting")}
                />
              </RadioPanel>
            }
          />

          <PeriodFilter
            from={fromDate}
            to={toDate}
            onFromChange={setFromDate}
            onToChange={setToDate}
          />

          <ReportPrintRow onPrint={() => void handlePrint()} disabled={printing} />
        </ReportForm>
      </div>
    </div>
  );
};

export default RptVerifyDocAccuracyPage;
