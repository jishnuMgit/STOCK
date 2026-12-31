import React, { useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import type { SelectInstance } from "react-select";
import type { PairSelectOption } from "../../../../../components/common/CustomLinkedPairSelect";
import ReportPreview from "../../../../../components/common/ReportPreview";
import { buildReceivablesPdf } from "../../../../../components/Finance/Report/RptReceivables/RptReceivablesPdf";
import {
  buildHtml,
  printReceivablesReport,
  type PrintReport,
} from "../../../../../components/Finance/Report/RptReceivables/RptReceivablesRpt";
import {
  BranchFilter,
  PeriodFilter,
  LabelSelectFilter,
  PairFilter,
  PostStatusFilter,
  ReportForm,
  ReportPrintRow,
} from "../../../../../components/common/ReportFilters";
import { useMessageModal } from "../../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../../hooks/useEnterAsTab";
import { getLoginYearDate } from "../../../../../utils/loginYearDate";

// Receivables - laid out with the common template of the report forms (components/common/ReportFilters.tsx), like every other
// report page. The Print Preview, the lookups and the request sent to the server are as they were.

dayjs.extend(customParseFormat);

type Option = { value: string; label: string };

const DATE_FORMAT = "DD-MM-YYYY";
const TODAY = getLoginYearDate("-");

const API = `${import.meta.env.VITE_API_URL}/RptReceivables`;
// the GL Account lookups are the same ones the Ageing of Receivables report uses
const GL_LOOKUP_API = `${import.meta.env.VITE_API_URL}/RptAgeingReceivables`;

type AccountRow = { accountId: string; accountName: string };

const toPairOption = (row: AccountRow): PairSelectOption => ({
  value: row.accountId,
  firstLabel: row.accountId,
  secondLabel: row.accountName,
});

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
  allAccounts: boolean;
  gAccountId: string;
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

  const [parentMode, setParentMode] = useState("One GL Account"); // rdgParentAccount
  const [parentId, setParentId] = useState(""); // lkpGLAccountID / lkpGLAccountName
  const [parentIdOptions, setParentIdOptions] = useState<PairSelectOption[]>([]);
  const [parentNameOptions, setParentNameOptions] = useState<PairSelectOption[]>([]);
  const parentSelectRef = useRef<SelectInstance<PairSelectOption, false> | null>(null);
  const [parentFocusRequest, setParentFocusRequest] = useState(0);

  const [fromDate, setFromDate] = useState(TODAY); // dtpFromDate (also used as the As On Date)
  const [toDate, setToDate] = useState(TODAY); // dtpToDate

  const [postStatus, setPostStatus] = useState<Option | null>(
    postStatusOptions[0],
  ); // lkpPostStatus
  const [printZeroBalance, setPrintZeroBalance] = useState<Option | null>(
    yesNoOptions[0],
  ); // lkpPrint0Balance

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

  // the GL Account lookups (shared with Ageing of Receivables)
  useEffect(() => {
    let cancelled = false;

    const loadAccounts = async () => {
      try {
        const res = await apiFetch(`${GL_LOOKUP_API}/lookups`);
        const data = await res.json();
        if (!res.ok || !data.success || cancelled) return;

        setParentIdOptions((data.accountIds as AccountRow[]).map(toPairOption));
        setParentNameOptions((data.accountNames as AccountRow[]).map(toPairOption));
      } catch {
        if (!cancelled) notify.error("Failed to load the GL Accounts");
      }
    };

    loadAccounts();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (parentFocusRequest > 0) parentSelectRef.current?.focus();
  }, [parentFocusRequest]);

  // VB ValidateMe: returns the request, or null after showing the message
  const buildRequest = (): ReceivablesRequest | null => {
    const oneBranch = branchMode === "One Branch";
    const oneAccount = parentMode === "One GL Account";
    const valid = (v: string) => !!v && dayjs(v, DATE_FORMAT, true).isValid();

    if (oneBranch && !branch) {
      notify.warning("Please select a 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return null;
    }

    if (oneAccount && !parentId) {
      notify.warning("Please select a 'GL Account'");
      parentSelectRef.current?.focus();
      return null;
    }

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

    const slash = (v: string) => v.replace(/-/g, "/"); // DD-MM-YYYY -> DD/MM/YYYY

    return {
      allBranches: !oneBranch,
      branchId: oneBranch ? (branch?.value ?? "") : "",
      allAccounts: !oneAccount,
      gAccountId: oneAccount ? parentId : "",
      forPeriod: true,
      fromDate: slash(fromDate),
      toDate: slash(toDate),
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
    setParentMode("One GL Account");
    setParentId("");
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
      <div className="w-full min-h-full flex justify-center items-start">
<div className="w-223">
    <ReportForm
      title="Receivables"
      labelWidth={184}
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

      <PairFilter
        name="GL Account"
        headingName="Account"
        mode={parentMode}
        onModeChange={(mode) => {
          setParentMode(mode);
          setParentId("");
          if (mode === "One GL Account") setParentFocusRequest((n) => n + 1);
        }}
        options={parentIdOptions}
        nameOptions={parentNameOptions}
        value={parentId}
        onChange={setParentId}
        firstSelectRef={parentSelectRef}
        firstWidth={142}
        secondWidth={500}
      />

      <PeriodFilter from={fromDate} to={toDate} onFromChange={setFromDate} onToChange={setToDate} />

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
