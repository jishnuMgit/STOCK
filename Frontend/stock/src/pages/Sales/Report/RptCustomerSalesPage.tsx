import React, { useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import type { PairSelectOption } from "../../../components/common/CustomLinkedPairSelect";
import { CustomRadio, RadioPanel } from "../../../components/common/ReportFormParts";
import ReportPreview from "../../../components/common/ReportPreview";
import {
  BranchFilter,
  FilterRow,
  PairFilter,
  PeriodFilter,
  PostStatusFilter,
  ReportForm,
  ReportPrintRow,
} from "../../../components/common/ReportFilters";
import { buildCustomerSalesPdf } from "../../../components/Sales/Report/RptCustomerSales/RptCustomerSalesPdf";
import {
  buildHtml,
  printCustomerSalesReport,
  type PrintReport,
} from "../../../components/Sales/Report/RptCustomerSales/RptCustomerSalesRpt";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useAltShortcuts } from "../../../hooks/useAltShortcuts";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useInitialFocus } from "../../../hooks/useInitialFocus";
import { useMessageModal } from "../../../hooks/useMessageModal";

// Customer Sales (the old rptCustomerSales form), laid out with the common template of the report forms
// (components/common/ReportFilters.tsx), like every other report page. The server: /RptCustomerSales
// (dbo.sp_rptcustomersales).

dayjs.extend(customParseFormat);

type Option = { value: string; label: string };

const DATE_FORMAT = "DD-MM-YYYY";

const api = import.meta.env.VITE_API_URL;

// the old cboPostStatus: 0 Not Posted, 1 Posted, 2 All (the form starts on All)
const postStatusOptions: Option[] = [
  { value: "ALL", label: "All" },
  { value: "POSTED", label: "Posted" },
  { value: "UNPOSTED", label: "Not Posted" },
];
const POST_STATUS_CODE: Record<string, 0 | 1 | 2> = { UNPOSTED: 0, POSTED: 1, ALL: 2 };

// the check boxes at the right end of a row (Order By Amount, Cash)
const SideCheckbox: React.FC<{
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ id, label, checked, onChange }) => (
  <label
    htmlFor={id}
    className="flex h-7.5 cursor-pointer items-center gap-2 rounded-sm border border-gray-300 bg-white px-2 text-[14px] whitespace-nowrap text-[#172b43] select-none focus-within:outline-2 focus-within:outline-offset-0 focus-within:outline-green-600"
  >
    <input
      id={id}
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      className="h-4 w-4 accent-[#4ade80]"
    />
    {label}
  </label>
);

type RptCustomerSalesPageProps = {
  onClose?: () => void;
};

