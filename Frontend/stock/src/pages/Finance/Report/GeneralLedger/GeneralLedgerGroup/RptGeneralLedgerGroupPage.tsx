import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import ReportPreview from "../../../../../components/common/ReportPreview";
import { buildGLGroupPdf } from "../../../../../components/Finance/Report/RptGLGroup/RptGLGroupPdf";
import {
  buildHtml,
  printGLGroupReport,
  type PrintReport,
} from "../../../../../components/Finance/Report/RptGLGroup/RptGLGroupRpt";
import type { PairSelectOption } from "../../../../../components/common/CustomLinkedPairSelect";
import { CustomRadio, RadioPanel } from "../../../../../components/common/ReportFormParts";
import {
  BranchFilter,
  FILTER_GAP,
  FilterRow,
  LabelSelectFilter,
  PairFilter,
  PostStatusFilter,
  ReportDatePicker,
  ReportForm,
  ReportPrintRow,
} from "../../../../../components/common/ReportFilters";
import { useMessageModal } from "../../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../../hooks/useEnterAsTab";

// General Ledger - Group - laid out with the common template of the report forms (components/common/ReportFilters.tsx), like every
// other report page. Print shows the Print Preview (Print = printer, Download = PDF / Excel file).

dayjs.extend(customParseFormat);

type Option = { value: string; label: string };

type GLGroupRequest = {
  allBranches: boolean;
  branchId: string;
  accountGroupId: string;
  period: boolean; // false: As On Date
  fromDate: string; // DD/MM/YYYY (the As On Date when period is false)
  toDate: string;
  postStatus: number;
  print0Bal: boolean;
};

const DATE_FORMAT = "DD-MM-YYYY";
const TODAY = dayjs().format(DATE_FORMAT);

const API = `${import.meta.env.VITE_API_URL}/RptGLGroup`;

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

const RptGeneralLedgerGroupPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  // Enter moves on like Tab; after a pick from a list the cursor goes on (the common template's boxes do it)
  const handleEnterAsTab = useEnterAsTab();

  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [accountGroupOptions, setAccountGroupOptions] = useState<PairSelectOption[]>([]);
  const [accountGroupNameOptions, setAccountGroupNameOptions] = useState<PairSelectOption[]>([]); // lkpAccountGroupName's list

  const [branchMode, setBranchMode] = useState("One Branch"); // rdgBranch
  const [branch, setBranch] = useState<Option | null>(null); // lkpBranch
  const [accountGroupId, setAccountGroupId] = useState(""); // lkpAccountGroupID / lkpAccountGroupName
  const [dateMode, setDateMode] = useState("As On Date"); // rdgDate
  const [fromDate, setFromDate] = useState(TODAY); // dtpFromDate (also used as the As On Date)
  const [toDate, setToDate] = useState(TODAY); // dtpToDate
  const [postStatus, setPostStatus] = useState<Option | null>(postStatusOptions[0]); // lkpPostStatus
  const [printZeroBalance, setPrintZeroBalance] = useState<Option | null>(yesNoOptions[0]); // lkpPrint0Balance
  const isPeriod = dateMode === "For A Period";

  const [printing, setPrinting] = useState(false);

  // print preview: shown after Print. Print there sends it to the printer, Download saves the PDF / Excel file
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    request: GLGroupRequest;
  } | null>(null);

  // the cursor starts in the Branch box on loading (green outline)
  useEffect(() => {
    document.getElementById("lkpBranch")?.focus();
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

        // one list for both boxes: "ID | Name" in the ID box and "Name | ID" in the Name box
        // the ID box lists the account groups as the server sends them (by ID), the Name box in name order
        const accountGroups = (data.accountGroups as { accountId: string; accountName: string }[]).map((a) => ({
          value: a.accountId,
          firstLabel: a.accountId,
          secondLabel: a.accountName,
        }));
        setAccountGroupOptions(accountGroups);
        setAccountGroupNameOptions([...accountGroups].sort((a, b) => a.secondLabel.localeCompare(b.secondLabel)));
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
  const buildRequest = (): GLGroupRequest | null => {
    const oneBranch = branchMode === "One Branch";
    const from = dayjs(fromDate, DATE_FORMAT, true);
    const to = dayjs(toDate, DATE_FORMAT, true);

    if (oneBranch && !branch) {
      notify.warning("Please select a 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return null;
    }
    if (!accountGroupId) {
      notify.warning("Please select an 'Account Group ID'");
      document.getElementById("lkpAccountGroupID")?.focus();
      return null;
    }
    if (!fromDate || !from.isValid()) {
      notify.warning(isPeriod ? "Please select 'From Date'" : "Please select 'As On Date'");
      document.getElementById("dtpFromDate")?.focus();
      return null;
    }
    if (isPeriod) {
      if (!toDate || !to.isValid()) {
        notify.warning("Please select 'To Date'");
        document.getElementById("dtpToDate")?.focus();
        return null;
      }
      // the old report works within one year
      if (from.year() !== to.year()) {
        notify.warning("'From Date' and 'To Date' must be in the same year");
        document.getElementById("dtpToDate")?.focus();
        return null;
      }
      if (from.isAfter(to)) {
        notify.warning("'To Date' should be greater than 'From Date'");
        document.getElementById("dtpToDate")?.focus();
        return null;
      }
    }

    const slash = (v: string) => v.replace(/-/g, "/"); // DD-MM-YYYY -> DD/MM/YYYY

    return {
      allBranches: !oneBranch,
      branchId: oneBranch ? (branch?.value ?? "") : "",
      accountGroupId,
      period: isPeriod,
      fromDate: slash(fromDate),
      toDate: isPeriod ? slash(toDate) : "",
      postStatus: POST_STATUS[postStatus?.value ?? "ALL"] ?? 2,
      print0Bal: printZeroBalance?.value === "YES",
    };
  };

  // the name of the downloaded file, without the extension: GLGroup_<group>_<date(s)>_<time>
  const makeFileBase = (request: GLGroupRequest) => {
    const ymd = (d: string) => d.split("/").reverse().join("");
    const t = new Date();
    const hms = [t.getHours(), t.getMinutes(), t.getSeconds()]
      .map((n) => String(n).padStart(2, "0"))
      .join("");
    const dates = request.period ? `${ymd(request.fromDate)}_${ymd(request.toDate)}` : ymd(request.fromDate);
    return `GLGroup_${request.accountGroupId}_${dates}_${hms}`;
  };

  // gets the .xlsx made by the server (null after an error message)
  const fetchExcel = async (request: GLGroupRequest): Promise<Blob | null> => {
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
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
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
     <div className="w-full h-full bg-white flex justify-center items-start">
<div className="w-214">
    <ReportForm
      title="General Ledger - Group"
      onKeyDown={handleEnterAsTab}
      cellFocus
      overlay={
        // the Print Preview (after Print)
        preview && (
          <ReportPreview
            showClose={false}
            html={buildHtml(preview.report)}
            fileBase={preview.fileBase}
            onPrint={() => printGLGroupReport(preview.report)}
            buildPdf={() => buildGLGroupPdf(preview.report)}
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

      {/* the account group: always needed */}
      <PairFilter
        required
        name="Account Group"
        mode="One Account Group"
        onModeChange={() => undefined}
        options={accountGroupOptions}
        nameOptions={accountGroupNameOptions}
        value={accountGroupId}
        onChange={setAccountGroupId}
        firstWidth={142}
        // the Name box ends where the right end of the form ends
        secondWidth={498}
      />

      {/* Date mode: As On Date (one date) / For A Period (two dates) */}
      <FilterRow
        panel={
          <RadioPanel id="rdgDate" className="h-17.5 w-38">
            <CustomRadio
              name="rdgDate"
              value="As On Date"
              label="As On Date"
              checked={dateMode === "As On Date"}
              onChange={() => setDateMode("As On Date")}
            />
            <CustomRadio
              name="rdgDate"
              value="For A Period"
              label="For A Period"
              checked={dateMode === "For A Period"}
              onChange={() => setDateMode("For A Period")}
            />
          </RadioPanel>
        }
      >
        <div className={`flex min-w-0 flex-wrap items-center ${isPeriod ? "mt-9" : ""}`} style={{ gap: FILTER_GAP }}>
          <div className="w-38.5">
            <ReportDatePicker
              id="dtpFromDate"
              label={isPeriod ? "From Date" : "As On Date"}
              value={fromDate}
              onChange={setFromDate}
            />
          </div>
          {isPeriod && (
            <div className="w-38.5">
              <ReportDatePicker id="dtpToDate" label="To Date" value={toDate} onChange={setToDate} />
            </div>
          )}
        </div>
      </FilterRow>

      <PostStatusFilter options={postStatusOptions} value={postStatus} onChange={setPostStatus} />

      <LabelSelectFilter
        label="Print 0 Balance"
        id="lkpPrint0Balance"
        options={yesNoOptions}
        value={printZeroBalance}
        onChange={setPrintZeroBalance}
      />

      <ReportPrintRow onPrint={() => void handlePrint()} disabled={printing} />
    </ReportForm></div></div>
  );
};

export default RptGeneralLedgerGroupPage;
