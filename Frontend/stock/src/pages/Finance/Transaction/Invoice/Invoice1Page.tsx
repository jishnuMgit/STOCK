import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { getLoginYearDateLimits } from "../../../../utils/loginYearDate";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import {
  useInvoice1,
  emptyHeader,
  emptyRow,
  type InvoiceHeader,
  type InvoiceRow,
  type CustomerLookup,
  type DivisionLookup,
  type VatSlabLookup,
} from "../../../../hooks/useInvoice1";
import { useConfirmModal } from "../../../../hooks/useConfirmModal";
import { getVatSlabTotals } from "../../../../utils/vatSlabTotals";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { sortCustomersByName } from "../../../../utils/customerSort";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../../../components/common/CommonTableSelect";
import ActionButton from "../../../../components/common/ActionButton";
import AuditInfo from "../../../../components/common/AuditInfo";
import Header from "../../../../components/common/Header";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import { apiFetch } from "../../../../utils/session";
import InvoicePrint from "../../../../components/Transaction/Invoice/InvoicePrint";
import { buildInvoicePdf } from "../../../../components/Transaction/Invoice/InvoicePdf";
import type { InvoicePrintData } from "../../../../types/invoicetypes";

dayjs.extend(customParseFormat);

/*
  npm i react-select

  InvoiceHeader must contain:
  brId, docNo, customerId, refNo, proformaNo, paymentTerms, date, poNo, note

  header.date is kept as "DD-MM-YYYY" (same as your other pages).
*/

const DATE_FORMAT = "DD-MM-YYYY";

const ROW_COUNT = 4; // 4 rows of 88 px = the 8 rows of 44 px the grid had
const createRows = () => Array.from({ length: ROW_COUNT }, emptyRow);

// login year (PstrYear is stored after /login)
const getYear = () =>
  localStorage.getItem("PstrYear") || String(new Date().getFullYear());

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

const inputCls = " w-full input-style ";
const labelCls =
  "text-black md:pr-1 md:text-right text-[14px] whitespace-nowrap ";

/* line grid: Line # | Description | VAT Slab | Excl. | VAT Amt | Incl. (VAT % column hidden) */
const COLS = "grid-cols-[44px_minmax(0,1fr)_70px_130px_105px_130px_28px]";
const cellCls = "border-r border-b border-[#B7ECD0]";
const numInputCls =
  "block w-full bg-transparent px-2 py-1 text-right text-[14px] leading-4.5 outline-none";
/* fills the cell, so a click anywhere in it still goes to the input */
const numCellCls = "block h-full cursor-text focus-within:bg-[#d9f3e6]";

const totalCellCls =
  "flex h-7.5 items-center justify-end rounded border border-gray-300 bg-white px-2 text-[14px] text-[#344054]";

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
    paddingLeft: "2px !important",

    paddingRight: "0px !important",
    marginTop: "0px !important",
    marginLeft: "0px !important",
    transform: "translateY(1px)",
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
      minDate={dayjs(getLoginYearDateLimits().minDate)}
      maxDate={dayjs(getLoginYearDateLimits().maxDate)}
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

/* ---------- lookup (shared Finance lookup: same as Receipt / Payment / Journal) ---------- */

type Option = { value: string; label: string; name?: string; vatPer?: string };

const lookupFilter = (
  option: { data: TableSelectOption },
  inputValue: string,
) => {
  const search = inputValue.toLowerCase().trim();
  if (!search) return true;

  return (
    String(option.data.value ?? "")
      .toLowerCase()
      .includes(search) ||
    String(option.data.name ?? option.data.label ?? "")
      .toLowerCase()
      .includes(search)
  );
};

const BRANCH_COLUMNS = [
  { key: "label", label: "Branch", width: "250px" },
  { key: "value", label: "ID", width: "50px" },
];

/* widths reuse the line grid (COLS): VAT Slab 70px, Amt. Ex. VAT 130px, VAT Amt. 105px.
   The lookup draws each divider as the LEFT border of the next column, while the grid draws it as the RIGHT border
   (last pixel) of its cell, so the ID column is 1px narrower (69px): divider at x=69, the same pixel as the grid's.
   The list's own 1px border is cancelled with a -1px margin, so x=0 of the columns is the cell's left edge. */
const VAT_SLAB_COL_W = "70px";
const AMT_EX_VAT_COL_W = "130px";
const VAT_AMT_COL_W = "105px";
const VAT_SLAB_COLUMNS = [
  { key: "value", label: "ID", width: `calc(${VAT_SLAB_COL_W} - 1px)` },
  { key: "name", label: "Description", width: AMT_EX_VAT_COL_W },
  { key: "vatPer", label: "VAT %", width: VAT_AMT_COL_W },
];
/* columns (70 - 1 + 130 + 105) + the list's two 1px borders */
const VAT_SLAB_MENU_W = `calc(${VAT_SLAB_COL_W} + ${AMT_EX_VAT_COL_W} + ${VAT_AMT_COL_W} + 1px)`;


