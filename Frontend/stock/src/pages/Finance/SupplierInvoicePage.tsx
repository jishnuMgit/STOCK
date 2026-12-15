import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import {
  useSupplierInvoice,
  emptyHeader,
  emptyRow,
  type SupplierInvoiceHeader,
  type SupplierInvoiceRow,
  type PartyLookup,
  type AccountLookup,
  type CostCenterLookup,
  type VatSlabLookup,
} from "../../hooks/useSupplierInvoice";
import { useConfirmModal } from "../../hooks/useConfirmModal";
import { useMessageModal } from "../../hooks/useMessageModal";
import { sortCustomersByName } from "../../utils/customerSort";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../components/common/CommonTableSelect";
import ActionButton from "../../components/common/ActionButton";
import AuditInfo from "../../components/common/AuditInfo";
import Header from "../../components/common/Header";
import { useEnterAsTab } from "../../hooks/useEnterAsTab";
import { useInitialFocus } from "../../hooks/useInitialFocus";
import { Plus, PlusCircle } from "lucide-react";

dayjs.extend(customParseFormat);

/*
  Supplier Invoice (built from Invoice1Page)

  Hook file  : hooks/useSupplierInvoice  (you need to create it, same shape as useInvoice1)

  SupplierInvoiceHeader must contain:
    brId, docNo, date, supplierId, miscSupplierId,
    supInvNo, supInvDate, glDescription, note

  SupplierInvoiceRow must contain:
    accountId, accountName, ccId, vatSlab, vatPercent,
    amountExclVat, vatAmt, amountInclVat

  Hook functions used:
    fetchBranches, fetchDefaultBranch, fetchNextDocNo,
    fetchSuppliers, fetchMiscSuppliers, fetchAccounts, fetchCostCenters,
    fetchVatSlabs, fetchInvoice, saveInvoice, deleteInvoice, loading

  header.date and header.supInvDate are kept as "DD-MM-YYYY".
*/

const DATE_FORMAT = "DD-MM-YYYY";

const ROW_COUNT = 10;
const createRows = () => Array.from({ length: ROW_COUNT }, emptyRow);

const getYear = () =>
  localStorage.getItem("PstrYear") || String(new Date().getFullYear());

const getCoId = () => localStorage.getItem("PstrCoID") ?? "";

const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/* A row is "entered" when it has an account or an amount */
const isEntered = (r: SupplierInvoiceRow) =>
  r.accountId.trim() !== "" || num(r.amountExclVat) !== 0;

/* Recalculate one row: VAT Amt and Incl. VAT follow Excl. VAT and VAT % */
const recalcRow = (row: SupplierInvoiceRow): SupplierInvoiceRow => {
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

/* line grid: Sl | Account ID | Account Name | C.C. ID | VAT Slab | Amt. Ex. VAT | VAT Amt. | Amt. In. VAT */
const COLS =
  "grid-cols-[44px_130px_540px_90px_90px_130px_105px_130px]";
const cellCls = "border-r border-b border-[#B7ECD0]";
const numInputCls =
  "h-full w-full bg-transparent px-2 text-right text-[14px] outline-none focus:bg-[#d9f3e6]";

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

/* ---------- lookup (shared Finance lookup) ---------- */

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

const VAT_SLAB_COLUMNS = [
  { key: "value", label: "ID", width: "70px" },
  { key: "name", label: "Description", width: "1fr" },
  { key: "vatPer", label: "VAT %", width: "70px" },
];

const PARTY_ID_COLUMNS = [
  { key: "value", label: "ID", width: "120px" },
  { key: "name", label: "Name" },
];

const PARTY_NAME_COLUMNS = [
  { key: "name", label: "Name" },
  { key: "value", label: "ID", width: "120px" },
];

const ACCOUNT_COLUMNS = [
  { key: "value", label: "Account ID", width: "110px" },
  { key: "name", label: "Account Name" },
];

const ACCOUNT_NAME_COLUMNS = [
  { key: "name", label: "Account Name" },
  { key: "value", label: "Account ID", width: "110px" },
];

const CC_COLUMNS = [
  { key: "value", label: "C.C. ID", width: "80px" },
  { key: "name", label: "Cost Centre" },
];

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
  /* grid-cell look: no "Select" text, no box border, Receipt list colours */
  cellLook?: boolean;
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
    isClearable={clearable}
    filterOption={lookupFilter}
    noOptionsMessage={() => noOptionsText}
    menuPortalTarget={
      typeof document !== "undefined" ? document.body : undefined
    }
  />
);

