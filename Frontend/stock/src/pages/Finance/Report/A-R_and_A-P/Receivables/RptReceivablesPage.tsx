import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import ReportPreview from "../../../../../components/common/ReportPreview";
import { buildReceivablesPdf } from "../../../../../components/Finance/Report/RptReceivables/RptReceivablesPdf";
import {
  buildHtml,
  printReceivablesReport,
  type PrintReport,
} from "../../../../../components/Finance/Report/RptReceivables/RptReceivablesRpt";
import { CustomRadio, RadioPanel } from "../../../../../components/common/ReportFormParts";
import {
  BranchFilter,
  FILTER_GAP,
  FilterRow,
  LabelSelectFilter,
  PostStatusFilter,
  ReportDatePicker,
  ReportForm,
  ReportPrintRow,
} from "../../../../../components/common/ReportFilters";
import { useMessageModal } from "../../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../../hooks/useEnterAsTab";

// Receivables - laid out with the common template of the report forms (components/common/ReportFilters.tsx), like every other
// report page. The Print Preview, the lookups and the request sent to the server are as they were.

dayjs.extend(customParseFormat);

type Option = { value: string; label: string };

const DATE_FORMAT = "DD-MM-YYYY";
const TODAY = dayjs().format(DATE_FORMAT);

const API = `${import.meta.env.VITE_API_URL}/RptReceivables`;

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

// what the procedure expects: 0 non posted, 1 posted, 2 all
const POST_STATUS: Record<string, number> = { UNPOSTED: 0, POSTED: 1, ALL: 2 };

const yesNoOptions: Option[] = [
  { value: "YES", label: "Yes" },
  { value: "NO", label: "No" },
];

type ReceivablesRequest = {
  allBranches: boolean;
  branchId: string;
  forPeriod: boolean; // false = As On Date
  fromDate: string; // DD/MM/YYYY (For A Period only)
  toDate: string; // DD/MM/YYYY (the As On Date, or the end of the period)
  postStatus: number;
  print0Bal: boolean;
};

type RptReceivablesPageProps = {
  onClose?: () => void;
};

const RptReceivablesPage: React.FC<RptReceivablesPageProps> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const handleEnterAsTab = useEnterAsTab();

  // the cursor starts in the Branch box on loading (green outline)
  useEffect(() => {
    document.getElementById("lkpBranch")?.focus();
  }, []);
  const [branchOptions, setBranchOptions] = useState<Option[]>([]);

  const [branchMode, setBranchMode] = useState("One Branch"); // rdgBranch
  const [branch, setBranch] = useState<Option | null>(null); // lkpBranch

  const [dateMode, setDateMode] = useState("For A Period"); // rdgDate
  const [fromDate, setFromDate] = useState(TODAY); // dtpFromDate (also used as the As On Date)
  const [toDate, setToDate] = useState(TODAY); // dtpToDate

  const [postStatus, setPostStatus] = useState<Option | null>(
    postStatusOptions[0],
  ); // lkpPostStatus
  const [printZeroBalance, setPrintZeroBalance] = useState<Option | null>(
    yesNoOptions[0],
  ); // lkpPrint0Balance

  const isPeriod = dateMode === "For A Period";

  const [printing, setPrinting] = useState(false);

  // rdgReportFile (inside the Print Preview): what Download saves

  // print preview: shown after Print. Print there sends it to the printer,
  // Download saves the "Report File" choice
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    request: ReceivablesRequest;
  } | null>(null);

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
        ).map((b) => ({
          value: b.brId,
          label: b.brName,
        }));

        setBranchOptions(branches);
        setBranch(branches[0] ?? null);
      } catch {
        if (!cancelled) notify.error("Failed to load the lookups");
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // VB ValidateMe: returns the request, or null after showing the message
  const buildRequest = (): ReceivablesRequest | null => {
    const oneBranch = branchMode === "One Branch";
    const valid = (v: string) => !!v && dayjs(v, DATE_FORMAT, true).isValid();

    if (oneBranch && !branch) {
      notify.warning("Please select a 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return null;
    }

    if (isPeriod) {
      if (!valid(fromDate)) {
        notify.warning("Please select 'From Date'");
        document.getElementById("dtpFromDate")?.focus();
        return null;
      }
      if (!valid(toDate)) {
        notify.warning("Please select 'To Date'");
        document.getElementById("dtpToDate")?.focus();
        return null;
      }
      if (dayjs(fromDate, DATE_FORMAT).isAfter(dayjs(toDate, DATE_FORMAT))) {
        notify.warning("'To Date' should be greater than 'From Date'");
        document.getElementById("dtpToDate")?.focus();
        return null;
      }
    } else if (!valid(fromDate)) {
      notify.warning("Please Select 'As on Date'");
      document.getElementById("dtpFromDate")?.focus();
      return null;
    }

    const slash = (v: string) => v.replace(/-/g, "/"); // DD-MM-YYYY -> DD/MM/YYYY

    return {
      allBranches: !oneBranch,
      branchId: oneBranch ? (branch?.value ?? "") : "",
      forPeriod: isPeriod,
      fromDate: isPeriod ? slash(fromDate) : "",
      // As On Date uses the first date picker
      toDate: slash(isPeriod ? toDate : fromDate),
      postStatus: POST_STATUS[postStatus?.value ?? "ALL"] ?? 2,
      print0Bal: printZeroBalance?.value === "YES",
    };
  };

  // gets the .xlsx made by the server (null after an error message)
  const fetchExcel = async (
    request: ReceivablesRequest,
  ): Promise<Blob | null> => {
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
        // not JSON: the server has no /excel route (404) or crashed (500)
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
  // PRINT (VB cmdPrint_Click): validates, gets the report and shows the
  // Print Preview (Print = printer, Download = Excel / PDF file)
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

      setPreview({ report: data.report, fileBase: data.fileBase, request });
    } catch {
      notify.error("Could not prepare the report");
    } finally {
      setPrinting(false);
    }
  };

  const handleClose = () => {
    setBranchMode("One Branch");
    setBranch(branchOptions[0] ?? null);
    setDateMode("For A Period");
    setFromDate(TODAY);
    setToDate(TODAY);
    setPostStatus(postStatusOptions[0]);
    setPrintZeroBalance(yesNoOptions[0]);
    setPreview(null);
    onClose?.();
  };

  // Alt+P prints, Alt+C closes (Ctrl+P / Ctrl+L of the old form clash with the
  // browser); Esc closes the preview. Re-attached every render so it always
  // sees the latest state.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (preview) {
        if (event.key === "Escape") setPreview(null);
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.code === "KeyP") {
        event.preventDefault();
        handlePrint();
      } else if (event.code === "KeyC") {
        event.preventDefault();
        handleClose();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
      <div className="w-full min-h-full bg-white flex justify-center items-start">
<div className="w-131">
    <ReportForm
      title="Receivables"
      onKeyDown={handleEnterAsTab}
      cellFocus
      overlay={
        // the Print Preview (after Print)
        preview && (
          <ReportPreview
            showClose={false}
            html={buildHtml(preview.report)}
            fileBase={preview.fileBase}
            onPrint={() => printReceivablesReport(preview.report)}
            buildPdf={() => buildReceivablesPdf(preview.report)}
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
        <div className={`flex min-w-0 flex-nowrap items-center ${isPeriod ? "mt-9" : ""}`} style={{ gap: FILTER_GAP }}>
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

export default RptReceivablesPage;