const CUSTOMER_ID_COLUMNS = [
  { key: "value", label: "Customer ID", width: "146px" },
  { key: "name", label: "Customer Name" },
];

const CUSTOMER_ID_COL_W = 120;

/* same columns as the Sales Invoice Division lookup */
const DIVISION_COLUMNS = [
  { key: "divName", label: "Div. Name", width: "260px" },
  { key: "value", label: "Div. ID", width: "1fr" },
];

const divisionFilter = (
  option: { data: TableSelectOption },
  input: string,
) => {
  const text = input.trim().toLowerCase();
  if (!text) return true;
  return (
    String(option.data.value ?? "").toLowerCase().includes(text) ||
    String(option.data.divName ?? option.data.label ?? "")
      .toLowerCase()
      .includes(text)
  );
};

type DropdownProps = {
  inputId: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  columns: { key: string; label: string; width?: string }[];
  width: string;
  placeholder?: string;
  clearable?: boolean;
  menuWidth?: string;
  noOptionsText?: string;
  /* grid-cell look of the Receipt Account ID lookup: no "Select" text, no box border, Receipt list colours */
  cellLook?: boolean;
  menuMaxHeight?: string;
  arrowOnFocusOnly?: boolean;
  menuMarginLeft?: string;
};

const Dropdown: React.FC<DropdownProps> = ({
  inputId,
  value,
  options,
  onChange,
  columns,
  width,
  placeholder = "Select",
  clearable,
  menuWidth = "310px",
  noOptionsText = "No match",
  cellLook,
  menuMaxHeight,
  arrowOnFocusOnly,
  menuMarginLeft,
}) => (
  <CommonTableSelect
    inputId={inputId}
    options={options}
    value={options.find((o) => o.value === value) ?? null}
    onChange={(o) => onChange(o?.value ?? "")}
    columns={columns}
    placeholder={cellLook ? "" : placeholder}
    width={width}
    menuWidth={menuWidth}
    {...(cellLook
      ? {
        listLook: "receipt" as const,
        borderColor: "transparent",
        hoverBorderColor: "transparent",
      }
      : {})}
    controlHeight={30}
    controlFontSize="14px"
    headerFontSize="12px"
    menuMaxHeight={menuMaxHeight}
    arrowOnFocusOnly={arrowOnFocusOnly}
    menuMarginLeft={menuMarginLeft}
    isClearable={clearable}
    filterOption={lookupFilter}
    noOptionsMessage={() => noOptionsText}
    menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
  />
);

/* ---------- page ---------- */

