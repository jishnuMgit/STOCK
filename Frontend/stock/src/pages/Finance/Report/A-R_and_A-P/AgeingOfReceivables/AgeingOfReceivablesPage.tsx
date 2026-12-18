import React, { useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import type { SelectInstance } from "react-select";
import ReportPreview from "../../../../../components/common/ReportPreview";
import { buildAgeingReceivablesPdf } from "../../../../../components/Finance/Report/RptAgeingReceivables/RptAgeingReceivablesPdf";
import {
  buildHtml,
  printAgeingReceivablesReport,
  type PrintReport,
} from "../../../../../components/Finance/Report/RptAgeingReceivables/RptAgeingReceivablesRpt";
import type { TableSelectOption } from "../../../../../components/common/CommonTableSelect";
import type { PairSelectOption } from "../../../../../components/common/CustomLinkedPairSelect";
import { CustomRadio, RadioPanel } from "../../../../../components/common/ReportFormParts";
import {
  BranchFilter,
  DateFilter,
  LabelSelectFilter,
  PairFilter,
  PostStatusFilter,
  ReportForm,
  ReportPrintRow,
} from "../../../../../components/common/ReportFilters";
import { useMessageModal } from "../../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../../hooks/useEnterAsTab";
import { useWindowActiveRef } from "../../../../../components/Mdi/WindowContext";

// Ageing of Receivables, laid out with the common template of the report forms (components/common/ReportFilters.tsx),
// like every other report page.

dayjs.extend(customParseFormat);

type Option = { value: string; label: string };

const DATE_FORMAT = "DD-MM-YYYY";
const TODAY = dayjs().format(DATE_FORMAT);

const API = `${import.meta.env.VITE_API_URL}/RptAgeingReceivables`;

// Sends the login cookie, and the company / user kept at sign-in as a stopgap
// (the server uses its session first and only falls back to these).
const apiFetch = (url: string, init: RequestInit = {}) => {
  const coId = localStorage.getItem("PstrCoID") ?? "";
  const userId = localStorage.getItem("PstrUserID") ?? "";
  const sep = url.includes("?") ? "&" : "?";

  return fetch(`${url}${sep}coId=${encodeURIComponent(coId)}&userId=${encodeURIComponent(userId)}`, {
    credentials: "include",
    ...init,
  });
};

type AccountRow = { accountId: string; accountName: string };

const toPairOption = (row: AccountRow): PairSelectOption => ({
  value: row.accountId,
  firstLabel: row.accountId,
  secondLabel: row.accountName,
});

type AgeingRequest = {
  allBranches: boolean;
  branchId: string;
  allAccounts: boolean;
  gAccountId: string;
  asOnDate: string; // DD/MM/YYYY
  ageingMode: "Days" | "Month";
  postStatus: number; // 0 non posted, 1 posted, 2 all
  print0Bal: boolean;
  balanceType: number; // 0 debit only, 1 credit only, 2 all
};

const ageingModeOptions: Option[] = [
  { value: "MONTH", label: "Months" },
  { value: "DAYS", label: "Days" },
];
const postStatusOptions: Option[] = [
  { value: "ALL", label: "All" },
  { value: "POSTED", label: "Posted" },
  { value: "UNPOSTED", label: "Not Posted" },
];
const yesNoOptions: Option[] = [
  { value: "YES", label: "Yes" },
  { value: "NO", label: "No" },
];

type RptAgeingReceivablesPageProps = {
  onClose?: () => void;
};

const RptAgeingReceivablesPage: React.FC<RptAgeingReceivablesPageProps> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const handleEnterAsTab = useEnterAsTab();

  const [branchMode, setBranchMode] = useState("One Branch"); // rdgBranch
  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [branch, setBranch] = useState<Option | null>(null); // lkpBranch
  const branchSelectRef = useRef<SelectInstance<TableSelectOption, false> | null>(null);

  const [parentMode, setParentMode] = useState("One GL Account"); // rdgParentAccount
  const [parentId, setParentId] = useState(""); // lkpGLAccountID / lkpGLAccountName
  const [parentIdOptions, setParentIdOptions] = useState<PairSelectOption[]>([]); // filllookupgaccountid
  const [parentNameOptions, setParentNameOptions] = useState<PairSelectOption[]>([]); // filllookupgaccountname
  const parentSelectRef = useRef<SelectInstance<PairSelectOption, false> | null>(null);
  const focusTargetRef = useRef<"branch" | "parent" | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);

  const [asOnDate, setAsOnDate] = useState(TODAY); // dtpAsOnDate
  const [ageingMode, setAgeingMode] = useState<Option | null>(ageingModeOptions[0]); // lkpAgeingMode
  const [postStatus, setPostStatus] = useState<Option | null>(postStatusOptions[0]); // lkpPostStatus
  const [printZeroBalance, setPrintZeroBalance] = useState<Option | null>(yesNoOptions[1]); // lkpPrint0Balance
  const [balanceType, setBalanceType] = useState("All"); // rdgBalanceType
  const [printing, setPrinting] = useState(false);

  // print preview: shown after Print (Print = printer, Download = Excel / PDF file)
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    request: AgeingRequest;
  } | null>(null);

  // LOAD THE LOOKUPS (VB FillCombos)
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

        const branches: Option[] = (data.branches as { brId: string; brName: string }[]).map((b) => ({
          value: b.brId,
          label: b.brName,
        }));

        setBranchOptions(branches);
        setBranch(branches[0] ?? null);
        setParentIdOptions((data.accountIds as AccountRow[]).map(toPairOption));
        setParentNameOptions((data.accountNames as AccountRow[]).map(toPairOption));
      } catch {
        if (!cancelled) notify.error("Failed to load the lookups");
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    branchSelectRef.current?.focus();
  }, []);

  useEffect(() => {
    if (focusTargetRef.current === "branch") branchSelectRef.current?.focus();
    if (focusTargetRef.current === "parent") parentSelectRef.current?.focus();
  }, [focusRequest]);

  const requestFocus = (target: "branch" | "parent") => {
    focusTargetRef.current = target;
    setFocusRequest((request) => request + 1);
  };

  // VB ValidateMe: returns the request, or null after showing the message
  const buildRequest = (): AgeingRequest | null => {
    const oneBranch = branchMode === "One Branch";
    const oneAccount = parentMode === "One GL Account";

    if (oneBranch && !branch) {
      notify.warning("Please select a 'Branch'");
      branchSelectRef.current?.focus();
      return null;
    }
    if (oneAccount && !parentId) {
      notify.warning("Please select a 'GL Account'");
      parentSelectRef.current?.focus();
      return null;
    }
    if (!asOnDate || !dayjs(asOnDate, DATE_FORMAT, true).isValid()) {
      notify.warning("Please select 'As On Date'");
      document.getElementById("dtpAsOnDate")?.focus();
      return null;
    }

    return {
      allBranches: !oneBranch,
      branchId: oneBranch ? (branch?.value ?? "") : "",
      allAccounts: !oneAccount,
      gAccountId: oneAccount ? parentId : "",
      asOnDate: asOnDate.replace(/-/g, "/"),
      ageingMode: ageingMode?.value === "DAYS" ? "Days" : "Month",
      postStatus: postStatus?.value === "UNPOSTED" ? 0 : postStatus?.value === "POSTED" ? 1 : 2,
      print0Bal: printZeroBalance?.value === "YES",
      balanceType: balanceType === "Debit" ? 0 : balanceType === "Credit" ? 1 : 2,
    };
  };

  // gets the .xlsx made by the server (null after an error message)
  const fetchExcel = async (request: AgeingRequest): Promise<Blob | null> => {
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

  // PRINT (VB cmdPrint_Click): validates, gets the report and shows the Print Preview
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
    setAsOnDate(TODAY);
    setAgeingMode(ageingModeOptions[0]);
    setPostStatus(postStatusOptions[0]);
    setPrintZeroBalance(yesNoOptions[1]);
    setBalanceType("All");
    setPreview(null);
    onClose?.();
  };

  // Alt+P prints, Alt+C closes; Esc closes the preview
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
      } else if (event.code === "KeyC") {
        event.preventDefault();
        handleClose();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    // the radio texts ("One GL Account", "Credit Balance Only") are longer than the usual 150 px label column: the whole
    // form gets a 184 px one (every panel and label ends at the same place), so all its boxes still line up
    <div className="w-full h-full bg-white flex justify-center items-start">
<div className="w-223">
    <ReportForm
      title="Ageing of Receivables"
      labelWidth={184}
      onKeyDown={handleEnterAsTab}
      cellFocus
      overlay={
        preview && (
        
  <ReportPreview
            showClose={false}
            html={buildHtml(preview.report)}
            fileBase={preview.fileBase}
            onPrint={() => printAgeingReceivablesReport(preview.report)}
            buildPdf={() => buildAgeingReceivablesPdf(preview.report)}
            fetchExcel={() => fetchExcel(preview.request)}
            onClose={() => setPreview(null)}
            width="350"
          />

       
        )
      }
    >
      {messageDialog}
      <BranchFilter
        mode={branchMode}
        onModeChange={(mode) => {
          setBranchMode(mode);
          if (mode === "One Branch") requestFocus("branch");
        }}
        options={branchOptions}
        value={branch}
        onChange={setBranch}
        selectRef={branchSelectRef}
      />

      <PairFilter
        name="GL Account"
        headingName="Account" // the list headings: Account ID / Account Name
        mode={parentMode}
        onModeChange={(mode) => {
          setParentMode(mode);
          setParentId("");
          if (mode === "One GL Account") requestFocus("parent");
        }}
        options={parentIdOptions}
        nameOptions={parentNameOptions}
        value={parentId}
        onChange={setParentId}
        firstSelectRef={parentSelectRef}
        // the same ID box width as every other ID + Name pair
        firstWidth={142}
        // the Name box ends where the Balance type panel at the right end of the form ends
        secondWidth={500}
      />

      <DateFilter label="As On Date" id="dtpAsOnDate" value={asOnDate} onChange={setAsOnDate} />

      <LabelSelectFilter
        label="Ageing Mode"
        id="lkpAgeingMode"
        options={ageingModeOptions}
        value={ageingMode}
        onChange={setAgeingMode}
      />

      {/* Post Status, and the Balance type at the right end of the same row */}
      <PostStatusFilter className="w-full -mt-8" options={postStatusOptions} value={postStatus} onChange={setPostStatus}>
        <div className="ml-auto">
          <RadioPanel id="rdgBalanceType" className="h-22.5 w-[var(--filter-panel,9.5rem)]">
            <CustomRadio
              name="rdgBalanceType"
              value="Debit"
              label="Debit Balance Only"
              checked={balanceType === "Debit"}
              onChange={() => setBalanceType("Debit")}
            />
            <CustomRadio
              name="rdgBalanceType"
              value="Credit"
              label="Credit Balance Only"
              checked={balanceType === "Credit"}
              onChange={() => setBalanceType("Credit")}
            />
            <CustomRadio
              name="rdgBalanceType"
              value="All"
              label="All"
              checked={balanceType === "All"}
              onChange={() => setBalanceType("All")}
            />
          </RadioPanel>
        </div>
      </PostStatusFilter>

    <div className="-mt-8">
        <LabelSelectFilter
        label="Print 0 Balance"
        id="lkpPrint0Balance"
        options={yesNoOptions}
        value={printZeroBalance}
        onChange={setPrintZeroBalance}
      />
    </div>

      <ReportPrintRow onPrint={() => void handlePrint()} disabled={printing} />
    </ReportForm></div></div>
  );
};

export default RptAgeingReceivablesPage;
