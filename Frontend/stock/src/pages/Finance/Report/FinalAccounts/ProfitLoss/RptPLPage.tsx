import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import ReportPreview from "../../../../../components/common/ReportPreview";
import { buildProfitLossPdf } from "../../../../../components/Finance/Report/RptPL/RptPLPdf";
import {
  buildHtml,
  printProfitLossReport,
  type PrintReport,
} from "../../../../../components/Finance/Report/RptPL/RptPLRpt";
import type { PairSelectOption } from "../../../../../components/common/CustomLinkedPairSelect";
import { CustomRadio, RadioPanel } from "../../../../../components/common/ReportFormParts";
import {
  BranchFilter,
  FILTER_GAP,
  FilterLabel,
  FilterRow,
  LabelSelectFilter,
  PairFilter,
  PostStatusFilter,
  ReportDatePicker,
  ReportForm,
  ReportPrintRow,
} from "../../../../../components/common/ReportFilters";
import { useMessageModal } from "../../../../../hooks/useMessageModal";
import { getLoginYearDate, getLoginYearMonth } from "../../../../../utils/loginYearDate";
import { useEnterAsTab } from "../../../../../hooks/useEnterAsTab";
import { useWindowActiveRef } from "../../../../../components/Mdi/WindowContext";

// Profit & Loss - laid out with the common template of the report forms (components/common/ReportFilters.tsx), like every other
// report page. Print shows the Print Preview (Print = printer, Download = PDF / Excel file).

dayjs.extend(customParseFormat);

type Option = { value: string; label: string };

type PLRequest = {
  allBranches: boolean;
  branchId: string;
  allCostCenters: boolean;
  costCenterId: string;
  monthly: boolean;
  month: string; // MM/YYYY
  fromDate: string; // DD/MM/YYYY
  toDate: string; // DD/MM/YYYY
  accountLevel: number; // 1 - 4
  postStatus: number;
  print0Bal: boolean;
  printAcGroup: boolean;
};

const DATE_FORMAT = "DD-MM-YYYY";
const MONTH_FORMAT = "MM-YYYY";
const TODAY = getLoginYearDate("-");
const THIS_MONTH = getLoginYearMonth("-");

const API = `${import.meta.env.VITE_API_URL}/RptPL`;

// Sends the login cookie, and the company / user kept at sign-in as a stopgap
// (the server uses its session first and only falls back to these).
const apiFetch = (url: string, init: RequestInit = {}) => {
  const coId = localStorage.getItem("PstrCoID") ?? "";
  const userId = localStorage.getItem("PstrUserID") ?? "";
  const sep = url.includes("?") ? "&" : "?";

  return fetch(
    `${url}${sep}coId=${encodeURIComponent(coId)}&userId=${encodeURIComponent(userId)}`,
    { credentials: "include", ...init },
  );
};

const postStatusOptions: Option[] = [
  { value: "ALL", label: "All" },
  { value: "POSTED", label: "Posted" },
  { value: "UNPOSTED", label: "Not Posted" },
];

// what the procedure expects: 0 not posted, 1 posted, 2 all
const POST_STATUS: Record<string, number> = { UNPOSTED: 0, POSTED: 1, ALL: 2 };

const yesNoOptions: Option[] = [
  { value: "YES", label: "Yes" },
  { value: "NO", label: "No" },
];

const RptPLPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  // Enter moves on like Tab; after a pick from a list the cursor goes on (the common template's boxes do it)
  const handleEnterAsTab = useEnterAsTab();

  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  // the cost centers: one list, "ID | Name" in the ID box and "Name | ID" in the Name box
  const [costCenterPairOptions, setCostCenterPairOptions] = useState<PairSelectOption[]>([]);
  const [costCenterNameOptions, setCostCenterNameOptions] = useState<PairSelectOption[]>([]); // lkpCostCenterName's list

  const [branchMode, setBranchMode] = useState("All Branches"); // rdgBranch
  const [branch, setBranch] = useState<Option | null>(null); // lkpBranch

  const [costCenterMode, setCostCenterMode] = useState("All Cost Centers"); // rdgCostCenter
  const [costCenter, setCostCenter] = useState(""); // lkpCostCenter / lkpCostCenterName

  const [dateMode, setDateMode] = useState("For A Period"); // rdgDate
  const [month, setMonth] = useState(THIS_MONTH); // dtpMonth
  const [fromDate, setFromDate] = useState(TODAY); // dtpFromDate
  const [toDate, setToDate] = useState(TODAY); // dtpToDate

  const [accountLevel, setAccountLevel] = useState("4"); // txtAccountLevel
  const [postStatus, setPostStatus] = useState<Option | null>(postStatusOptions[0]); // lkpPostStatus
  const [printZeroBalance, setPrintZeroBalance] = useState<Option | null>(yesNoOptions[1]); // lkpPrint0Balance
  const [printAccountGroup, setPrintAccountGroup] = useState<Option | null>(yesNoOptions[0]); // lkpPrintACGroup

  const [printing, setPrinting] = useState(false);

  // print preview: shown after Print. Print there sends it to the printer, Download saves the PDF / Excel file
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    request: PLRequest;
  } | null>(null);

  const isPeriod = dateMode === "For A Period";

  // For A Month / For A Period: the cursor goes to the first date box (its first part), after the box has been drawn
  const focusDateBox = (id: string) =>
    setTimeout(
      () => document.getElementById(id)?.parentElement?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus(),
      0,
    );

  // the cursor starts in the first date (From Date) on loading (green outline): on its day part
  useEffect(() => {
    document.getElementById("dtpFromDate")?.parentElement?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
  }, []);

  // ------------------------------------------------------------
  // LOAD THE LOOKUPS (VB FillCombos)
  // ------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await apiFetch(`${API}/lookups`);
        const data = await res.json();

        if (!res.ok || !data.success) {
          notify.error(data.message || "Failed to load the lookups");
          return;
        }
        if (cancelled) return;

        const branches: Option[] = (
          data.branches as { brId: string; brName: string }[]
        ).map((b) => ({ value: b.brId, label: b.brName }));
        setBranchOptions(branches);
        setBranch(branches[0] ?? null);

        // the ID box lists the cost centers in ID order, the Name box in name order
        const costCenters = (data.costCenters as { ccId: string; ccName: string }[]).map((c) => ({
          value: c.ccId,
          firstLabel: c.ccId,
          secondLabel: c.ccName,
        }));
        // both boxes (ID and Name) list the cost centers in Position No. order, as the server sends them
        setCostCenterPairOptions(costCenters);
        setCostCenterNameOptions(costCenters);
      } catch {
        if (!cancelled) notify.error("Failed to load the lookups");
      }
    };

    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // VB ValidateMe: returns the request, or null after showing the message
  const buildRequest = (): PLRequest | null => {
    const oneBranch = branchMode === "One Branch";
    const oneCostCenter = costCenterMode === "One Cost Center";
    const from = dayjs(fromDate, DATE_FORMAT, true);
    const to = dayjs(toDate, DATE_FORMAT, true);
    const level = Number(accountLevel);

    const stop = (message: string, id: string) => {
      notify.warning(message);
      document.getElementById(id)?.focus();
      return null;
    };

    if (oneBranch && !branch) return stop("Please select a 'Branch'", "lkpBranch");
    if (oneCostCenter && !costCenter) return stop("Please select a 'Cost Center'", "lkpCostCenterID");
    if (isPeriod) {
      if (!fromDate || !from.isValid()) return stop("Please select 'From Date'", "dtpFromDate");
      if (!toDate || !to.isValid()) return stop("Please select 'To Date'", "dtpToDate");
      if (from.isAfter(to)) return stop("'To Date' should be greater than 'From Date'", "dtpToDate");
    } else if (!month || !dayjs(month, MONTH_FORMAT, true).isValid()) {
      return stop("Please select a 'Month'", "dtpMonth");
    }
    if (accountLevel.trim() === "" || !Number.isInteger(level)) {
      return stop("Please input an 'Account Level'", "txtAccountLevel");
    }
    if (level < 1 || level > 4) return stop("'Account Level' must be from 1 to 4", "txtAccountLevel");

    return {
      allBranches: !oneBranch,
      branchId: oneBranch ? (branch?.value ?? "") : "",
      allCostCenters: !oneCostCenter,
      costCenterId: oneCostCenter ? costCenter : "",
      monthly: !isPeriod,
      month: isPeriod ? "" : month.replace(/-/g, "/"), // MM-YYYY -> MM/YYYY
      fromDate: isPeriod ? fromDate.replace(/-/g, "/") : "", // DD-MM-YYYY -> DD/MM/YYYY
      toDate: isPeriod ? toDate.replace(/-/g, "/") : "",
      accountLevel: level,
      postStatus: POST_STATUS[postStatus?.value ?? "ALL"] ?? 2,
      print0Bal: printZeroBalance?.value === "YES",
      printAcGroup: printAccountGroup?.value === "YES",
    };
  };

  // the name of the downloaded file, without the extension: ProfitAnd(Loss)_<date or month>_<time>
  const makeFileBase = (request: PLRequest) => {
    const ymd = (request.monthly ? request.month : request.toDate).split("/").reverse().join("");
    const t = new Date();
    const hms = [t.getHours(), t.getMinutes(), t.getSeconds()]
      .map((n) => String(n).padStart(2, "0"))
      .join("");
    return `ProfitAnd(Loss)_${ymd}_${hms}`;
  };

  // gets the .xlsx made by the server (null after an error message)
  const fetchExcel = async (request: PLRequest): Promise<Blob | null> => {
    const res = await apiFetch(`${API}/excel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    // an error comes back as JSON, the file as a blob
    if (!res.ok) {
      let message = "Could not create the Excel file";
      try {
        const data = await res.json();
        message = data.message || message;
      } catch {
        message =
          res.status === 404
            ? "Excel is not available: the /excel route was not found (404)"
            : `Could not create the Excel file (error ${res.status})`;
      }
      notify.error(message);
      return null;
    }

    return res.blob();
  };

  // ------------------------------------------------------------
  // PRINT (VB cmdPrint_Click): validates, gets the report and shows the Print Preview
  // ------------------------------------------------------------
  const handlePrint = async () => {
    if (printing || preview) return;

    const request = buildRequest();
    if (!request) return;

    setPrinting(true);
    try {
      const res = await apiFetch(`${API}/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        notify.error(data.message || "Could not prepare the report");
        return;
      }

      setPreview({ report: data.report, fileBase: makeFileBase(request), request });
    } catch {
      notify.error("Could not prepare the report");
    } finally {
      setPrinting(false);
    }
  };

  // Alt+P prints (Ctrl+P of the old form clashes with the browser); Esc closes the preview.
  // Re-attached every render so it always sees the latest state.
  const windowActive = useWindowActiveRef();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (preview) {
        if (event.key === "Escape") setPreview(null);
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.code === "KeyP") {
        event.preventDefault();
        void handlePrint();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="w-full h-full flex justify-center items-start">
      <div className="w-166">
        <ReportForm
          title="Profit & (Loss)"
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            // the Print Preview (after Print)
            preview && (
              <ReportPreview
                showClose={false}
                html={buildHtml(preview.report)}
                fileBase={preview.fileBase}
                onPrint={() => printProfitLossReport(preview.report)}
                buildPdf={() => buildProfitLossPdf(preview.report)}
                fetchExcel={() => fetchExcel(preview.request)}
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

          <PairFilter
            name="Cost Center"
            mode={costCenterMode}
            onModeChange={(mode) => {
              setCostCenterMode(mode);
              setCostCenter("");
              // One Cost Center: the cursor goes to the Cost Center ID box
              if (mode === "One Cost Center") setTimeout(() => document.getElementById("lkpCostCenterID")?.focus(), 0);
            }}
            options={costCenterPairOptions}
            nameOptions={costCenterNameOptions}
            value={costCenter}
            onChange={setCostCenter}
            // the same ID box width as every other ID + Name pair
            firstWidth={100}
            secondWidth={336}
          />

          {/* Date mode: For a Month (a month) / For a Period (two dates) */}
          <FilterRow
            panel={
              <RadioPanel id="rdgDate" className="h-17.5 w-38">
                <CustomRadio
                  name="rdgDate"
                  value="For A Month"
                  label="For A Month"
                  checked={dateMode === "For A Month"}
                  onChange={() => {
                    setDateMode("For A Month");
                    focusDateBox("dtpMonth");
                  }}
                />
                <CustomRadio
                  name="rdgDate"
                  value="For A Period"
                  label="For A Period"
                  checked={dateMode === "For A Period"}
                  onChange={() => {
                    setDateMode("For A Period");
                    focusDateBox("dtpFromDate");
                  }}
                />
              </RadioPanel>
            }
          >
            <div className="flex min-w-0 flex-wrap items-center" style={{ gap: FILTER_GAP }}>
              {isPeriod ? (
                <div className="mt-9 flex gap-[5px]">
                  <div className="w-38.5">
                    <ReportDatePicker id="dtpFromDate" label="From Date" value={fromDate} onChange={setFromDate} />
                  </div>
                  <div className="w-38.5">
                    <ReportDatePicker id="dtpToDate" label="To Date" value={toDate} onChange={setToDate} />
                  </div>
                </div>
              ) : (
                <div className="w-38.5">
                  <ReportDatePicker id="dtpMonth" label="Month" value={month} onChange={setMonth} monthOnly />
                </div>
              )}
            </div>
          </FilterRow>

          {/* Account level */}
          <div className="grid grid-cols-[var(--filter-label,150px)_minmax(0,1fr)] items-center gap-x-4">
            <FilterLabel>Account Level :</FilterLabel>
            <input
              id="txtAccountLevel"
              type="number"
              min="1"
              value={accountLevel}
              onChange={(event) => setAccountLevel(event.target.value)}
              className="h-7.5 w-16 rounded-sm border border-gray-300 bg-white px-2 text-[14px] text-[#172b43] outline-none focus:border-[#9fdfbc] focus:ring-1 focus:ring-[#9fdfbc]"
            />
          </div>

          <PostStatusFilter options={postStatusOptions} value={postStatus} onChange={setPostStatus} />

          <LabelSelectFilter
            label="Print 0 Balance"
            id="lkpPrint0Balance"
            options={yesNoOptions}
            value={printZeroBalance}
            onChange={setPrintZeroBalance}
          />

          <LabelSelectFilter
            label="Print A/c Group"
            id="lkpPrintACGroup"
            options={yesNoOptions}
            value={printAccountGroup}
            onChange={setPrintAccountGroup}
          />

          <ReportPrintRow onPrint={() => void handlePrint()} disabled={printing} />
        </ReportForm></div></div>
  );
};

export default RptPLPage;
