import React, { useEffect, useRef, useState } from "react";
import type { SelectInstance } from "react-select";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../../../components/common/CommonTableSelect";
import ReportPreview from "../../../../components/common/ReportPreview";
import { CustomRadio, RadioPanel } from "../../../../components/common/ReportFormParts";
import {
  BranchFilter,
  FilterLabel,
  FilterRow,
  LabelSelectFilter,
  ReportForm,
  ReportPrintRow,
} from "../../../../components/common/ReportFilters";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useAltShortcuts } from "../../../../hooks/useAltShortcuts";
import { useCtrlShortcuts } from "../../../../hooks/useCtrlShortcuts";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import {
  buildHtml,
  printYearCloseBalReport,
  type PrintReport,
} from "../../../../components/Finance/Report/RptFinYearCloseBal/RptFinYearCloseBalRpt";
import { buildYearCloseBalPdf } from "../../../../components/Finance/Report/RptFinYearCloseBal/RptFinYearCloseBalPdf";

// Beginning/Year Close Balance - laid out with the common template of the report forms (components/common/ReportFilters.tsx),
// like every other report page. The branches and the years come from the server; Print opens the Print Preview.

type Option = { value: string; label: string };

const api = import.meta.env.VITE_API_URL;

const yesNoOptions: Option[] = [
  { value: "YES", label: "Yes" },
  { value: "NO", label: "No" },
];

const RptFinYearCloseBalPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const handleEnterAsTab = useEnterAsTab();

  const [rdgBranch, setRdgBranch] = useState("One Branch"); // rdgBranch
  const [lkpBranch, setLkpBranch] = useState<Option | null>(null); // lkpBranch
  const branchSelectRef = useRef<SelectInstance<TableSelectOption, false> | null>(null);

  // the branches the logged-in user has a right to, and the user's default branch (the old FillCombos)
  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [yearOptions, setYearOptions] = useState<Option[]>([]);

  // the lookups have been asked for (found or not): the cursor can start
  const [lookupsLoaded, setLookupsLoaded] = useState(false);

  const [rdgBalance, setRdgBalance] = useState("Year Close Balance"); // rdgBalance
  const [lkpYear, setLkpYear] = useState<Option | null>(null); // lkpYear
  const yearSelectRef = useRef<SelectInstance<TableSelectOption, false> | null>(null);
  const focusTargetRef = useRef<"branch" | "year" | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);

  const [txtAccountLevel, setTxtAccountLevel] = useState("4"); // txtAccountLevel
  const [lkpPrintACGroup, setLkpPrintACGroup] = useState<Option | null>(yesNoOptions[0]); // lkpPrintACGroup

  // the Print Preview (after Print) and the Print button while the server makes the report
  const [printing, setPrinting] = useState(false);
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    params: ReturnType<typeof buildParams>;
  } | null>(null);

  useEffect(() => {
    const loadLookups = async () => {
      try {
        const response = await fetch(`${api}/RptFinYearCloseBal/lookups`, {
          credentials: "include",
        });
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load the Branches");
          return;
        }

        const branches: Option[] = (result.branches || []).map(
          (row: { lkpBranch: string; txtBranchName: string }) => ({
            value: row.lkpBranch,
            label: row.txtBranchName,
          }),
        );

        setBranchOptions(branches);
        setLkpBranch(branches.find((option) => option.value === result.lkpDefaultBranch) ?? null);

        setYearOptions(
          (result.years || []).map((row: { lkpYear: string }) => ({
            value: row.lkpYear,
            label: row.lkpYear,
          })),
        );
      } catch (error: unknown) {
        console.error("rptFinYearCloseBal lookups error:", error);
        notify.error("Cannot connect to the Year Close Balance API.");
      }
    };

    loadLookups().finally(() => setLookupsLoaded(true));
  }, []);

  // the cursor starts on the Branch box
  useEffect(() => {
    if (lookupsLoaded) branchSelectRef.current?.focus();
  }, [lookupsLoaded]);

  useEffect(() => {
    if (focusTargetRef.current === "branch") branchSelectRef.current?.focus();
    if (focusTargetRef.current === "year") yearSelectRef.current?.focus();
  }, [focusRequest]);

  const requestFocus = (target: "branch" | "year") => {
    focusTargetRef.current = target;
    setFocusRequest((request) => request + 1);
  };

  // what the server takes: the element ids of the page, the radios and the lists as their codes
  const buildParams = () => ({
    rdgBranch: rdgBranch === "One Branch" ? 0 : 1,
    lkpBranch: rdgBranch === "One Branch" ? (lkpBranch?.value ?? "") : "",
    rdgBalance: rdgBalance === "Beginning Balance" ? 0 : 1,
    lkpYear: rdgBalance === "Year Close Balance" ? (lkpYear?.value ?? "") : "",
    txtAccountLevel: Number(txtAccountLevel),
    lkpPrintACGroup: lkpPrintACGroup?.value === "YES" ? 1 : 0,
  });

  // Print (the old cmdPrint): the checks of the old form, then the server sends the report and the Print Preview opens
  // (Print = the browser's print window, Download = Excel / PDF)
  const handlePrint = async () => {
    if (printing || preview) return;

    const warn = (message: string, id: string) => {
      notify.warning(message);
      document.getElementById(id)?.focus();
    };

    const params = buildParams();

    if (params.rdgBranch === 0 && !params.lkpBranch) {
      return warn("Please select a 'Branch'", "lkpBranch");
    }

    if (params.rdgBalance === 1 && !params.lkpYear) {
      return warn("Please select an 'Year'", "lkpYear");
    }

    if (!Number.isInteger(params.txtAccountLevel) || params.txtAccountLevel < 1 || params.txtAccountLevel > 4) {
      return warn("Please select an 'Account Level'", "txtAccountLevel");
    }

    if (!lkpPrintACGroup) {
      return warn("Please select 'Print A/c Group'", "lkpPrintACGroup");
    }

    setPrinting(true);

    try {
      const response = await fetch(`${api}/RptFinYearCloseBal/print`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.warning(result.message || "The report could not be printed.");
        if (result.field) document.getElementById(result.field)?.focus();
        return;
      }

      setPreview({ report: result.report, fileBase: result.fileBase, params });
    } catch (error: unknown) {
      console.error("rptFinYearCloseBal print error:", error);
      notify.error("Cannot connect to the Year Close Balance API.");
    } finally {
      setPrinting(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    const response = await fetch(`${api}/RptFinYearCloseBal/excel`, {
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
  useAltShortcuts({
    p: () => void handlePrint(),
  });

  // Ctrl+P -> Print (the old forms' Ctrl+P). With the Print Preview open it prints the report that is shown.
  useCtrlShortcuts({
    p: () => (preview ? printYearCloseBalReport(preview.report) : void handlePrint()),
  });

  return (
    // "Year Close Balance" is longer than the usual 150 px label column: the whole form gets a 168 px one (every panel and
    // label ends at the same place), so all its boxes still line up
    <div className="w-full h-full bg-white flex justify-center items-start">
      <div className="w-120">
        <ReportForm
          title="Beginning/Year Close Balance"
          labelWidth={168}
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            // the Print Preview (after Print)
            preview && (
              <ReportPreview
                showClose={false}
                html={buildHtml(preview.report)}
                fileBase={preview.fileBase}
                onPrint={() => printYearCloseBalReport(preview.report)}
                buildPdf={() => buildYearCloseBalPdf(preview.report)}
                fetchExcel={fetchExcel}
                onClose={() => setPreview(null)}
              />
            )
          }
        >
          {messageDialog}
          <BranchFilter
            mode={rdgBranch}
            onModeChange={(mode) => {
              setRdgBranch(mode);
              if (mode === "One Branch") requestFocus("branch");
            }}
            options={branchOptions}
            value={lkpBranch}
            onChange={setLkpBranch}
            selectRef={branchSelectRef}
          />

          {/* Balance type: Beginning Balance / Year Close Balance (and its year) */}
          <FilterRow
            panel={
              <RadioPanel id="rdgBalance" className="h-17.5 w-[var(--filter-panel,9.5rem)]">
                <CustomRadio
                  name="rdgBalance"
                  value="Beginning Balance"
                  label="Beginning Balance"
                  checked={rdgBalance === "Beginning Balance"}
                  onChange={() => setRdgBalance("Beginning Balance")}
                />
                <CustomRadio
                  name="rdgBalance"
                  value="Year Close Balance"
                  label="Year Close Balance"
                  checked={rdgBalance === "Year Close Balance"}
                  onChange={() => {
                    setRdgBalance("Year Close Balance");
                    requestFocus("year");
                  }}
                />
              </RadioPanel>
            }
          >
            {rdgBalance === "Year Close Balance" && (
              // the Year box is level with the "Year Close Balance" radio (the second one of the panel)
              <div className="mt-8.75 w-27.5">
                <CommonTableSelect
                  optionRowHeight={28}
                  selectRef={yearSelectRef}
                  inputId="lkpYear"
                  options={yearOptions}
                  value={lkpYear}
                  onChange={setLkpYear}
                  columns={[{ key: "label", label: "Year" }]}
                  showHeader={false}
                  width="110px"
                  menuWidth="110px"
                  placeholder=""
                  menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
                  noOptionsMessage={() => "No Year Found"}
                />
              </div>
            )}
          </FilterRow>

          {/* Account level */}
          <div className="grid grid-cols-[var(--filter-label,150px)_minmax(0,1fr)] items-center gap-x-4">
            <FilterLabel>Account Level :</FilterLabel>
            <input
              id="txtAccountLevel"
              type="number"
              min="1"
              max="4"
              value={txtAccountLevel}
              onChange={(event) => setTxtAccountLevel(event.target.value)}
              // the green outline of the box the cursor is in (as the other boxes of the form)
              className="h-7.5 w-16 rounded-sm border border-gray-300 bg-white px-2 text-[14px] text-[#172b43] outline-none focus:border-[#9fdfbc] focus:ring-1 focus:ring-[#9fdfbc]"
            />
          </div>

          <LabelSelectFilter
            label="Print A/c Group"
            id="lkpPrintACGroup"
            options={yesNoOptions}
            value={lkpPrintACGroup}
            onChange={setLkpPrintACGroup}
          />

          <ReportPrintRow onPrint={() => void handlePrint()} disabled={printing} />
        </ReportForm>
      </div>
    </div>
  );
};

export default RptFinYearCloseBalPage;
