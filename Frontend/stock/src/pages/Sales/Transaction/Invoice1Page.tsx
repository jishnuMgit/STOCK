import React, { useCallback, useEffect, useMemo, useState } from "react";
import Select, { createFilter, type StylesConfig } from "react-select";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import {
  useInvoice,
  emptyHeader,
  emptyRow,
  type InvoiceHeader,
  type InvoiceRow,
  type CustomerLookup,
} from "../../../hooks/useInvoice";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../hooks/useMessageModal";
import selectComponents from "../../../components/common/selectComponents";

dayjs.extend(customParseFormat);

/*
  npm i react-select

  InvoiceHeader must contain:
  brId, docNo, customerId, refNo, proformaNo, paymentTerms, date, poNo, note

  header.date is kept as "DD-MM-YYYY" (same as your other pages).
*/

const DATE_FORMAT = "DD-MM-YYYY";

const ROW_COUNT = 10;
const createRows = () => Array.from({ length: ROW_COUNT }, emptyRow);

// TODO: replace with the login year you already keep after /login (PstrYear)
const YEAR = String(new Date().getFullYear());

// company is stored in localStorage by useLogin after /login
const getCoId = () => localStorage.getItem("PstrCoID") ?? "";

const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/* A row is "entered" when it has a description or an amount */
const isEntered = (r: InvoiceRow) =>
  r.description.trim() !== "" || num(r.amountExclVat) !== 0;

/* Recalculate one row: VAT Amt and Incl. VAT follow Excl. VAT and VAT % */
const recalcRow = (row: InvoiceRow): InvoiceRow => {
  const excl = num(row.amountExclVat);
  const vat = (excl * num(row.vatPercent)) / 100;
  return {
    ...row,
    vatAmt: excl ? vat.toFixed(2) : "",
    amountInclVat: excl ? (excl + vat).toFixed(2) : "",
  };
};

/* ---------- display helpers ---------- */

const money = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const moneyStr = (v: string) => (v !== "" ? money(num(v)) : "");

/* digits and one dot only */
const cleanNumber = (v: string) => {
  const s = v.replace(/[^\d.]/g, "");
  const i = s.indexOf(".");
  return i === -1 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, "");
};

/* ---------- styles ---------- */

const inputCls = " w-full input-style";
const labelCls =
  "text-slate-600 md:pr-1 md:text-right text-[14px] whitespace-nowrap ";

/* line grid: Line # | Description | Excl. | VAT % | VAT Amt | Incl. */
const COLS = "grid-cols-[44px_minmax(0,1fr)_120px_84px_120px_120px]";
const cellCls = "border-r border-b boder-2 border-[#B7ECD0]";
const numInputCls =
  "h-full w-full bg-transparent px-2 text-right text-[12px] outline-none focus:bg-[#d9f3e6]";

const btnCls = `btn-style font-bold`;
const btnPrimaryCls = `btn-style font-bold`;

const totalCellCls =
  "flex h-6.5 items-center justify-end border border-[#B7ECD0] bg-white px-2 font-semibold text-slate-800";

/* ---------- date picker (MUI) ---------- */

const BORDER = "#B7C7D7";

const dateSx = {
  width: "140px",
  "& .MuiPickersTextField-root": { width: "120px" },
  "& .MuiPickersInputBase-root": {
    width: "140px",
    height: "30px",
    minHeight: "30px",
    boxSizing: "border-box",
    borderRadius: "4px",
    backgroundColor: "#ffffff",
    fontSize: "12px",
    padding: 0,
    overflow: "hidden",
  },
  "& .MuiPickersInputBase-sectionsContainer": {
    paddingLeft: "6px !important",
    paddingRight: "0px !important",
    marginBottom: "-5px !important",
    marginLeft: "0px !important",
    boxSizing: "border-box",
    overflow: "hidden",
  },
  "& .MuiPickersInputBase-sectionContent": {
    fontSize: "12px",
    color: "#344054",
  },
  "& .MuiPickersInputBase-input": {
    minWidth: 0,
    width: "100%",
    fontSize: "12px",
    padding: 0,
    height: "30px",
    boxSizing: "border-box",
  },
  "& .MuiInputAdornment-root": { margin: 0, padding: 0 },
  "& .MuiIconButton-root": {
    width: "24px",
    height: "24px",
    padding: "2px",
    margin: 0,
  },
  "& .MuiSvgIcon-root": { fontSize: "16px" },
  "& .MuiPickersOutlinedInput-notchedOutline": {
    borderColor: `${BORDER} !important`,
  },
  "& .MuiPickersInputBase-root:hover .MuiPickersOutlinedInput-notchedOutline": {
    borderColor: `${BORDER} !important`,
  },
  "& .MuiPickersInputBase-root.Mui-focused .MuiPickersOutlinedInput-notchedOutline":
    {
      borderColor: `${BORDER} !important`,
      borderWidth: "1px",
    },
  "& .MuiPickersInputBase-root.Mui-error .MuiPickersOutlinedInput-notchedOutline":
    {
      borderColor: `${BORDER} !important`,
    },
};

