import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { getLoginYearDateLimits } from "../../utils/loginYearDate";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import {
  useSupplierCreditNote,
  emptyHeader,
  emptyRow,
  type SupplierCreditNoteHeader,
  type SupplierCreditNoteRow,
  type PartyLookup,
  type AccountLookup,
  type CostCenterLookup,
  type VatSlabLookup,
} from "../../hooks/useSupplierCreditNote";
import { useConfirmModal } from "../../hooks/useConfirmModal";
import { useMessageModal } from "../../hooks/useMessageModal";
import { sortCustomersByName } from "../../utils/customerSort";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../components/common/CommonTableSelect";
import ActionButton from "../../components/common/ActionButton";
import AuditInfo from "../../components/common/AuditInfo";
import Header from "../../components/common/Header";
import { useSupplierLineEnter } from "../../hooks/useSupplierLineEnter";
import { SUPPLIER_CREDIT_NOTE_DOC_TYPE } from "../../hooks/useSupplierCreditNote";
import { useDocAttachments, usePendingAttachments } from "../../hooks/useDocAttachments";
import AttachPopup from "../../components/common/AttachPopup";
import { useInitialFocus } from "../../hooks/useInitialFocus";
import { Plus, X } from "lucide-react";
import Select, { type SelectInstance } from "react-select";
import selectComponents from "../../components/common/selectComponents";
import { accountDropdownStyles } from "../../components/Transaction/Receipt/save/ReactSelectStyles";
import "../../components/Transaction/Receipt/save/commanReceipt.css";
import {
  AccountDropdownOption,
  AccountDropdownMenuList,
  AccountDropdownSingleValue,
  accountFilterOption,
} from "../../components/Transaction/Receipt/save/ReceiptComp";
import type { AccountOption } from "../../types/receiptypes";
import { usePurchaseInvoice } from "../../hooks/Purchase/Transaction/usePurchaseInvoice";
import MiscListModal from "../../components/common/MiscListModal";
import SupplierCreditNotePrint, {
  type SupplierCreditNotePrintData,
} from "../../components/Transaction/SupplierCreditNote/SupplierCreditNotePrint";
import PurchaseInoviceMiscsup from "../../components/Transaction/PurchaseInvoice/PurchaseInoviceMiscsup";

dayjs.extend(customParseFormat);

/*
  Supplier Credit Note (old frmSupplierCreditNoteRefund); same screen as Supplier Credit Note.
  header.date and header.supInvDate are kept as "DD-MM-YYYY".
*/

const DATE_FORMAT = "DD-MM-YYYY";

const ROW_COUNT = 8;
const createRows = () => Array.from({ length: ROW_COUNT }, emptyRow);

const getYear = () =>
  localStorage.getItem("PstrYear") || String(new Date().getFullYear());

const getCoId = () => localStorage.getItem("PstrCoID") ?? "";

const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/* A row is "entered" when it has an account or an amount */
const isEntered = (r: SupplierCreditNoteRow) =>
  r.accountId.trim() !== "" || num(r.amountExclVat) !== 0;

