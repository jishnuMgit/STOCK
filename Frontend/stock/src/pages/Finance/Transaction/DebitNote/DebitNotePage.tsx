import React, { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { X } from "lucide-react";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { sortCustomersByName } from "../../../../utils/customerSort";
import { getLoginYearDate, getLoginYearDateLimits } from "../../../../utils/loginYearDate";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../../../components/common/CommonTableSelect";
import ActionButton from "../../../../components/common/ActionButton";
import Header from "../../../../components/common/Header";
import { useConfirmModal } from "../../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import {
  useDebitNote,
  type DebitNoteHeader,
  type DebitNoteRow,
  type Lookup,
  type VatSlabLookup,
} from "../../../../hooks/useDebitNote";
import DebitNotePrint from "../../../../components/Transaction/DebitNote/DebitNotePrint";
// same page layout as the Credit Note print, so the same PDF builder
import { buildCreditNotePdf } from "../../../../components/Transaction/CreditNote/CreditNotePdf";
import type { CreditNotePrintData } from "../../../../types/creditNotePrintTypes";

dayjs.extend(customParseFormat);

const DATE_FORMAT = "DD-MM-YYYY";
const ROW_COUNT = 9;
const TITLE = "Debit Note";

const getYear = () => localStorage.getItem("PstrYear") || String(new Date().getFullYear());

const emptyHeader = (): DebitNoteHeader => ({
  brId: "", docNo: "", date: getLoginYearDate("-"),
  debitAccountId: "", creditAccountId: "", type: "", ccId: "",
  invoiceType: "", invoiceNo: "", invoiceDate: "", note: "",
});
const emptyRow = (): DebitNoteRow => ({
  documentNo: "", description: "", taxableAmt: "", vatSlab: "", vatPercent: "",
  vatAmt: "", amountInclVat: "", basis: "",
});
const createRows = (filled: DebitNoteRow[] = []) => [
  ...filled,
  ...Array.from({ length: Math.max(ROW_COUNT - filled.length, 1) }, emptyRow),
];

const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isEntered = (r: DebitNoteRow) => Object.values(r).some((v) => v.trim() !== "");
/* VAT Amt and Incl. VAT follow Excl. VAT and VAT % */
const fromExcl = (r: DebitNoteRow): DebitNoteRow => {
  const excl = num(r.taxableAmt);
  const vat = Math.round(excl * num(r.vatPercent)) / 100;
  return {
    ...r,
    vatAmt: excl ? vat.toFixed(2) : "",
    amountInclVat: excl ? (excl + vat).toFixed(2) : "",
    basis: "",
  };
};
/* the other way round (as Invoice1Page): Excl. VAT and VAT Amt follow the typed Incl. VAT */
const fromIncl = (r: DebitNoteRow): DebitNoteRow => {
  const incl = Number(num(r.amountInclVat).toFixed(2));
  const excl = Number((incl / (1 + num(r.vatPercent) / 100)).toFixed(2));
  return {
    ...r,
    taxableAmt: incl ? excl.toFixed(2) : "",
    vatAmt: incl ? (incl - excl).toFixed(2) : "",
    basis: r.amountInclVat ? "incl" : "",
  };
};
const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cleanNumber = (v: string) => {
  const [a, ...b] = v.replace(/[^\d.]/g, "").split(".");
  return b.length ? `${a}.${b.join("")}` : a;
};

/* ---------- styles (same theme as Supplier Credit Note) ---------- */

const inputCls = " w-full input-style ";
const labelCls = "text-black md:text-right text-[14px] whitespace-nowrap";
const COLS = "grid-cols-[44px_140px_minmax(300px,1fr)_70px_115px_90px_115px_28px]";
const cellCls = "border-r border-b border-[#B7ECD0]";
const cellInput = "h-full w-full bg-transparent px-1 text-[14px] outline-none focus:bg-[#d9f3e6]";
const totalCls =
  "flex h-7.5 items-center justify-end rounded border border-gray-300 bg-white px-1 text-[14px] text-[#344054]";

