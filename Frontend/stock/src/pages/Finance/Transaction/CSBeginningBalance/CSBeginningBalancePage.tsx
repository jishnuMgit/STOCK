import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CustomLinkedPairSelect from "../../../../components/common/CustomLinkedPairSelect";
import dayjs from "dayjs";
import { X } from "lucide-react";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import {
  useCSBeginningBalance,
  emptyRow,
  ApiError,
  type Balance,
  type BalanceRow,
  type Lookup,
  type PartyLists,
} from "../../../../hooks/useCSBeginningBalance";
import { useConfirmModal } from "../../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useAdvanceAfterSelect } from "../../../../hooks/useAdvanceAfterSelect";
import { useCtrlShortcuts } from "../../../../hooks/useCtrlShortcuts";
import { GRID_CELL_FOCUS_CLASS, selectOnFocus } from "../../../../hooks/useGridCellFocus";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import { usePageKeyScroll } from "../../../../hooks/usePageKeyScroll";
import { useButtonPermissions } from "../../../../hooks/useButtonPermissions";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../../../components/common/CommonTableSelect";
import ActionButton from "../../../../components/common/ActionButton";
import AuditInfoRow from "../../../../components/common/AuditInfoRow";
import Header from "../../../../components/common/Header";
import { CustomRadio } from "../../../../components/common/ReportFormParts";
import ReportPreview from "../../../../components/common/ReportPreview";
import {
  buildHtml,
  printCSBeginningBalanceReport,
  type PrintReport,
} from "../../../../components/Transaction/CSBeginningBalance/RptCSBeginningBalance";
import { buildCSBeginningBalancePdf } from "../../../../components/Transaction/CSBeginningBalance/CSBeginningBalancePdf";
import { buildFileName } from "../../../../utils/fileName";

dayjs.extend(customParseFormat);

const PAGE_TITLE = "Customer/Supplier Beginning Balance";
const DATE_FORMAT = "DD-MM-YYYY";
// dbo.tblmenu fmenuid of this page
const MENU_ID = "110114";
const ROW_COUNT = 12;

const createRows = () => Array.from({ length: ROW_COUNT }, emptyRow);
const getCoId = () => localStorage.getItem("PstrCoID") ?? "";
const num = (v: string) => Number(v) || 0;
const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// the table's sizes: fdocno varchar(14), fdescription varchar(250), fdebit / fcredit numeric(18,2)
const MAX_LENGTH: Partial<Record<keyof BalanceRow, number>> = { txtDocNo: 14, txtDescription: 60 };
// numeric(18,2) holds 16 digits before the dot; a screen number is exact only up to 13
const AMOUNT_DIGITS = 13;

/* digits and one dot only, 2 decimals; typing or pasting more than fits changes nothing */
const cleanNumber = (v: string, previous: string) => {
  const [whole, ...rest] = v.replace(/[^\d.]/g, "").split(".");
  const decimals = rest.join("");
  if (whole.length > AMOUNT_DIGITS || decimals.length > 2) return previous;
  return rest.length ? `${whole}.${decimals}` : whole;
};

const isEntered = (r: BalanceRow) =>
  [r.lkpBranch, r.txtDocNo, r.dtpDate, r.txtDebit, r.txtCredit, r.txtDescription].some(
    (v) => v.trim() !== "",
  );

const padRows = (list: BalanceRow[]) => [
  ...list,
  ...Array.from({ length: Math.max(ROW_COUNT - list.length, 1) }, emptyRow),
];

/* # | Branch | Document No. | Date | Debit Amt. | Credit Amt. | Description */
const COLS = "grid-cols-[40px_200px_140px_140px_130px_130px_minmax(200px,1fr)]";
// the cell the cursor is in is outlined, as in the other grids
const cellCls = `flex min-w-0 items-center border-r border-b border-[#B7ECD0] ${GRID_CELL_FOCUS_CLASS}`;
const headCls = "border-r border-[#B7ECD0] px-1 py-2";
const gridInputCls =
  "h-full w-full bg-transparent px-1 text-[14px] outline-none";