const Invoice1Page: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const {
    fetchBranches,
    fetchDefaultBranch,
    fetchNextDocNo,
    fetchCustomers,
    fetchDivisions,
    fetchVatSlabs,
    fetchInvoice,
    saveInvoice,
    deleteInvoice,
    deleteInvoiceLine,
    loading,
  } = useInvoice1();

  const { confirm, dialog } = useConfirmModal();

  const [header, setHeader] = useState<InvoiceHeader>(emptyHeader);
  const [rows, setRows] = useState<InvoiceRow[]>(createRows);
  const [mode, setMode] = useState<"S" | "M">("S");
  const [isPrint, setIsPrint] = useState(false);
  const [printData, setPrintData] = useState<InvoicePrintData | null>(null);
  const [printLoading, setPrintLoading] = useState(false);
  const [audit, setAudit] = useState({ savedBy: "", modifiedBy: "" });
  const [branches, setBranches] = useState<Option[]>([]);
  const [customers, setCustomers] = useState<CustomerLookup[]>([]);
  const [defaultsLoaded, setDefaultsLoaded] = useState(false);
  /* the Customer Name box's rendered width: its list's Name column ends exactly where the box ends */
  const custNameBoxRef = useRef<HTMLDivElement>(null);
  const [custNameBoxW, setCustNameBoxW] = useState(0);
  useEffect(() => {
    const el = custNameBoxRef.current;
    if (!el) return;
    const update = () => setCustNameBoxW(Math.round(el.getBoundingClientRect().width));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  /* the list has a 1px border: 1 + (box width - 1) ends at the box's right edge, the ID column follows it */
  const customerNameColumns = useMemo(
    () => [
      {
        key: "name",
        label: "Customer Name",
        width: custNameBoxW ? `${custNameBoxW - 1}px` : "1fr",
      },
      { key: "value", label: "Customer ID", width: `${CUSTOMER_ID_COL_W}px` },
    ],
    [custNameBoxW],
  );

  /* defined Invoice No. width (taken from the generated number); 0 = no limit */
  const [docNoLen, setDocNoLen] = useState(0);

  /* Enter moves to the next field (not in a textarea: Tab does that) */
  const handleEnterAsTab = useEnterAsTab();
  const [vatSlabs, setVatSlabs] = useState<VatSlabLookup[]>([]);
  const [divisions, setDivisions] = useState<DivisionLookup[]>([]);

  const totals = useMemo(
    () => ({
      amountExclVat: rows.reduce((t, r) => t + num(r.amountExclVat), 0),
      vatAmt: rows.reduce((t, r) => t + num(r.vatAmt), 0),
      amountInclVat: rows.reduce((t, r) => t + num(r.amountInclVat), 0),
    }),
    [rows],
  );

  /* Amt. Ex. VAT per VAT Slab: follows every row added, removed or modified */
  const { TotNtAmt, TotSAmt, TotZAmt } = useMemo(
    () => getVatSlabTotals(rows),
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

    let Clearled = false;

    fetchCustomers(coId)
      .then((list) => {
        if (!Clearled) setCustomers(list);
      })
      .catch(() => {
        if (!Clearled) setCustomers([]);
      });

    return () => {
      Clearled = true;
    };
  }, [fetchCustomers]);

  useEffect(() => {
    let cancelled = false;
    fetchVatSlabs()
      .then((list) => {
        if (!cancelled) setVatSlabs(list);
      })
      .catch(() => {
        if (!cancelled) setVatSlabs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchVatSlabs]);

  /* divisions of the selected customer (also when a saved invoice is loaded) */
  useEffect(() => {
    if (!header.customerId) {
      setDivisions([]);
      return;
    }
    let cancelled = false;
    fetchDivisions(header.customerId)
      .then((list) => {
        if (!cancelled) setDivisions(list);
      })
      .catch(() => {
        if (!cancelled) setDivisions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [header.customerId, fetchDivisions]);

  const divisionOptions: TableSelectOption[] = useMemo(
    () =>
      divisions.map((d) => ({
        value: d.id,
        label: d.id,
        divName: d.name || d.id,
      })),
    [divisions],
  );

  /* a saved Div. ID shows (by its id) even before its list has loaded */
  const divisionValue: TableSelectOption | null = header.divId
    ? (divisionOptions.find((o) => o.value === header.divId) ?? {
        value: header.divId,
        label: header.divId,
        divName: header.divId,
      })
    : null;

  const vatSlabOptions: Option[] = useMemo(
    () =>
      /* Standard (S) first, the rest in their own order */
      [...vatSlabs]
        .sort((a, b) => Number(b.id === "S") - Number(a.id === "S"))
        .map((v) => ({
          value: v.id,
          label: v.id,
          name: v.description || v.id,
          vatPer: v.vatPer,
        })),
    [vatSlabs],
  );

  const customerIdOptions: Option[] = useMemo(
    () => customers.map((c) => ({ value: c.id, label: c.id, name: c.name })),
    [customers],
  );
  const customerNameOptions: Option[] = useMemo(
    () =>
      sortCustomersByName(customers, (c) => c.name).map((c) => ({
        value: c.id,
        label: c.name,
        name: c.name,
      })),
    [customers],
  );

  /* default branch + its next invoice no. (only fetches, sets no state) */
  const getDefaults = useCallback(async () => {
    try {
      const brId = await fetchDefaultBranch();
      if (!brId) return null;

      let docNo = "";
      try {
        docNo = await fetchNextDocNo(getYear(), brId);
      } catch {
        docNo = "";
      }

      if (docNo) setDocNoLen(docNo.length);

      return { brId, docNo };
    } catch {
      return null;
    }
  }, [fetchDefaultBranch, fetchNextDocNo]);

  useEffect(() => {
    let Clearled = false;

    getDefaults()
      .then((d) => {
        if (d && !Clearled) {
          setHeader((prev) => ({ ...prev, brId: d.brId, docNo: d.docNo }));
        }
      })
      .finally(() => {
        if (!Clearled) setDefaultsLoaded(true);
      });

    return () => {
      Clearled = true;
    };
  }, [getDefaults]);

  /* the cursor starts in Invoice No. once the default branch / no. have loaded */
  useInitialFocus(defaultsLoaded, "txtDocNo");

  /* ---------- handlers ---------- */

  const handleHeaderChange = useCallback(
    <K extends keyof InvoiceHeader>(field: K, value: InvoiceHeader[K]) => {
      setHeader((prev) => ({ ...prev, [field]: value }));

      // new entry: a different branch has its own invoice no.
      if (field === "brId" && mode === "S" && value) {
        fetchNextDocNo(getYear(), String(value))
          .then((docNo) => {
            if (docNo) setDocNoLen(docNo.length);
            setHeader((prev) => ({ ...prev, docNo }));
          })
          .catch(() => undefined);
      }
    },
    [mode, fetchNextDocNo],
  );

  /* a different customer has its own divisions: the chosen Div. ID is dropped */
  const handleCustomerChange = useCallback((customerId: string) => {
    setHeader((prev) =>
      prev.customerId === customerId
        ? prev
        : { ...prev, customerId, divId: "" },
    );
  }, []);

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

  /* typing Amt. In. VAT works backwards: Excl. VAT and VAT Amt follow it */
  const handleInclChange = useCallback((index: number, value: string) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const incl = num(value);
        const excl = incl / (1 + num(row.vatPercent) / 100);
        return {
          ...row,
          amountInclVat: value,
          amountExclVat: incl ? excl.toFixed(2) : "",
          vatAmt: incl ? (incl - excl).toFixed(2) : "",
        };
      }),
    );
  }, []);

  /* the slab brings its percentage into the line */
  const handleVatSlabChange = useCallback(
    (index: number, slabId: string) => {
      const slab = vatSlabs.find((v) => v.id === slabId);
      handleRowChange(index, {
        vatSlab: slabId,
        ...(slab ? { vatPercent: slab.vatPer } : {}),
      });
    },
    [vatSlabs, handleRowChange],
  );

  /* X button: after "Yes" the line is removed (totals follow rows).
     A saved line (it has its database line no.) is deleted from the database first; the row leaves the grid only when that
     succeeded. A line not saved yet is only removed from the grid. */
  const handleDeleteRow = useCallback(
    async (index: number) => {
      const row = rows[index];
      if (!row) return;

      const ok = await confirm({
        title: "Invoice",
        message: `Do you want to delete Line ${index + 1}?`,
        confirmLabel: "Yes",
        cancelLabel: "No",
      });
      if (!ok) return;

      const savedSlNo = mode === "M" ? row.slNo : undefined;
      if (savedSlNo) {
        try {
          await deleteInvoiceLine(getYear(), header.brId, header.docNo, savedSlNo);
        } catch (err) {
          notify.error(
            err instanceof Error ? err.message : "Line not deleted, try again",
          );
          return;
        }
      }

      /* the later saved lines moved up one place in the database: keep their line nos in step */
      setRows((prev) => {
        const next = prev
          .filter((_, i) => i !== index)
          .map((r) =>
            savedSlNo && r.slNo && r.slNo > savedSlNo ? { ...r, slNo: r.slNo - 1 } : r,
          );
        return [...next, emptyRow()];
      });
    },
    [rows, mode, confirm, deleteInvoiceLine, header.brId, header.docNo, notify],
  );

  /* keep a blank row at the bottom so the user can always keep typing */
  const handleAddRowIfLast = useCallback((index: number) => {
    setRows((prev) =>
      index === prev.length - 1 && isEntered(prev[index])
        ? [...prev, emptyRow()]
        : prev,
    );
  }, []);

  const handleClear = useCallback(async () => {
    setIsPrint(false);
    setPrintData(null);
    setHeader(emptyHeader());
    setRows(createRows());
    setMode("S");
    setAudit({ savedBy: "", modifiedBy: "" });

    const d = await getDefaults();
    if (d) setHeader((prev) => ({ ...prev, brId: d.brId, docNo: d.docNo }));
  }, [getDefaults]);

  /* Clear button: clear, then put the cursor at the end of the No. field (nothing selected) */
  const handleClearClick = useCallback(async () => {
    await handleClear();
    // after the page has been drawn with the cleared form and the next no.
    window.setTimeout(() => {
      const el = document.getElementById("txtDocNo") as HTMLInputElement | null;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    }, 0);
  }, [handleClear]);

  /* Load an existing invoice when the Invoice No. field is left */
  const handleDocNoBlur = useCallback(async () => {
    if (!header.brId || !header.docNo) return;

    let found = null;
    try {
      found = await fetchInvoice(getYear(), header.brId, header.docNo);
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
      setAudit({
        savedBy: found.savedBy ?? "",
        modifiedBy: found.modifiedBy ?? "",
      });
      setMode("M");
      return;
    }

    // Not found: if an existing invoice was loaded before, don't keep its data
    if (mode === "M") {
      setHeader({ ...emptyHeader(), brId: header.brId, docNo: header.docNo });
      setRows(createRows());
      setAudit({ savedBy: "", modifiedBy: "" });
    }
    setMode("S");
  }, [fetchInvoice, header.brId, header.docNo, mode]);

  const handleSave = useCallback(async () => {
    if (!header.customerId) {
      notify.warning("Please select a customer");
      document.getElementById("lkpCustomerID")?.focus();
      return;
    }

    if (!header.brId) {
      notify.warning("Please select 'Branch'");
      document.getElementById("cmbBranch")?.focus();
      return;
    }

    if (!header.docNo.trim()) {
      notify.warning("Please enter 'Invoice No.'");
      document.getElementById("txtDocNo")?.focus();
      return;
    }

    if (!dayjs(header.date, DATE_FORMAT, true).isValid()) {
      notify.warning("Please enter 'Date'");
      document.getElementById("dtpDate")?.focus();
      return;
    }

    if (dayjs(header.date, DATE_FORMAT).format("YYYY") !== getYear()) {
      notify.warning("'Login Year' should be same as 'Transaction Year'");
      document.getElementById("dtpDate")?.focus();
      return;
    }

    const entered = rows.filter(isEntered);
    if (entered.length === 0) {
      notify.warning("Please enter at least one line");
      document.getElementById("txtDescription-0")?.focus();
      return;
    }

    /* every entered line needs a description, an amount and a VAT % */
    for (const [i, row] of rows.entries()) {
      if (!isEntered(row)) continue;
      const slNo = rows.slice(0, i + 1).filter(isEntered).length;
      if (row.description.trim() === "") {
        notify.warning(`Line : ${slNo} - Please enter the 'Description'`);
        document.getElementById(`txtDescription-${i}`)?.focus();
        return;
      }
      if (row.vatSlab.trim() === "") {
        notify.warning(`Line : ${slNo} - Please select 'VAT Slab'`);
        document.getElementById(`lkpVatSlab-${i}`)?.focus();
        return;
      }
      if (row.amountExclVat.trim() === "") {
        notify.warning(`Line : ${slNo} - Please enter 'Inv. Amt. Excl. VAT'`);
        document.getElementById(`txtAmount-${i}`)?.focus();
        return;
      }
      if (row.vatPercent.trim() === "") {
        notify.warning(`Line : ${slNo} - Please enter 'VAT %'`);
        document.getElementById(`txtVatPercent-${i}`)?.focus();
        return;
      }
    }

    try {
      const saved = await saveInvoice({
        mode,
        year: getYear(),
        header,
        rows: entered,
        TotNtAmt,
        TotSAmt,
        TotZAmt,
      });
      if (saved.docNoChanged)
        notify.warning(`Invoice No. is changed to ${saved.docNo}`);
      // the form is cleared only after the user clicks OK on the message
      notify.success(mode === "S" ? "Saved" : "Modified", () => {
        void handleClear();
      });
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Not saved, try again");
    }
  }, [header, rows, mode, TotNtAmt, TotSAmt, TotZAmt, saveInvoice, handleClear]);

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
      await deleteInvoice(getYear(), header.brId, header.docNo);
      notify.success("Deleted");
      handleClear();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Not deleted, try again",
      );
    }
  }, [mode, confirm, deleteInvoice, header.brId, header.docNo, handleClear]);

  const handlePrint = useCallback(async () => {
    if (printLoading) return;

    if (!header.brId.trim()) {
      notify.warning("Please select a branch");
      return;
    }
    if (!header.docNo.trim()) {
      notify.warning("Please enter an invoice number");
      document.getElementById("txtDocNo")?.focus();
      return;
    }

    setPrintLoading(true);
    try {
      const PstrCoID = localStorage.getItem("PstrCoID") ?? "";
      const params = new URLSearchParams({
        brId: header.brId,
        docType: "INV",
        docNo: header.docNo.trim(),
        fcoid: PstrCoID,
      });
      const response = await apiFetch(
        `${import.meta.env.VITE_API_URL}/invoice/print?${params}`,
      );
      const result = (await response.json()) as {
        success?: boolean;
        data?: InvoicePrintData;
        message?: string;
      };

      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.message || "Failed to fetch invoice print data.");
      }

      setPrintData(result.data);
      setIsPrint(true);
    } catch (error) {
      console.error("Invoice print data fetch error:", error);
      notify.error(
        error instanceof Error
          ? error.message
          : "Cannot connect to the Invoice API.",
      );
    } finally {
      setPrintLoading(false);
    }
  }, [header.brId, header.docNo, notify, printLoading]);

  // Prevent this page's print action from falling back to Chrome's native
  // whole-page print dialog. Print must be handled by the invoice preview.
  useEffect(() => {
    const originalPrint = window.print;
    window.print = () => {
      void handlePrint();
    };

    return () => {
      window.print = originalPrint;
    };
  }, [handlePrint]);

  /* ---------- keyboard shortcuts: Ctrl+S / D / M / P ----------
     One window listener for the page's life. It reads the latest
     handlers and state through a ref, so it is never re-attached
     (no duplicate listeners) and a held key or a running action
     cannot run an action twice. */

  const shortcutRef = useRef({
    mode,
    loading,
    handleSave,
    handleDelete,
    handlePrint,
  });
  useEffect(() => {
    shortcutRef.current = {
      mode,
      loading,
      handleSave,
      handleDelete,
      handlePrint,
    };
  }, [mode, loading, handleSave, handleDelete, handlePrint]);

  const shortcutBusyRef = useRef(false);

  const windowActive = useWindowActiveRef();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) {
        return;
      }

      const key = event.key.toLowerCase();
      if (!["s", "d", "m", "p"].includes(key)) return;

      // always stop the browser's own Save / Bookmark / Print / etc.
      event.preventDefault();
      event.stopPropagation();

      if (event.repeat || shortcutBusyRef.current) return;

      const current = shortcutRef.current;
      if (current.loading) return;

      let action: (() => void | Promise<void>) | null = null;

      if (key === "s") action = current.handleSave;
      else if (key === "m") {
        if (current.mode === "M") action = current.handleSave;
      } else if (key === "d") {
        if (current.mode === "M") action = current.handleDelete;
      } else if (key === "p") action = current.handlePrint;

      if (!action) return;

      shortcutBusyRef.current = true;
      Promise.resolve(action()).finally(() => {
        shortcutBusyRef.current = false;
      });
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  /* ---------- render ---------- */

  return (
    <div className="h-full w-full">
      <div className="pt-5">
        <main
          onKeyDown={handleEnterAsTab}
          className="mx-auto flex h-fit w-full max-w-300 flex-col border border-slate-400 bg-white text-[12px] text-slate-800 shadow-sm"
        >
          {messageDialog}

          {/* title bar */}
          <Header Name="Invoice" />

          {/*
            Header form: one grid, so every label and field sits on the same
            column lines in all three rows.
              cols: label | left field | label | field | label | field
          */}
          <section className="grid grid-cols-1 items-center gap-x-2 gap-y-2 bg-white px-5 py-3 md:grid-cols-[84px_574px_96px_minmax(120px,1fr)_80px_165px]">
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
                columns={BRANCH_COLUMNS}
                width="250px"
                menuWidth="310px"
                noOptionsText="No Branch Found"
                placeholder="Select"
              />
            </div>

            <label htmlFor="txtDocNo" className={`${labelCls} md:-translate-x-40`}>
              Invoice No. :
            </label>
            <div className="w-40 md:-translate-x-40">
              <input
                id="txtDocNo"
                maxLength={docNoLen > 0 ? docNoLen : undefined}
                className={inputCls}
                value={header.docNo}
                onChange={(e) => handleHeaderChange("docNo", e.target.value)}
                onBlur={handleDocNoBlur}
              />
            </div>


            <label htmlFor="dtpDate" className={`${labelCls} md:-mr-6`}>
              Date :
            </label>
            <div className="flex justify-end">
              <DateField
                id="dtpDate"
                value={header.date}
                onChange={(v) => handleHeaderChange("date", v)}
              />
            </div>

            {/* row 2 */}
            <label htmlFor="lkpCustomerID" className={`${labelCls} md:col-start-1 md:row-start-2`}>
              Customer :
            </label>
            <div className="flex min-w-0 gap-1 md:col-start-2 md:row-start-2">
              <div className="w-[142px] shrink-0">
                <Dropdown
                  inputId="lkpCustomerID"
                  value={header.customerId}
                  options={customerIdOptions}
                  onChange={handleCustomerChange}
                  columns={CUSTOMER_ID_COLUMNS}
                  width="100%"
                  menuWidth="575px"
                  noOptionsText="No Customer Found"
                />
              </div>
              <div ref={custNameBoxRef} className="w-[500px]">
                <Dropdown
                  inputId="lkpCustomerName"
                  value={header.customerId}
                  options={customerNameOptions}
                  onChange={handleCustomerChange}
                  columns={customerNameColumns}
                  width="100%"
                  menuWidth={custNameBoxW ? `${custNameBoxW + CUSTOMER_ID_COL_W + 1}px` : "620px"}
                  noOptionsText="No Customer Found"
                />
              </div>
            </div>

            <label htmlFor="lkpDivID" className={`${labelCls} md:col-start-3 md:row-start-2 md:justify-self-end`}>
              Div. ID :
            </label>
            <div className="min-w-0 md:col-span-3 md:col-start-4 md:row-start-2">
              {/* same lookup as the Sales Invoice Division (SalesInvoiceHeader) */}
              <CommonTableSelect
                inputId="lkpDivID"
                options={divisionOptions}
                value={divisionValue}
                onChange={(o) => handleHeaderChange("divId", o?.value ?? "")}
                columns={DIVISION_COLUMNS}
                valueKey="divName"
                width="100%"
                menuWidth="360px"
                headerFontSize="12px"
                isClearable={false}
                isSearchable
                filterOption={divisionFilter}
                isDisabled={!header.customerId || divisions.length === 0}
                placeholder={
                  !header.customerId ? "Select customer first" : "Select division"
                }
                noOptionsMessage={() => "No Division Found"}
                menuPortalTarget={
                  typeof document !== "undefined" ? document.body : undefined
                }
              />
            </div>

            {/* row 3: its own columns - "Payment Terms" starts where "Invoice No." starts in row 1 */}
            <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-2 md:col-span-6 md:row-start-3 md:grid-cols-[508px_minmax(0,1fr)]">
              <div className="grid min-w-0 grid-cols-[84px_minmax(0,1fr)] items-center gap-x-2">
                <label htmlFor="txtReference" className={labelCls}>
                  Reference :
                </label>
                <input
                  maxLength={40}
                  id="txtReference"
                  className={inputCls}
                  value={header.refNo}
                  onChange={(e) => handleHeaderChange("refNo", e.target.value)}
                />
              </div>

              <div className="grid min-w-0 grid-cols-[112px_minmax(0,1fr)] items-center gap-x-2 md:grid-cols-[max-content_minmax(0,1fr)]">
                <label htmlFor="txtPaymentTerms" className={labelCls}>
                  Payment Terms :
                </label>
                <input
                  id="txtPaymentTerms"
                  className={inputCls}
                  value={header.paymentTerms}
                  onChange={(e) => handleHeaderChange("paymentTerms", e.target.value)}
                />
              </div>
            </div>
          </section>

          {/* line grid (no inner scroll: it grows with the lines) */}
          <div className="mx-5 border border-[#B7ECD0]">
            <section className="overflow-x-auto bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="min-w-205">
                <div
                  className={`grid ${COLS} border-b border-[#B7ECD0] bg-[#EEFBF4] font-semibold text-slate-700`}
                >
                  <div className="border-r border-[#B7ECD0] px-1 py-2 text-center">
                    Line
                  </div>
                  <div className="border-r border-[#B7ECD0] py-2 pr-2 pl-[3px]">
                    Description
                  </div>
                  <div className="border-r border-[#B7ECD0] py-2 pr-2 pl-[3px]">
                    VAT Slab
                  </div>
                  <div className="border-r border-[#B7ECD0]  py-2 px-1 text-right leading-tight">
                    Amt. Ex. VAT
                  </div>
                  {/* VAT % column hidden (the VAT Slab brings the percentage)
                  <div className="border-r border-[#B7ECD0] px-1 py-2 text-right">
                    VAT
                  </div>
                  */}
                  <div className="border-r border-[#B7ECD0] px-1 py-2 text-right">
                    VAT Amt.
                  </div>
                  <div className="border-r border-[#B7ECD0] text-right px-1 py-2 leading-tight">
                    Amt. In. VAT
                  </div>
                  <div />
                </div>

                <div className="bg-white">
                  {rows.map((row, i) => (
                    <div
                      key={i}
                      className={`group grid ${COLS} h-22 focus-within:bg-[#f1fbf6]   `}
                    >
                      {/* line # (turns into a remove button on hover) */}
                      <div
                        className={`${cellCls} flex items-start justify-center py-1 leading-4.5 text-slate-500`}
                      >
                        <span>{i + 1}</span>
                      </div>

                      {/* description: 4 visible lines, no resize, scrolls for more */}
                      <div className={cellCls}>
                        <textarea
                          id={`txtDescription-${i}`}
                          rows={4}
                          value={row.description}
                          onChange={(e) =>
                            handleRowChange(i, { description: e.target.value })
                          }
                          onBlur={() => handleAddRowIfLast(i)}
                          className="block h-full w-full resize-none overflow-y-auto bg-transparent py-1 pr-2 pl-[3px] text-[14px] leading-4.5 outline-none focus:bg-[#d9f3e6]"
                        />
                      </div>

                      <div className={`${cellCls} flex items-start [&>div]:-mt-0.5 [&>div]:w-full [&>div]:[clip-path:inset(2px_0_0_0)]`}>
                        <Dropdown
                          inputId={`lkpVatSlab-${i}`}
                          value={row.vatSlab}
                          options={vatSlabOptions}
                          onChange={(v) => handleVatSlabChange(i, v)}
                          columns={VAT_SLAB_COLUMNS}
                          width="100%"
                          menuWidth={VAT_SLAB_MENU_W}
                          menuMarginLeft="-1px"
                          noOptionsText="No VAT Slab Found"
                          menuMaxHeight="323px" /* 35px header + 9 rows x 32px */
                          arrowOnFocusOnly
                          cellLook
                        />
                      </div>

                      <div className={cellCls}>
                        <label className={numCellCls}>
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
                            onBlur={() => {
                              /* format to 2 decimals on leaving the field (empty stays empty) */
                              const v = row.amountExclVat;
                              if (v !== "" && v !== ".") {
                                handleRowChange(i, {
                                  amountExclVat: num(v).toFixed(2),
                                });
                              } else if (v === ".") {
                                handleRowChange(i, { amountExclVat: "" });
                              }
                              handleAddRowIfLast(i);
                            }}
                          />
                        </label>
                      </div>
                      {/* VAT % column hidden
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
                      */}

                      <div
                        className={`${cellCls} flex items-start justify-end px-2 py-1 leading-4.5 text-slate-700`}
                      >
                        {moneyStr(row.vatAmt)}
                      </div>

                      <div className={cellCls}>
                        <label className={numCellCls}>
                          <input
                            id={`txtAmountInclVat-${i}`}
                            inputMode="decimal"
                            className={numInputCls}
                            value={row.amountInclVat}
                            onChange={(e) =>
                              handleInclChange(i, cleanNumber(e.target.value))
                            }
                            onBlur={() => {
                              const v = row.amountInclVat;
                              if (v === ".") {
                                handleInclChange(i, "");
                              } else if (v !== "") {
                                handleInclChange(i, num(v).toFixed(2));
                              }
                              handleAddRowIfLast(i);
                            }}
                          />
                        </label>
                      </div>

                      {/* separate right-end action column (28px, as in Receipt); X shows only on row hover/focus */}
                      <div
                        className={`${cellCls} flex items-center justify-center border-r-0`}
                      >
                        {isEntered(row) || num(row.amountInclVat) !== 0 ? (
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-label={`Delete line ${i + 1}`}
                            title="Delete line"
                            onClick={() => void handleDeleteRow(i)}
                            className="invisible inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-sm text-slate-500 hover:bg-red-100 hover:text-red-600 focus:visible group-focus-within:visible group-hover:visible"
                          >
                            <X size={14} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* totals: part of the footer, outside the table */}
          <div className="mx-5 overflow-x-auto">
            <div className="min-w-205">
              {/* totals sit under their columns */}
              <div
                className={`grid ${COLS} items-center bg-white py-2`}
              >


                <div className="col-span-2 flex items-center gap-2 pr-3 text-[14px] text-black">
                  <label
                    htmlFor="txtNote"
                    className="w-14 shrink-0 text-right"
                  >
                    Note :
                  </label>
                  <input
                    id="txtNote"
                    className={inputCls}
                    value={header.note}
                    onChange={(e) => handleHeaderChange("note", e.target.value)}
                  />
                </div>

                <div className="whitespace-nowrap px-2 text-right text-[14px] text-black">
                  Total :
                </div>

                <div className="px-1">
                  <div className={totalCellCls}>
                    {money(totals.amountExclVat)}
                  </div>
                </div>
                {/* <div /> (VAT % column hidden) */}
                <div className="px-1">
                  <div className={totalCellCls}>{money(totals.vatAmt)}</div>
                </div>
                <div className="px-1">
                  <div
                    className={`${totalCellCls} ${
                      totals.amountInclVat > 0
                        ? "border-green-500! font-semibold text-green-600!"
                        : ""
                    }`}
                  >
                    {money(totals.amountInclVat)}
                  </div>
                </div>
                <div />
              </div>
            </div>
          </div>

          {/* note + actions */}
          <footer className="relative bg-white px-4 pb-3">
            <AuditInfo
              createdBy={audit.savedBy}
              modifiedBy={audit.modifiedBy}
              className="absolute bottom-3 left-4"
            />

            <div className="flex flex-wrap justify-center gap-2 mt-1">
              <ActionButton
                id={mode === "M" ? "btnModify" : "btnSave"}
                label={mode === "M" ? "Modify" : "Save"}
                underlineIndex={0}
                disabled={loading}
                onClick={handleSave}
              />
              <ActionButton
                id="btnDelete"
                label="Delete"
                underlineIndex={0}
                disabled={loading || mode !== "M"}
                onClick={handleDelete}
              />
              <ActionButton
                id="btnPrint"
                label={printLoading ? "Loading..." : "Print"}
                underlineIndex={0}
                disabled={printLoading}
                onClick={handlePrint}
              />
              <ActionButton
                id="btnClear"
                label="Clear"
                underlineIndex={0}
                onClick={handleClearClick}
              />
            </div>
          </footer>

          {isPrint && printData && (
            <InvoicePrint
              data={printData}
              fileBase={`Invoice-${header.brId}-${printData.invoiceNo}`.replace(
                /[^\w.-]+/g,
                "_",
              )}
              buildPdf={buildInvoicePdf}
              onClose={() => {
                setIsPrint(false);
                setPrintData(null);
              }}
            />
          )}

          {dialog}
        </main>
      </div>
    </div>
  );
};

export default Invoice1Page;