/* Debit / Credit Account lists: the column sizes of the Credit Note customer lookup */
const ID_LIST_ID_COL = "146px";
const NAME_LIST_ID_COL_W = 120;

/* VAT Slab lookup, as Invoice1Page: ID | Description | VAT % */
const VAT_SLAB_COLUMNS = [
  { key: "value", label: "ID", width: "69px" }, // the 70px grid column less the list's border
  { key: "name", label: "Description", width: "130px" },
  { key: "vatPer", label: "VAT %", width: "105px" },
];
const VAT_SLAB_MENU_W = "306px"; // 70 + 130 + 105 + 1

const BORDER = "#B7C7D7";
const dateSx = {
  width: "140px",
  "& .MuiPickersInputBase-root": {
    width: "140px", height: "30px", borderRadius: "4px",
    backgroundColor: "#fff", fontSize: "12px", paddingLeft: "4px", paddingRight: "8px",
  },
  "& .MuiPickersInputBase-sectionContent": { fontSize: "12px", color: "#344054" },
  "& .MuiInputAdornment-positionEnd": { marginRight: "10px", marginLeft: "0" },
  "& .MuiIconButton-root": { width: "24px", height: "24px", padding: "2px" },
  "& .MuiSvgIcon-root": { fontSize: "16px" },
  "& .MuiPickersOutlinedInput-notchedOutline": { borderColor: `${BORDER} !important` },
};

/* shown and kept as DD-MM-YYYY */
const DateField: React.FC<{ id: string; value: string; onChange: (v: string) => void }> = ({
  id, value, onChange,
}) => (
  <LocalizationProvider dateAdapter={AdapterDayjs}>
    <DatePicker
      value={value ? dayjs(value, DATE_FORMAT) : null}
      minDate={id === "dtpDate" ? dayjs(getLoginYearDateLimits().minDate) : undefined}
      maxDate={dayjs(getLoginYearDateLimits().maxDate)}
      onChange={(d) => onChange(d?.isValid() ? d.format(DATE_FORMAT) : "")}
      format="DD-MM-YYYY"
      slotProps={{ textField: { id } }}
      sx={dateSx}
    />
  </LocalizationProvider>
);

const filterOption = (o: { data: TableSelectOption }, input: string) =>
  `${o.data.value} ${o.data.name ?? o.data.label}`.toLowerCase().includes(input.toLowerCase().trim());

/* by: "id" shows the ID in the box, "name" shows the name */
const Lookup_: React.FC<{
  inputId: string;
  value: string;
  list: Lookup[];
  by: "id" | "name" | "Bname";
  title: string;
  menuWidth: string;
  columns?: { key: string; label: string; width?: string }[];
  onChange: (v: string) => void;
}> = ({ inputId, value, list, by, title, menuWidth, columns, onChange }) => {
  const options = list.map((x) => ({
    value: x.id,
    label: by === "id" ? x.id : x.name,
    name: x.name,
  }));
  const idCol = {
    key: "value",
    label: title === "Account Name" ? "Account ID" : "ID",
    width: "140px",
  };
  const nameCol = { key: "name", label: title, width: by === "name" ? "400px" : "250px" };
  return (
    <CommonTableSelect
      inputId={inputId}
      options={options}
      value={options.find((o) => o.value === value) ?? null}
      onChange={(o) => onChange(o?.value ?? "")}
      columns={columns ?? (by === "id" ? [idCol, nameCol] : [nameCol, idCol])}
      placeholder=""
      width="100%"
      menuWidth={menuWidth}
      controlHeight={30}
      controlFontSize="14px"
      headerFontSize="12px"
      filterOption={filterOption}
      noOptionsMessage={() => "No match"}
      menuPortalTarget={document.body}
    />
  );
};