/* Recalculate one row: VAT Amt and Incl. VAT follow Excl. VAT and VAT % */
const recalcRow = (row: SupplierCreditNoteRow): SupplierCreditNoteRow => {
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
  "grid-cols-[44px_105px_minmax(300px,1fr)_90px_80px_115px_95px_115px_28px]";
const cellCls = "border-r border-b border-[#B7ECD0]";
const numInputCls =
  "h-full w-full bg-transparent px-[2px] text-right text-[14px] outline-none focus:bg-[#d9f3e6]";

const totalCellCls =
  "flex h-7.5 items-center justify-end rounded border border-gray-300 bg-white px-[2px] text-[14px] text-[#344054]";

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

/* The lookup draws each divider as the LEFT border of the next column, while the line grid draws it as the RIGHT border
   (last pixel) of its cell: the ID column is the VAT Slab cell width (80px, see COLS) minus 1px, so the divider is on the grid's
   pixel. The menu is also pulled 1px left (menuMarginLeft) to cancel the list's own 1px border: x=0 is the cell's left edge. */
const VAT_SLAB_COL_W = "80px";
const AMT_EX_VAT_COL_W = "115px";
const VAT_SLAB_ID_W = `calc(${VAT_SLAB_COL_W} - 1px)`;
/* ID = the VAT Slab cell; Description ends at the right border of the Amt. Ex. VAT cell (ID 79 + 115 = 194 = 80 + 115 - 1);
   VAT % is as wide as ID */
const VAT_SLAB_COLUMNS = [
  { key: "value", label: "ID", width: VAT_SLAB_ID_W },
  { key: "name", label: "Description", width: AMT_EX_VAT_COL_W },
  { key: "vatPer", label: "VAT %", width: VAT_SLAB_ID_W },
];
/* the three columns (79 + 115 + 79) + the list's two 1px borders */
const VAT_SLAB_MENU_W = `calc(${VAT_SLAB_COL_W} + ${AMT_EX_VAT_COL_W} + ${VAT_SLAB_COL_W})`;

const PARTY_ID_COLUMNS = [
  // 142px ID box + 4px gap: the divider lines up with where the Name box starts
  { key: "value", label: "Supplier ID", width: "146px" },
  { key: "name", label: "Supplier Name" },
];

// the Name column is as wide as the Name box (500px); the ID is a column of its own to the right of it
const PARTY_NAME_COLUMNS = [
  { key: "name", label: "Supplier Name", width: "500px" },
  { key: "value", label: "Supplier ID", width: "146px" },
];

const MISC_ID_COLUMNS = [
  { key: "value", label: "Misc Sup. ID", width: "146px" },
  { key: "name", label: "Misc Sup. Name" },
];

const MISC_NAME_COLUMNS = [
  { key: "name", label: "Misc Sup. Name", width: "500px" },
  { key: "value", label: "Misc Sup. ID", width: "146px" },
];

const CC_COLUMNS = [
  { key: "value", label: "ID", width: "90px" },
  { key: "name", label: "Cost Center" },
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
  menuMarginLeft?: string;
  noOptionsText?: string;
  /* grid-cell look: no "Select" text, no box border, Receipt list colours */
  cellLook?: boolean;
  isDisabled?: boolean;
};

const Dropdown: React.FC<DropdownProps> = ({
  isDisabled,
  inputId,
  value,
  options,
  onChange,
  columns,
  width,
  placeholder = "Select",
  menuWidth = "310px",
  menuMarginLeft,
  noOptionsText = "No match",
  cellLook,
}) => (
  <CommonTableSelect
    inputId={inputId}
    isDisabled={isDisabled}
    options={options}
    value={options.find((o) => o.value === value) ?? null}
    onChange={(o) => onChange(o?.value ?? "")}
    columns={columns}
    placeholder={cellLook ? "" : placeholder}
    width={width}
    menuWidth={menuWidth}
    menuMarginLeft={menuMarginLeft}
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
    // isClearable={clearable}
    filterOption={lookupFilter}
    noOptionsMessage={() => noOptionsText}
    menuPortalTarget={
      typeof document !== "undefined" ? document.body : undefined
    }
  />
);

/* ---------- page ---------- */

/* Receipt's account list is a fixed 663px; here the list is sized to the
   Account ID + Account Name cells (ID column = the ID cell width) and shows
   16 rows (+ header) before it scrolls */
const ACCOUNT_LIST_ROWS = 14;
const accountStylesFor = (w: number, idW: number) => {
  const nameW = w - idW;
  const fix = (n: number) => ({ flex: `0 0 ${n}px`, width: n, minWidth: n, maxWidth: n });
  const box = { width: w, minWidth: w, maxWidth: w };
  const inner = (orig: any) => ({
    ...orig,
    "& .account-dropdown-header": { ...orig["& .account-dropdown-header"], ...box },
    "& .account-dropdown-header-id": { ...orig["& .account-dropdown-header-id"], ...fix(idW) },
    "& .account-dropdown-header-name": { ...orig["& .account-dropdown-header-name"], ...fix(nameW) },
    "& .account-dropdown-options": { ...orig["& .account-dropdown-options"], ...box },
    "& .account-dropdown-row": { ...orig["& .account-dropdown-row"], ...box },
    "& .account-dropdown-row .account-dropdown-id": { ...orig["& .account-dropdown-row .account-dropdown-id"], ...fix(idW) },
    "& .account-dropdown-row .account-dropdown-name": { ...orig["& .account-dropdown-row .account-dropdown-name"], ...fix(nameW) },
  });
  return {
    ...accountDropdownStyles,
    menu: (base: any) => ({ ...(accountDropdownStyles.menu(base) as any), ...box }),
    menuList: (base: any) => ({ ...inner(accountDropdownStyles.menuList(base) as any), ...box }),
    option: (base: any, state: any) => {
      const o = accountDropdownStyles.option(base, state) as any;
      return {
        ...o,
        ...box,
        "& .account-dropdown-row": { ...o["& .account-dropdown-row"], ...box },
        "& .account-dropdown-id": { ...o["& .account-dropdown-id"], ...fix(idW) },
        "& .account-dropdown-name": { ...o["& .account-dropdown-name"], ...fix(nameW) },
      };
    },
  };
};

/* Account ID / Account Name cell lookup: the same react-select, styles and
   list parts the Receipt / Payment / Journal tables use */
const AccountCellSelect: React.FC<{
  inputId: string;
  mode: "id" | "name";
  value: string;
  options: AccountOption[];
  onChange: (accountId: string) => void;
}> = ({ inputId, mode, value, options, onChange }) => {
  const selected = options.find((o) => o.value === value) ?? null;
  /* Backspace fix (same idea as Receipt / Payment): with a value selected the typed text is empty, so react-select's own
     Backspace does nothing (the account is not clearable). The search text is controlled instead: the first Backspace
     seeds it with the shown label minus its last character and every further Backspace trims one character. Emptying
     it and leaving the cell clears the account; Esc / picking an option from the list keep their normal behaviour. */
  const selectRef = useRef<SelectInstance<AccountOption, false> | null>(null);
  const [searchText, setSearchText] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const pickedRef = useRef(false);
  const cancelRef = useRef(false);
  const [size, setSize] = useState({ w: 663, idW: 105 });
  const styles = useMemo(
    () => accountStylesFor(size.w, size.idW),
    [size.w, size.idW],
  );
  /* menu = Account ID cell + Account Name cell of this row */
  const measure = () => {
    const row = document.getElementById(inputId)?.closest(".group");
    const idCell = row?.querySelector('[data-acc-cell="id"]');
    const nameCell = row?.querySelector('[data-acc-cell="name"]');
    if (!idCell || !nameCell) return;
    const idW = Math.round(idCell.getBoundingClientRect().width);
    const nameW = Math.round(nameCell.getBoundingClientRect().width);
    setSize({ w: idW + nameW, idW });
  };
  return (
    <Select<AccountOption, false>
      ref={selectRef}
      inputId={inputId}
      value={isEditing ? null : selected}
      inputValue={searchText}
      onInputChange={(text, meta) => {
        if (meta.action === "input-change") {
          setSearchText(text);
          setIsEditing(true);
        }
        return text;
      }}
      backspaceRemovesValue={false}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          cancelRef.current = true;
          return;
        }
        if (event.key !== "Backspace") return;
        event.preventDefault();
        event.stopPropagation();
        setIsEditing(true);
        setSearchText(
          searchText !== ""
            ? searchText.slice(0, -1)
            : (selected?.label ?? "").slice(0, -1),
        );
        requestAnimationFrame(() => selectRef.current?.openMenu("first"));
      }}
      options={options}
      onChange={(o) => {
        pickedRef.current = true;
        setIsEditing(false);
        setSearchText("");
        onChange(o?.value ?? "");
      }}
      placeholder=""
      styles={styles}
      onMenuOpen={() => {
        pickedRef.current = false;
        cancelRef.current = false;
        measure();
      }}
      onMenuClose={() => {
        /* the text was deleted down to nothing and no option was picked: the account is cleared */
        if (
          isEditing &&
          searchText === "" &&
          !pickedRef.current &&
          !cancelRef.current &&
          value !== ""
        ) {
          onChange("");
        }
        setIsEditing(false);
        setSearchText("");
      }}
      menuPlacement="auto"
      maxMenuHeight={30 + ACCOUNT_LIST_ROWS * 30}
      components={{
        ...selectComponents,
        SingleValue: (p) => (
          <AccountDropdownSingleValue {...(p as any)} displayMode={mode} />
        ),
        Option: (p) => (
          <AccountDropdownOption {...(p as any)} displayMode={mode} />
        ),
        MenuList: (p) => (
          <AccountDropdownMenuList {...(p as any)} displayMode={mode} />
        ),
      }}
      filterOption={accountFilterOption}
      isSearchable
      isClearable={false}
      menuPosition="fixed"
      menuPortalTarget={document.body}
      menuShouldScrollIntoView={false}
      captureMenuScroll={false}
      menuShouldBlockScroll={false}
      closeMenuOnSelect
      blurInputOnSelect={false}
      tabSelectsValue={false}
      noOptionsMessage={() => "No Account Found"}
    />
  );
};

