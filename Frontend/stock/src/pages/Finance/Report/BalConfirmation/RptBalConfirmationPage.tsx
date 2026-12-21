import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import React, { useEffect, useMemo, useState } from "react";
import CustomLinkedPairSelect, { type PairSelectOption } from "../../../../components/common/CustomLinkedPairSelect";
import ReportPreview from "../../../../components/common/ReportPreview";
import { buildBalConfirmationPdf } from "../../../../components/Finance/Report/RptBalConfirmation/RptBalConfirmationPdf";
import {
  buildHtml,
  printBalConfirmationReport,
  type PrintReport,
} from "../../../../components/Finance/Report/RptBalConfirmation/RptBalConfirmationRpt";
import { CustomRadio, RadioPanel, useReportCellFocus } from "../../../../components/common/ReportFormParts";
import {
  DateFilter,
  FILTER_GAP,
  FilterRow,
  ReportForm,
  ReportPrintRow,
} from "../../../../components/common/ReportFilters";
import { useAdvanceAfterSelect } from "../../../../hooks/useAdvanceAfterSelect";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";

// Balance Confirmation - laid out with the common template of the report forms (components/common/ReportFilters.tsx).
// One Customer: Customer ID / Name boxes (customers = tblAccountCS, fcs = 'C', the lookup of Statement of Account).
// All Customers: no boxes. One GL Account: GL Account ID / Name boxes (the lookup of Receivables / Ageing of Receivables).
// Print validates, asks the server (POST /RptBalConfirmation/print, dbo.sp_rptcustbalance) and shows the Print Preview
// (Print = printer, Download = PDF).

dayjs.extend(customParseFormat);

type Mode = "One Customer" | "All Customers" | "One GL Account";

const DATE_FORMAT = "DD-MM-YYYY";
const API_URL = import.meta.env.VITE_API_URL;

type AccountRow = { accountId: string; accountName: string };

const apiFetch = (url: string, init: RequestInit = {}) => {
  const coId = localStorage.getItem("PstrCoID") ?? "";
  const userId = localStorage.getItem("PstrUserID") ?? "";
  const sep = url.includes("?") ? "&" : "?";
  return fetch(`${url}${sep}coId=${encodeURIComponent(coId)}&userId=${encodeURIComponent(userId)}`, {
    credentials: "include",
    ...init,
  });
};