const CCLookup_: React.FC<{
  inputId: string;
  value: string;
  list: Lookup[];
  by: "id" | "name";
  title: string;
  menuWidth: string;
  isDisabled?: boolean;
  onChange: (v: string) => void;
}> = ({ inputId, value, list, by, title, menuWidth, isDisabled, onChange }) => {
  const options = list.map((x) => ({
    value: x.id,
    label: by === "id" ? x.id : x.name,
    name: x.name,
  }));
  const idCol = {
    key: "value",
    label: title === "Account Name" ? "Account ID" : "ID",
    width: "90px",
  };
  const nameCol = { key: "name", label: title, width: by === "name" ? "400px" : undefined };
  return (
    <CommonTableSelect
      inputId={inputId}
      options={options}
      value={options.find((o) => o.value === value) ?? null}
      onChange={(o) => onChange(o?.value ?? "")}
      columns={by === "id" ? [idCol, nameCol] : [nameCol, idCol]}
      placeholder=""
      isDisabled={isDisabled}
      width="100%"
      menuWidth={menuWidth}
      controlHeight={30}
      controlFontSize="14px"
      headerFontSize="12px"
      filterOption={filterOption}
      noOptionsMessage={() => "No match"}
      menuPortalTarget={document.body}
    />
  );
};
/* ---------- page ---------- */