const SupplierCreditNotePage: React.FC = () => {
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
    fetchSourceInvoice,
    fetchPrintData,
    saveInvoice,
    deleteInvoice,
    deleteInvoiceLine,
    postInvoice,
    loading,
  } = useSupplierCreditNote();

  const { confirm, dialog } = useConfirmModal();

  /* reuse the Purchase Invoice misc-supplier lookups / modals */
  const { fetchSupplierMisc, fetchCashSuppliers } = usePurchaseInvoice();
  const [miscListOpen, setMiscListOpen] = useState(false);
  const [miscAddOpen, setMiscAddOpen] = useState(false);
  const [miscRefresh, setMiscRefresh] = useState(0);

  /* Misc. Sup. ID menu ends where the Misc. Sup. name box ends */
  const miscIdBoxRef = useRef<HTMLDivElement>(null);
  const miscNameBoxRef = useRef<HTMLDivElement>(null);
  const [miscMenuWidth, setMiscMenuWidth] = useState(0);
  const supIdBoxRef = useRef<HTMLDivElement>(null);
  const supNameBoxRef = useRef<HTMLDivElement>(null);
  const [supMenuWidth, setSupMenuWidth] = useState(0);
  useEffect(() => {
    const update = () => {
      const a = miscIdBoxRef.current?.getBoundingClientRect();
      const b = miscNameBoxRef.current?.getBoundingClientRect();
      if (a && b) setMiscMenuWidth(Math.round(b.right - a.left));
      const c = supIdBoxRef.current?.getBoundingClientRect();
      const d = supNameBoxRef.current?.getBoundingClientRect();
      if (c && d) setSupMenuWidth(Math.round(d.right - c.left));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const [header, setHeader] = useState<SupplierCreditNoteHeader>(emptyHeader);
  const [rows, setRows] = useState<SupplierCreditNoteRow[]>(createRows);
  const [mode, setMode] = useState<"S" | "M">("S");
  /* as Receipt: the Description box belongs to the selected line */
  const [activeRow, setActiveRow] = useState(0);
  const [audit, setAudit] = useState({ savedBy: "", modifiedBy: "" });
  const [branches, setBranches] = useState<Option[]>([]);
  const [suppliers, setSuppliers] = useState<PartyLookup[]>([]);
  const [miscSuppliers, setMiscSuppliers] = useState<PartyLookup[]>([]);
  const [accounts, setAccounts] = useState<AccountLookup[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenterLookup[]>([]);
  const [vatSlabs, setVatSlabs] = useState<VatSlabLookup[]>([]);
  const [defaultsLoaded, setDefaultsLoaded] = useState(false);

  /* Enter moves to the next field */

  /* Invoice Amt. = total incl. VAT of all lines */
  const invoiceAmt = useMemo(() => {
    const exclTotal = rows.reduce((t, r) => t + num(r.amountExclVat), 0);
    const vatTotal = rows.reduce((t, r) => t + num(r.vatAmt), 0);
    const inclTotal = rows.reduce((t, r) => t + num(r.amountInclVat), 0);
    return { exclTotal, vatTotal, inclTotal };
  }, [rows]);

  /* Misc flag of the selected supplier (tblaccountcs.fmisc), kept with the
     supplier id it was read for so a changed supplier is "No" until its own
     flag arrives. */
  const [supplierMiscState, setSupplierMiscState] = useState({
    id: "",
    misc: false,
  });
  useEffect(() => {
    const id = header.supplierId;
    if (!id) return;

    let cancelled = false;
    fetchSupplierMisc(id)
      .then((misc) => {
        if (!cancelled) setSupplierMiscState({ id, misc });
      })
      .catch(() => {
        if (!cancelled) setSupplierMiscState({ id, misc: false });
      });

    return () => {
      cancelled = true;
    };
  }, [header.supplierId, fetchSupplierMisc]);
  const isMiscSupplier =
    !!header.supplierId &&
    supplierMiscState.id === header.supplierId &&
    supplierMiscState.misc;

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

  const toAccountOption = (a: AccountLookup, label: string): AccountOption => ({
    value: a.id,
    label,
    accountId: a.id,
    accountName: a.name,
    fgcs: "",
    haveCc: a.haveCc,
  });
  const accountOptions: AccountOption[] = useMemo(
    () => accounts.map((a) => toAccountOption(a, a.id)),
    [accounts],
  );

  const accountNameOptions: AccountOption[] = useMemo(
    () =>
      [...accounts]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((a) => toAccountOption(a, a.name)),
    [accounts],
  );

  const ccOptions: Option[] = useMemo(
    () =>
      costCenters.map((c) => ({ value: c.id, label: c.id, name: c.name })),
    [costCenters],
  );

  /* as Receipt / Payment: the Cost Centre cell of a line works only when the
     line's account has fhavecc and the cost centre list is not empty */
  const haveCcByAccount = useMemo(
    () => new Set(accounts.filter((a) => a.haveCc).map((a) => a.id)),
    [accounts],
  );

  /* the Entry No. length, as the server generates it (same as Invoice): the box takes no more characters */
  const [docNoLen, setDocNoLen] = useState(0);

  /* default branch + its next entry no. (only sets the Entry No. length) */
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

  /* the cursor starts in Entry No. once the default branch / no. have loaded */
  useInitialFocus(defaultsLoaded, "txtDocNo");

  /* ---------- handlers ---------- */

  const handleHeaderChange = useCallback(
    <K extends keyof SupplierCreditNoteHeader>(
      field: K,
      value: SupplierCreditNoteHeader[K],
    ) => {
      setHeader((prev) => ({ ...prev, [field]: value }));

      // new entry: a different branch has its own entry no.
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

  /* a different supplier: the previous Misc. Sup. no longer applies */
  const handleSupplierChange = useCallback((id: string) => {
    setHeader((prev) => ({
      ...prev,
      supplierId: id,
      miscSupplierId: id === prev.supplierId ? prev.miscSupplierId : "",
    }));
  }, []);

  const handleMiscSupplierChange = useCallback((id: string) => {
    setHeader((prev) => ({ ...prev, miscSupplierId: id }));
  }, []);

  /* after a new Misc. Supplier is saved: reload the combo */
  const reloadMiscSuppliers = useCallback(async () => {
    try {
      setMiscSuppliers(await fetchMiscSuppliers(getCoId()));
    } catch {
      /* keep the current list */
    }
  }, [fetchMiscSuppliers]);

  const handleRowChange = useCallback(
    (index: number, patch: Partial<SupplierCreditNoteRow>) => {
      setRows((prev) =>
        prev.map((row, i) =>
          i === index ? recalcRow({ ...row, ...patch }) : row,
        ),
      );
    },
    [],
  );

  /* the Description box writes to the selected line only (amounts are not recalculated) */
  const handleDescriptionChange = useCallback(
    (description: string) => {
      setRows((prev) =>
        prev.map((row, i) => (i === activeRow ? { ...row, description } : row)),
      );
    },
    [activeRow],
  );

  /* the account brings its name into the line */
  const handleAccountChange = useCallback(
    (index: number, accountId: string) => {
      const acc = accounts.find((a) => a.id === accountId);
      handleRowChange(index, {
        accountId,
        accountName: acc?.name ?? "",
        /* a new (or cleared) account drops the cost centre of the old one, as Receipt / Payment */
        ccId: "",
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


  /* X button: after "Yes" the line is removed (totals follow rows).
     A saved line (it has its database line no.) is deleted from the database first; the row leaves the grid only when that
     succeeded. A line not saved yet is only removed from the grid. */
  const handleDeleteRow = useCallback(
    async (index: number) => {
      const row = rows[index];
      if (!row) return;

      const ok = await confirm({
        title: "Supplier Credit Note",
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

  /* Attach: "new" = files held until the first save, "saved" = the saved document's own */
  const [showAttach, setShowAttach] = useState<"" | "new" | "saved">("");
  const pendingAttach = usePendingAttachments();

  const handleClear = useCallback(async () => {
    pendingAttach.clear();
    setShowAttach("");
    setHeader(emptyHeader());
    setRows(createRows());
    setActiveRow(0);
    setMode("S");
    setAudit({ savedBy: "", modifiedBy: "" });
    askedSiNoRef.current = "";

    const d = await getDefaults();
    if (d) setHeader((prev) => ({ ...prev, brId: d.brId, docNo: d.docNo }));
  }, [getDefaults]);

  /* Enter in the lines, Description and Note */
  const lineEnter = useSupplierLineEnter(rows, notify.warning, activeRow);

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

  /* set when the user types in Entry No. / SI Entry No.: only then is leaving the field a lookup */
  const docNoTyped = useRef(false);
  const siNoTyped = useRef(false);

  /* Load an existing entry when a typed Entry No. is left */
  const handleDocNoBlur = useCallback(async () => {
    if (!docNoTyped.current || !header.brId || !header.docNo) return;
    docNoTyped.current = false;

    let found = null;
    try {
      found = await fetchInvoice(getYear(), header.brId, header.docNo);
    } catch {
      found = null;
    }

    if (found) {
      /* another document is on screen now: files picked for the new one are dropped */
      pendingAttach.clear();
      setShowAttach("");
      setActiveRow(0);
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
      setActiveRow(0);
      setAudit({ savedBy: "", modifiedBy: "" });
    }
    setMode("S");
  }, [fetchInvoice, header.brId, header.docNo, mode]);

  /* VB txtSINo_Leave: on a new entry, offer to copy the Supplier Invoice */
  const askedSiNoRef = useRef("");
  const handleSiNoBlur = useCallback(async () => {
    const siNo = header.siNo.trim().toUpperCase();
    if (!siNoTyped.current || mode !== "S" || !header.brId || !siNo) return;
    siNoTyped.current = false;
    if (askedSiNoRef.current === `${header.brId}/${siNo}`) return;

    let found = null;
    try {
      found = await fetchSourceInvoice(getYear(), header.brId, siNo);
    } catch {
      found = null;
    }
    if (!found) return;

    askedSiNoRef.current = `${header.brId}/${siNo}`;
    const ok = await confirm({
      title: "Supplier Credit Note",
      message: "Do you want to retrieve the items from the Supplier Invoice ?",
      confirmLabel: "Yes",
      cancelLabel: "No",
    });
    if (!ok) return;

    const source = found;
    setHeader((prev) => ({
      ...source.header,
      brId: prev.brId,
      docNo: prev.docNo,
      siNo,
    }));
    /* copied lines are new lines of this credit note: no saved line no. */
    setRows([
      ...source.rows.map((r) => ({ ...r, slNo: undefined })),
      ...Array.from(
        { length: Math.max(ROW_COUNT - source.rows.length, 1) },
        emptyRow,
      ),
    ]);
  }, [header.siNo, header.brId, mode, confirm, fetchSourceInvoice]);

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

    if (!header.supplierId) {
      notify.warning("Please select 'Supplier'");
      document.getElementById("lkpSupplierID")?.focus();
      return;
    }

    /* the Misc. Sup. boxes are open only for a misc. supplier account */
    if (isMiscSupplier && !header.miscSupplierId) {
      notify.warning("Please select 'Misc. Supplier'");
      document.getElementById("lkpMiscSupplierID")?.focus();
      return;
    }

    if (!header.supInvNo.trim()) {
      notify.warning("Please enter 'Sup. Invoice No.'");
      document.getElementById("txtSupInvNo")?.focus();
      return;
    }

    if (!dayjs(header.supInvDate, DATE_FORMAT, true).isValid()) {
      notify.warning("Please select 'Sup. Invoice Date'");
      document.getElementById("dtpSupInvDate")?.focus();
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
      if (!row.description.trim()) {
        notify.warning(`Line : ${slNo} - Please input 'GL Description'`);
        setActiveRow(i);
        document.getElementById("txtDescription")?.focus();
        return;
      }
    }

    try {
      const saved = await saveInvoice({
        mode,
        year: getYear(),
        header,
        rows: entered,
        attachments: mode === "S" ? pendingAttach.rows : undefined,
      });
      pendingAttach.clear();
      if (saved.docNoChanged)
        notify.warning(`Entry No. is changed to ${saved.docNo}`);
      // the form is cleared (and the next entry no. fetched) only after the user clicks OK on the message
      notify.success(mode === "S" ? "Saved" : "Modified", () => {
        void handleClear();
      });
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Not saved, try again");
    }
  }, [header, rows, mode, isMiscSupplier, saveInvoice, handleClear, notify, pendingAttach.rows, pendingAttach.clear]);

  const handleDelete = useCallback(async () => {
    if (mode !== "M") {
      notify.warning("Load a saved entry to delete it");
      return;
    }
    const ok = await confirm({
      title: "Supplier Credit Note",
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

  /* the print preview of the saved document (VB DocumentPrint) */
  const [printData, setPrintData] = useState<SupplierCreditNotePrintData | null>(null);

  const handlePrint = useCallback(async () => {
    if (mode !== "M") {
      notify.warning("Load a saved entry to print it");
      return;
    }
    try {
      setPrintData(await fetchPrintData(getYear(), header.brId, header.docNo));
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Cannot print, try again");
    }
  }, [mode, fetchPrintData, header.brId, header.docNo, notify]);

  /* Find: jump to Entry No. so the user can type a number and tab out to load it */
  const handleSearch = useCallback(() => {
    document.getElementById("txtDocNo")?.focus();
  }, []);

  /* TODO: connect these three to your own screens / APIs */
  const handlePrintJv = useCallback(() => {
    notify.warning("Print JV is not connected yet");
  }, [notify]);

  const docAttach = useDocAttachments("/supplier-credit-note");

  const handleAttach = useCallback(async () => {
    if (mode !== "M") {
      setShowAttach("new");
      return;
    }
    try {
      await docAttach.load(header.brId, SUPPLIER_CREDIT_NOTE_DOC_TYPE, header.docNo.trim());
      setShowAttach("saved");
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Unable to load attachments.");
    }
  }, [mode, header.brId, header.docNo, docAttach.load, notify]);

  /* VB cmdPost_Click: only a saved document can be posted */
  const handlePost = useCallback(async () => {
    if (mode !== "M") {
      notify.warning("New document can't be posted");
      return;
    }
    const ok = await confirm({
      title: "Supplier Credit Note",
      message: "Do you want to post ?",
    });
    if (!ok) return;
    try {
      const count = await postInvoice(getYear(), header.brId, header.docNo);
      if (count > 0) {
        notify.success("Document posted");
        handleClear();
      } else {
        notify.warning("Document is already posted");
      }
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Not posted, try again",
      );
    }
  }, [mode, confirm, postInvoice, header.brId, header.docNo, handleClear, notify]);


  /* ---------- keyboard shortcuts: Ctrl+S / D / M / P ---------- */

  const shortcutRef = useRef({
    printing: false,
    mode,
    loading,
    handleSave,
    handleDelete,
    handlePrint,
  });
  useEffect(() => {
    shortcutRef.current = {
      printing: printData !== null || showAttach !== "", // no page shortcuts behind a popup
      mode,
      loading,
      handleSave,
      handleDelete,
      handlePrint,
    };
  }, [mode, loading, handleSave, handleDelete, handlePrint, printData, showAttach]);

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
      /* while the print preview is open, Save / Delete must not run behind it */
      if (current.loading || current.printing) return;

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
          onKeyDown={lineEnter.onKeyDown}
          className="isolate mx-auto flex h-fit w-full max-w-[1238px] min-w-[1106px] flex-col border border-slate-400 bg-white text-[12px] text-slate-800 shadow-sm"
        >
          {messageDialog}

          {/* title bar */}
          <Header Name="Supplier Credit Note" />

          {/*
            Header form: one grid so labels and fields share column lines.
              cols: label | left field | label | field | label | field
          */}
          <section className="grid grid-cols-1 relative items-center gap-x-2 gap-y-2 bg-white px-3 py-3 md:grid-cols-[120px_432px_96px_minmax(30px,1fr)_130px_140px]">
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

            {/* shifted 58px left so the box's right edge meets the Supplier Name box's (120+8+432+8+96+8 - 646 supplier lookup - 160 box) */}
            <label htmlFor="txtDocNo" className={`${labelCls} md:-translate-x-[58px]`}>
              Entry No. :
            </label>
            <div className="w-40 md:-translate-x-[58px]">
              <input
                id="txtDocNo"
                maxLength={docNoLen > 0 ? docNoLen : undefined}
                className={inputCls}
                value={header.docNo}
                onChange={(e) => {
                  docNoTyped.current = true;
                  handleHeaderChange("docNo", e.target.value);
                }}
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
              className={`${labelCls} w-25 md:col-start-1 md:row-start-2 ml-5`}
            >
              Supplier :
            </label>
            <div className="flex min-w-0 gap-1 md:col-start-2 md:row-start-2">
              <div ref={supIdBoxRef} className="w-[142px] shrink-0">
                <Dropdown
                  inputId="lkpSupplierID"
                  value={header.supplierId}
                  options={supplierIdOptions}
                  onChange={handleSupplierChange}
                  columns={PARTY_ID_COLUMNS}
                  width="100%"
                  menuWidth={supMenuWidth ? `${supMenuWidth}px` : "575px"}
                  noOptionsText="No Supplier Found"
                  clearable
                />
              </div>
              <div ref={supNameBoxRef} className="w-[500px] shrink-0">
                <Dropdown
                  inputId="lkpSupplierName"
                  value={header.supplierId}
                  options={supplierNameOptions}
                  onChange={handleSupplierChange}
                  columns={PARTY_NAME_COLUMNS}
                  width="100%"
                  menuWidth="646px"
                  noOptionsText="No Supplier Found"
                  clearable
                />
              </div>
              <div className="ml-4 flex gap-2 w-[200px] justify-center items-center text-[14px]">
                <label className="whitespace-nowrap" htmlFor="">Misc. Supplier :</label>
                <input
                  type="checkbox"
                  className=" accent-green-600"
                  checked={isMiscSupplier}
                  readOnly
                  tabIndex={-1}
                  onClick={(e) => e.preventDefault()}
                />
              </div>
            </div>

            {/* row 3 : Misc Supplier + Add */}
            <label
              htmlFor="lkpMiscSupplierID"
              className={`${labelCls} w-25 md:col-start-1 md:row-start-3 ml-5`}
            >
              Misc. Sup. :
            </label>
            <div className="flex min-w-0 gap-1 md:col-start-2 md:col-span-4 md:row-start-3 ">
              <div ref={miscIdBoxRef} className="w-[142px] shrink-0">
                <Dropdown
                  inputId="lkpMiscSupplierID"
                  isDisabled={!isMiscSupplier}
                  value={header.miscSupplierId}
                  options={miscIdOptions}
                  onChange={handleMiscSupplierChange}
                  columns={MISC_ID_COLUMNS}
                  width="100%"
                  menuWidth={miscMenuWidth ? `${miscMenuWidth}px` : "575px"}
                  noOptionsText="No Misc Supplier Found"
                  clearable
                />
              </div>
              <div ref={miscNameBoxRef} className="min-w-0 w-[500px]">
                <Dropdown
                  inputId="lkpMiscSupplierName"
                  isDisabled={!isMiscSupplier}
                  value={header.miscSupplierId}
                  options={miscNameOptions}
                  onChange={handleMiscSupplierChange}
                  columns={MISC_NAME_COLUMNS}
                  width="100%"
                  menuWidth="646px"
                  noOptionsText="No Misc Supplier Found"
                  clearable
                />
              </div>
            </div>
            <div className="flex h-[30px] absolute right-100 top-22">
              <button
                type="button"
                id="btnAddMiscSupplier"
                disabled={!isMiscSupplier}
                aria-label="Add miscellaneous supplier"
                onClick={() => setMiscListOpen(true)}
                className="flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full bg-green-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus color="white" />
              </button>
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
                void reloadMiscSuppliers().then(() =>
                  handleMiscSupplierChange(item.id),
                );
              }}
            />
            <PurchaseInoviceMiscsup
              open={miscAddOpen}
              onClose={() => setMiscAddOpen(false)}
              onSaved={() => {
                setMiscRefresh((n) => n + 1);
                void reloadMiscSuppliers();
              }}
            />

            {/* row 4 : Sup. Invoice No. | Sup. Invoice Date */}
            <label
              htmlFor="txtSupInvNo"
              className={`${labelCls} md:col-start-1 md:row-start-4`}
            >
              Sup. Credit Note No. :
            </label>
            <div className="w-62.5 md:col-start-2 md:row-start-4 ml-6">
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
              htmlFor="txtSiNo"
              className={`${labelCls} md:col-start-3 md:row-start-4`}
            >
              SI Entry No. :
            </label>
            <div className="w-40 md:col-start-4 md:row-start-4">
              <input
                id="txtSiNo"
                maxLength={14}
                className={inputCls}
                value={header.siNo}
                onChange={(e) => {
                  siNoTyped.current = true;
                  handleHeaderChange("siNo", e.target.value.toUpperCase());
                }}
                onBlur={() => void handleSiNoBlur()}
              />
            </div>

            <label
              htmlFor="dtpSupInvDate"
              className={`${labelCls} md:col-start-5 md:row-start-4 -ml-5`}
            >
              Sup. Credit Note Date :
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
          <div className="mx-3 border border-[#B7ECD0] -mt-1 z-30">
            <section className="overflow-x-auto bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="min-w-250">
                <div
                  className={`grid ${COLS} border-b border-[#B7ECD0] bg-[#EEFBF4] font-semibold text-slate-700`}
                >
                  <div className="border-r border-[#B7ECD0] px-[2px] py-2 text-center">






                    Line
                  </div>
                  <div className="border-r border-[#B7ECD0] px-[2px] py-2">
                    Account ID
                  </div>
                  <div className="border-r border-[#B7ECD0] px-[2px] py-2">
                    Account Name
                  </div>
                  <div className="border-r border-[#B7ECD0] px-[2px] py-2">
                    C.C. ID
                  </div>
                  <div className="border-r border-[#B7ECD0] px-[2px] py-2">
                    VAT Slab
                  </div>
                  <div className="border-r border-[#B7ECD0] px-[2px] py-2 text-right leading-tight">
                    Amt. Ex. VAT
                  </div>
                  <div className="border-r border-[#B7ECD0] px-[2px] py-2 text-right">
                    VAT Amt.
                  </div>
                  <div className="border-r border-[#B7ECD0] px-[2px] py-2 text-right leading-tight">
                    Amt. In. VAT
                  </div>
                  <div />
                </div>

                <div className="bg-white">
                  {rows.map((row, i) => (
                    <div
                      key={i}
                      onFocus={() => setActiveRow(i)}
                      onClick={() => setActiveRow(i)}
                      className={`group grid ${COLS} h-8 focus-within:bg-[#f1fbf6] ${i === activeRow ? "bg-[#f1fbf6]" : ""} ${i > 0 ? "[&>div:nth-child(-n+5)_svg]:invisible" : ""}`}
                    >
                      {/* sl # */}
                      <div
                        className={`${cellCls} flex items-center justify-center text-slate-500`}
                      >
                        <span>{i + 1}</span>
                      </div>

                      {/* account id */}
                      <div data-acc-cell="id"
                        className={`${cellCls} flex items-center [&>div]:w-full`}
                      >
                        <AccountCellSelect
                          inputId={`lkpAccountID-${i}`}
                          mode="id"
                          value={row.accountId}
                          options={accountOptions}
                          onChange={(v) => handleAccountChange(i, v)}
                        />
                      </div>

                      {/* account name (follows the account) */}
                      <div data-acc-cell="name"
                        className={`${cellCls} flex items-center [&>div]:w-full`}
                      >
                        <AccountCellSelect
                          inputId={`lkpAccountName-${i}`}
                          mode="name"
                          value={row.accountId}
                          options={accountNameOptions}
                          onChange={(v) => handleAccountChange(i, v)}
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
                          isDisabled={
                            !haveCcByAccount.has(row.accountId) ||
                            ccOptions.length === 0
                          }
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
                          menuWidth={VAT_SLAB_MENU_W}
                          menuMarginLeft="-1px"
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
                        className={`${cellCls} flex items-center justify-end px-[2px] text-slate-700`}
                      >
                        {moneyStr(row.vatAmt)}
                      </div>

                      {/* amt. in. vat */}
                      <div
                        className={`${cellCls} flex items-center justify-end px-[2px] text-slate-700`}
                      >
                        {moneyStr(row.amountInclVat)}
                      </div>

                      {/* separate right-end action column (28px, as in Invoice); X shows only on row hover/focus */}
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

          {/* line totals: sit under their columns */}
          <div className="mx-3 ml-2.5 overflow-x-hidden">
            <div className="min-w-250">
              <div className={`grid ${COLS} min-h-[45px] items-center bg-white pt-[7px] pb-2 ml-1.5`}>
                <div className="col-span-4 " />
                <label htmlFor="" className="z-[1000] ml-8 whitespace-nowrap text-[14px]">Total :</label>

                <div className="px-[3px]">
                  <div className={totalCellCls}>
                    {money(invoiceAmt.exclTotal)}
                  </div>
                </div>
                <div className="px-[3px]">
                  <div className={totalCellCls}>
                    {money(invoiceAmt.vatTotal)}
                  </div>
                </div>
                <div className="px-[2px]">
                  <div className={totalCellCls}>
                    {money(invoiceAmt.inclTotal)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* GL description, note and the Invoice Amt. */}
          <section className="grid grid-cols-1 relative  items-center gap-x-2 gap-y-2 bg-white px-5 py-2 md:grid-cols-[157px_minmax(0,1fr)_120px_313px] ">
            <label
              htmlFor="txtDescription"
              className={`${labelCls} md:col-start-1 md:row-start-1 -mt-15 relative -top-px`}
            >
              GL Description :
            </label>
            {/* spans the Description..Attach columns like Note; the width then stops at the right border of the C.C. ID column:
                the line grid's right edge is 13px in from the page (mx-3 + border) and the columns right of C.C. ID take
                433px (VAT Slab 80 + Amt. Ex. VAT 115 + VAT Amt. 95 + Amt. In. VAT 115 + action 28), so
                433 + 13 - 20 (section px-5) = 426px */}
            <div className="min-w-0 md:col-span-3 md:col-start-2 md:row-start-1 -mt-15 relative -top-px">
              <input
                id="txtDescription"
                maxLength={40}
                className={inputCls}
                style={{ width: "calc(100% - 426px)" }}
                value={rows[activeRow]?.description ?? ""}
                onChange={(e) => handleDescriptionChange(e.target.value)}
              />
            </div>


            <label
              htmlFor="txtNote"
              className={`${labelCls} md:col-start-1 md:row-start-2 -mt-[18px]`}
            >
              Note :
            </label>
            {/* spans the Description..Attach columns (ends at the section's right padding); the width then stops at the right
                border of the VAT Slab column: the line grid's right edge is 13px (mx-3 + border) in from the page, and the
                columns right of VAT Slab (Amt. Ex. VAT 115 + VAT Amt. 95 + Amt. In. VAT 115 + action 28 = 353px) sit past it,
                so 353 + 13 - 20 (section px-5) = 346px */}
            <div className="min-w-0 md:col-span-3 md:col-start-2 md:row-start-2 -mt-[16px]">
              <input
                id="txtNote"
                maxLength={50}

                className={inputCls}
                style={{ width: "calc(100% - 346px)" }}
                value={header.note}
                onChange={(e) => handleHeaderChange("note", e.target.value)}
              />
            </div>



            <div className="mt-0 absolute right-3 top-0 z-1000">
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
          <footer className="relative bg-white px-4  pb-3">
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
                id="btnSearch"
                label="Search"
                underlineIndex={0}
                onClick={handleSearch}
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
                onClick={handleClearClick}
              />

            </div>
          </footer>

        </main>
        {showAttach === "new" && (
          <AttachPopup
            headerName="Supplier Credit Note Attach"
            attachments={pendingAttach.attachments}
            loadAttachmentFile={pendingAttach.loadFile}
            onSave={pendingAttach.keep}
            successMessage="Files attached"
            onClose={() => setShowAttach("")}
          />
        )}
        {showAttach === "saved" && (
          <AttachPopup
            headerName="Supplier Credit Note Attach"
            attachments={docAttach.attachments}
            loadAttachmentFile={docAttach.loadFile(header.brId, SUPPLIER_CREDIT_NOTE_DOC_TYPE, header.docNo.trim())}
            onSave={docAttach.save(header.brId, SUPPLIER_CREDIT_NOTE_DOC_TYPE, header.docNo.trim())}
            onClose={() => setShowAttach("")}
          />
        )}

        {/* outside the isolated <main>: inside it this overlay could never rise above the top nav menu (z-30) */}
        {dialog}

        {printData && (
          <SupplierCreditNotePrint
            data={printData}
            fileBase={`SupplierCreditNote-${printData.branchId}-${printData.docNo}`.replace(
              /[^\w.-]+/g,
              "_",
            )}
            onClose={() => setPrintData(null)}
          />
        )}
      </div>
    </div>
  );
};

export default SupplierCreditNotePage;