import { Plus } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import type {
  CashSupplier,
  PurchaseHeader,
  PurchaseExpenseRow,
} from "../../../hooks/Purchase/Transaction/usePurchaseInvoice";
import type { MiscSupplierData } from "./PurchaseInoviceMiscsup";
import PurchaseInoviceMiscsup from "./PurchaseInoviceMiscsup";
import { createPortal } from "react-dom";
import PurchaseExpense from "./PurchaseInvoiceExpense";
import CommonTableSelect from "../../common/CommonTableSelect";
import MiscListModal from "../../common/MiscListModal";
import { usePurchaseInvoice } from "../../../hooks/Purchase/Transaction/usePurchaseInvoice";
import { useWindowActiveRef } from "../../Mdi/WindowContext";

type Option = { value: string; label: string; name?: string };

const makeOptions = (values: string[]): Option[] =>
  values.map((value) => ({ value, label: value }));

/* Fallback options until the lookup endpoints load. */
const defaultBranchOptions = makeOptions(["OFFICE"]);
const defaulttypeOptions: Option[] = [
  { value: "C", label: "C", name: "CASH" },
  { value: "R", label: "R", name: "CREDIT" },
];
const defaultCurrencyOptions = makeOptions(["SAR"]);
const branchColumns = [
  { key: "label", label: "Branch" },
  { key: "value", label: "ID", width: "50px" },
];
const invoiceTypeColumns = [
  { key: "label", label: "ID", width: "70px" },
  { key: "name", label: "Name" },
];
const labelColumn = [{ key: "label", label: "Name" }];

/* Linked ID / Name selects: the ID box lists "ID | Name", the Name box lists "Name | ID"; one is searched by ID and the
   other by name. */
const supplierIdColumns = [
  { key: "label", label: "Supplier ID", width: "120px" },
  { key: "name", label: "Supplier Name" },
];
// the Name box lists the name first, then the ID (the ID box lists the ID first)
const supplierNameColumns = [
  { key: "label", label: "Supplier Name" },
  { key: "id", label: "Supplier ID", width: "120px" },
];
const miscIdColumns = [
  { key: "label", label: "Misc. Sup. ID", width: "120px" },
  { key: "name", label: "Misc. Sup. Name" },
];
const miscNameColumns = [
  { key: "label", label: "Misc. Sup. Name" },
  { key: "id", label: "Misc. Sup. ID", width: "120px" },
];

/* same records, but the visible label is the name (value stays the ID) */
const toNameOptions = (options: Option[]) =>
  options.map((o) => ({ value: o.value, label: o.name ?? o.label, id: o.value }));

const pick = (options: Option[], value: string): Option | null =>
  options.find((o) => o.value === value) ?? null;

const labelClass = "shrink-0 whitespace-nowrap text-[14px] text-[#263449]";

const FIELD_ORDER = [
  "lkpBranch",
  "txtDocNo",
  "lkpType",
  "dtpDate",
  "txtPONo",
  "lkpSupplierID",
  "lkpSupplierName",
  "lkpMiscSup",
  "lkpMiscSupID",
  "lkpMiscSupName",
  "lkpCurrency",
  "txtCurrencyRate",
  "txtSupInvoiceNo",
  "dtpSupInvoiceDate",
];

interface Props {
  header: PurchaseHeader;
  onChange: <K extends keyof PurchaseHeader>(
    field: K,
    value: PurchaseHeader[K],
  ) => void;
  onDocNoBlur: () => void;
  totalSupplierAmt: number;
  lookups?: {
    branches?: Option[];
    invoiceTypes?: Option[]; // C / R from dbo.getpurchasestockparam
    supplierIds?: Option[];
    supplierNames?: Option[];
    currencies?: Option[];
  };
  isMiscSupplier?: boolean; // selected supplier's Misc flag (tblaccountcs.fmisc)
  miscSuppliers?: CashSupplier[];
  onMiscSupplierSaved?: (data: MiscSupplierData) => void | Promise<void>;
  onCalcUnitCost?: () => void;
  expenseRows: PurchaseExpenseRow[];
  onExpenseSave: (rows: PurchaseExpenseRow[]) => void;
}

