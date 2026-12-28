import React, { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { X } from "lucide-react";
import { getLoginYearDateLimits } from "../../../../utils/loginYearDate";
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
} from "../../../../hooks/useDebitNote";

dayjs.extend(customParseFormat);

const DATE_FORMAT = "DD-MM-YYYY";
const ROW_COUNT = 12;
const TITLE = "Debit Note";

/* TODO: replace with your real Type / Invoice Type lists */
const TYPES: Lookup[] = [];
const INVOICE_TYPES: Lookup[] = [];

const getYear = () => localStorage.getItem("PstrYear") || String(new Date().getFullYear());
const getCoId = () => localStorage.getItem("PstrCoID") ?? "";

const emptyHeader = (): DebitNoteHeader => ({
  brId: "", docNo: "", date: dayjs().format(DATE_FORMAT),
  debitAccountId: "", creditAccountId: "", type: "", ccId: "",
  invoiceType: "", invoiceNo: "", invoiceDate: "", note: "",
});
const emptyRow = (): DebitNoteRow => ({ documentNo: "", description: "", taxableAmt: "", vatPercent: "" });
const createRows = (filled: DebitNoteRow[] = []) => [
  ...filled,
  ...Array.from({ length: Math.max(ROW_COUNT - filled.length, 1) }, emptyRow),
];

const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isEntered = (r: DebitNoteRow) => Object.values(r).some((v) => v.trim() !== "");
const vatOf = (r: DebitNoteRow) => Math.round(num(r.taxableAmt) * num(r.vatPercent)) / 100;
const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cleanNumber = (v: string) => {
  const [a, ...b] = v.replace(/[^\d.]/g, "").split(".");
  return b.length ? `${a}.${b.join("")}` : a;
};

/* ---------- styles (same theme as Supplier Credit Note) ---------- */

const inputCls = " w-full input-style ";
const labelCls = "text-black md:text-right text-[14px] whitespace-nowrap";
const COLS = "grid-cols-[44px_140px_minmax(300px,1fr)_115px_80px_110px_140px_28px]";
const cellCls = "border-r border-b border-[#B7ECD0]";
const cellInput = "h-full w-full bg-transparent px-1 text-[14px] outline-none focus:bg-[#d9f3e6]";
const totalCls =
  "flex h-7.5 items-center justify-end rounded border border-gray-300 bg-white px-1 text-[14px] text-[#344054]";

const BORDER = "#B7C7D7";
const dateSx = {
  width: "140px",
  "& .MuiPickersInputBase-root": {
    width: "140px", height: "30px", borderRadius: "4px",
    backgroundColor: "#fff", fontSize: "12px", paddingLeft: "4px", paddingRight: "8px",
  },
  "& .MuiPickersInputBase-sectionContent": { fontSize: "12px", color: "#344054" },
  "& .MuiIconButton-root": { width: "24px", height: "24px", padding: "2px" },
  "& .MuiSvgIcon-root": { fontSize: "16px" },
  "& .MuiPickersOutlinedInput-notchedOutline": { borderColor: `${BORDER} !important` },
};