type DateFieldProps = {
  id: string;
  value: string; // "DD-MM-YYYY" or ""
  onChange: (value: string) => void;
};

const DateField: React.FC<DateFieldProps> = ({ id, value, onChange }) => (
  <LocalizationProvider dateAdapter={AdapterDayjs}>
    <DatePicker
      value={value ? dayjs(value, DATE_FORMAT) : null}
      onChange={(newValue) =>
        onChange(newValue?.isValid() ? newValue.format(DATE_FORMAT) : "")
      }
      format={DATE_FORMAT}
      slotProps={{
        textField: { id },
        openPickerButton: { sx: { padding: "2px", margin: 0 } },
        inputAdornment: { sx: { margin: 0, padding: 0 } },
      }}
      sx={dateSx}
    />
  </LocalizationProvider>
);

/* ---------- react-select ---------- */

type Option = { value: string; label: string; name?: string };

const selectStyles = (menuWidth?: number): StylesConfig<Option, false> => ({
  control: (base, state) => ({
    ...base,
    minHeight: 30,
    height: 30,
    fontSize: 12,
    borderRadius: 4,
    backgroundColor: "#fff",
    borderColor: state.isFocused ? "#3aa56e" : "#cbd5e1",
    boxShadow: state.isFocused ? "0 0 0 1px #78d4a4" : "none",
    cursor: "pointer",
    "&:hover": { borderColor: state.isFocused ? "#3aa56e" : "#94a3b8" },
  }),
  valueContainer: (base) => ({ ...base, height: 28, padding: "0 8px" }),
  input: (base) => ({ ...base, margin: 0, padding: 0 }),
  singleValue: (base) => ({ ...base, color: "#1e293b", margin: 0 }),
  placeholder: (base) => ({ ...base, color: "#94a3b8", margin: 0 }),
  indicatorsContainer: (base) => ({ ...base, height: 28 }),
  indicatorSeparator: () => ({ display: "none" }),
  dropdownIndicator: (base) => ({ ...base, padding: "0 6px" }),
  clearIndicator: (base) => ({ ...base, padding: "0 4px" }),
  menu: (base) => ({
    ...base,
    width: menuWidth ?? "100%",
    minWidth: "100%",
    fontSize: 12,
    borderRadius: 4,
    overflow: "hidden",
    marginTop: 2,
    boxShadow: "0 6px 18px rgba(15,23,42,0.18)",
  }),
  menuList: (base) => ({ ...base, maxHeight: 220, padding: 0 }),
  menuPortal: (base) => ({ ...base, zIndex: 9999 }),
  option: (base, state) => ({
    ...base,
    padding: "5px 8px",
    cursor: "pointer",
    color: "#1e293b",
    backgroundColor: state.isSelected
      ? "#78d4a4"
      : state.isFocused
        ? "#d9f3e6"
        : "#fff",
  }),
});

const searchByIdAndName = createFilter<Option>({
  stringify: (o) => `${o.data.value} ${o.data.name ?? o.data.label}`,
});

type DropdownProps = {
  inputId: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  placeholder?: string;
  clearable?: boolean;
  menuWidth?: number;
  showNameInMenu?: boolean;
};