const PurchaseForm: React.FC<Props> = ({
  header,
  onChange,
  onDocNoBlur,
  lookups,
  isMiscSupplier = false,
  miscSuppliers = [],
  onMiscSupplierSaved,
  onCalcUnitCost,
  expenseRows,
  onExpenseSave,
}) => {
  const { fetchCashSuppliers } = usePurchaseInvoice();
  const [miscListOpen, setMiscListOpen] = useState(false);
  const [miscAddOpen, setMiscAddOpen] = useState(false);
  const [miscRefresh, setMiscRefresh] = useState(0);

  // Sup. Amount SAR = Sup. Amount x Currency Rate (empty / invalid = 0).
  // Not rounded here; only the display is cut to 4 decimals.
  const supSar = (() => {
    const amt = Number(header.supAmount);
    const rate = Number(header.currencyRate);
    return (Number.isFinite(amt) ? amt : 0) * (Number.isFinite(rate) ? rate : 0);
  })();

  // Misc. Sup. ID menu ends where the Misc. Sup. Name box ends
  const miscRowRef = useRef<HTMLDivElement>(null);
  const [miscMenuWidth, setMiscMenuWidth] = useState(0);
  useEffect(() => {
    const el = miscRowRef.current;
    if (!el) return;
    const update = () => setMiscMenuWidth(Math.round(el.getBoundingClientRect().width));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Supplier ID menu ends where the Supplier Name box ends (content width,
  // without the right padding that lines it up with the Misc. Sup. + button)
  const supRowRef = useRef<HTMLDivElement>(null);
  const [supMenuWidth, setSupMenuWidth] = useState(0);
  useEffect(() => {
    const el = supRowRef.current;
    if (!el) return;
    const update = () => {
      const pr = parseFloat(getComputedStyle(el).paddingRight) || 0;
      setSupMenuWidth(Math.round(el.getBoundingClientRect().width - pr));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const branchOptions = lookups?.branches ?? defaultBranchOptions;
  const typeOptions = lookups?.invoiceTypes ?? defaulttypeOptions;
  const supplierOptions = lookups?.supplierIds ?? [];
  const supplierNameOptions = lookups?.supplierNames ?? [];
  const currencyOptions = lookups?.currencies ?? defaultCurrencyOptions;
  const supplierNameSelectOptions = supplierNameOptions.length
    ? supplierNameOptions.map((o) => ({
      value: o.value,
      label: o.label,
      id: o.value,
    }))
    : toNameOptions(supplierOptions);

  /* Cash invoice: the supplier account is fixed (the branch's cash purchase
     account), so Supplier ID / Name are locked, like the VB form. */
  // const isCash = header.invoiceType === "C";

  /* Misc. ID and Misc. Name come from the same records (cash suppliers) */
  const miscIdOptions: Option[] = miscSuppliers.map((m) => ({
    value: m.id,
    label: m.id,
    name: m.name,
  }));
  const miscNameOptions = toNameOptions(miscIdOptions);

  /* menus render in document.body so the form never clips them */
  const portalTarget =
    typeof document !== "undefined" ? document.body : undefined;

  const docNoRef = useRef<HTMLInputElement>(null);

  /* cursor starts in Entry No. when the page loads */
  useEffect(() => {
    docNoRef.current?.focus();
  }, []);

  /* focus the next (or previous) enabled field in FIELD_ORDER */
  const focusField = (fromId: string, step: 1 | -1): boolean => {
    const index = FIELD_ORDER.indexOf(fromId);
    for (let i = index + step; i >= 0 && i < FIELD_ORDER.length; i += step) {
      const el = document.getElementById(
        FIELD_ORDER[i],
      ) as HTMLInputElement | null;

      if (el && !el.disabled) {
        el.focus();
        if (el.type === "text") el.select();
        return true;
      }
    }
    return false;
  };

  /* after the last field, Enter jumps into the item table below the form */
  const focusTable = (section: HTMLElement) => {
    section.nextElementSibling
      ?.querySelector<HTMLElement>("input:not([disabled])")
      ?.focus();
  };

  /* Enter / Tab -> next field, Shift+Enter / Shift+Tab -> previous field */
  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Enter" && e.key !== "Tab") return;

    const target = e.target as HTMLElement;
    if (!e.currentTarget.contains(target) || target.tagName !== "INPUT") return;
    if (!FIELD_ORDER.includes(target.id)) return;

    const step = e.shiftKey ? -1 : 1;
    const section = e.currentTarget;

    // Enter that just picked an option from an open dropdown:
    // wait one tick so fields enabled by that choice (Misc. Sup. Yes) are ready
    const pickedOption =
      e.key === "Enter" &&
      e.defaultPrevented &&
      target.getAttribute("aria-expanded") === "true";

    if (pickedOption) {
      setTimeout(() => {
        if (!focusField(target.id, step) && step === 1) focusTable(section);
      }, 0);
      return;
    }

    if (e.defaultPrevented) return;

    if (focusField(target.id, step)) {
      e.preventDefault();
      return;
    }

    if (e.key === "Enter" && step === 1) {
      e.preventDefault();
      focusTable(section);
    }
  };

  /* Supplier ID and Supplier Name are one account: set both together */
  const handleSupplierChange = (accountId: string) => {
    const name =
      supplierOptions.find((o) => o.value === accountId)?.name ??
      supplierNameOptions.find((o) => o.value === accountId)?.label ??
      "";
    onChange("supplierId", accountId);
    onChange("supplierName", name);
    // a different supplier: the previous Misc. Sup. no longer applies
    if (accountId !== header.supplierId) onChange("miscSupId", "");
  };

  /* Misc. ID and Misc. Name are one record: set both plus the VAT no. */
  const handleMiscChange = (id: string) => {
    const m = miscSuppliers.find((x) => x.id === id);
    onChange("miscSupId", id);
    onChange("supplierName", m?.name ?? "");
    onChange("vatNo", m?.vatNo ?? "");
  };

  const windowActive = useWindowActiveRef();
  useEffect(() => {
    if (!expenseOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (e.key === "Escape") setExpenseOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expenseOpen]);

  return (
    <section
      onKeyDown={handleKeyDown}
      className="flex flex-col gap-y-2 px-3.5 pb-2 pt-3.5"
    >
      <div className="flex flex-col items-start gap-y-3 xl:flex-row">
      {/* ==================================================
          GROUP 1
          Branch, P.O. No.
      ================================================== */}
      <div
        id="purchase-left-group"
        className="flex w-full min-w-0 flex-col gap-2 pr-7 xl:w-82 xl:shrink-0"
      >
        {/* Branch */}
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor="lkpBranch" className={`${labelClass} w-18`}>
            Branch
          </label>
          <div className="w-55 max-w-full shrink-0">
            <CommonTableSelect
              inputId="lkpBranch"
              options={branchOptions}
              value={pick(branchOptions, header.brId)}
              onChange={(o) => onChange("brId", o?.value ?? "")}
              columns={branchColumns}
              width="100%"
              menuWidth="calc(100% + 51px)"
              menuPortalTarget={portalTarget}
              isClearable={false}
              controlFontSize="14px"
              headerFontSize="12px"
              isSearchable
            />
          </div>
        </div>

        {/* P.O. No. */}
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor="txtPONo" className={`${labelClass} w-18`}>
            P.O. No.
          </label>
          <input
            id="txtPONo"
            value={header.poNo}
            onChange={(e) => onChange("poNo", e.target.value)}
            className="input-style min-w-0"
          />
        </div>

      </div>



      <div
        id="purchase-right-group"
        className="grid w-full min-w-0  grid-cols-1 gap-y-2 xl:w-auto xl:flex-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,2.15fr)]"
      >
        {/* Row 1, left: Entry No. */}
        <div
          id="purchase-middle-group"
          className="flex min-w-0 items-center gap-3 pr-2"
        >
          <label htmlFor="txtDocNo" className={`${labelClass} w-28`}>
            Entry No.
          </label>
          <input
            id="txtDocNo"
            ref={docNoRef}
            value={header.docNo}
            onChange={(e) => onChange("docNo", e.target.value)}
            onBlur={onDocNoBlur}
            className="input-style min-w-0 flex-1"
          />
        </div>

        {/* Row 1, right: Invoice Type (old width) and Date at the row end */}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex items-center justify-center gap-1 ml-auto">
              <label htmlFor="lkpType" className={`${labelClass} w-9`}>
                Type
              </label>
              <div className="min-w-0 w-[70px]">
                <CommonTableSelect
                  inputId="lkpType"
                  options={typeOptions}
                  value={pick(typeOptions, header.invoiceType)}
                  onChange={(o) => onChange("invoiceType", o?.value ?? "")}
                  columns={invoiceTypeColumns}
                  width="100%"
                  menuWidth="180px"
                  menuPortalTarget={portalTarget}
                  controlFontSize="14px"
                  headerFontSize="12px"
                  isClearable={false}
                  isSearchable={false}
                />
              </div>
            </div>
          </div>

          <div className="ml-auto flex min-w-0 items-center justify-end gap-2">
            <label htmlFor="dtpDate" className={`${labelClass} w-9`}>
              Date
            </label>
            <input
              id="dtpDate"
              type="date"
              value={header.date}
              onChange={(e) => onChange("date", e.target.value)}
              className="input-style"
              style={{ width: "140px" }}
            />
          </div>
        </div>

        {/* Row 2: Supplier, full width (right padding matches the
            Misc. Sup. row's + button so both selects end together) */}
        <div className="flex min-w-0 items-center gap-2.5 xl:col-span-2">
          <label htmlFor="lkpSupplierID" className={`${labelClass} w-28`}>
            Supplier
          </label>
          <div ref={supRowRef} className="flex min-w-0 flex-1 gap-1.5 pr-9.5">
            <div className="w-28 shrink-0">
              <CommonTableSelect
                inputId="lkpSupplierID"
                options={supplierOptions}
                value={pick(supplierOptions, header.supplierId)}
                onChange={(o) => handleSupplierChange(o?.value ?? "")}
                columns={supplierIdColumns}
                width="102%"
                menuWidth={supMenuWidth ? `${supMenuWidth}px` : "calc(100% + 560px)"}
                menuPortalTarget={portalTarget}
                isClearable={false}
                isSearchable
              />
            </div>
            <div className="min-w-0 flex-1">
              <CommonTableSelect
                inputId="lkpSupplierName"
                options={supplierNameSelectOptions}
                value={pick(supplierNameSelectOptions, header.supplierId)}
                onChange={(o) => handleSupplierChange(o?.value ?? "")}
                columns={supplierNameColumns}
                width="100%"
                menuWidth="480px"
                menuPortalTarget={portalTarget}
                isClearable={false}
                isSearchable
              />
            </div>
          </div>
        </div>
      </div>
      </div>

      {/* ==================================================
          Full-width rows: Misc. Sup. / Currency / Supplier Invoice
          (wrap on small screens, same label column on every row)
      ================================================== */}
      <div id="purchase-bottom-group" className="flex min-w-0 flex-col gap-2">
        {/* Row: Misc. Supplier  [Yes/No]  [ID] [Name]  (+) */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <label htmlFor="chkMiscSup" className={`${labelClass} w-25`}>
            Misc Sup.
          </label>
          {/* read-only: follows the selected supplier's Misc flag */}
          <input
            id="chkMiscSup"
            type="checkbox"
            checked={isMiscSupplier}
            readOnly
            tabIndex={-1}
            onChange={() => undefined}
            className="pointer-events-none shrink-0"
          />
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div ref={miscRowRef} className="flex min-w-0 flex-1 gap-1">
              <div className="w-28 shrink-0">
                <CommonTableSelect
                  inputId="lkpMiscSupID"
                  isDisabled={!isMiscSupplier}
                  options={miscIdOptions}
                  value={pick(miscIdOptions, header.miscSupId)}
                  onChange={(o) => handleMiscChange(o?.value ?? "")}
                  columns={miscIdColumns}
                  width="100%"
                  menuWidth={miscMenuWidth ? `${miscMenuWidth}px` : "calc(100% + 560px)"}
                  menuPortalTarget={portalTarget}
                  controlFontSize="14px"
                  headerFontSize="12px"
                  isClearable={false}
                  isSearchable
                />
              </div>
              <div className="min-w-0 flex-1">
                <CommonTableSelect
                  inputId="lkpMiscSupName"
                  isDisabled={!isMiscSupplier}
                  options={miscNameOptions}
                  value={pick(miscNameOptions, header.miscSupId)}
                  onChange={(o) => handleMiscChange(o?.value ?? "")}
                  columns={miscNameColumns}
                  width="100%"
                  menuWidth="480px"
                  menuPortalTarget={portalTarget}
                  isClearable={false}
                  controlFontSize="14px"
                  headerFontSize="12px"
                  isSearchable
                />
              </div>
            </div>
            <button
              id="btnAddMiscSupplier"
              type="button"
              disabled={!isMiscSupplier}
              aria-label="Add miscellaneous supplier"
              onClick={() => setMiscListOpen(true)}
              className="flex h-7.5 w-7.5 cursor-pointer shrink-0 items-center justify-center rounded-full bg-[#28a745] text-[20px] font-bold leading-none text-white hover:bg-green-700"
            >
              <Plus />
            </button>
          </div>
        </div>

        {/* Row: Currency + Currency Rate + Sup. Amount + Purchase Expense */}
        <div className="grid grid-cols-[repeat(3,minmax(0,1fr))_7.5rem] items-center gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-3">
            <label htmlFor="lkpCurrency" className={`${labelClass} w-25`}>
              Currency
            </label>
            <div className="min-w-0 flex-1">
              <CommonTableSelect
                inputId="lkpCurrency"
                options={currencyOptions}
                value={pick(currencyOptions, header.currency)}
                onChange={(o) => onChange("currency", o?.value ?? "")}
                columns={labelColumn}
                width="100%"
                menuWidth="100%"
                isClearable={false}
                isSearchable={false}
                showHeader={false}
              />
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-3">
            <label htmlFor="txtCurrencyRate" className={`${labelClass} w-28`}>
              Currency Rate
            </label>
            <input
              id="txtCurrencyRate"
              inputMode="decimal"
              value={header.currencyRate}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "" || /^\d*\.?\d{0,6}$/.test(v))
                  onChange("currencyRate", v);
              }}
              onBlur={() => {
                const rate = Number(header.currencyRate);
                onChange(
                  "currencyRate",
                  Number.isFinite(rate) && rate > 0
                    ? rate.toFixed(4)
                    : "1.000000",
                );
              }}
              className="input-style w-32 min-w-0 text-right"
            />
          </div>

          <div className="flex min-w-0 items-center gap-3">
            <label htmlFor="txtSupAmount" className={`${labelClass} w-32`}>
              Sup. Amount
            </label>
            <input
              id="txtSupAmount"
              inputMode="decimal"
              value={header.supAmount}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "" || /^\d*\.?\d{0,4}$/.test(v)) onChange("supAmount", v);
              }}
              onBlur={() => {
                const a = Number(header.supAmount);
                onChange("supAmount", (Number.isFinite(a) ? a : 0).toFixed(4));
              }}
              className="input-style w-32 min-w-0 text-right"
            />
          </div>

          <button
            id="btnPurchaseExpense"
            type="button"
            onClick={() => setExpenseOpen(true)}
            className="h-7.5 w-full shrink-0 whitespace-nowrap cursor-pointer rounded-sm border border-[#cbd1d9] bg-linear-to-b from-white to-[#e8e8e8] px-2.5 text-[11px] text-[#222] hover:bg-slate-100"
          >
            Purchase Expense
          </button>
        </div>

        {/* Row: Sup. Invoice No. + Date + Calculate Unit Cost */}
        <div className="grid grid-cols-[repeat(3,minmax(0,1fr))_7.5rem] items-center gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-3">
            <label htmlFor="txtSupInvoiceNo" className={`${labelClass} w-25`}>
              Sup. Invoice No.
            </label>
            <input
              id="txtSupInvoiceNo"
              value={header.piNo}
              onChange={(e) => onChange("piNo", e.target.value)}
              className="input-style ml-2 min-w-0 flex-1"
            />
          </div>

          {/* UI only: the backend has no column for this yet */}
          <div className="flex min-w-0 items-center gap-3">
            <label htmlFor="dtpSupInvoiceDate" className={`${labelClass} w-28`}>
              Sup. Invoice Date
            </label>
            <input
              id="dtpSupInvoiceDate"
              type="date"
              value={header.piDate}
              onChange={(e) => onChange("piDate", e.target.value)}
              className="input-style min-w-0 flex-1"
            />
          </div>

          {/* Sup. SAR = Sup. Amount x Currency Rate (saved in fsup_totalprice_sar) */}
          <div className="flex min-w-0 items-center gap-3">
            <label htmlFor="txtSupSAR" className={`${labelClass} w-32`}>
              Sup. Amount SAR
            </label>
            <input
              id="txtSupSAR"
              value={supSar.toFixed(4)}
              readOnly
              tabIndex={-1}
              className="input-style w-32 min-w-0 text-right"
            />
          </div>

          <button
            id="btnCalculateUnitCost"
            type="button"
            onClick={onCalcUnitCost}
            className="h-7.5 w-full shrink-0 cursor-pointer whitespace-nowrap rounded-sm border border-[#cbd1d9] bg-linear-to-b from-white to-[#e8e8e8] px-2.5 text-[11px] text-[#222] hover:bg-slate-100"
          >
            Calculate Unit Cost
          </button>
        </div>
      </div>

      <MiscListModal
        open={miscListOpen}
        title="Misc. Customer/Supplier List"
        idLabel="Supplier ID"
        nameLabel="Supplier Name"
        fetchList={fetchCashSuppliers}
        refreshKey={miscRefresh}
        onClose={() => {
          if (!miscAddOpen) setMiscListOpen(false);
        }}
        onAdd={() => setMiscAddOpen(true)}
        onSelect={(item) => {
          setMiscListOpen(false);
          void onMiscSupplierSaved?.({
            miscSupId: item.id,
            miscSupName: item.name,
            vatNo: item.vatNo,
          });
        }}
      />

      <PurchaseInoviceMiscsup
        open={miscAddOpen}
        onClose={() => setMiscAddOpen(false)}
        onSaved={() => setMiscRefresh((n) => n + 1)}
      />

      {expenseOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-9000 flex items-center justify-center bg-black/40"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setExpenseOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="max-h-[95vh] w-300 max-w-[95vw] overflow-auto border border-slate-400 bg-white shadow-xl"
            >
              <PurchaseExpense
                initialRows={expenseRows}
                onSave={(rows) => {
                  onExpenseSave(rows);
                  setExpenseOpen(false);
                }}
                onClose={() => setExpenseOpen(false)}
              />
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
};

export default PurchaseForm;