// the Receipt screen's date picker, without its box so that it sits in a grid cell
const DATE_CELL_SX = {
  width: "140px",
  "& .MuiPickersInputBase-root": {
    height: "30px",
    minHeight: "30px",
    padding: "0 2px 0 4px",
    fontSize: "12px",
    borderRadius: 0,
  },
  "& .MuiPickersInputBase-sectionsContainer": { padding: "0 !important", transform: "translateY(1px)" },
  "& .MuiPickersInputBase-sectionContent": { fontSize: "12px", color: "#344054" },
  "& .MuiInputAdornment-root": { margin: 0 },
  "& .MuiIconButton-root": { width: "24px", height: "24px", padding: "2px", margin: 0 },
  "& .MuiSvgIcon-root": { fontSize: "16px" },
  "& .MuiPickersOutlinedInput-notchedOutline": { border: "none !important" },
};

// an empty line stays blank (no DD-MM-YYYY) until the box is entered
const EMPTY_DATE_CELL_SX = {
  ...DATE_CELL_SX,
  "& .MuiPickersInputBase-root:not(.Mui-focused) .MuiPickersInputBase-sectionsContainer": { opacity: 0 },
};

const focusLater = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus(), 50);

const totalCls =
  "flex h-7.5 items-center justify-end rounded border border-gray-300 bg-white px-1 text-[14px]";

type Option = { value: string; label: string; name: string };
type Column = { key: string; label: string; width?: string };

// The second column of each list starts on a line of the page (1px of it is the list's own border):
// Branch list - ID starts where the Branch cell (200px) ends
const BRANCH_COLUMNS: Column[] = [
  { key: "label", label: "Branch", width: "198px" },
  { key: "value", label: "ID", width: "50px" },
];
// ID list - Name starts where the name box starts (ID box 142px + 4px gap)
const ID_COLUMNS: Column[] = [
  { key: "value", label: "Account ID", width: "145px" },
  { key: "name", label: "Account Name" },
];
// name list - ID starts where the name box (500px) ends
const NAME_COLUMNS: Column[] = [
  { key: "name", label: "Account Name", width: "498px" },
  { key: "value", label: "Account ID", width: "142px" },
];
// header 35px + 14 rows of 32px: no scrollbar until there are more than 14
const LIST_MAX_HEIGHT = "483px";

const lookupFilter = (option: { data: TableSelectOption }, input: string) => {
  const search = input.toLowerCase().trim();
  return [option.data.value, option.data.name ?? option.data.label].some((v) =>
    String(v ?? "").toLowerCase().includes(search),
  );
};

type DropdownProps = {
  inputId: string;
  value: string;
  options: Option[];
  columns: Column[];
  onChange: (value: string) => void;
  menuWidth: string;
  cellLook?: boolean;
};

const Dropdown: React.FC<DropdownProps> = ({
  value,
  options,
  onChange,
  cellLook,
  ...props
}) => (
  <CommonTableSelect
    {...props}
    options={options}
    value={options.find((o) => o.value === value) ?? null}
    onChange={(o) => onChange(o?.value ?? "")}
    placeholder={cellLook ? "" : "Select"}
    width="100%"
    {...(cellLook
      ? {
          listLook: "receipt" as const,
          borderColor: "transparent",
          hoverBorderColor: "transparent",
        }
      : {})}
    controlHeight={30}
    menuMaxHeight={LIST_MAX_HEIGHT}
    controlFontSize="14px"
    headerFontSize="12px"
    filterOption={lookupFilter}
    noOptionsMessage={() => "No match"}
    menuPortalTarget={document.body}
  />
);

