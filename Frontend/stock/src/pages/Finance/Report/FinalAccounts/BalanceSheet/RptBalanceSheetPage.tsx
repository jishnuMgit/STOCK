import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import ReportPreview from "../../../../../components/common/ReportPreview";
import { buildBalanceSheetPdf } from "../../../../../components/Finance/Report/RptBS/RptBSPdf";
import {
  buildHtml,
  printBalanceSheetReport,
  type PrintReport,
} from "../../../../../components/Finance/Report/RptBS/RptBSRpt";
import {
  BranchFilter,
  DateFilter,
  FilterLabel,
  LabelSelectFilter,
  PostStatusFilter,
  ReportForm,
  ReportPrintRow,
} from "../../../../../components/common/ReportFilters";
import { useMessageModal } from "../../../../../hooks/useMessageModal";
import { getLoginYearDate } from "../../../../../utils/loginYearDate";
import { useEnterAsTab } from "../../../../../hooks/useEnterAsTab";
import { useWindowActiveRef } from "../../../../../components/Mdi/WindowContext";

// Balance Sheet - laid out with the common template of the report forms (components/common/ReportFilters.tsx), like every other
// report page. Print shows the Print Preview (Print = printer, Download = PDF / Excel file).

dayjs.extend(customParseFormat);

type Option = { value: string; label: string };

type BSRequest = {
  allBranches: boolean;
  branchId: string;
  asOnDate: string; // DD/MM/YYYY
  accountLevel: number; // 2 - 4
  postStatus: number;
  print0Bal: boolean;
  printAcGroup: boolean;
};

const DATE_FORMAT = "DD-MM-YYYY";
const TODAY = getLoginYearDate("-");

const API = `${import.meta.env.VITE_API_URL}/RptBS`;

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

const RptBalanceSheetPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  // Enter moves on like Tab; after a pick from a list the cursor goes on (the common template's boxes do it)
  const handleEnterAsTab = useEnterAsTab();

  const [branchOptions, setBranchOptions] = useState<Option[]>([]);

  const [branchMode, setBranchMode] = useState("All Branches"); // rdgBranch
  const [branch, setBranch] = useState<Option | null>(null); // lkpBranch
  const [asOnDate, setAsOnDate] = useState(TODAY); // dtpAsOnDate
  const [accountLevel, setAccountLevel] = useState("4"); // txtAccountLevel
  const [postStatus, setPostStatus] = useState<Option | null>(postStatusOptions[0]); // lkpPostStatus
  const [printZeroBalance, setPrintZeroBalance] = useState<Option | null>(yesNoOptions[1]); // lkpPrint0Balance
  const [printAccountGroup, setPrintAccountGroup] = useState<Option | null>(yesNoOptions[0]); // lkpPrintACGroup

  const [printing, setPrinting] = useState(false);

  // print preview: shown after Print. Print there sends it to the printer, Download saves the PDF / Excel file
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    request: BSRequest;
  } | null>(null);

  // the cursor starts in the first date (As On Date) on loading (green outline): on its day part
  useEffect(() => {
    document.getElementById("dtpAsOnDate")?.parentElement?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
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
  const buildRequest = (): BSRequest | null => {
    const oneBranch = branchMode === "One Branch";
    const on = dayjs(asOnDate, DATE_FORMAT, true);
    const level = Number(accountLevel);

    if (oneBranch && !branch) {
      notify.warning("Please select a 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return null;
    }
    if (!asOnDate || !on.isValid()) {
      notify.warning("Please select 'As On Date'");
      document.getElementById("dtpAsOnDate")?.focus();
      return null;
    }
    if (accountLevel.trim() === "" || !Number.isInteger(level)) {
      notify.warning("Please input an 'Account Level'");
      document.getElementById("txtAccountLevel")?.focus();
      return null;
    }
    if (level < 2 || level > 4) {
      notify.warning("'Account Level' must be from 2 to 4");
      document.getElementById("txtAccountLevel")?.focus();
      return null;
    }

    return {
      allBranches: !oneBranch,
      branchId: oneBranch ? (branch?.value ?? "") : "",
      asOnDate: asOnDate.replace(/-/g, "/"), // DD-MM-YYYY -> DD/MM/YYYY
      accountLevel: level,
      postStatus: POST_STATUS[postStatus?.value ?? "ALL"] ?? 2,
      print0Bal: printZeroBalance?.value === "YES",
      printAcGroup: printAccountGroup?.value === "YES",
    };
  };

  // the name of the downloaded file, without the extension: BalanceSheet_<date>_<time>
  const makeFileBase = (request: BSRequest) => {
    const ymd = request.asOnDate.split("/").reverse().join("");
    const t = new Date();
    const hms = [t.getHours(), t.getMinutes(), t.getSeconds()]
      .map((n) => String(n).padStart(2, "0"))
      .join("");
    return `BalanceSheet_${ymd}_${hms}`;
  };

  // gets the .xlsx made by the server (null after an error message)
  const fetchExcel = async (request: BSRequest): Promise<Blob | null> => {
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
      <div className="w-116">
        <ReportForm
          title="Balance Sheet"
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            // the Print Preview (after Print)
            preview && (
              <ReportPreview
                showClose={false}
                html={buildHtml(preview.report)}
                fileBase={preview.fileBase}
                onPrint={() => printBalanceSheetReport(preview.report)}
                buildPdf={() => buildBalanceSheetPdf(preview.report)}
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

          <DateFilter label="As On Date" id="dtpAsOnDate" value={asOnDate} onChange={setAsOnDate} />

          {/* Account level */}
          <div className="grid grid-cols-[var(--filter-label,150px)_minmax(0,1fr)] items-center gap-x-4">
            <FilterLabel>Account Level :</FilterLabel>
            <input
              id="txtAccountLevel"
              type="number"
              min="2"
              max="4"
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

export default RptBalanceSheetPage;