const Dropdown: React.FC<DropdownProps> = ({
  inputId,
  value,
  options,
  onChange,
  placeholder = "Select",
  clearable,
  menuWidth,
  showNameInMenu,
}) => {
  const styles = useMemo(() => selectStyles(menuWidth), [menuWidth]);

  return (
    <Select<Option, false>
      inputId={inputId}
      instanceId={inputId}
      options={options}
      value={options.find((o) => o.value === value) ?? null}
      onChange={(o) => onChange(o?.value ?? "")}
      placeholder={placeholder}
      isClearable={clearable}
      isSearchable
      components={selectComponents}
      styles={styles}
      filterOption={searchByIdAndName}
      noOptionsMessage={() => "No match"}
      menuPortalTarget={typeof document !== "undefined" ? document.body : null}
      menuPosition="fixed"
      formatOptionLabel={(o, meta) =>
        showNameInMenu && meta.context === "menu" ? (
          <span className="flex gap-3">
            <span className="w-24 shrink-0 font-medium">{o.label}</span>
            <span className="truncate text-slate-600">{o.name}</span>
          </span>
        ) : (
          o.label
        )
      }
    />
  );
};

/* ---------- page ---------- */

const Invoice1Page: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const {
    fetchBranches,
    fetchDefaultBranch,
    fetchNextDocNo,
    fetchCustomers,
    fetchInvoice,
    saveInvoice,
    deleteInvoice,
    loading,
  } = useInvoice();

  const { confirm, dialog } = useConfirmModal();

  const [header, setHeader] = useState<InvoiceHeader>(emptyHeader);
  const [rows, setRows] = useState<InvoiceRow[]>(createRows);
  const [mode, setMode] = useState<"S" | "M">("S");
  const [savedBy, setSavedBy] = useState("");
  const [branches, setBranches] = useState<Option[]>([]);
  const [customers, setCustomers] = useState<CustomerLookup[]>([]);

  const totals = useMemo(
    () => ({
      amountExclVat: rows.reduce((t, r) => t + num(r.amountExclVat), 0),
      vatAmt: rows.reduce((t, r) => t + num(r.vatAmt), 0),
      amountInclVat: rows.reduce((t, r) => t + num(r.amountInclVat), 0),
    }),
    [rows],
  );

  /* ---------- lookups ---------- */

  useEffect(() => {
    fetchBranches()
      .then((list) =>
        setBranches(list.map((b) => ({ value: b.id, label: b.name }))),
      )
      .catch(() => setBranches([]));
  }, [fetchBranches]);

  useEffect(() => {
    const coId = getCoId();
    if (!coId) return;

    let Closeled = false;

    fetchCustomers(coId)
      .then((list) => {
        if (!Closeled) setCustomers(list);
      })
      .catch(() => {
        if (!Closeled) setCustomers([]);
      });

    return () => {
      Closeled = true;
    };
  }, [fetchCustomers]);

  const customerIdOptions: Option[] = useMemo(
    () => customers.map((c) => ({ value: c.id, label: c.id, name: c.name })),
    [customers],
  );
  const customerNameOptions: Option[] = useMemo(
    () => customers.map((c) => ({ value: c.id, label: c.name, name: c.name })),
    [customers],
  );

  /* default branch + its next invoice no. (only fetches, sets no state) */
  const getDefaults = useCallback(async () => {
    try {
      const brId = await fetchDefaultBranch();
      if (!brId) return null;

      let docNo = "";
      try {
        docNo = await fetchNextDocNo(YEAR, brId);
      } catch {
        docNo = "";
      }

      return { brId, docNo };
    } catch {
      return null;
    }
  }, [fetchDefaultBranch, fetchNextDocNo]);

  useEffect(() => {
    let Closeled = false;

    getDefaults().then((d) => {
      if (d && !Closeled) {
        setHeader((prev) => ({ ...prev, brId: d.brId, docNo: d.docNo }));
      }
    });

    return () => {
      Closeled = true;
    };
  }, [getDefaults]);

  /* ---------- handlers ---------- */

  const handleHeaderChange = useCallback(
    <K extends keyof InvoiceHeader>(field: K, value: InvoiceHeader[K]) => {
      setHeader((prev) => ({ ...prev, [field]: value }));

      // new entry: a different branch has its own invoice no.
      if (field === "brId" && mode === "S" && value) {
        fetchNextDocNo(YEAR, String(value))
          .then((docNo) => setHeader((prev) => ({ ...prev, docNo })))
          .catch(() => undefined);
      }
    },
    [mode, fetchNextDocNo],
  );

  const handleRowChange = useCallback(
    (index: number, patch: Partial<InvoiceRow>) => {
      setRows((prev) =>
        prev.map((row, i) =>
          i === index ? recalcRow({ ...row, ...patch }) : row,
        ),
      );
    },
    [],
  );

  /* remove one entered line; keep the grid at least ROW_COUNT rows long */
  const handleRowDelete = useCallback((index: number) => {
    setRows((prev) => {
      const next = prev.filter((_, i) => i !== index);
      while (next.length < ROW_COUNT) next.push(emptyRow());
      return next;
    });
  }, []);

  /* keep a blank row at the bottom so the user can always keep typing */
  const handleAddRowIfLast = useCallback((index: number) => {
    setRows((prev) =>
      index === prev.length - 1 && isEntered(prev[index])
        ? [...prev, emptyRow()]
        : prev,
    );
  }, []);

  const handleClear = useCallback(async () => {
    setHeader(emptyHeader());
    setRows(createRows());
    setMode("S");
    setSavedBy("");

    const d = await getDefaults();
    if (d) setHeader((prev) => ({ ...prev, brId: d.brId, docNo: d.docNo }));
  }, [getDefaults]);

  /* Load an existing invoice when the Invoice No. field is left */
  const handleDocNoBlur = useCallback(async () => {
    if (!header.brId || !header.docNo) return;

    let found = null;
    try {
      found = await fetchInvoice(YEAR, header.brId, header.docNo);
    } catch {
      found = null;
    }

    if (found) {
      setHeader(found.header);
      setRows([
        ...found.rows,
        ...Array.from(
          { length: Math.max(ROW_COUNT - found.rows.length, 0) },
          emptyRow,
        ),
      ]);
      setSavedBy(found.savedBy ?? "");
      setMode("M");
      return;
    }

    // Not found: if an existing invoice was loaded before, don't keep its data
    if (mode === "M") {
      setHeader({ ...emptyHeader(), brId: header.brId, docNo: header.docNo });
      setRows(createRows());
      setSavedBy("");
    }
    setMode("S");
  }, [fetchInvoice, header.brId, header.docNo, mode]);

  const handleSave = useCallback(async () => {
    if (!header.customerId) {
      notify.warning("Please select a customer");
      document.getElementById("lkpCustomerID")?.focus();
      return;
    }

    const entered = rows.filter(isEntered);
    if (entered.length === 0) {
      notify.warning("Please enter at least one line");
      document.getElementById("txtDescription-0")?.focus();
      return;
    }

    try {
      await saveInvoice({ mode, year: YEAR, header, rows: entered });
      notify.success(mode === "S" ? "Saved" : "Modified");
      handleClear();
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Not saved, try again");
    }
  }, [header, rows, mode, saveInvoice, handleClear]);

  const handleDelete = useCallback(async () => {
    if (mode !== "M") {
      notify.warning("Load a saved invoice to delete it");
      return;
    }
    const ok = await confirm({
      title: "Invoice",
      message: "Do you want to delete ?",
    });
    if (!ok) return;
    try {
      await deleteInvoice(YEAR, header.brId, header.docNo);
      notify.success("Deleted");
      handleClear();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Not deleted, try again",
      );
    }
  }, [mode, confirm, deleteInvoice, header.brId, header.docNo, handleClear]);

  /* ---------- render ---------- */

  return (
    <div className="h-full w-full bg-white">
      <div className="pt-5">
        <main className="mx-auto flex h-fit w-full max-w-350 flex-col border border-slate-400 bg-white text-[12px] text-slate-800 shadow-sm">
          {messageDialog}

          {/* title bar */}
          <div className="flex h-8 w-full shrink-0 items-center border-b border-[#B7ECD0] bg-[#78d4a4]">
            <h1 className="ml-4 text-[17px] font-semibold text-slate-700">
              Invoice
            </h1>
          </div>

          {/*
            Header form: one grid, so every label and field sits on the same
            column lines in all three rows.
              cols: label | left field | label | field | label | field
          */}
          <section className="grid grid-cols-1 items-center gap-x-2 gap-y-2 bg-white px-4 py-3 md:grid-cols-[84px_minmax(0,1fr)_132px_150px_56px_150px]">
            {/* row 1 */}
            <label htmlFor="cmbBranch" className={labelCls}>
              Branch :
            </label>
            <div className="w-62.5">
              <Dropdown
                inputId="cmbBranch"
                value={header.brId}
                options={branches}
                onChange={(v) => handleHeaderChange("brId", v)}
                placeholder="Select branch"
              />
            </div>

            <label htmlFor="txtDocNo" className={labelCls}>
              Invoice No. :
            </label>
            <input
              id="txtDocNo"
              className={inputCls}
              value={header.docNo}
              onChange={(e) => handleHeaderChange("docNo", e.target.value)}
              onBlur={handleDocNoBlur}
            />

            <label htmlFor="dtpDate" className={labelCls}>
              Date :
            </label>
            <DateField
              id="dtpDate"
              value={header.date}
              onChange={(v) => handleHeaderChange("date", v)}
            />

            {/* row 2 */}
            <label htmlFor="lkpCustomerID" className={labelCls}>
              Customer :
            </label>
            <div className="flex min-w-0 gap-1">
              <div className="w-30 shrink-0">
                <Dropdown
                  inputId="lkpCustomerID"
                  value={header.customerId}
                  options={customerIdOptions}
                  onChange={(v) => handleHeaderChange("customerId", v)}
                  placeholder="ID"
                  clearable
                  menuWidth={575}
                  showNameInMenu
                />
              </div>
              <div className="w-112.5">
                <Dropdown
                  inputId="lkpCustomerName"
                  value={header.customerId}
                  options={customerNameOptions}
                  onChange={(v) => handleHeaderChange("customerId", v)}
                  placeholder="Customer name"
                  clearable
                  menuWidth={575}
                />
              </div>
            </div>

            <label htmlFor="txtProformaNo" className={`${labelCls} -ml-10`}>
              Proforma Invoice No. :
            </label>
            <input
              id="txtProformaNo"
              className={inputCls}
              value={header.proformaNo}
              onChange={(e) => handleHeaderChange("proformaNo", e.target.value)}
            />

            <label htmlFor="txtPoNo" className={labelCls}>
              P.O. No. :
            </label>
            <input
              id="txtPoNo"
              className={inputCls}
              value={header.poNo}
              onChange={(e) => handleHeaderChange("poNo", e.target.value)}
            />

            {/* row 3 */}
            <label htmlFor="txtRefNo" className={labelCls}>
              Ref. No. :
            </label>
            <div className="w-143.75">
              <input
                id="txtRefNo"
                className={inputCls}
                value={header.refNo}
                onChange={(e) => handleHeaderChange("refNo", e.target.value)}
              />
            </div>

            <label htmlFor="txtPaymentTerms" className={labelCls}>
              Payment Terms :
            </label>
            <input
              id="txtPaymentTerms"
              className={`${inputCls} md:col-span-3`}
              value={header.paymentTerms}
              onChange={(e) =>
                handleHeaderChange("paymentTerms", e.target.value)
              }
            />
          </section>

          {/* line grid (no inner scroll: it grows with the lines) */}
          <div className="mx-5 border-3 border-[#B7ECD0]">
            <section className="overflow-x-auto bg-white">
              <div className="min-w-205">
                <div
                  className={`grid ${COLS} border-b border-[#B7ECD0] bg-[#EEFBF4] font-medium text-slate-700`}
                >
                  <div className="border-r border-[#B7ECD0] px-1 py-2 text-center">
                    Line
                  </div>
                  <div className="border-r border-[#B7ECD0] px-2 py-2">
                    Description
                  </div>
                  <div className="border-r border-[#B7ECD0] px-1 py-1.5 text-center leading-tight">
                    Inv. Amt.
                    <br />
                    Excl. VAT
                  </div>
                  <div className="border-r border-[#B7ECD0] px-1 py-2 text-center">
                    VAT %
                  </div>
                  <div className="border-r border-[#B7ECD0] px-1 py-2 text-center">
                    VAT Amt.
                  </div>
                  <div className="px-1 py-1.5 text-center leading-tight">
                    Inv. Amt.
                    <br />
                    Incl. VAT
                  </div>
                </div>

                <div className="bg-white">
                  {rows.map((row, i) => (
                    <div
                      key={i}
                      className={`group grid ${COLS} h-11 focus-within:bg-[#f1fbf6] boder-2 border-[#B7ECD0]   `}
                    >
                      {/* line # (turns into a remove button on hover) */}
                      <div
                        className={`${cellCls} flex items-center justify-center  text-slate-500`}
                      >
                        {isEntered(row) ? (
                          <>
                            <span className="group-hover:hidden">{i + 1}</span>
                            <button
                              type="button"
                              title="Remove line"
                              aria-label={`Remove line ${i + 1}`}
                              onClick={() => handleRowDelete(i)}
                              className="hidden h-5 w-5 items-center justify-center rounded text-[15px] leading-none text-red-600 hover:bg-red-50 group-hover:flex"
                            >
                              ×
                            </button>
                          </>
                        ) : null}
                      </div>

                      {/* description: 2 visible lines, no resize, scrolls for more */}
                      <div className={cellCls}>
                        <textarea
                          id={`txtDescription-${i}`}
                          rows={2}
                          value={row.description}
                          onChange={(e) =>
                            handleRowChange(i, { description: e.target.value })
                          }
                          onBlur={() => handleAddRowIfLast(i)}
                          className="block h-full w-full resize-none overflow-y-auto bg-transparent px-2 py-1 text-[12px] leading-4.5 outline-none focus:bg-[#d9f3e6]"
                        />
                      </div>

                      <div className={cellCls}>
                        <input
                          id={`txtAmount-${i}`}
                          inputMode="decimal"
                          className={numInputCls}
                          value={row.amountExclVat}
                          onChange={(e) =>
                            handleRowChange(i, {
                              amountExclVat: cleanNumber(e.target.value),
                            })
                          }
                          onBlur={() => handleAddRowIfLast(i)}
                        />
                      </div>

                      <div className={cellCls}>
                        <input
                          id={`txtVatPercent-${i}`}
                          inputMode="decimal"
                          className={`${numInputCls} text-center`}
                          value={row.vatPercent}
                          onChange={(e) =>
                            handleRowChange(i, {
                              vatPercent: cleanNumber(e.target.value),
                            })
                          }
                        />
                      </div>

                      <div
                        className={`${cellCls} flex items-center justify-end px-2 text-slate-700`}
                      >
                        {moneyStr(row.vatAmt)}
                      </div>

                      <div
                        className={`${cellCls} flex items-center justify-end border-r-0 px-2 text-slate-700`}
                      >
                        {moneyStr(row.amountInclVat)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* totals sit under their columns */}
                <div
                  className={`grid ${COLS} items-center gap-x-px border-t border-[#B7ECD0] bg-[#EEFBF4] py-2`}
                >
                  <div className="col-span-2" />
                  <div className="px-1">
                    <div className={totalCellCls}>
                      {money(totals.amountExclVat)}
                    </div>
                  </div>
                  <div />
                  <div className="px-1">
                    <div className={totalCellCls}>{money(totals.vatAmt)}</div>
                  </div>
                  <div className="px-1">
                    <div className={totalCellCls}>
                      {money(totals.amountInclVat)}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* note + actions */}
          <footer className="bg-white px-4 pt-3 pb-4">
            <div className="flex items-center gap-2">
              <label
                htmlFor="txtNote"
                className="w-14 text-right text-slate-600"
              >
                Note :
              </label>
              <div className="w-210">
                <input
                  id="txtNote"
                  className={inputCls}
                  value={header.note}
                  onChange={(e) => handleHeaderChange("note", e.target.value)}
                />
              </div>
            </div>

            <p className="mt-1 h-4 text-right text-[11px] text-slate-500">
              {savedBy ? `Saved By : ${savedBy}` : ""}
            </p>

            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className={btnPrimaryCls}
                disabled={loading}
                onClick={handleSave}
              >
                {/* {mode === "M" ? "Modify" : "Save"}
                 */}
                 <span className=" text-[#9810FA]">S</span>ave 
              </button>
              <button
                type="button"
                className={btnCls}
                disabled={loading || mode !== "M"}
                onClick={handleDelete}
              >
               <span className=" text-[#9810FA] ">D</span>elete
              </button>
              <button
                type="button"
                className={btnCls}
                onClick={() => window.print()}
              >
               <span className=" text-[#9810FA] ">P</span>rint
              </button>
              <button type="button" className={btnCls} onClick={handleClear}>
                Close
              </button>
            </div>
          </footer>

          {dialog}
        </main>
      </div>
    </div>
  );
};

export default Invoice1Page;