const RptCustomerSalesPage: React.FC<RptCustomerSalesPageProps> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  // Enter moves on like Tab; the box the cursor is in is outlined
  const handleEnterAsTab = useEnterAsTab();

  // the lookups have been asked for (found or not): the cursor can start
  const [lookupsLoaded, setLookupsLoaded] = useState(false);

  const [branchMode, setBranchMode] = useState("One Branch"); // rdgBranch
  const [branch, setBranch] = useState<Option | null>(null); // lkpBranch
  const [orderByAmount, setOrderByAmount] = useState(false); // chkOrderByAmount

  // the branches the logged-in user has a right to, and the user's default branch
  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [defaultBranch, setDefaultBranch] = useState<Option | null>(null);

  // the old form starts on All Customer, a credit customer (Cash not ticked)
  const [customerMode, setCustomerMode] = useState("All Customers"); // rdgCustomer
  const [customerId, setCustomerId] = useState(""); // lkpCustomerID / lkpCustomerName
  const [cash, setCash] = useState(false); // chkCash

  // the old form starts on All Item
  const [itemMode, setItemMode] = useState("All Items"); // rdgItem
  const [itemId, setItemId] = useState(""); // lkpItemID / lkpItemName
  const [fromItem, setFromItem] = useState(""); // lkpFromItem
  const [toItem, setToItem] = useState(""); // lkpToItem

  // the period (starts as today)
  const [fromDate, setFromDate] = useState(dayjs().format(DATE_FORMAT)); // dtpFromDate
  const [toDate, setToDate] = useState(dayjs().format(DATE_FORMAT)); // dtpToDate
  const [postStatus, setPostStatus] = useState<Option | null>(postStatusOptions[0]); // lkpPostStatus
  const [reportType, setReportType] = useState("Summary2"); // rdgDetOrSum: the old form starts on Summary2
  const [cashOrCredit, setCashOrCredit] = useState("Cash"); // rdgCash: Summary1 only

  // the credit customers, and the items of every branch (one row per branch and item)
  const [customerRows, setCustomerRows] = useState<{ lkpCustomerID: string; txtCustomerName: string }[]>([]);
  const [itemRows, setItemRows] = useState<{ lkpBranch: string; lkpItemID: string; txtItemName: string }[]>([]);

  useEffect(() => {
    const loadLookups = async () => {
      try {
        const response = await fetch(`${api}/RptCustomerSales/lookups`, { credentials: "include" });
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load the Branches");
          return;
        }

        const options: Option[] = (result.branches || []).map(
          (row: { lkpBranch: string; txtBranchName: string }) => ({ value: row.lkpBranch, label: row.txtBranchName }),
        );
        const initial = options.find((option) => option.value === result.lkpDefaultBranch) ?? null;

        setBranchOptions(options);
        setDefaultBranch(initial);
        setBranch(initial);
        setCustomerRows(result.customers || []);
        setItemRows(result.items || []);
      } catch (error: unknown) {
        console.error("rptCustomerSales lookups error:", error);
        notify.error("Cannot connect to the Customer Sales API.");
      }
    };

    loadLookups().finally(() => setLookupsLoaded(true));
  }, []);

  // the customer boxes: one list, "ID | Name" in the ID box and "Name | ID" in the Name box
  const customerPairOptions = useMemo<PairSelectOption[]>(
    () => customerRows.map((row) => ({ value: row.lkpCustomerID, firstLabel: row.lkpCustomerID, secondLabel: row.txtCustomerName })),
    [customerRows],
  );

  // the items of the chosen branch (One Branch), or every item once (All Branch) - the old FillItemCombos
  const branchItems = useMemo(() => {
    const rows = branchMode === "One Branch" && branch ? itemRows.filter((row) => row.lkpBranch === branch.value) : itemRows;
    const seen = new Set<string>();

    return rows.filter((row) => {
      if (seen.has(row.lkpItemID)) return false;
      seen.add(row.lkpItemID);
      return true;
    });
  }, [itemRows, branchMode, branch]);

  const itemPairOptions = useMemo<PairSelectOption[]>(
    () => branchItems.map((row) => ({ value: row.lkpItemID, firstLabel: row.lkpItemID, secondLabel: row.txtItemName })),
    [branchItems],
  );

  // an item that the chosen branch does not trade is cleared
  useEffect(() => {
    const has = (id: string) => !id || branchItems.some((row) => row.lkpItemID === id);
    if (!has(itemId)) setItemId("");
    if (!has(fromItem)) setFromItem("");
    if (!has(toItem)) setToItem("");
  }, [branchItems]);

  // the Print Preview: the report the server sent, the name of the file, and what it was made from
  // (the Excel file is made from the same values)
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    params: Record<string, unknown>;
  } | null>(null);
  const [printing, setPrinting] = useState(false);

  // what the server takes: the element ids of the page, the radios as their codes
  const buildParams = () => {
    const toIso = (value: string) =>
      dayjs(value, DATE_FORMAT, true).isValid() ? dayjs(value, DATE_FORMAT).format("YYYY-MM-DD") : "";
    const oneCustomer = customerMode === "One Customer";

    return {
      rdgBranch: branchMode === "One Branch" ? 0 : 1,
      lkpBranch: branchMode === "One Branch" ? (branch?.value ?? "") : "",
      chkOrderByAmount: orderByAmount,
      rdgCustomer: oneCustomer ? 0 : 1,
      lkpCustomerID: oneCustomer ? customerId : "", // with Cash too: the same customer list
      chkCash: cash, // ticked = only the cash bills (of the one customer / of all customers)
      rdgItem: itemMode === "One Item" ? 0 : itemMode === "Range Item" ? 1 : 2,
      lkpItemID: itemMode === "One Item" ? itemId : "",
      lkpFromItem: itemMode === "Range Item" ? fromItem : "",
      lkpToItem: itemMode === "Range Item" ? toItem : "",
      dtpFromDate: toIso(fromDate),
      dtpToDate: toIso(toDate),
      lkpPostStatus: POST_STATUS_CODE[postStatus?.value ?? "ALL"] ?? 2,
      rdgDetOrSum: reportType === "Detailed" ? 0 : reportType === "Summary1" ? 1 : 2,
      rdgCash: cashOrCredit === "Cash" ? 0 : 1,
    };
  };

  // Print (the old cmdPrint): the checks of the old form (ValidateMe), then the server sends the report and the
  // Print Preview opens (Print = the browser's print window, Download = Excel / PDF)
  const handlePrint = async () => {
    if (printing || preview) return;

    const warn = (message: string, id: string) => {
      notify.warning(message);
      document.getElementById(id)?.focus();
    };

    const params = buildParams();

    if (params.rdgBranch === 0 && !params.lkpBranch) return warn("Please select 'Branch'", "lkpBranch");

    if (params.rdgCustomer === 0) {
      if (!params.lkpCustomerID) return warn("Please select 'Customer ID'", "lkpCustomerID");
    }

    if (params.rdgItem === 0 && !params.lkpItemID) return warn("Please select 'Item ID'", "lkpItemID");
    if (params.rdgItem === 1) {
      if (!params.lkpFromItem) return warn("Please select 'Item ID From'", "lkpFromItem");
      if (!params.lkpToItem) return warn("Please select 'Item ID To'", "lkpToItem");
    }

    if (!params.dtpFromDate) return warn("Please enter 'From Date'", "dtpFromDate");
    if (!params.dtpToDate) return warn("Please enter 'To Date'", "dtpToDate");
    if (params.dtpFromDate > params.dtpToDate) {
      return warn("'To Date' should be greater than 'From Date'", "dtpToDate");
    }

    setPrinting(true);

    try {
      const response = await fetch(`${api}/RptCustomerSales/print`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.warning(result.message || "The Customer Sales report could not be printed.");
        if (result.field) document.getElementById(result.field)?.focus();
        return;
      }

      setPreview({ report: result.report, fileBase: result.fileBase, params });
    } catch (error: unknown) {
      console.error("rptCustomerSales print error:", error);
      notify.error("Cannot connect to the Customer Sales API.");
    } finally {
      setPrinting(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    const response = await fetch(`${api}/RptCustomerSales/excel`, {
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

  const handleClose = () => {
    setBranchMode("One Branch");
    setBranch(defaultBranch);
    setOrderByAmount(false);
    setCustomerMode("All Customers");
    setCustomerId("");
    setCash(false);
    setItemMode("All Items");
    setItemId("");
    setFromItem("");
    setToItem("");
    setFromDate(dayjs().format(DATE_FORMAT));
    setToDate(dayjs().format(DATE_FORMAT));
    setPostStatus(postStatusOptions[0]);
    setReportType("Summary2");
    setCashOrCredit("Cash");
    onClose?.();
  };

  // the cursor starts on the Branch box
  useInitialFocus(lookupsLoaded, "lkpBranch");

  // Alt+P -> Print, Alt+C -> Close (the underlined letters on the buttons)
  useAltShortcuts({
    p: handlePrint,
    c: handleClose,
  });

  // Ctrl+P -> Print (the old forms' Ctrl+P). With the Print Preview open it prints the report that is shown.
  useCtrlShortcuts({
    p: () => (preview ? printCustomerSalesReport(preview.report) : handlePrint()),
  });

  return (
      <div className="w-full min-h-full bg-white flex justify-center items-start">
<div className="w-197">
    <ReportForm
      title="Customer Sales"
      onKeyDown={handleEnterAsTab}
      cellFocus
      overlay={
        // the Print Preview (after Print)
        preview && (
          <ReportPreview
            showClose={false}
            html={buildHtml(preview.report)}
            fileBase={preview.fileBase}
            onPrint={() => printCustomerSalesReport(preview.report)}
            buildPdf={() => buildCustomerSalesPdf(preview.report)}
            fetchExcel={fetchExcel}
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
        aside={
          <SideCheckbox
            id="chkOrderByAmount"
            label="Order By Amount"
            checked={orderByAmount}
            onChange={setOrderByAmount}
          />
        }
      />

      <PairFilter
        name="Customer"
        mode={customerMode}
        onModeChange={(mode) => {
          // the old form clears the customer and unticks Cash when the choice changes
          setCustomerMode(mode);
          setCustomerId("");
          setCash(false);
              }}
        options={customerPairOptions}
        value={customerId}
        onChange={setCustomerId}
        // the same ID box width as every other ID + Name pair; the Name box is a little narrower (380 px) so that Cash
        // still fits at the right end of the row
        firstWidth={190}
        secondWidth={380}
      />

{/* Cash: ticked = only the cash bills (of the one customer picked in the same list / of all customers); not ticked on
    All Customer = cash + credit */}
<div className="mt-0 absolute right-3">
  <SideCheckbox
    id="chkCash"
    label="Cash"
    checked={cash}
    onChange={(checked) => {
      // the customer list stays the same; the customer picked stays
      setCash(checked);
    }}
  />

</div>
      <PairFilter
        name="Item"
        mode={itemMode}
        onModeChange={(mode) => {
          setItemMode(mode);
          setItemId("");
          setFromItem("");
          setToItem("");
        }}
        options={itemPairOptions}
        value={itemId}
        onChange={setItemId}
        firstWidth={190}
        secondWidth={380}
        range={{ from: fromItem, to: toItem, onFromChange: setFromItem, onToChange: setToItem }}
      />

      <PeriodFilter
        from={fromDate}
        to={toDate}
        onFromChange={setFromDate}
        onToChange={setToDate}
      />

      <PostStatusFilter options={postStatusOptions} value={postStatus} onChange={setPostStatus} />

      {/* Report type (Summary1: and Cash / Credit at the right end of the row, as the old rdgCash) */}
      <FilterRow
        className="w-full"
        panel={
          <RadioPanel id="rdgReportType" className="h-22.5 w-38">
            <CustomRadio
              name="rdgReportType"
              value="Detailed"
              label="Detailed"
              checked={reportType === "Detailed"}
              onChange={() => setReportType("Detailed")}
            />
            <CustomRadio
              name="rdgReportType"
              value="Summary1"
              label="Summary1"
              checked={reportType === "Summary1"}
              onChange={() => setReportType("Summary1")}
            />
            <CustomRadio
              name="rdgReportType"
              value="Summary2"
              label="Summary2"
              checked={reportType === "Summary2"}
              onChange={() => setReportType("Summary2")}
            />
          </RadioPanel>
        }
      >
        {reportType === "Summary1" && (
          <div className="flex justify-end">
            <RadioPanel id="rdgCash" className="h-17.5 w-28">
              <CustomRadio
                name="rdgCash"
                value="Cash"
                label="Cash"
                checked={cashOrCredit === "Cash"}
                onChange={() => setCashOrCredit("Cash")}
              />
              <CustomRadio
                name="rdgCash"
                value="Credit"
                label="Credit"
                checked={cashOrCredit === "Credit"}
                onChange={() => setCashOrCredit("Credit")}
              />
            </RadioPanel>
          </div>
        )}
      </FilterRow>

      <ReportPrintRow onPrint={handlePrint} />
    </ReportForm></div></div>
  );
};

export default RptCustomerSalesPage;