const CSBeginningBalancePage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const { confirm, dialog } = useConfirmModal();
  const {
    fetchBranches,
    fetchParties,
    fetchDivisions,
    fetchBalances,
    fetchPrint,
    fetchExcelFile,
    saveBalances,
    deleteBalances,
    deleteLine,
    postBalances,
    loading,
  } = useCSBeginningBalance();
  // the report shown in the Print Preview (null: no preview)
  const [preview, setPreview] = useState<{ report: PrintReport; account: string; division: string; fileBase: string } | null>(null);
  const handleEnterAsTab = useEnterAsTab();

  const perms = useButtonPermissions(MENU_ID);
  const [rdgCS, setRdgCS] = useState<"C" | "S">("C"); // Customer or Supplier: whose accounts the two boxes list
  const [lkpCSAccountID, setLkpCSAccountID] = useState("");
  const [lkpDivID, setLkpDivID] = useState(""); // whose lines are shown: each division has its own balance ("" = without a division)
  const [divisions, setDivisions] = useState<Lookup[]>([]); // the chosen customer's
  const [rows, setRows] = useState<BalanceRow[]>(createRows);
  const [chkSaved, setChkSaved] = useState(false); // has lines: the button is Modify
  const [chkPosted, setChkPosted] = useState(false); // posted: only Print and Clear
  const [audit, setAudit] = useState({ createdBy: "", modifiedBy: "" }); // C.: / M.:
  const [ready, setReady] = useState(false); // balances loaded for this party
  const [branches, setBranches] = useState<Lookup[]>([]);
  const [parties, setParties] = useState<PartyLists>({ byId: [], byName: [] });
  const latestParty = useRef("");
  const latestDiv = useRef("");
  const loadedRows = useRef<BalanceRow[]>([]); // the lines as loaded, to tell whether something was typed since
  const [partiesLoaded, setPartiesLoaded] = useState(false);
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();

  // the cursor starts on the Customer/Supplier ID box; Page Up / Down scroll from a grid cell too
  useInitialFocus(partiesLoaded, "lkpCSAccountID");
  usePageKeyScroll();

  useEffect(() => {
    fetchBranches(getCoId()).then(setBranches).catch(() => setBranches([]));
    fetchParties(getCoId())
      .then(setParties)
      .catch(() => setParties({ byId: [], byName: [] }))
      .finally(() => setPartiesLoaded(true));
  }, [fetchBranches, fetchParties]);

  const branchOptions = useMemo(
    () => branches.map((b) => ({ value: b.id, label: b.name, name: b.name })),
    [branches],
  );
  const idOptions = useMemo(
    () => parties.byId.filter((p) => p.rdgCS === rdgCS).map((p) => ({ value: p.id, label: p.id, name: p.name })),
    [parties, rdgCS],
  );
  const nameOptions = useMemo(
    () => parties.byName.filter((p) => p.rdgCS === rdgCS).map((p) => ({ value: p.id, label: p.name, name: p.name })),
    [parties, rdgCS],
  );

  const divisionOptions = useMemo(
    () => divisions.map((d) => ({ value: d.id, firstLabel: d.id, secondLabel: d.name })),
    [divisions],
  );

  const totals = useMemo(
    () => ({
      debit: rows.reduce((t, r) => t + num(r.txtDebit), 0),
      credit: rows.reduce((t, r) => t + num(r.txtCredit), 0),
    }),
    [rows],
  );

  // Credit minus Debit, to 2 decimals: positive = Cr, negative = Dr
  const balance = Math.round((totals.credit - totals.debit) * 100) / 100 || 0;

  // puts one balance on the screen: the lines of the customer/supplier in one division
  const showBalance = useCallback((balance: Balance, divID: string) => {
    const loaded = padRows(balance.rows);
    loadedRows.current = loaded;
    setLkpDivID(divID);
    setRows(loaded);
    setChkSaved(balance.chkSaved);
    setChkPosted(balance.chkPosted);
    setAudit(balance.audit);
  }, []);

  // divID: the division to open (after Post: the same one again); without it the screen chooses
  const handlePartyChange = useCallback(
    async (id: string, divID?: string) => {
      latestParty.current = id;
      latestDiv.current = "";
      loadedRows.current = createRows();
      setLkpCSAccountID(id);
      setLkpDivID("");
      setDivisions([]);
      setRows(createRows());
      setChkSaved(false);
      setChkPosted(false);
      setAudit({ createdBy: "", modifiedBy: "" });
      setReady(false);
      if (!id) {
        focusLater("lkpCSAccountID");
        return;
      }
      try {
        const list = await fetchDivisions(getCoId(), id);
        let division = divID ?? "";
        let balance = await fetchBalances(getCoId(), id, division);
        // no lines without a division: a customer with divisions opens on the first one that has a balance, else the first
        if (divID === undefined && !balance.chkSaved && list.length) {
          division = (list.find((d) => d.saved) ?? list[0]).id;
          balance = await fetchBalances(getCoId(), id, division);
        }
        if (latestParty.current !== id) return;
        latestDiv.current = division;
        setDivisions(list);
        showBalance(balance, division);
        setReady(true);
        // a customer with divisions: the cursor goes to the Division first
        if (list.length) focusLater("lkpDivID");
        else if (!balance.chkPosted) focusLater("lkpBranch-0");
      } catch (err) {
        if (latestParty.current === id)
          notify.error(err instanceof ApiError ? err.message : "Balances not loaded, select again");
      }
    },
    [fetchBalances, fetchDivisions, showBalance, notify],
  );

  // another division of the same customer: its own lines
  const handleDivisionChange = async (divID: string) => {
    const id = lkpCSAccountID;
    if (!ready || divID === lkpDivID) return;
    latestDiv.current = divID;
    const dirty =
      JSON.stringify(rows.filter(isEntered)) !== JSON.stringify(loadedRows.current.filter(isEntered));
    try {
      const balance = await fetchBalances(getCoId(), id, divID);
      if (latestParty.current !== id || latestDiv.current !== divID) return;
      // neither division has a saved balance: the lines typed so far are for the division picked now
      if (!chkSaved && !balance.chkSaved) {
        setLkpDivID(divID);
        return;
      }
      if (
        dirty &&
        !(await confirm({ title: PAGE_TITLE, message: "The changes are not saved. Do you want to change the Division ?" }))
      ) {
        latestDiv.current = lkpDivID;
        return;
      }
      showBalance(balance, divID);
    } catch (err) {
      latestDiv.current = lkpDivID;
      notify.error(err instanceof ApiError ? err.message : "Balances not loaded, select again");
    }
  };

  // switching Customer / Supplier empties the chosen account and its lines
  const changeCS = (next: "C" | "S") => {
    setRdgCS(next);
    void handlePartyChange("");
  };

  /* a line can hold a debit, a credit or both; a blank row stays at the bottom */
  const handleRowChange = useCallback(
    (index: number, patch: Partial<BalanceRow>) => {
      if (chkPosted) return;
      setRows((prev) => {
        const next = prev.map((r, i) => (i === index ? { ...r, ...patch } : r));
        if (index === next.length - 1 && isEntered(next[index])) next.push(emptyRow());
        return next;
      });
    },
    [chkPosted],
  );

  const canSave = chkSaved ? perms.modify : perms.save;

  // shows the server's message and puts the cursor on the field it names
  const fail = useCallback(
    (err: unknown, fallback: string) => {
      notify.error(err instanceof ApiError && err.message ? err.message : fallback);
      if (err instanceof ApiError && err.field) document.getElementById(err.field)?.focus();
    },
    [notify],
  );

  // the x of a line, as on Stock Transfer: a saved line leaves the database at once, a new one only the grid
  const handleRemoveRow = async (index: number) => {
    if (chkPosted || loading) return;
    const row = rows[index];
    const shouldRemove = await confirm({
      title: PAGE_TITLE,
      message: `Do you want to Delete Line ${index + 1}?`,
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });
    if (!shouldRemove) return;

    const saved = row.txtOriginalDocNo !== undefined;
    const toBranch = () => focusLater(`lkpBranch-${index}`);

    if (saved) {
      try {
        const result = await deleteLine(lkpCSAccountID, lkpDivID, row);
        // the last line took the whole balance with it: the page starts again (after OK)
        if (result.chkBalanceDeleted) {
          notify.success(result.message, () => handlePartyChange(""));
          return;
        }
        loadedRows.current = loadedRows.current.filter((r) => r.txtOriginalSlNo !== row.txtOriginalSlNo);
        notify.success(result.message, toBranch);
      } catch (err) {
        fail(err, "The line could not be deleted");
        return;
      }
    }

    setRows((prev) => {
      const next = prev.filter((_, i) => i !== index);
      while (next.length && !isEntered(next[next.length - 1])) next.pop();
      return padRows(next);
    });

    // after the message window has given the focus back
    if (!saved) toBranch();
  };

  const handleSave = useCallback(async () => {
    if (chkPosted || loading) return;
    if (!lkpCSAccountID) {
      notify.warning(`Please select '${rdgCS === "C" ? "Customer" : "Supplier"}'`);
      document.getElementById("lkpCSAccountID")?.focus();
      return;
    }
    if (!ready) {
      notify.warning("Balances are not loaded yet");
      return;
    }
    if (!canSave) {
      notify.error(`You do not have permission to ${chkSaved ? "Modify" : "Save"}.`);
      return;
    }
    if (!rows.some(isEntered)) {
      notify.warning("Please enter at least one line");
      return;
    }
    for (const [i, r] of rows.entries()) {
      if (!isEntered(r)) continue;
      const warn = (message: string, id: string) => {
        notify.warning(`Line : ${i + 1} - ${message}`);
        document.getElementById(`${id}-${i}`)?.focus();
      };
      if (!r.lkpBranch) return warn("Please select 'Branch'", "lkpBranch");
      if (!r.txtDocNo.trim()) return warn("Please enter 'Document No.'", "txtDocNo");
      const date = dayjs(r.dtpDate, DATE_FORMAT, true);
      // the calendar's own years: a half typed year (0026) is not a date
      if (!date.isValid() || date.year() < 1900 || date.year() > 2099)
        return warn("Please enter a valid 'Date'", "dtpDate");
      if (!num(r.txtDebit) && !num(r.txtCredit))
        return warn("Please enter 'Debit Amt.' or 'Credit Amt.'", "txtDebit");
    }
    try {
      const entered = rows
        .map((row, txtGridRow) => ({ ...row, txtGridRow }))
        .filter(isEntered);
      // cleared after OK, the cursor back on the ID box
      notify.success(await saveBalances(lkpCSAccountID, lkpDivID, entered), () => handlePartyChange(""));
    } catch (err) {
      fail(err, chkSaved ? "Not modified, try again" : "Not saved, try again");
    }
  }, [chkPosted, loading, rdgCS, lkpCSAccountID, lkpDivID, ready, canSave, chkSaved, rows, saveBalances, handlePartyChange, notify, fail]);

  const handleDelete = async () => {
    if (chkPosted || !chkSaved || loading) return;
    if (!perms.delete) {
      notify.error("You do not have permission to Delete.");
      return;
    }
    if (!(await confirm({ title: PAGE_TITLE, message: "Do you want to delete ?" })))
      return;
    try {
      notify.success(await deleteBalances(lkpCSAccountID, lkpDivID), () => handlePartyChange(""));
    } catch (err) {
      fail(err, "Not deleted, try again");
    }
  };

  // posts the saved lines, then loads the customer again: it is locked now
  const handlePost = async () => {
    if (chkPosted || !chkSaved || loading) return;
    if (!perms.post) {
      notify.error("You do not have permission to Post.");
      return;
    }
    if (!(await confirm({ title: PAGE_TITLE, message: "Do you want to post ?" })))
      return;
    try {
      notify.success(await postBalances(lkpCSAccountID, lkpDivID), () => {
        handlePartyChange(lkpCSAccountID, lkpDivID);
        focusLater("lkpCSAccountID");
      });
    } catch (err) {
      fail(err, "Not posted, try again");
    }
  };

  // the Print Preview of the saved lines
  const handlePrint = async () => {
    if (!chkSaved || loading || preview) return;
    if (!perms.print) {
      notify.error("You do not have permission to Print.");
      return;
    }
    try {
      const report = await fetchPrint(lkpCSAccountID, lkpDivID);
      // the document type and the customer/supplier: "BG 60002"
      setPreview({ report, account: lkpCSAccountID, division: lkpDivID, fileBase: buildFileName("BG", lkpCSAccountID, lkpDivID) });
    } catch (err) {
      fail(err, "The Beginning Balance could not be printed.");
    }
  };

  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;
    try {
      return await fetchExcelFile(preview.account, preview.division);
    } catch (err) {
      fail(err, "Could not create the Excel file");
      return null;
    }
  };

  // Ctrl+S Save / Modify, Ctrl+D Delete, Ctrl+P Print, Ctrl+O Post (the underlined letters)
  // not while a question or message window is open: a posted balance cannot be un-posted
  const unlessAsked = (run: () => void) => () => {
    if (!document.querySelector('[aria-modal="true"]')) run();
  };
  // with the Print Preview open only Ctrl+P works: it prints the report that is shown
  useCtrlShortcuts(
    preview
      ? { p: () => printCSBeginningBalanceReport(preview.report) }
      : {
          s: unlessAsked(handleSave),
          d: unlessAsked(handleDelete),
          p: unlessAsked(handlePrint),
          o: unlessAsked(handlePost),
        },
  );

  const textCell = (
    i: number,
    id: string,
    field: "txtDocNo" | "txtDebit" | "txtCredit" | "txtDescription",
    format: (v: string, previous: string) => string = (v) => v,
    extraCls = "",
    end: React.ReactNode = null,
  ) => (
    <div className={cellCls}>
      <input
        id={`${id}-${i}`}
        readOnly={chkPosted}
        maxLength={MAX_LENGTH[field]}
        onFocus={(e) => {
          selectOnFocus(e);
          // the other amount of a line may be filled with 0.00 as the cursor arrives: select it again after that
          const box = e.currentTarget;
          requestAnimationFrame(() => {
            if (document.activeElement === box) box.select();
          });
        }}
        autoComplete="off"
        aria-label={`${field}, line ${i + 1}`}
        className={`${gridInputCls} ${extraCls}`}
        value={rows[i][field]}
        onChange={(e) => handleRowChange(i, { [field]: format(e.target.value, rows[i][field]) })}
        // an amount is shown with two decimals once you leave the box (11 -> 11.00); the other amount of a line that has one shows
        // 0.00, and a line with no amount at all stays blank
        onBlur={(e) => {
          if (field !== "txtDebit" && field !== "txtCredit") return;
          const value = e.target.value;
          const otherField = field === "txtDebit" ? "txtCredit" : "txtDebit";
          const other = rows[i][otherField];
          const typed = value === "" || value === "." ? "" : Number(value).toFixed(2);
          const hasAmount = num(typed) !== 0 || num(other) !== 0;
          const shown = hasAmount ? typed || "0.00" : "";
          const patch: Partial<BalanceRow> = {};
          if (shown !== value) patch[field] = shown;
          const shownOther = hasAmount ? other || "0.00" : "";
          if (shownOther !== other) patch[otherField] = shownOther;
          if (Object.keys(patch).length) handleRowChange(i, patch);
        }}
      />
      {end}
    </div>
  );

  const dateCell = (i: number) => (
    <div
      className={cellCls}
      // a date picked from the calendar leaves the cursor on the calendar button: Enter goes on to Debit Amt., not back into the calendar
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !rows[i].dtpDate || !(e.target as HTMLElement).closest(".MuiInputAdornment-root")) return;
        e.preventDefault();
        document.getElementById(`txtDebit-${i}`)?.focus();
      }}
    >
      <DatePicker
        value={rows[i].dtpDate ? dayjs(rows[i].dtpDate, DATE_FORMAT) : null}
        onChange={(value) =>
          handleRowChange(i, { dtpDate: value?.isValid() ? value.format(DATE_FORMAT) : "" })
        }
        format={DATE_FORMAT}
        readOnly={chkPosted}
        slotProps={{
          textField: { id: `dtpDate-${i}` },
          field: { openPickerButtonPosition: "end" },
        }}
        sx={rows[i].dtpDate ? DATE_CELL_SX : EMPTY_DATE_CELL_SX}
      />
    </div>
  );

  return (
    <div className="min-h-full w-full min-w-fit bg-white pt-5 pb-2">
      <main
        onKeyDown={handleEnterAsTab}
        className="mx-auto w-full max-w-275 min-w-275 border border-slate-400 bg-white text-[12px] text-slate-800 shadow-sm"
      >
        {messageDialog}
        <Header Name={PAGE_TITLE} />

        {/* a grid, so that the Division row sits under the boxes above (the label column first) */}
        <section className="grid grid-cols-[78px_142px_500px_1fr] items-center gap-1 px-3 py-3">
          <label htmlFor="lkpCSAccountID" className="flex justify-between whitespace-nowrap pr-1 text-[14px] text-black">
            <span>{rdgCS === "C" ? "Customer" : "Supplier"}</span>
            <span>:</span>
          </label>
          <div className="w-35.5">
            <Dropdown
              inputId="lkpCSAccountID"
              value={lkpCSAccountID}
              options={idOptions}
              columns={ID_COLUMNS}
              onChange={handlePartyChange}
              menuWidth="646px"
            />
          </div>
          <div className="w-125">
            <Dropdown
              inputId="lkpCSAccountName"
              value={lkpCSAccountID}
              options={nameOptions}
              columns={NAME_COLUMNS}
              onChange={handlePartyChange}
              menuWidth="642px"
            />
          </div>
          <div
            id="rdgCS"
            role="radiogroup"
            aria-label="Customer or Supplier"
            className="ml-1 flex h-[30px] items-center justify-self-start gap-4 rounded-sm border border-gray-300 bg-white pl-2 pr-[13px] focus-within:border-[#9fdfbc] focus-within:shadow-[0_0_0_1px_#9fdfbc]"
          >
            <CustomRadio name="rdgCS" value="C" label="Customer" checked={rdgCS === "C"} onChange={() => changeCS("C")} />
            <CustomRadio name="rdgCS" value="S" label="Supplier" checked={rdgCS === "S"} onChange={() => changeCS("S")} />
          </div>

          {/* the customer's division: the Statement Of Account's two boxes, with its label */}
          <label htmlFor="lkpDivID" className="flex justify-between whitespace-nowrap pr-1 text-[14px] text-black">
            <span>Division</span>
            <span>:</span>
          </label>
          <div
            className="col-span-2 col-start-2"
            // Enter on a chosen box goes on; from the ID box it skips the Name box
            onKeyDown={(e) =>
              advanceOnEnter(e, (e.target as HTMLElement).id === "lkpDivID" ? ["lkpDivName"] : undefined)
            }
          >
            <CustomLinkedPairSelect
              firstInputId="lkpDivID"
              secondInputId="lkpDivName"
              options={divisionOptions}
              firstValue={lkpDivID || null}
              secondValue={lkpDivID || null}
              firstHeader="Division ID"
              secondHeader="Division Name"
              firstWidth={142}
              secondWidth={498}
              gap={4}
              boxClassName="focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-[#9fdfbc]"
              optionRowHeight={28}
              maxVisibleRows={15}
              nameDividerAtBoxEnd
              menuZIndex={999999}
              menuPortalTarget={document.body}
              headerFontSize="12px"
              isDisabled={!divisions.length}
              onChange={(option) => {
                void handleDivisionChange(option?.value ?? "");
                // a picked division goes on to the first line
                if (option) advanceAfterPick("lkpDivName");
              }}
            />
          </div>
        </section>

        <div className="mx-3 border border-[#B7ECD0]">
          {/* the header and 12 lines: the scroll bar comes only with more than 12 lines */}
          <div className="max-h-[422px] overflow-auto">
            <div className="min-w-245 pb-px">
              <div
                className={`sticky top-0 z-10 grid ${COLS} border-b border-[#B7ECD0] bg-[#EEFBF4] font-semibold text-slate-700`}
              >
                <div className={headCls}>Line</div>
                <div className={headCls}>Branch</div>
                <div className={headCls}>Document No.</div>
                <div className={headCls}>Date</div>
                <div className={`${headCls} text-right`}>Debit Amt.</div>
                <div className={`${headCls} text-right`}>Credit Amt.</div>
                <div className={headCls}>Description</div>
              </div>

              <LocalizationProvider dateAdapter={AdapterDayjs}>
              {rows.map((row, i) => (
                <div key={i} className={`group grid ${COLS} h-8 focus-within:bg-[#f1fbf6]`}>
                  <div className={`${cellCls} justify-center text-slate-500`}>{i + 1}</div>
                  <div className={`${cellCls} [&>div]:w-full ${chkPosted ? "pointer-events-none" : ""}`}>
                    <Dropdown
                      inputId={`lkpBranch-${i}`}
                      value={row.lkpBranch}
                      options={branchOptions}
                      columns={BRANCH_COLUMNS}
                      onChange={(v) => {
                        handleRowChange(i, { lkpBranch: v });
                        // a picked branch goes on to the Document No.
                        if (v) advanceAfterPick(`lkpBranch-${i}`);
                      }}
                      menuWidth="250px"
                      cellLook
                    />
                  </div>
                  {textCell(i, "txtDocNo", "txtDocNo")}
                  {dateCell(i)}
                  {textCell(i, "txtDebit", "txtDebit", cleanNumber, "text-right")}
                  {textCell(i, "txtCredit", "txtCredit", cleanNumber, "text-right")}
                  {/* the x of the line, at the end of the Description; none once posted */}
                  {textCell(i, "txtDescription", "txtDescription", undefined, "", !chkPosted && isEntered(row) && (
                    <button
                      id={`btnRemoveRow-${i}`}
                      type="button"
                      tabIndex={-1}
                      title="Remove row"
                      aria-label={`Remove row ${i + 1}`}
                      onClick={() => handleRemoveRow(i)}
                      className="invisible mr-1 inline-flex h-[23px] w-[20px] shrink-0 items-center justify-center rounded text-slate-400 group-focus-within:visible group-hover:visible hover:text-red-500"
                    >
                      <X size={12} />
                    </button>
                  ))}
                </div>
              ))}
              </LocalizationProvider>
            </div>
          </div>
        </div>

        {/* totals sit under Debit Amt. and Credit Amt. */}
        <div className={`mx-3 grid ${COLS} items-center py-2`}>
          <div className="col-start-4 pr-2 text-right text-[14px]">Total :</div>
          <div className={`${totalCls} w-[95%] ml-1.5`}>{money(totals.debit)}</div>
          <div className={`${totalCls} w-[95%] ml-1.5`}>{money(totals.credit)}</div>
          {/* Balance : under the Description column - Credit minus Debit, shown without a sign, with Cr (positive) or Dr (negative) after the amount inside the box */}
          <div className="col-start-7 flex items-center gap-2 pl-3">
            <label htmlFor="txtBalance" className="whitespace-nowrap text-[14px] text-[#505050]">
              Balance :
            </label>
            <input
              id="txtBalance"
              name="txtBalance"
              type="text"
              value={`${money(Math.abs(balance))}${balance > 0 ? " Cr" : balance < 0 ? " Dr" : ""}`}
              readOnly
              tabIndex={-1}
              className="h-7.5 w-[150px] rounded border border-gray-300 bg-white pl-2 pr-[6px] text-right text-[14px] text-red-600 outline-none"
            />
          </div>
        </div>

        <footer className="relative flex flex-wrap justify-center gap-2 pb-3 mt-1">
          {/* C.: / M.: at the bottom left, in the row of the buttons (the same place as on the other screens) */}
          <AuditInfoRow createdBy={audit.createdBy} modifiedBy={audit.modifiedBy} className="absolute bottom-3 left-4" />
          <ActionButton
            id={chkSaved ? "btnModify" : "btnSave"}
            label={chkSaved ? "Modify" : "Save"}
            underlineIndex={0}
            disabled={loading || chkPosted || !canSave}
            onClick={handleSave}
          />
          <ActionButton
            id="btnDelete"
            label="Delete"
            underlineIndex={0}
            disabled={loading || chkPosted || !chkSaved || !perms.delete}
            onClick={handleDelete}
          />
          <ActionButton
            id="btnPrint"
            label="Print"
            underlineIndex={0}
            disabled={loading || !chkSaved || !perms.print}
            onClick={handlePrint}
          />
          <ActionButton
            id="btnPost"
            label="Post"
            underlineIndex={1}
            disabled={loading || chkPosted || !chkSaved || !perms.post}
            onClick={handlePost}
          />
          <ActionButton
            id="btnClear"
            label="Clear"
            onClick={() => handlePartyChange("")}
          />

        </footer>

        {dialog}
      </main>

      {/* the Print Preview (after Print) */}
      {preview && (
        <ReportPreview
          showClose={false}
          html={buildHtml(preview.report)}
          fileBase={preview.fileBase}
          onPrint={() => printCSBeginningBalanceReport(preview.report)}
          buildPdf={() => buildCSBeginningBalancePdf(preview.report)}
          fetchExcel={fetchExcel}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
};

export default CSBeginningBalancePage;