// the pair of boxes: a small component of its own, because the green outline (useReportCellFocus) only works inside ReportForm
const PairBoxes: React.FC<{
  kind: string; // "Customer" | "GL Account": the list headings
  idPrefix: string; // "Customer" -> lkpCustomerID / lkpCustomerName
  options: PairSelectOption[]; // { value: id, firstLabel: id, secondLabel: name }
  nameOptions: PairSelectOption[]; // the same records in the order of the Name box
  value: string;
  onChange: (id: string) => void;
}> = ({ kind, idPrefix, options, nameOptions, value, onChange }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  const firstId = `lkp${idPrefix}ID`;
  const secondId = `lkp${idPrefix}Name`;

  return (
    <div
      className="mt-1.5 w-fit max-w-full"
      // Enter on a closed box moves on; from the ID box it skips the Name box
      onKeyDown={(event) =>
        advanceOnEnter(event, (event.target as HTMLElement).id === firstId ? [secondId] : undefined)
      }
    >
      <CustomLinkedPairSelect
        // a new list for each kind: the boxes start empty again
        key={kind}
        firstInputId={firstId}
        secondInputId={secondId}
        options={options}
        secondOptions={nameOptions}
        firstValue={value || null}
        secondValue={value || null}
        firstHeader={`${kind} ID`}
        secondHeader={`${kind} Name`}
        firstWidth={142}
        secondWidth={500}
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

type RptBalConfirmationPageProps = {
  onClose?: () => void;
};

const RptBalConfirmationPage: React.FC<RptBalConfirmationPageProps> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const handleEnterAsTab = useEnterAsTab();

  const [mode, setMode] = useState<Mode>("One Customer");

  // lookups: { value: id, firstLabel: id, secondLabel: name }
  const [customerOptions, setCustomerOptions] = useState<PairSelectOption[]>([]);
  const [glOptions, setGlOptions] = useState<PairSelectOption[]>([]);

  // selections (only the one of the chosen mode is kept)
  const [customerId, setCustomerId] = useState("");
  const [glAccountId, setGlAccountId] = useState("");
  const [asOnDate, setAsOnDate] = useState(""); // DD-MM-YYYY

  const [printing, setPrinting] = useState(false);
  // print preview: shown after Print
  const [preview, setPreview] = useState<{ report: PrintReport; fileBase: string } | null>(null);

  const isCustomer = mode === "One Customer";
  const isGl = mode === "One GL Account";

  // the Name box's list: in the order of the names
  const byName = (list: PairSelectOption[]) =>
    [...list].sort((a, b) => a.secondLabel.localeCompare(b.secondLabel, undefined, { sensitivity: "base" }));
  const customerNameOptions = useMemo(() => byName(customerOptions), [customerOptions]);
  const glNameOptions = useMemo(() => byName(glOptions), [glOptions]);

  // the lookups: customers (tblAccountCS, fcs = 'C') as in Statement of Account; GL accounts as in Receivables
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [c, g] = await Promise.all([
          apiFetch(`${API_URL}/RptSOA/accounts?type=C`).then((r) => r.json()),
          apiFetch(`${API_URL}/RptAgeingReceivables/lookups`).then((r) => r.json()),
        ]);
        if (cancelled) return;
        if (c.success) {
          const names = new Map<string, string>(
            (c.names as { value: string; label: string }[]).map((n) => [n.value, n.label]),
          );
          setCustomerOptions(
            (c.ids as { value: string }[]).map((o) => ({
              value: o.value,
              firstLabel: o.value,
              secondLabel: names.get(o.value) ?? "",
            })),
          );
        } else notify.error(c.message || "Could not load the customers");
        if (g.success) {
          setGlOptions(
            (g.accountIds as AccountRow[]).map((r) => ({
              value: r.accountId,
              firstLabel: r.accountId,
              secondLabel: r.accountName,
            })),
          );
        } else notify.error(g.message || "Could not load the GL Accounts");
      } catch {
        if (!cancelled) notify.error("Could not load the lookups");
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // the cursor starts in the Customer ID box on loading
  useEffect(() => {
    document.getElementById("lkpCustomerID")?.focus();
  }, []);

  // switching clears the other selections, so no stale value is sent
  const changeMode = (m: Mode) => {
    setMode(m);
    setCustomerId("");
    setGlAccountId("");
    window.setTimeout(
      () =>
        document
          .getElementById(
            m === "All Customers" ? "dtpAsOnDate" : m === "One GL Account" ? "lkpGLAccountID" : "lkpCustomerID",
          )
          ?.focus(),
      0,
    );
  };

  const handleClose = () => onClose?.();

  const validate = (): string | null => {
    if (isCustomer && !customerId) return "Please select a 'Customer'";
    if (isGl && !glAccountId) return "Please select a 'GL Account'";
    if (!asOnDate || !dayjs(asOnDate, DATE_FORMAT, true).isValid()) return "Please select 'As on Date'";
    return null;
  };

  const handlePrint = async () => {
    if (printing || preview) return;

    const problem = validate();
    if (problem) {
      notify.warning(problem);
      return;
    }

    // what the server receives: One Customer the customer; One GL Account the GL account; All Customers no id
    const request = {
      mode: isCustomer ? "customer" : isGl ? "gl" : "all",
      customerId: isCustomer ? customerId : "",
      glAccountId: isGl ? glAccountId : "",
      asOnDate: asOnDate.replace(/-/g, "/"), // DD-MM-YYYY -> DD/MM/YYYY
    };

    setPrinting(true);
    try {
      const res = await apiFetch(`${API_URL}/RptBalConfirmation/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        notify.error(data.message || "Could not prepare the report");
        return;
      }

      setPreview({ report: data.report, fileBase: data.fileBase });
    } catch {
      notify.error("Could not prepare the report");
    } finally {
      setPrinting(false);
    }
  };

  // Alt+P prints, Escape closes (the preview first). Re-attached every render so it always sees the latest state.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (preview) {
        if (event.key === "Escape") setPreview(null);
        return;
      }
      if (event.key === "Escape") {
        handleClose();
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyP") {
        event.preventDefault();
        void handlePrint();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="w-full min-h-full bg-white flex justify-center items-start">
      <div className="w-214">
        <ReportForm
          title="Balance Confirmation"
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            // the Print Preview (after Print)
            preview && (
              <ReportPreview
                showClose={false}
                showExcel={false} // the report has no Excel file
                html={buildHtml(preview.report)}
                fileBase={preview.fileBase}
                onPrint={() => printBalConfirmationReport(preview.report)}
                buildPdf={() => buildBalConfirmationPdf(preview.report)}
                fetchExcel={async () => null}
                onClose={() => setPreview(null)}
              />
            )
          }
        >
          {messageDialog}

          {/* One Customer / All Customers / One GL Account, with the ID and Name boxes beside it */}
          <FilterRow
            panel={
              <RadioPanel id="rdgCustomer" className="h-18.5 gap-1 w-[var(--filter-panel,9.5rem)]">
                <CustomRadio name="rdgMode" value="One Customer" label="One Customer"
                  checked={isCustomer} onChange={() => changeMode("One Customer")} />
                <CustomRadio name="rdgMode" value="All Customers" label="All Customers"
                  checked={mode === "All Customers"} onChange={() => changeMode("All Customers")} />
              </RadioPanel>
            }
          >
            {isCustomer && (
              <PairBoxes kind="Customer" idPrefix="Customer" options={customerOptions}
                nameOptions={customerNameOptions} value={customerId} onChange={setCustomerId} />
            )}
          </FilterRow>

          {/* One GL Account: a radio of its own, in its own row */}
          <FilterRow
            panel={
              <RadioPanel id="rdgGLAccount" className="h-10 gap-1 w-[var(--filter-panel,9.5rem)]">
                <CustomRadio name="rdgMode" value="One GL Account" label="One GL Account"
                  checked={isGl} onChange={() => changeMode("One GL Account")} />
              </RadioPanel>
            }
          >
            {isGl && (
              <PairBoxes kind="GL Account" idPrefix="GLAccount" options={glOptions}
                nameOptions={glNameOptions} value={glAccountId} onChange={setGlAccountId} />
            )}
          </FilterRow>

          <DateFilter label="As on Date" id="dtpAsOnDate" value={asOnDate} onChange={setAsOnDate} />

          <ReportPrintRow onPrint={() => void handlePrint()} disabled={printing}>
            <button type="button" onClick={handleClose} className="btn-style">
              Close
            </button>
          </ReportPrintRow>
        </ReportForm>
      </div>
    </div>
  );
};

export default RptBalConfirmationPage;
