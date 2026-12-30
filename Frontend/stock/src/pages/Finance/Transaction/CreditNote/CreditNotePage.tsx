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
  useCreditNote,
  emptyHeader,
  emptyRow,
  type CreditNoteHeader,
  type CreditNoteRow,
  type CustomerLookup,
  type VatSlabLookup,
} from "../../../../hooks/useCreditNote";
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
import CreditNotePrint from "../../../../components/Transaction/CreditNote/CreditNotePrint";
import { buildCreditNotePdf } from "../../../../components/Transaction/CreditNote/CreditNotePdf";
import type { CreditNotePrintData } from "../../../../types/creditNotePrintTypes";
dayjs.extend(customParseFormat);

/*
  Credit Note (invoice refund, old frmInvoiceRefund). Same layout as the Finance Invoice.
  header.date is kept as "DD-MM-YYYY".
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
const isEntered = (r: CreditNoteRow) =>
  r.description.trim() !== "" || num(r.amountExclVat) !== 0;

/* Recalculate one row: VAT Amt and Incl. VAT follow Excl. VAT and VAT % */
const recalcRow = (row: CreditNoteRow): CreditNoteRow => {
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

const CreditNotePage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const {
    fetchBranches,
    fetchDefaultBranch,
    fetchNextDocNo,
    fetchCustomers,
    fetchVatSlabs,
    fetchCreditNote,
    fetchSourceInvoice,
    saveCreditNote,
    deleteCreditNote,
    loading,
  } = useCreditNote();

  const { confirm, dialog } = useConfirmModal();

  const [header, setHeader] = useState<CreditNoteHeader>(emptyHeader);
  const [rows, setRows] = useState<CreditNoteRow[]>(createRows);
  const [mode, setMode] = useState<"S" | "M">("S");
  const [isPrint, setIsPrint] = useState(false);
  const [printData, setPrintData] = useState<CreditNotePrintData | null>(null);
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

  /* strict serial numbering: a new entry must use the next no. */
  const nextNoRef = useRef({ docNo: "", strictSerial: false });
  /* the Sales Invoice No. already offered, so that leaving the field again does not ask twice */
  const offeredInvoiceRef = useRef("");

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
    if (!getCoId()) return;

    let Clearled = false;

    fetchCustomers()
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

  /* next no. of a branch ("" = typed by hand) */
  const getNextNo = useCallback(
    async (brId: string) => {
      let next = { docNo: "", strictSerial: false };
      try {
        next = await fetchNextDocNo(getYear(), brId);
      } catch {
        /* no numbering set up: the no. is typed */
      }
      nextNoRef.current = next;
      if (next.docNo) setDocNoLen(next.docNo.length);
      return next.docNo;
    },
    [fetchNextDocNo],
  );

  /* default branch + its next no. */
  const getDefaults = useCallback(async () => {
    try {
      const brId = await fetchDefaultBranch();
      if (!brId) return null;
      return { brId, docNo: await getNextNo(brId) };
    } catch {
      return null;
    }
  }, [fetchDefaultBranch, getNextNo]);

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
    <K extends keyof CreditNoteHeader>(field: K, value: CreditNoteHeader[K]) => {
      setHeader((prev) => ({ ...prev, [field]: value }));

      // new entry: a different branch has its own invoice no.
      if (field === "brId" && mode === "S" && value) {
        void getNextNo(String(value)).then((docNo) =>
          setHeader((prev) => ({ ...prev, docNo })),
        );
      }
    },
    [mode, getNextNo],
  );

  const handleCustomerChange = useCallback((customerId: string) => {
    setHeader((prev) => ({ ...prev, customerId }));
  }, []);

  const handleRowChange = useCallback(
    (index: number, patch: Partial<CreditNoteRow>) => {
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

  /* X button: the line is removed from the grid; a saved document changes when Modify is pressed */
  const handleDeleteRow = useCallback(
    async (index: number) => {
      const ok = await confirm({
        title: "Credit Note",
        message: `Do you want to delete Line ${index + 1}?`,
        confirmLabel: "Yes",
        cancelLabel: "No",
      });
      if (!ok) return;
      setRows((prev) => [...prev.filter((_, i) => i !== index), emptyRow()]);
    },
    [confirm],
  );

  /* keep a blank row at the bottom so the user can always keep typing */
  const handleAddRowIfLast = useCallback((index: number) => {
    setRows((prev) =>
      index === prev.length - 1 && isEntered(prev[index])
        ? [...prev, emptyRow()]
        : prev,
    );
  }, []);

  /* "Item already exists !" (VB ValidateRow): only for a description that was just changed */
  const focusTextRef = useRef("");
  const handleDescriptionBlur = useCallback(
    (index: number) => {
      const text = rows[index]?.description.trim().toLowerCase();
      if (
        text &&
        text !== focusTextRef.current &&
        rows.some((r, i) => i !== index && r.description.trim().toLowerCase() === text)
      ) {
        notify.warning("Item already exists !");
        setRows((prev) =>
          prev.map((r, i) => (i === index ? { ...r, description: "" } : r)),
        );
        return;
      }
      handleAddRowIfLast(index);
    },
    [rows, notify, handleAddRowIfLast],
  );

  const handleClear = useCallback(async () => {
    offeredInvoiceRef.current = "";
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

  /* rows of a loaded document, padded to the empty grid */
  const fillRows = useCallback((list: CreditNoteRow[]) => {
    setRows([
      ...list,
      ...Array.from({ length: Math.max(ROW_COUNT - list.length, 0) }, emptyRow),
    ]);
  }, []);

  /* Load an existing credit note when its No. field is left */
  const handleDocNoBlur = useCallback(async () => {
    if (!header.brId || !header.docNo) return;

    let found;
    try {
      found = await fetchCreditNote(getYear(), header.brId, header.docNo);
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Failed to fetch credit note");
      return;
    }

    if (found) {
      setHeader(found.header);
      fillRows(found.rows);
      setAudit({ savedBy: found.savedBy, modifiedBy: found.modifiedBy });
      setMode("M");
      return;
    }

    // Not found: if an existing document was loaded before, don't keep its data
    if (mode === "M") {
      setHeader({ ...emptyHeader(), brId: header.brId, docNo: header.docNo });
      setRows(createRows());
      setAudit({ savedBy: "", modifiedBy: "" });
    }
    setMode("S");

    const next = nextNoRef.current;
    if (next.strictSerial && header.docNo.trim().toUpperCase() !== next.docNo.toUpperCase()) {
      notify.warning("Credit Note No. should be Strictly Serial.");
    }
  }, [fetchCreditNote, fillRows, header.brId, header.docNo, mode, notify]);

  /* new entry: offer to copy the items of the typed Sales Invoice */
  const handleSalesInvoiceBlur = useCallback(async () => {
    const invNo = header.salesInvoiceNo.trim();
    const key = `${header.brId}/${invNo.toUpperCase()}`;
    if (mode !== "S" || !header.brId || !invNo || offeredInvoiceRef.current === key) return;

    let found;
    try {
      found = await fetchSourceInvoice(getYear(), header.brId, invNo);
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Failed to fetch invoice");
      return;
    }
    if (!found) return;

    offeredInvoiceRef.current = key;
    const ok = await confirm({
      title: "Credit Note",
      message: "Do you want to retrieve the items from the Invoice?",
      confirmLabel: "Yes",
      cancelLabel: "No",
    });
    if (!ok) return;

    const source = found;
    setHeader((prev) => ({
      ...prev,
      date: source.header.date,
      customerId: source.header.customerId,
      refNo: source.header.refNo,
      paymentTerms: source.header.paymentTerms,
      note: source.header.note,
    }));
    /* the line nos of the invoice are not the line nos of the new document */
    fillRows(source.rows.map((r) => ({ ...r, slNo: undefined })));
  }, [header.salesInvoiceNo, header.brId, mode, fetchSourceInvoice, fillRows, confirm, notify]);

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
      notify.warning("Please enter 'Credit Note No.'");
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
      const saved = await saveCreditNote({
        mode,
        year: getYear(),
        header,
        rows: entered,
        TotNtAmt,
        TotSAmt,
        TotZAmt,
      });
      if (saved.docNoChanged)
        notify.warning(`Credit Note No. is changed to ${saved.docNo}`);
      // the form is cleared only after the user clicks OK on the message
      notify.success(mode === "S" ? "Saved" : "Modified", () => {
        void handleClear();
      });
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Not saved, try again");
    }
  }, [header, rows, mode, TotNtAmt, TotSAmt, TotZAmt, saveCreditNote, handleClear, notify]);

  const handleDelete = useCallback(async () => {
    if (mode !== "M") {
      notify.warning("Load a saved credit note to delete it");
      return;
    }
    const ok = await confirm({
      title: "Credit Note",
      message: "Do you want to delete ?",
    });
    if (!ok) return;
    try {
      await deleteCreditNote(getYear(), header.brId, header.docNo);
      notify.success("Deleted");
      handleClear();
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Not deleted, try again",
      );
    }
  }, [mode, confirm, deleteCreditNote, header.brId, header.docNo, handleClear, notify]);

  const handlePrint = useCallback(async () => {
    if (printLoading) return;
    if (!header.brId.trim()) {
      notify.warning("Please select a branch");
      return;
    }
    if (!header.docNo.trim()) {
      notify.warning("Please enter a credit note number");
      document.getElementById("txtDocNo")?.focus();
      return;
    }

    setPrintLoading(true);
    try {
      const params = new URLSearchParams({
        brId: header.brId,
        docNo: header.docNo.trim(),
        fcoid: getCoId(),
      });
      const response = await apiFetch(
        `${import.meta.env.VITE_API_URL}/credit-note/print?${params}`,
      );
      const result = (await response.json()) as {
        success?: boolean;
        data?: CreditNotePrintData;
        message?: string;
      };

      if (!response.ok || !result.success || !result.data) {
        throw new Error(
          result.message || "Failed to fetch credit note print data.",
        );
      }

      setPrintData(result.data);
      setIsPrint(true);
    } catch (error) {
      console.error("Credit note print data fetch error:", error);
      notify.error(
        error instanceof Error
          ? error.message
          : "Cannot connect to the Credit Note API.",
      );
    } finally {
      setPrintLoading(false);
    }
  }, [header.brId, header.docNo, notify, printLoading]);

  // never fall back to the browser's whole-page print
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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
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
          <Header Name="Credit Note" />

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

            <label htmlFor="txtDocNo" className={`${labelCls} md:-translate-x-40 md:justify-self-end`}>
              Credit Note No. :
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

            <label htmlFor="txtSalesInvoiceNo" className={`${labelCls} md:col-start-3 md:row-start-2 md:col-span-2 md:justify-self-end md:translate-x-[93px]`}>
              Sales Invoice No. :
            </label>
            <div className="flex justify-end md:col-span-2 md:col-start-5 md:row-start-2">
              <input
                id="txtSalesInvoiceNo"
                maxLength={14}
                className="input-style w-40"
                value={header.salesInvoiceNo}
                disabled={mode === "M"}
                onChange={(e) => handleHeaderChange("salesInvoiceNo", e.target.value)}
                onBlur={handleSalesInvoiceBlur}
              />
            </div>

            {/* row 3: its own two equal columns - Reference (left 50%) | Payment Terms (right 50%) */}
            <div className="grid min-w-0 grid-cols-1 gap-x-8 gap-y-2 md:col-span-6 md:row-start-3 md:grid-cols-2">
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

              <div className="grid min-w-0 grid-cols-[112px_minmax(0,1fr)] items-center gap-x-2">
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
                          onFocus={() => {
                            focusTextRef.current = row.description.trim().toLowerCase();
                          }}
                          onBlur={() => handleDescriptionBlur(i)}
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
            <CreditNotePrint
              data={printData}
              fileBase={`CreditNote-${header.brId}-${printData.invoiceNo}`.replace(
                /[^\w.-]+/g,
                "_",
              )}
              buildPdf={buildCreditNotePdf}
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

export default CreditNotePage;