const DebitNotePage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const { confirm, dialog } = useConfirmModal();
  const api = useDebitNote();
  const handleEnterAsTab = useEnterAsTab();

  const [header, setHeader] = useState<DebitNoteHeader>(emptyHeader);
  const [rows, setRows] = useState<DebitNoteRow[]>(() => createRows());
  const [mode, setMode] = useState<"S" | "M">("S");
  const [selectedRow, setSelectedRow] = useState<number | null>(null); // its X button is shown
  const [branches, setBranches] = useState<Lookup[]>([]);
  const [customers, setCustomers] = useState<Lookup[]>([]);
  const [revenueAccounts, setRevenueAccounts] = useState<Lookup[]>([]);
  const [costCenters, setCostCenters] = useState<Lookup[]>([]);
  const [vatSlabs, setVatSlabs] = useState<VatSlabLookup[]>([]);
  const [ready, setReady] = useState(false);
  const [posted, setPosted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [printData, setPrintData] = useState<CreditNotePrintData | null>(null);
  const [printLoading, setPrintLoading] = useState(false);
  const saving = useRef(false); // blocks a second Save while one is running
  const loadedDocNo = useRef(""); // the document opened for Modify

  /* more than ROW_COUNT rows scroll. Room for the scrollbar is kept only then: otherwise the
     last column ends on the grid's border. Totals and Note follow the same columns. */
  const gutter = rows.length > ROW_COUNT ? "[scrollbar-gutter:stable]" : "";

  const set = (field: keyof DebitNoteHeader, value: string) =>
    setHeader((p) => ({ ...p, [field]: value }));

  const loadDefaults = useCallback(async () => {
    try {
      const brId = await api.fetchDefaultBranch();
      const docNo = brId ? await api.fetchNextDocNo(getYear(), brId) : "";
      setHeader((p) => ({ ...p, brId, docNo }));
    } catch (err) {
      console.error("Debit Note defaults:", err);
    }
  }, [api]);

  useEffect(() => {
    api.fetchBranches().then(setBranches).catch(() => setBranches([]));
    api.fetchCustomers().then(setCustomers).catch(() => setCustomers([]));
    api.fetchRevenueAccounts().then(setRevenueAccounts).catch(() => setRevenueAccounts([]));
    api.fetchCostCenters().then(setCostCenters).catch(() => setCostCenters([]));
    api.fetchVatSlabs().then(setVatSlabs).catch(() => setVatSlabs([]));
    void loadDefaults().finally(() => setReady(true));
  }, [api, loadDefaults]);

  useInitialFocus(ready, "lkpDebitID");

  /* the Cost Center belongs to the credit account */
  const needsCc = (accountId: string) =>
    !!revenueAccounts.find((a) => a.id === accountId)?.haveCc;

  /* the name box's rendered width: its list's Name column ends exactly where the box ends */
  const nameBoxRef = useRef<HTMLDivElement>(null);
  const [nameBoxW, setNameBoxW] = useState(0);
  useEffect(() => {
    const el = nameBoxRef.current;
    if (!el) return;
    const update = () => setNameBoxW(Math.round(el.getBoundingClientRect().width));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const changeBranch = (brId: string) => {
    /* another branch is another document: leave Modify */
    if (mode === "M") {
      setRows(createRows());
      setMode("S");
      setPosted(false);
      setHeader({ ...emptyHeader(), brId });
    } else set("brId", brId);
    if (brId)
      api.fetchNextDocNo(getYear(), brId).then((n) => set("docNo", n)).catch(() => undefined);
  };

  const updateRow = (i: number, update: (r: DebitNoteRow) => DebitNoteRow) =>
    setRows((prev) => {
      const next = prev.map((r, k) => (k === i ? update(r) : r));
      /* always keep a blank row at the bottom */
      return isEntered(next[next.length - 1]) ? [...next, emptyRow()] : next;
    });

  const changeRow = (i: number, field: "documentNo" | "description", value: string) =>
    updateRow(i, (r) => ({ ...r, [field]: value }));

  const changeExcl = (i: number, value: string) =>
    updateRow(i, (r) => fromExcl({ ...r, taxableAmt: value }));

  const changeIncl = (i: number, value: string) =>
    updateRow(i, (r) => fromIncl({ ...r, amountInclVat: value }));

  /* a typed Incl. VAT is shown with two decimals on leaving; the amounts do not change */
  const formatIncl = (i: number, value: string) => {
    if (value === ".") changeIncl(i, "");
    else if (value) updateRow(i, (r) => ({ ...r, amountInclVat: num(value).toFixed(2) }));
  };

  /* the X of a line, as Receipt / Payment: only the grid row goes; a saved document changes on Modify */
  const deleteRow = async (i: number) => {
    if (!(await confirm({ title: TITLE, message: `Do you want to delete Line ${i + 1} ?` }))) return;
    const next = rows.filter((_, k) => k !== i);
    /* back to at least ROW_COUNT rows, with one blank row at the bottom */
    while (next.length < ROW_COUNT || isEntered(next[next.length - 1])) next.push(emptyRow());
    while (next.length > ROW_COUNT && !isEntered(next[next.length - 1]) && !isEntered(next[next.length - 2])) next.pop();
    const focusIndex = Math.max(0, Math.min(i, next.length - 1));
    setRows(next);
    setSelectedRow(focusIndex);
    requestAnimationFrame(() => document.getElementById(`txtDocument-${focusIndex}`)?.focus());
  };

  /* Standard (S) first, the rest in their own order */
  const vatSlabOptions = [...vatSlabs]
    .sort((a, b) => Number(b.id === "S") - Number(a.id === "S"))
    .map((v) => ({ value: v.id, label: v.id, name: v.description || v.id, vatPer: v.vatPer }));

  /* the slab brings its percentage into the line */
  /* whichever amount was typed stays, the others are worked out again */
  const changeVatSlab = (i: number, slabId: string) =>
    updateRow(i, (r) => {
      const next = { ...r, vatSlab: slabId, vatPercent: vatSlabs.find((v) => v.id === slabId)?.vatPer ?? "" };
      return r.basis === "incl" ? fromIncl(next) : fromExcl(next);
    });

  /* a loaded line has only its VAT %: show the first slab with that rate */
  const slabOf = (r: DebitNoteRow) =>
    vatSlabOptions.find((o) =>
      r.vatSlab
        ? o.value === r.vatSlab
        : r.vatPercent !== "" && Number(o.vatPer) === Number(r.vatPercent),
    ) ?? null;

  const taxableTotal = rows.reduce((t, r) => t + num(r.taxableAmt), 0);
  const vatTotal = rows.reduce((t, r) => t + num(r.vatAmt), 0);
  const inclTotal = rows.reduce((t, r) => t + num(r.amountInclVat), 0);

  const handleClear = () => {
    setHeader(emptyHeader());
    setRows(createRows());
    setMode("S");
    setPosted(false);
    void loadDefaults();
  };

  /* leaving Debit Note No. loads an existing entry */
  const handleDocNoBlur = async () => {
    if (!header.brId || !header.docNo) return;
    try {
      const found = await api.fetchDebitNote(getYear(), header.brId, header.docNo);
      if (found) {
        loadedDocNo.current = found.header.docNo;
        setHeader(found.header);
        setRows(createRows(found.rows));
        setMode("M");
        setPosted(found.posted);
      } else if (mode === "M") {
        setHeader({ ...emptyHeader(), brId: header.brId, docNo: header.docNo });
        setRows(createRows());
        setMode("S");
        setPosted(false);
      }
    } catch (err) {
      fail(err);
    }
  };

  const fail = (err: unknown) =>
    notify.error(err instanceof Error ? err.message : "Something went wrong, try again");

  const handleSave = async () => {
    if (saving.current) return;
    /* Debit Note No. was changed and the other document is still loading */
    if (mode === "M" && header.docNo.trim().toUpperCase() !== loadedDocNo.current) return;
    const entered = rows.filter(isEntered);
    const checks: [boolean, string, string][] = [
      [!header.brId, "Please select 'Branch'", "cmbBranch"],
      [!header.docNo.trim(), "Please enter 'Debit Note No.'", "txtDocNo"],
      [!header.date, "Please enter 'Date'", "dtpDate"],
      [!!header.date && header.date.slice(-4) !== getYear(),
        "'Login Year' should be same as 'Transaction Year'", "dtpDate"],
      [!header.debitAccountId, "Please select 'Debit Account'", "lkpDebitID"],
      [!header.creditAccountId, "Please select 'Credit Account'", "lkpCreditID"],
      [needsCc(header.creditAccountId) && !header.ccId, "Please select 'Cost Center'", "lkpCc"],
      [!header.invoiceNo.trim(), "Please enter 'Invoice No.'", "txtInvNo"],
      [!header.invoiceDate, "Please enter 'Invoice Date'", "dtpInvDate"],
      [entered.length === 0, "Please enter at least one line", "txtDocument-0"],
      [entered.some((r) => !r.documentNo.trim()), "Please enter 'Document No.' on every line", "txtDocument-0"],
      [entered.some((r) => !r.description.trim()), "Please enter 'Description' on every line", "txtDocument-0"],
      [entered.some((r) => !num(r.taxableAmt)), "Please enter 'Taxable Amt.' on every line", "txtTaxable-0"],
      [entered.some((r) => !r.vatPercent), "Please select 'VAT Slab' on every line", "lkpVatSlab-0"],
      [!header.note.trim(), "Please enter 'Note'", "txtNote"],
    ];
    const bad = checks.find(([failed]) => failed);
    if (bad) {
      notify.warning(bad[1]);
      document.getElementById(bad[2])?.focus();
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const saved = await api.saveDebitNote({ mode, year: getYear(), header, rows: entered });
      const done = mode === "S" ? "Saved" : "Modified";
      notify.success(
        saved.docNoChanged ? `${done}. 'D.N. No.' is changed to ${saved.docNo}` : done,
        handleClear,
      );
    } catch (err) {
      fail(err);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const handlePrint = async () => {
    if (mode !== "M" || printLoading) return;
    setPrintLoading(true);
    try {
      setPrintData(await api.fetchPrintData(getYear(), header.brId, loadedDocNo.current));
    } catch (err) {
      fail(err);
    } finally {
      setPrintLoading(false);
    }
  };

  const confirmAndRun = async (
    message: string,
    action: (y: string, b: string, n: string) => Promise<void>,
    done: string,
  ) => {
    if (mode !== "M" || !(await confirm({ title: TITLE, message }))) return;
    try {
      await action(getYear(), header.brId, header.docNo);
      notify.success(done, handleClear);
    } catch (err) {
      fail(err);
    }
  };

  const setAccount = (field: "debitAccountId" | "creditAccountId", id: string) => {
    set(field, id);
    if (field === "creditAccountId" && !needsCc(id)) set("ccId", "");
  };

  /* ID box in ID order, name box A-Z, as the customer lookup of the other screens */
  const account = (
    field: "debitAccountId" | "creditAccountId",
    prefix: string,
    label: string,
    list: Lookup[],
    idTitle: string,
    nameTitle: string,
  ) => (
    <>
      <label htmlFor={`lkp${prefix}ID`} className={`${labelCls} md:col-start-1`}>
        {label} :
      </label>
      <div className="flex min-w-0 gap-1">
        <div className="w-[142px] shrink-0">
          <Lookup_ inputId={`lkp${prefix}ID`} by="id" title={nameTitle} menuWidth="575px"
            columns={[
              { key: "value", label: idTitle, width: ID_LIST_ID_COL },
              { key: "name", label: nameTitle },
            ]}
            list={list} value={header[field]} onChange={(v) => setAccount(field, v)} />
        </div>
        <div ref={prefix === "Debit" ? nameBoxRef : undefined} className="w-[500px]">
          <Lookup_ inputId={`lkp${prefix}Name`} by="name" title={nameTitle}
            menuWidth={nameBoxW ? `${nameBoxW + NAME_LIST_ID_COL_W + 1}px` : "620px"}
            columns={[
              { key: "name", label: nameTitle, width: nameBoxW ? `${nameBoxW - 1}px` : "1fr" },
              { key: "value", label: idTitle, width: `${NAME_LIST_ID_COL_W}px` },
            ]}
            list={sortCustomersByName(list, (x) => x.name)}
            value={header[field]} onChange={(v) => setAccount(field, v)} />
        </div>
      </div>
    </>
  );

  return (
    <div className="h-full w-full">
      <div className="pt-5">
        <main
          onKeyDown={handleEnterAsTab}
          className="isolate mx-auto flex w-full max-w-[1136px] min-w-[1106px] flex-col border border-slate-400 bg-white text-[12px] text-slate-800 shadow-sm"
        >
          {messageDialog}
          <Header Name={TITLE} />

          {/* cols: label | field | label | field | label | field */}
          <section className="grid grid-cols-[120px_574px_60px_minmax(0,1fr)_120px_140px] items-center gap-x-2 gap-y-2 px-3 py-3">
            <label htmlFor="cmbBranch" className={labelCls}>Branch :</label>
            <div className="w-62.5">
              <Lookup_ inputId="cmbBranch" by="Bname" title="Branch" menuWidth="340px"
                list={branches} value={header.brId} onChange={changeBranch} />
            </div>
            <label htmlFor="txtDocNo" className={`${labelCls} col-start-5`}>Debit Note No. :</label>
            <input id="txtDocNo" className={inputCls} value={header.docNo}
              onChange={(e) => set("docNo", e.target.value)} onBlur={() => void handleDocNoBlur()} />

            {account("debitAccountId", "Debit", "Debit Account", customers, "Customer ID", "Customer Name")}
            <label htmlFor="dtpDate" className={`${labelCls} col-start-5`}>Date :</label>
            <DateField id="dtpDate" value={header.date} onChange={(v) => set("date", v)} />

            {account("creditAccountId", "Credit", "Credit Account", revenueAccounts, "Account ID", "Account Name")}
            <div></div><div></div>
            <label htmlFor="lkpCc" className={labelCls}>Cost Center :</label>
            <div className="w-[140px]">
              <CCLookup_ inputId="lkpCc" by="id" title="Cost Center" menuWidth="250px"
                list={costCenters} value={header.ccId}
                isDisabled={!needsCc(header.creditAccountId) || costCenters.length === 0}
                onChange={(v) => set("ccId", v)} />
            </div>

            {/* <label htmlFor="lkpInvType" className={`${labelCls} col-start-1`}>Invoice Type :</label> */}
            <label htmlFor="txtInvNo" className={`${labelCls} col-start-1`} >Invoice No. :</label>
            <div className="flex items-center justify-between">

              <div className="flex items-center gap-2">

                <input id="txtInvNo" maxLength={30} className="input-style w-40" value={header.invoiceNo}
                  onChange={(e) => set("invoiceNo", e.target.value)} />
              </div>
            </div>
            <label htmlFor="dtpInvDate" className={`${labelCls} col-start-5`}>Invoice Date :</label>
            <DateField id="dtpInvDate" value={header.invoiceDate} onChange={(v) => set("invoiceDate", v)} />
          </section>

          {/* line grid: scrolls inside, header stays */}
          <div className="mx-3 border border-[#B7ECD0]">
            <div className={`max-h-[345px] overflow-y-auto ${gutter} [scrollbar-width:thin]`}>
              <div className={`sticky top-0 z-10 grid ${COLS} border-b border-[#B7ECD0] bg-[#EEFBF4] font-semibold text-slate-700`}>
                {["Line", "Document No.", "Description", "VAT Slab", "Amt. Ex. VAT", "VAT Amt.", "Amt. In. VAT", ""].map(
                  (h, i) => (
                    <div key={i} className={`px-1 py-2 ${i < 7 ? "border-r border-[#B7ECD0]" : ""} ${i > 3 ? "text-right" : ""}`}>
                      {h}
                    </div>
                  ),
                )}
              </div>
              {rows.map((row, i) => (
                <div key={i} className={`group grid ${COLS} h-8 focus-within:bg-[#f1fbf6]`}
                  onFocus={() => setSelectedRow(i)} onClick={() => setSelectedRow(i)}>
                  <div className={`${cellCls} flex items-center justify-center text-slate-500`}>{i + 1}</div>
                  <div className={cellCls}>
                    <input id={`txtDocument-${i}`} className={cellInput} value={row.documentNo}
                      onChange={(e) => changeRow(i, "documentNo", e.target.value)} />
                  </div>
                  <div className={cellCls}>
                    <input className={cellInput} value={row.description}
                      onChange={(e) => changeRow(i, "description", e.target.value)} />
                  </div>
                  <div className={`${cellCls} flex items-center [&>div]:w-full`}>
                    <CommonTableSelect
                      inputId={`lkpVatSlab-${i}`}
                      options={vatSlabOptions}
                      value={slabOf(row)}
                      onChange={(o) => changeVatSlab(i, o?.value ?? "")}
                      columns={VAT_SLAB_COLUMNS}
                      placeholder=""
                      width="100%"
                      menuWidth={VAT_SLAB_MENU_W}
                      menuMarginLeft="-1px"
                      listLook="receipt"
                      borderColor="transparent"
                      hoverBorderColor="transparent"
                      controlHeight={30}
                      controlFontSize="14px"
                      headerFontSize="12px"
                      menuMaxHeight="323px"
                      arrowOnFocusOnly
                      filterOption={filterOption}
                      noOptionsMessage={() => "No VAT Slab Found"}
                      menuPortalTarget={document.body}
                    />
                  </div>
                  <div className={cellCls}>
                    <input id={`txtTaxable-${i}`} inputMode="decimal"
                      className={`${cellInput} text-right`} value={row.taxableAmt}
                      onChange={(e) => changeExcl(i, cleanNumber(e.target.value))} />
                  </div>
                  <div className={`${cellCls} flex items-center justify-end bg-slate-100 px-1 text-[14px]`}>
                    {num(row.taxableAmt) ? money(num(row.vatAmt)) : ""}
                  </div>
                  <div className={cellCls}>
                    <input id={`txtAmountInclVat-${i}`} inputMode="decimal"
                      className={`${cellInput} text-right`} value={row.amountInclVat}
                      onChange={(e) => changeIncl(i, cleanNumber(e.target.value))}
                      onBlur={() => formatIncl(i, row.amountInclVat)} />
                  </div>
                  <div className={`${cellCls} flex items-center justify-center border-r-0`}>
                    {selectedRow === i && isEntered(row) && !posted && (
                      <button type="button" tabIndex={-1} title="Delete line"
                        aria-label={`Delete debit note line ${i + 1}`}
                        onClick={(e) => { e.stopPropagation(); void deleteRow(i); }}
                        className="inline-flex h-[20px] w-[20px] cursor-pointer items-center justify-center rounded-sm text-slate-500 hover:bg-red-100 hover:text-red-600">
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* totals under their columns */}
            <div className={`grid ${COLS} overflow-hidden bg-[#EEFBF4] py-1 ${gutter} [scrollbar-width:thin]`}>
              <div className={`${totalCls} col-start-5 mx-0.5`}>{money(taxableTotal)}</div>
              <div className={`${totalCls} mx-0.5`}>{money(vatTotal)}</div>
              <div className={`${totalCls} mx-0.5`}>{money(inclTotal)}</div>
            </div>
          </div>

          {/* on the line grid's columns: the box ends where the VAT Slab column ends */}
          <section className="mx-3 border-x border-transparent py-3">
            <div className={`grid ${COLS} overflow-hidden ${gutter} [scrollbar-width:thin]`}>
              <div className="col-span-4 flex items-center gap-x-2 py-0.5">
                <label htmlFor="txtNote" className={`${labelCls} w-[119px] shrink-0 text-right`}>Note :</label>
                <input id="txtNote" className="input-style min-w-0 flex-1"
                  value={header.note} onChange={(e) => set("note", e.target.value)} />
              </div>
            </div>
          </section>

          <footer className="-mt-0.5 flex flex-wrap justify-center gap-2 px-4 pb-3">
            <ActionButton id={mode === "M" ? "btnModify" : "btnSave"} label={mode === "M" ? "Modify" : "Save"}
              underlineIndex={0} disabled={busy || posted} onClick={handleSave} />
            <ActionButton id="btnSearch" label="Search" underlineIndex={0}
              onClick={() => document.getElementById("txtDocNo")?.focus()} />
            <ActionButton id="btnDelete" label="Delete" underlineIndex={0} disabled={mode !== "M" || posted}
              onClick={() => void confirmAndRun("Do you want to delete ?", api.deleteDebitNote, "Deleted")} />
            <ActionButton id="btnPrint" label={printLoading ? "Loading..." : "Print"} underlineIndex={0}
              disabled={mode !== "M" || printLoading} onClick={() => void handlePrint()} />
            <ActionButton id="btnPost" label="Post" underlineIndex={1} disabled={mode !== "M" || posted}
              onClick={() => void confirmAndRun("Do you want to post ?", api.postDebitNote, "Document posted")} />
            <ActionButton id="btnClear" label="Clear" underlineIndex={0} onClick={handleClear} />
          </footer>
        </main>
        {dialog}
        {printData && (
          <DebitNotePrint
            data={printData}
            fileBase={`DebitNote-${header.brId}-${printData.invoiceNo}`.replace(/[^\w.-]+/g, "_")}
            buildPdf={buildCreditNotePdf}
            onClose={() => setPrintData(null)}
          />
        )}
      </div>
    </div>
  );
};

export default DebitNotePage;