/* ---------- page ---------- */

const SupplierInvoicePage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const {
    fetchBranches,
    fetchDefaultBranch,
    fetchNextDocNo,
    fetchSuppliers,
    fetchMiscSuppliers,
    fetchAccounts,
    fetchCostCenters,
    fetchVatSlabs,
    fetchInvoice,
    saveInvoice,
    deleteInvoice,
    loading,
  } = useSupplierInvoice();

  const { confirm, dialog } = useConfirmModal();

  const [header, setHeader] = useState<SupplierInvoiceHeader>(emptyHeader);
  const [rows, setRows] = useState<SupplierInvoiceRow[]>(createRows);
  const [mode, setMode] = useState<"S" | "M">("S");
  const [audit, setAudit] = useState({ savedBy: "", modifiedBy: "" });
  const [branches, setBranches] = useState<Option[]>([]);
  const [suppliers, setSuppliers] = useState<PartyLookup[]>([]);
  const [miscSuppliers, setMiscSuppliers] = useState<PartyLookup[]>([]);
  const [accounts, setAccounts] = useState<AccountLookup[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenterLookup[]>([]);
  const [vatSlabs, setVatSlabs] = useState<VatSlabLookup[]>([]);
  const [defaultsLoaded, setDefaultsLoaded] = useState(false);

  /* Enter moves to the next field */
  const handleEnterAsTab = useEnterAsTab();

  /* Invoice Amt. = total incl. VAT of all lines */
  const invoiceAmt = useMemo(() => {
    const exclTotal = rows.reduce((t, r) => t + num(r.amountExclVat), 0);
    const vatTotal = rows.reduce((t, r) => t + num(r.vatAmt), 0);
    const inclTotal = rows.reduce((t, r) => t + num(r.amountInclVat), 0);
    return { exclTotal, vatTotal, inclTotal };
  }, [rows]);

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

    fetchSuppliers(coId)
      .then((list) => {
        if (!Clearled) setSuppliers(list);
      })
      .catch(() => {
        if (!Clearled) setSuppliers([]);
      });

    fetchMiscSuppliers(coId)
      .then((list) => {
        if (!Clearled) setMiscSuppliers(list);
      })
      .catch(() => {
        if (!Clearled) setMiscSuppliers([]);
      });

    fetchAccounts(coId)
      .then((list) => {
        if (!Clearled) setAccounts(list);
      })
      .catch(() => {
        if (!Clearled) setAccounts([]);
      });

    fetchCostCenters(coId)
      .then((list) => {
        if (!Clearled) setCostCenters(list);
      })
      .catch(() => {
        if (!Clearled) setCostCenters([]);
      });

    return () => {
      Clearled = true;
    };
  }, [fetchSuppliers, fetchMiscSuppliers, fetchAccounts, fetchCostCenters]);

  useEffect(() => {
    let Clearled = false;
    fetchVatSlabs()
      .then((list) => {
        if (!Clearled) setVatSlabs(list);
      })
      .catch(() => {
        if (!Clearled) setVatSlabs([]);
      });
    return () => {
      Clearled = true;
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

  const supplierIdOptions: Option[] = useMemo(
    () => suppliers.map((c) => ({ value: c.id, label: c.id, name: c.name })),
    [suppliers],
  );
  const supplierNameOptions: Option[] = useMemo(
    () =>
      sortCustomersByName(suppliers, (c) => c.name).map((c) => ({
        value: c.id,
        label: c.name,
        name: c.name,
      })),
    [suppliers],
  );

  const miscIdOptions: Option[] = useMemo(
    () =>
      miscSuppliers.map((c) => ({ value: c.id, label: c.id, name: c.name })),
    [miscSuppliers],
  );
  const miscNameOptions: Option[] = useMemo(
    () =>
      sortCustomersByName(miscSuppliers, (c) => c.name).map((c) => ({
        value: c.id,
        label: c.name,
        name: c.name,
      })),
    [miscSuppliers],
  );

  const accountOptions: Option[] = useMemo(
    () => accounts.map((a) => ({ value: a.id, label: a.id, name: a.name })),
    [accounts],
  );

  const accountNameOptions: Option[] = useMemo(
    () =>
      [...accounts]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((a) => ({ value: a.id, label: a.name, name: a.name })),
    [accounts],
  );

  const ccOptions: Option[] = useMemo(
    () =>
      costCenters.map((c) => ({ value: c.id, label: c.id, name: c.name })),
    [costCenters],
  );

  /* default branch + its next entry no. (only fetches, sets no state) */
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

  /* the cursor starts in Entry No. once the default branch / no. have loaded */
  useInitialFocus(defaultsLoaded, "txtDocNo");

  /* ---------- handlers ---------- */

  const handleHeaderChange = useCallback(
    <K extends keyof SupplierInvoiceHeader>(
      field: K,
      value: SupplierInvoiceHeader[K],
    ) => {
      setHeader((prev) => ({ ...prev, [field]: value }));

      // new entry: a different branch has its own entry no.
      if (field === "brId" && mode === "S" && value) {
        fetchNextDocNo(getYear(), String(value))
          .then((docNo) => setHeader((prev) => ({ ...prev, docNo })))
          .catch(() => undefined);
      }
    },
    [mode, fetchNextDocNo],
  );

  /* Supplier and Misc. Supplier are either/or: picking one clears the other */
  const handleSupplierChange = useCallback((id: string) => {
    setHeader((prev) => ({
      ...prev,
      supplierId: id,
      miscSupplierId: id ? "" : prev.miscSupplierId,
    }));
  }, []);

  const handleMiscSupplierChange = useCallback((id: string) => {
    setHeader((prev) => ({
      ...prev,
      miscSupplierId: id,
      supplierId: id ? "" : prev.supplierId,
    }));
  }, []);

  const handleRowChange = useCallback(
    (index: number, patch: Partial<SupplierInvoiceRow>) => {
      setRows((prev) =>
        prev.map((row, i) =>
          i === index ? recalcRow({ ...row, ...patch }) : row,
        ),
      );
    },
    [],
  );

  /* the account brings its name into the line */
  const handleAccountChange = useCallback(
    (index: number, accountId: string) => {
      const acc = accounts.find((a) => a.id === accountId);
      handleRowChange(index, {
        accountId,
        accountName: acc?.name ?? "",
      });
    },
    [accounts, handleRowChange],
  );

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

  /* keep a blank row at the bottom so the user can always keep typing */
  const handleAddRowIfLast = useCallback((index: number) => {
    setRows((prev) =>
      index === prev.length - 1 && isEntered(prev[index])
        ? [...prev, emptyRow()]
        : prev,
    );
  }, []);

  /* Add: new Misc. Supplier (TODO: open your Misc. Supplier master / dialog here) */
  const handleAddMiscSupplier = useCallback(() => {
    notify.warning("Add Misc. Supplier is not connected yet");
  }, [notify]);

  const handleClear = useCallback(async () => {
    setHeader(emptyHeader());
    setRows(createRows());
    setMode("S");
    setAudit({ savedBy: "", modifiedBy: "" });

    const d = await getDefaults();
    if (d) setHeader((prev) => ({ ...prev, brId: d.brId, docNo: d.docNo }));
  }, [getDefaults]);

  /* Load an existing entry when the Entry No. field is left */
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

    // Not found: if an existing entry was loaded before, don't keep its data
    if (mode === "M") {
      setHeader({ ...emptyHeader(), brId: header.brId, docNo: header.docNo });
      setRows(createRows());
      setAudit({ savedBy: "", modifiedBy: "" });
    }
    setMode("S");
  }, [fetchInvoice, header.brId, header.docNo, mode]);

  const handleSave = useCallback(async () => {
    if (!header.brId) {
      notify.warning("Please select 'Branch'");
      document.getElementById("cmbBranch")?.focus();
      return;
    }

    if (!header.docNo.trim()) {
      notify.warning("Please enter 'Entry No.'");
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

    if (!header.supplierId && !header.miscSupplierId) {
      notify.warning("Please select a 'Supplier' or 'Misc Supplier'");
      document.getElementById("lkpSupplierID")?.focus();
      return;
    }

    if (!header.supInvNo.trim()) {
      notify.warning("Please enter 'Sup. Invoice No.'");
      document.getElementById("txtSupInvNo")?.focus();
      return;
    }

    const entered = rows.filter(isEntered);
    if (entered.length === 0) {
      notify.warning("Please enter at least one line");
      document.getElementById("lkpAccountID-0")?.focus();
      return;
    }

    /* every entered line needs an account, a VAT slab and an amount */
    for (const [i, row] of rows.entries()) {
      if (!isEntered(row)) continue;
      const slNo = rows.slice(0, i + 1).filter(isEntered).length;
      if (row.accountId.trim() === "") {
        notify.warning(`Line : ${slNo} - Please select 'Account ID'`);
        document.getElementById(`lkpAccountID-${i}`)?.focus();
        return;
      }
      if (row.vatSlab.trim() === "") {
        notify.warning(`Line : ${slNo} - Please select 'VAT Slab'`);
        document.getElementById(`lkpVatSlab-${i}`)?.focus();
        return;
      }
      if (row.amountExclVat.trim() === "") {
        notify.warning(`Line : ${slNo} - Please enter 'Amt. Ex. VAT'`);
        document.getElementById(`txtAmount-${i}`)?.focus();
        return;
      }
      if (row.vatPercent.trim() === "") {
        notify.warning(`Line : ${slNo} - VAT % is missing, select 'VAT Slab'`);
        document.getElementById(`lkpVatSlab-${i}`)?.focus();
        return;
      }
    }

    try {
      const saved = await saveInvoice({
        mode,
        year: getYear(),
        header,
        rows: entered,
      });
      if (saved.docNoChanged)
        notify.warning(`Entry No. is changed to ${saved.docNo}`);
      notify.success(mode === "S" ? "Saved" : "Modified");
      handleClear();
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Not saved, try again");
    }
  }, [header, rows, mode, saveInvoice, handleClear, notify]);

  const handleDelete = useCallback(async () => {
    if (mode !== "M") {
      notify.warning("Load a saved entry to delete it");
      return;
    }
    const ok = await confirm({
      title: "Supplier Invoice",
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
  }, [mode, confirm, deleteInvoice, header.brId, header.docNo, handleClear, notify]);

  const handlePrint = useCallback(() => window.print(), []);

  /* Find: jump to Entry No. so the user can type a number and tab out to load it */
  const handleFind = useCallback(() => {
    document.getElementById("txtDocNo")?.focus();
  }, []);

  /* TODO: connect these three to your own screens / APIs */
  const handlePrintJv = useCallback(() => {
    notify.warning("Print JV is not connected yet");
  }, [notify]);

  const handleAttach = useCallback(() => {
    notify.warning("Attach is not connected yet");
  }, [notify]);

  const handlePost = useCallback(() => {
    notify.warning("Post is not connected yet");
  }, [notify]);

  const handleClose = useCallback(() => window.history.back(), []);

  /* ---------- keyboard shortcuts: Ctrl+S / D / M / P ---------- */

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
    <div className="h-full w-full bg-white">
      <div className="pt-5">
        <main
          onKeyDown={handleEnterAsTab}
          className="mx-auto flex h-fit w-full max-w-322 min-w-289 flex-col border border-slate-400 bg-white text-[12px] text-slate-800 shadow-sm"
        >
          {messageDialog}

          {/* title bar */}
          <Header Name="Supplier Invoice" />

          {/*
            Header form: one grid so labels and fields share column lines.
              cols: label | left field | label | field | label | field
          */}
          <section className="grid grid-cols-1 relative items-center gap-x-2 gap-y-2 bg-white px-3 py-3 md:grid-cols-[120px_302px_96px_minmax(30px,1fr)_130px_140px]">
            {/* row 1 : Branch | Entry No. | Date */}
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
              />
            </div>

            <label htmlFor="txtDocNo" className={labelCls}>
              Entry No. :
            </label>
            <div className="w-40">
              <input
                id="txtDocNo"
                className={inputCls}
                value={header.docNo}
                onChange={(e) => handleHeaderChange("docNo", e.target.value)}
                onBlur={handleDocNoBlur}
              />
            </div>

            <label htmlFor="dtpDate" className={labelCls}>
              Date :
            </label>
            <DateField
              id="dtpDate"
              value={header.date}
              onChange={(v) => handleHeaderChange("date", v)}
            />

            {/* row 2 : Supplier */}
            <label
              htmlFor="lkpSupplierID"
              className={`${labelCls} w-25 md:col-start-1 md:row-start-2`}
            >
              Supplier :
            </label>
            <div className="flex min-w-0 gap-1 md:col-start-2 md:row-start-2">
              <div className="w-30 shrink-0">
                <Dropdown
                  inputId="lkpSupplierID"
                  value={header.supplierId}
                  options={supplierIdOptions}
                  onChange={handleSupplierChange}
                  columns={PARTY_ID_COLUMNS}
                  width="100%"
                  menuWidth="575px"
                  noOptionsText="No Supplier Found"
                  clearable
                />
              </div>
              <div className="w-112.5 shrink-0">
                <Dropdown
                  inputId="lkpSupplierName"
                  value={header.supplierId}
                  options={supplierNameOptions}
                  onChange={handleSupplierChange}
                  columns={PARTY_NAME_COLUMNS}
                  width="100%"
                  menuWidth="575px"
                  noOptionsText="No Supplier Found"
                  clearable
                />
              </div>
            </div>

            {/* row 3 : Misc Supplier + Add */}
            <label
              htmlFor="lkpMiscSupplierID"
              className={`${labelCls} w-25 md:col-start-1 md:row-start-3`}
            >
               Misc Sup. :
            </label>
            <div className="flex min-w-0 gap-1 md:col-start-2 md:col-span-4 md:row-start-3">
              <div className="w-30 shrink-0">
                <Dropdown
                  inputId="lkpMiscSupplierID"
                  value={header.miscSupplierId}
                  options={miscIdOptions}
                  onChange={handleMiscSupplierChange}
                  columns={PARTY_ID_COLUMNS}
                  width="100%"
                  menuWidth="575px"
                  noOptionsText="No Misc Supplier Found"
                  clearable
                />
              </div>
              <div className="min-w-0 w-[780px]">
                <Dropdown
                  inputId="lkpMiscSupplierName"
                  value={header.miscSupplierId}
                  options={miscNameOptions}
                  onChange={handleMiscSupplierChange}
                  columns={PARTY_NAME_COLUMNS}
                  width="100%"
                  menuWidth="575px"
                  noOptionsText="No Misc Supplier Found"
                  clearable
                />
              </div>
            </div>
            <div className="flex h-[30px] absolute right-50 top-22 cursor-pointer">
              <div className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-green-600">
                <Plus color="white" />
              </div>
            </div>

            {/* row 4 : Sup. Invoice No. | Sup. Invoice Date */}
            <label
              htmlFor="txtSupInvNo"
              className={`${labelCls} md:col-start-1 md:row-start-4`}
            >
              Sup. Invoice No. :
            </label>
            <div className="w-62.5 md:col-start-2 md:row-start-4">
              <input
                id="txtSupInvNo"
                maxLength={30}
                className={inputCls}
                value={header.supInvNo}
                onChange={(e) =>
                  handleHeaderChange("supInvNo", e.target.value)
                }
              />
            </div>

            <label
              htmlFor="dtpSupInvDate"
              className={`${labelCls} md:col-start-5 md:row-start-4`}
            >
              Sup. Invoice Date :
            </label>
            <div className="md:col-start-6 md:row-start-4">
              <DateField
                id="dtpSupInvDate"
                value={header.supInvDate}
                onChange={(v) => handleHeaderChange("supInvDate", v)}
              />
            </div>
          </section>

          {/* line grid (no inner scroll: it grows with the lines) */}
          <div className="mx-3 border border-[#B7ECD0]">
            <section className="overflow-x-auto bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="min-w-250">
                <div
                  className={`grid ${COLS} border-b border-[#B7ECD0] bg-[#EEFBF4] font-semibold text-slate-700`}
                >
                  <div className="border-r border-[#B7ECD0] px-1 py-2 text-center">
                    Sl.#
                  </div>
                  <div className="border-r border-[#B7ECD0] px-2 py-2">
                    Account ID
                  </div>
                  <div className="border-r border-[#B7ECD0] px-2 py-2">
                    Account Name
                  </div>
                  <div className="border-r border-[#B7ECD0] px-2 py-2">
                    C.C. ID
                  </div>
                  <div className="border-r border-[#B7ECD0] px-2 py-2">
                    VAT Slab
                  </div>
                  <div className="border-r border-[#B7ECD0] px-1 py-2 text-right leading-tight">
                    Amt. Ex. VAT
                  </div>
                  <div className="border-r border-[#B7ECD0] px-1 py-2 text-right">
                    VAT Amt.
                  </div>
                  <div className="px-1 py-2 text-right leading-tight">
                    Amt. In. VAT
                  </div>
                </div>

                <div className="bg-white">
                  {rows.map((row, i) => (
                    <div
                      key={i}
                      className={`group grid ${COLS} h-8 focus-within:bg-[#f1fbf6]`}
                    >
                      {/* sl # */}
                      <div
                        className={`${cellCls} flex items-center justify-center text-slate-500`}
                      >
                        <span>{i + 1}</span>
                      </div>

                      {/* account id */}
                      <div
                        className={`${cellCls} flex items-center [&>div]:w-full`}
                      >
                        <Dropdown
                          inputId={`lkpAccountID-${i}`}
                          value={row.accountId}
                          options={accountOptions}
                          onChange={(v) => handleAccountChange(i, v)}
                          columns={ACCOUNT_COLUMNS}
                          width="100%"
                          menuWidth="680px"
                          
                          noOptionsText="No Account Found"
                          cellLook
                        />
                      </div>

                      {/* account name (follows the account) */}
                      <div
                        className={`${cellCls} flex items-center [&>div]:w-full`}
                      >
                        <Dropdown
                          inputId={`lkpAccountName-${i}`}
                          value={row.accountId}
                          options={accountNameOptions}
                          onChange={(v) => handleAccountChange(i, v)}
                          columns={ACCOUNT_NAME_COLUMNS}
                          width="100%"
                          menuWidth="650px"
                          noOptionsText="No Account Found"
                          clearable
                          cellLook
                        />
                      </div>

                      {/* cost centre */}
                      <div
                        className={`${cellCls} flex items-center [&>div]:w-full`}
                      >
                        <Dropdown
                          inputId={`lkpCcID-${i}`}
                          value={row.ccId}
                          options={ccOptions}
                          onChange={(v) => handleRowChange(i, { ccId: v })}
                          columns={CC_COLUMNS}
                          width="100%"
                          menuWidth="320px"
                          noOptionsText="No Cost Centre Found"
                          clearable
                          cellLook
                        />
                      </div>

                      {/* vat slab */}
                      <div
                        className={`${cellCls} flex items-center [&>div]:w-full`}
                      >
                        <Dropdown
                          inputId={`lkpVatSlab-${i}`}
                          value={row.vatSlab}
                          options={vatSlabOptions}
                          onChange={(v) => handleVatSlabChange(i, v)}
                          columns={VAT_SLAB_COLUMNS}
                          width="100%"
                          menuWidth="290px"
                          noOptionsText="No VAT Slab Found"
                          cellLook
                        />
                      </div>

                      {/* amt. ex. vat */}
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

                      {/* vat amt. */}
                      <div
                        className={`${cellCls} flex items-center justify-end px-2 text-slate-700`}
                      >
                        {moneyStr(row.vatAmt)}
                      </div>

                      {/* amt. in. vat */}
                      <div
                        className={`${cellCls} flex items-center justify-end border-r-0 px-2 text-slate-700`}
                      >
                        {moneyStr(row.amountInclVat)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* line totals: sit under their columns */}
          <div className="mx-2 overflow-x-auto">
            <div className="min-w-250">
              <div className={`grid ${COLS} items-center bg-white py-2 ml-2`}>
                <div className="col-span-4 " />
                <label htmlFor="" className="z-[1000] ml-10 text-[14px]">Total :</label>

                <div className="px-1">
                  <div className={totalCellCls}>
                    {money(invoiceAmt.exclTotal)}
                  </div>
                </div>
                <div className="px-1">
                  <div className={totalCellCls}>
                    {money(invoiceAmt.vatTotal)}
                  </div>
                </div>
                <div className="px-1">
                  <div className={totalCellCls}>
                    {money(invoiceAmt.inclTotal)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* GL description, note and the Invoice Amt. */}
          <section className="grid grid-cols-1 relative  items-center gap-x-2 gap-y-2 bg-white px-5 py-2 md:grid-cols-[110px_minmax(0,1fr)_120px_285px] ">
            <label
              htmlFor="txtGlDescription"
              className={`${labelCls} md:col-start-1 md:row-start-1 -mt-15`}
            >
              GL Description :
            </label>
            <div className="min-w-0 md:col-start-2 md:row-start-1 -mt-15">
              <input
                id="txtGlDescription"
                className={inputCls}
                value={header.glDescription}
                onChange={(e) =>
                  handleHeaderChange("glDescription", e.target.value)
                }
              />
            </div>
            

            <label
              htmlFor="txtNote"
              className={`${labelCls} md:col-start-1 md:row-start-2 -mt-12`}
            >
              Note :
            </label>
            <div className="min-w-0 md:col-start-2 md:row-start-2 -mt-3">
              <textarea
                id="txtNote"
                rows={2}
                className={inputCls}
                style={{ height: "60px", minHeight: "40px" }}
                value={header.note}
                onChange={(e) => handleHeaderChange("note", e.target.value)}
              />
            </div>
           
           
<div className=" absolute flex justify-center items-center gap-2 right-3 top-2">
      <div className="whitespace-nowrap text-right text-[14px] font-bold text-red-600 md:col-start-3 md:row-start-2">
              Invoice Amt. :
            </div>
            <div className="md:col-start-4 md:row-start-2">
              <div
                className={`${totalCellCls} w-[123px] font-bold !text-red-600`}
                id="txtInvoiceAmt"
              >
                {money(invoiceAmt.inclTotal)}
              </div>
            </div>
</div>
 <div className="mt-1 absolute right-84 top-2">
                <ActionButton
                id="btnAttach"
                label="Attach"
                underlineIndex={0}
                onClick={handleAttach}
              />
              </div>
            {/* only the red Invoice Amt. (Total Amt. and VAT Amt. removed) */}
          
          </section>

          {/* actions */}
          <footer className="relative bg-white px-4 pb-3">
            <AuditInfo
              createdBy={audit.savedBy}
              modifiedBy={audit.modifiedBy}
              className="absolute bottom-3 left-4"
            />

            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <ActionButton
                id={mode === "M" ? "btnModify" : "btnSave"}
                label={mode === "M" ? "Modify" : "Save"}
                underlineIndex={0}
                disabled={loading}
                onClick={handleSave}
              />
              <ActionButton
                id="btnFind"
                label="Find"
                underlineIndex={0}
                onClick={handleFind}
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
                label="Print"
                underlineIndex={0}
                disabled={mode !== "M"}
                onClick={handlePrint}
              />
              <ActionButton
                id="btnPrintJv"
                label="Print JV"
                underlineIndex={6}
                disabled={mode !== "M"}
                onClick={handlePrintJv}
              />
             
              <ActionButton
                id="btnPost"
                label="Post"
                underlineIndex={0}
                disabled={mode !== "M"}
                onClick={handlePost}
              />
              <ActionButton
                id="btnClear"
                label="Clear"
                underlineIndex={0}
                onClick={handleClear}
              />

            </div>
          </footer>

          {dialog}
        </main>
      </div>
    </div>
  );
};

export default SupplierInvoicePage;