/* shown as DD/MM/YYYY, kept as DD-MM-YYYY */
const DateField: React.FC<{ id: string; value: string; onChange: (v: string) => void }> = ({
  id, value, onChange,
}) => (
  <LocalizationProvider dateAdapter={AdapterDayjs}>
    <DatePicker
      value={value ? dayjs(value, DATE_FORMAT) : null}
      minDate={id === "dtpDate" ? dayjs(getLoginYearDateLimits().minDate) : undefined}
      maxDate={dayjs(getLoginYearDateLimits().maxDate)}
      onChange={(d) => onChange(d?.isValid() ? d.format(DATE_FORMAT) : "")}
      format="DD/MM/YYYY"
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
  by: "id" | "name";
  title: string;
  menuWidth: string;
  onChange: (v: string) => void;
}> = ({ inputId, value, list, by, title, menuWidth, onChange }) => {
  const options = list.map((x) => ({
    value: x.id,
    label: by === "id" ? x.id : x.name,
    name: x.name,
  }));
  const idCol = { key: "value", label: "ID", width: "110px" };
  const nameCol = { key: "name", label: title, width: by === "name" ? "320px" : undefined };
  return (
    <CommonTableSelect
      inputId={inputId}
      options={options}
      value={options.find((o) => o.value === value) ?? null}
      onChange={(o) => onChange(o?.value ?? "")}
      columns={by === "id" ? [idCol, nameCol] : [nameCol, idCol]}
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

/* ---------- page ---------- */

const DebitNotePage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const { confirm, dialog } = useConfirmModal();
  const api = useDebitNote();
  const handleEnterAsTab = useEnterAsTab();

  const [header, setHeader] = useState<DebitNoteHeader>(emptyHeader);
  const [rows, setRows] = useState<DebitNoteRow[]>(() => createRows());
  const [mode, setMode] = useState<"S" | "M">("S");
  const [branches, setBranches] = useState<Lookup[]>([]);
  const [accounts, setAccounts] = useState<Lookup[]>([]);
  const [costCenters, setCostCenters] = useState<Lookup[]>([]);
  const [ready, setReady] = useState(false);

  const set = (field: keyof DebitNoteHeader, value: string) =>
    setHeader((p) => ({ ...p, [field]: value }));

  const loadDefaults = useCallback(async () => {
    try {
      const brId = await api.fetchDefaultBranch();
      const docNo = brId ? await api.fetchNextDocNo(getYear(), brId) : "";
      setHeader((p) => ({ ...p, brId, docNo }));
    } catch {
      /* keep the blank form */
    }
  }, [api]);

  useEffect(() => {
    api.fetchBranches().then(setBranches).catch(() => setBranches([]));
    api.fetchAccounts(getCoId()).then(setAccounts).catch(() => setAccounts([]));
    api.fetchCostCenters(getCoId()).then(setCostCenters).catch(() => setCostCenters([]));
    void loadDefaults().finally(() => setReady(true));
  }, [api, loadDefaults]);

  useInitialFocus(ready, "lkpDebitID");

  const changeBranch = (brId: string) => {
    set("brId", brId);
    if (mode === "S" && brId)
      api.fetchNextDocNo(getYear(), brId).then((n) => set("docNo", n)).catch(() => undefined);
  };

  const changeRow = (i: number, field: keyof DebitNoteRow, value: string) =>
    setRows((prev) => {
      const next = prev.map((r, k) => (k === i ? { ...r, [field]: value } : r));
      /* always keep a blank row at the bottom */
      return isEntered(next[next.length - 1]) ? [...next, emptyRow()] : next;
    });

  const deleteRow = async (i: number) => {
    const ok = await confirm({ title: TITLE, message: `Do you want to delete Line ${i + 1}?` });
    if (ok) setRows((prev) => createRows(prev.filter((r, k) => k !== i && isEntered(r))));
  };

  const taxableTotal = rows.reduce((t, r) => t + num(r.taxableAmt), 0);
  const vatTotal = rows.reduce((t, r) => t + vatOf(r), 0);

  const handleClear = () => {
    setHeader(emptyHeader());
    setRows(createRows());
    setMode("S");
    void loadDefaults();
  };

  /* leaving Debit Note No. loads an existing entry */
  const handleDocNoBlur = async () => {
    if (!header.brId || !header.docNo) return;
    const found = await api
      .fetchDebitNote(getYear(), header.brId, header.docNo)
      .catch(() => null);
    if (found) {
      setHeader(found.header);
      setRows(createRows(found.rows));
      setMode("M");
    } else if (mode === "M") {
      setHeader({ ...emptyHeader(), brId: header.brId, docNo: header.docNo });
      setRows(createRows());
      setMode("S");
    }
  };

  const fail = (err: unknown) =>
    notify.error(err instanceof Error ? err.message : "Something went wrong, try again");

  const handleSave = async () => {
    const entered = rows.filter(isEntered);
    const checks: [boolean, string, string][] = [
      [!header.brId, "Please select 'Branch'", "cmbBranch"],
      [!header.docNo.trim(), "Please enter 'Debit Note No.'", "txtDocNo"],
      [!header.date, "Please enter 'Date'", "dtpDate"],
      [!!header.date && header.date.slice(-4) !== getYear(),
        "'Login Year' should be same as 'Transaction Year'", "dtpDate"],
      [!header.debitAccountId, "Please select 'Debit Account'", "lkpDebitID"],
      [!header.creditAccountId, "Please select 'Credit Account'", "lkpCreditID"],
      [entered.length === 0, "Please enter at least one line", "txtDocument-0"],
      [entered.some((r) => !num(r.taxableAmt)), "Please enter 'Taxable Amt.' on every line", "txtTaxable-0"],
    ];
    const bad = checks.find(([failed]) => failed);
    if (bad) {
      notify.warning(bad[1]);
      document.getElementById(bad[2])?.focus();
      return;
    }
    try {
      await api.saveDebitNote({ mode, year: getYear(), header, rows: entered });
      notify.success(mode === "S" ? "Saved" : "Modified", handleClear);
    } catch (err) {
      fail(err);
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

  const account = (field: "debitAccountId" | "creditAccountId", prefix: string, label: string) => (
    <>
      <label htmlFor={`lkp${prefix}ID`} className={`${labelCls} md:col-start-1`}>
        {label} :
      </label>
      <div className="flex gap-1">
        <div className="w-[120px] shrink-0">
          <Lookup_ inputId={`lkp${prefix}ID`} by="id" title="Account Name" menuWidth="540px"
            list={accounts} value={header[field]} onChange={(v) => set(field, v)} />
        </div>
        <div className="min-w-0 flex-1">
          <Lookup_ inputId={`lkp${prefix}Name`} by="name" title="Account Name" menuWidth="540px"
            list={accounts} value={header[field]} onChange={(v) => set(field, v)} />
        </div>
      </div>
    </>
  );

  return (
    <div className="h-full w-full bg-white">
      <div className="pt-5">
        <main
          onKeyDown={handleEnterAsTab}
          className="isolate mx-auto flex w-full max-w-[1238px] min-w-[1106px] flex-col border border-slate-400 bg-white text-[12px] text-slate-800 shadow-sm"
        >
          {messageDialog}
          <Header Name={TITLE} />

          {/* cols: label | field | label | field | label | field */}
          <section className="grid grid-cols-[120px_550px_60px_minmax(0,1fr)_120px_140px] items-center gap-x-2 gap-y-2 px-3 py-3">
            <label htmlFor="cmbBranch" className={labelCls}>Branch :</label>
            <div className="w-62.5">
              <Lookup_ inputId="cmbBranch" by="name" title="Branch" menuWidth="440px"
                list={branches} value={header.brId} onChange={changeBranch} />
            </div>
            <label htmlFor="txtDocNo" className={`${labelCls} col-start-5`}>Debit Note No. :</label>
            <input id="txtDocNo" className={inputCls} value={header.docNo}
              onChange={(e) => set("docNo", e.target.value)} onBlur={() => void handleDocNoBlur()} />

            {account("debitAccountId", "Debit", "Debit Account")}
            <label htmlFor="dtpDate" className={`${labelCls} col-start-5`}>Date :</label>
            <DateField id="dtpDate" value={header.date} onChange={(v) => set("date", v)} />

            {account("creditAccountId", "Credit", "Credit Account")}
            <label htmlFor="lkpType" className={labelCls}>Type :</label>
            <div className="w-[130px]">
              <Lookup_ inputId="lkpType" by="name" title="Type" menuWidth="440px"
                list={TYPES} value={header.type} onChange={(v) => set("type", v)} />
            </div>
            <label htmlFor="lkpCc" className={labelCls}>Cost Center :</label>
            <div className="w-[90px]">
              <Lookup_ inputId="lkpCc" by="id" title="Cost Center" menuWidth="320px"
                list={costCenters} value={header.ccId} onChange={(v) => set("ccId", v)} />
            </div>

            <label htmlFor="lkpInvType" className={`${labelCls} col-start-1`}>Invoice Type :</label>
            <div className="flex items-center justify-between">
              <div className="w-40">
                <Lookup_ inputId="lkpInvType" by="name" title="Invoice Type" menuWidth="440px"
                  list={INVOICE_TYPES} value={header.invoiceType} onChange={(v) => set("invoiceType", v)} />
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="txtInvNo" className={labelCls}>Invoice No. :</label>
                <input id="txtInvNo" maxLength={30} className="input-style w-40" value={header.invoiceNo}
                  onChange={(e) => set("invoiceNo", e.target.value)} />
              </div>
            </div>
            <label htmlFor="dtpInvDate" className={`${labelCls} col-start-5`}>Invoice Date :</label>
            <DateField id="dtpInvDate" value={header.invoiceDate} onChange={(v) => set("invoiceDate", v)} />
          </section>

          {/* line grid: scrolls inside, header stays */}
          <div className="mx-3 border border-[#B7ECD0]">
            <div className="max-h-[345px] overflow-y-auto [scrollbar-gutter:stable] [scrollbar-width:thin]">
              <div className={`sticky top-0 z-10 grid ${COLS} border-b border-[#B7ECD0] bg-[#EEFBF4] font-semibold text-slate-700`}>
                {["Sl.#", "Document No.", "Description", "Taxable Amt.", "VAT %", "VAT Amt.", "Amount Incl. VAT", ""].map(
                  (h, i) => (
                    <div key={i} className={`px-1 py-2 ${i < 7 ? "border-r border-[#B7ECD0]" : ""} ${i > 2 ? "text-right" : ""}`}>
                      {h}
                    </div>
                  ),
                )}
              </div>
              {rows.map((row, i) => (
                <div key={i} className={`group grid ${COLS} h-8 focus-within:bg-[#f1fbf6]`}>
                  <div className={`${cellCls} flex items-center justify-center text-slate-500`}>{i + 1}</div>
                  <div className={cellCls}>
                    <input id={`txtDocument-${i}`} className={cellInput} value={row.documentNo}
                      onChange={(e) => changeRow(i, "documentNo", e.target.value)} />
                  </div>
                  <div className={cellCls}>
                    <input className={cellInput} value={row.description}
                      onChange={(e) => changeRow(i, "description", e.target.value)} />
                  </div>
                  {(["taxableAmt", "vatPercent"] as const).map((f) => (
                    <div key={f} className={cellCls}>
                      <input id={f === "taxableAmt" ? `txtTaxable-${i}` : undefined} inputMode="decimal"
                        className={`${cellInput} text-right`} value={row[f]}
                        onChange={(e) => changeRow(i, f, cleanNumber(e.target.value))} />
                    </div>
                  ))}
                  {[vatOf(row), num(row.taxableAmt) + vatOf(row)].map((v, k) => (
                    <div key={k} className={`${cellCls} flex items-center justify-end bg-slate-100 px-1 text-[14px]`}>
                      {num(row.taxableAmt) ? money(v) : ""}
                    </div>
                  ))}
                  <div className="flex items-center justify-center border-b border-[#B7ECD0]">
                    {isEntered(row) && (
                      <button type="button" tabIndex={-1} aria-label={`Delete line ${i + 1}`}
                        onClick={() => void deleteRow(i)}
                        className="invisible cursor-pointer rounded-sm text-slate-500 hover:bg-red-100 hover:text-red-600 group-focus-within:visible group-hover:visible">
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* totals under their columns */}
            <div className={`grid ${COLS} overflow-hidden bg-[#EEFBF4] py-1 [scrollbar-gutter:stable] [scrollbar-width:thin]`}>
              <div className={`${totalCls} col-start-4 mx-0.5`}>{money(taxableTotal)}</div>
              <div className={`${totalCls} col-start-6 mx-0.5`}>{money(vatTotal)}</div>
              <div className={`${totalCls} mx-0.5`}>{money(taxableTotal + vatTotal)}</div>
            </div>
          </div>

          <section className="grid grid-cols-[120px_650px] items-start gap-x-2 px-3 py-3">
            <label htmlFor="txtNote" className={labelCls}>Note :</label>
            <textarea id="txtNote" rows={3} className="input-style w-full resize-none !h-[52px]"
              value={header.note} onChange={(e) => set("note", e.target.value)} />
          </section>

          <footer className="flex flex-wrap justify-center gap-2 px-4 pb-3">
            <ActionButton id={mode === "M" ? "btnModify" : "btnSave"} label={mode === "M" ? "Modify" : "Save"}
              underlineIndex={0} disabled={api.loading} onClick={handleSave} />
            <ActionButton id="btnFind" label="Find" underlineIndex={0}
              onClick={() => document.getElementById("txtDocNo")?.focus()} />
            <ActionButton id="btnDelete" label="Delete" underlineIndex={0} disabled={mode !== "M"}
              onClick={() => void confirmAndRun("Do you want to delete ?", api.deleteDebitNote, "Deleted")} />
            <ActionButton id="btnPrint" label="Print" underlineIndex={0} disabled={mode !== "M"}
              onClick={() => window.print()} />
            <ActionButton id="btnPost" label="Post" underlineIndex={1} disabled={mode !== "M"}
              onClick={() => void confirmAndRun("Do you want to post ?", api.postDebitNote, "Document posted")} />
            <ActionButton id="btnCancel" label="Cancel" underlineIndex={0} onClick={handleClear} />
            <ActionButton id="btnClose" label="Close" underlineIndex={1} onClick={() => window.history.back()} />
          </footer>
        </main>
        {dialog}
      </div>
    </div>
  );
};

export default DebitNotePage;