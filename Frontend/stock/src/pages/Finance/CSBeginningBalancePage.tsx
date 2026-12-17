import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import {
  useCSBeginningBalance,
  emptyRow,
  type BalanceRow,
  type Lookup,
} from "../../hooks/useCSBeginningBalance";
import { useConfirmModal } from "../../hooks/useConfirmModal";
import { useMessageModal } from "../../hooks/useMessageModal";
import { useEnterAsTab } from "../../hooks/useEnterAsTab";
import { sortCustomersByName } from "../../utils/customerSort";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../components/common/CommonTableSelect";
import ActionButton from "../../components/common/ActionButton";
import Header from "../../components/common/Header";

dayjs.extend(customParseFormat);

const PAGE_TITLE = "Customer/Supplier Beginning Balance";
const DATE_FORMAT = "DD-MM-YYYY";
const ROW_COUNT = 16;

const createRows = () => Array.from({ length: ROW_COUNT }, emptyRow);
const getCoId = () => localStorage.getItem("PstrCoID") ?? "";
const num = (v: string) => Number(v) || 0;
const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* digits and one dot only */
const cleanNumber = (v: string) => {
  const [whole, ...rest] = v.replace(/[^\d.]/g, "").split(".");
  return rest.length ? `${whole}.${rest.join("")}` : whole;
};

/* typing 16122026 gives 16-12-2026 */
const maskDate = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("-");
};

const isEntered = (r: BalanceRow) =>
  [r.brId, r.docNo, r.date, r.debit, r.credit, r.description].some(
    (v) => v.trim() !== "",
  );

const padRows = (list: BalanceRow[]) => [
  ...list,
  ...Array.from({ length: Math.max(ROW_COUNT - list.length, 1) }, emptyRow),
];

/* # | Branch | Document No. | Date | Debit Amt. | Credit Amt. | Description */
const COLS = "grid-cols-[40px_200px_130px_120px_130px_130px_minmax(300px,1fr)]";
const cellCls = "flex min-w-0 items-center border-r border-b border-[#B7ECD0]";
const headCls = "border-r border-[#B7ECD0] px-1 py-2";
const gridInputCls =
  "h-full w-full bg-transparent px-1 text-[14px] outline-none focus:bg-[#d9f3e6]";
const totalCls =
  "flex h-7.5 items-center justify-end rounded border border-gray-300 bg-white px-1 text-[14px]";

type Option = { value: string; label: string; name: string };
type Column = { key: string; label: string; width?: string };

const BRANCH_COLUMNS: Column[] = [
  { key: "label", label: "Branch", width: "250px" },
  { key: "value", label: "ID", width: "50px" },
];
const ID_COLUMNS: Column[] = [
  { key: "value", label: "ID", width: "120px" },
  { key: "name", label: "Name" },
];
const NAME_COLUMNS: Column[] = [
  { key: "name", label: "Name" },
  { key: "value", label: "ID", width: "120px" },
];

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
    fetchBalances,
    saveBalances,
    deleteBalances,
    postBalances,
    loading,
  } = useCSBeginningBalance();
  const handleEnterAsTab = useEnterAsTab();

  const [partyId, setPartyId] = useState("");
  const [rows, setRows] = useState<BalanceRow[]>(createRows);
  const [mode, setMode] = useState<"S" | "M">("S");
  const [ready, setReady] = useState(false); // balances loaded for this party
  const [branches, setBranches] = useState<Lookup[]>([]);
  const [parties, setParties] = useState<Lookup[]>([]);
  const latestParty = useRef("");

  useEffect(() => {
    fetchBranches().then(setBranches).catch(() => setBranches([]));
    fetchParties(getCoId()).then(setParties).catch(() => setParties([]));
  }, [fetchBranches, fetchParties]);

  const branchOptions = useMemo(
    () => branches.map((b) => ({ value: b.id, label: b.name, name: b.name })),
    [branches],
  );
  const idOptions = useMemo(
    () => parties.map((p) => ({ value: p.id, label: p.id, name: p.name })),
    [parties],
  );
  const nameOptions = useMemo(
    () =>
      sortCustomersByName(parties, (p) => p.name).map((p) => ({
        value: p.id,
        label: p.name,
        name: p.name,
      })),
    [parties],
  );

  const totals = useMemo(
    () => ({
      debit: rows.reduce((t, r) => t + num(r.debit), 0),
      credit: rows.reduce((t, r) => t + num(r.credit), 0),
    }),
    [rows],
  );

  const handlePartyChange = useCallback(
    async (id: string) => {
      latestParty.current = id;
      setPartyId(id);
      setRows(createRows());
      setMode("S");
      setReady(false);
      if (!id) return;
      try {
        const list = await fetchBalances(getCoId(), id);
        if (latestParty.current !== id) return;
        setRows(padRows(list));
        setMode(list.length ? "M" : "S");
        setReady(true);
      } catch {
        if (latestParty.current === id) notify.error("Balances not loaded, select again");
      }
    },
    [fetchBalances, notify],
  );

  /* a line holds either a debit or a credit; a blank row stays at the bottom */
  const handleRowChange = useCallback((index: number, patch: Partial<BalanceRow>) => {
    setRows((prev) => {
      const next = prev.map((r, i) => (i === index ? { ...r, ...patch } : r));
      if (patch.debit) next[index].credit = "";
      if (patch.credit) next[index].debit = "";
      if (index === next.length - 1 && isEntered(next[index])) next.push(emptyRow());
      return next;
    });
  }, []);

  const handleSave = useCallback(async () => {
    if (!partyId) {
      notify.warning("Please select 'Customer/Supplier'");
      document.getElementById("lkpPartyID")?.focus();
      return;
    }
    if (!ready) {
      notify.warning("Balances are not loaded yet");
      return;
    }
    if (!rows.some(isEntered)) {
      notify.warning("Please enter at least one line");
      return;
    }
    for (const [i, r] of rows.entries()) {
      if (!isEntered(r)) continue;
      const fail = (message: string, id: string) => {
        notify.warning(`Line : ${i + 1} - ${message}`);
        document.getElementById(`${id}-${i}`)?.focus();
      };
      if (!r.brId) return fail("Please select 'Branch'", "lkpBranch");
      if (!r.docNo.trim()) return fail("Please enter 'Document No.'", "txtDocNo");
      if (!dayjs(r.date, DATE_FORMAT, true).isValid())
        return fail("Please enter a valid 'Date'", "txtDate");
      if (!num(r.debit) && !num(r.credit))
        return fail("Please enter 'Debit Amt.' or 'Credit Amt.'", "txtDebit");
    }
    try {
      await saveBalances(getCoId(), partyId, rows.filter(isEntered));
      notify.success(mode === "S" ? "Saved" : "Modified");
      handlePartyChange("");
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Not saved, try again");
    }
  }, [partyId, ready, rows, mode, saveBalances, handlePartyChange, notify]);

  const handleDelete = async () => {
    if (!(await confirm({ title: PAGE_TITLE, message: "Do you want to delete ?" })))
      return;
    try {
      await deleteBalances(getCoId(), partyId);
      notify.success("Deleted");
      handlePartyChange("");
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Not deleted, try again");
    }
  };

  const handlePost = async () => {
    try {
      await postBalances(getCoId(), partyId);
      notify.success("Posted");
    } catch (err) {
      notify.error(err instanceof Error ? err.message : "Not posted, try again");
    }
  };

  /* Ctrl+S saves */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      if (!e.repeat && !loading) handleSave();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, loading]);

  const textCell = (
    i: number,
    id: string,
    field: keyof BalanceRow,
    format: (v: string) => string = (v) => v,
    extraCls = "",
  ) => (
    <div className={cellCls}>
      <input
        id={`${id}-${i}`}
        aria-label={`${field}, line ${i + 1}`}
        className={`${gridInputCls} ${extraCls}`}
        value={rows[i][field]}
        onChange={(e) => handleRowChange(i, { [field]: format(e.target.value) })}
      />
    </div>
  );

  return (
    <div className="h-full w-full bg-white pt-5">
      <main
        onKeyDown={handleEnterAsTab}
        className="mx-auto w-full max-w-322 min-w-289 border border-slate-400 bg-white text-[12px] text-slate-800 shadow-sm"
      >
        {messageDialog}
        <Header Name={PAGE_TITLE} />

        <section className="flex items-center gap-1 px-3 py-3">
          <label htmlFor="lkpPartyID" className="pr-1 text-[14px] text-black">
            Customer/Supplier :
          </label>
          <div className="w-32">
            <Dropdown
              inputId="lkpPartyID"
              value={partyId}
              options={idOptions}
              columns={ID_COLUMNS}
              onChange={handlePartyChange}
              menuWidth="715px"
            />
          </div>
          <div className="w-145">
            <Dropdown
              inputId="lkpPartyName"
              value={partyId}
              options={nameOptions}
              columns={NAME_COLUMNS}
              onChange={handlePartyChange}
              menuWidth="700px"
            />
          </div>
        </section>

        <div className="mx-3 border border-[#B7ECD0]">
          <div className="max-h-105 overflow-auto">
            <div className="min-w-270">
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

              {rows.map((row, i) => (
                <div key={i} className={`grid ${COLS} h-8 focus-within:bg-[#f1fbf6]`}>
                  <div className={`${cellCls} justify-center text-slate-500`}>{i + 1}</div>
                  <div className={`${cellCls} [&>div]:w-full`}>
                    <Dropdown
                      inputId={`lkpBranch-${i}`}
                      value={row.brId}
                      options={branchOptions}
                      columns={BRANCH_COLUMNS}
                      onChange={(v) => handleRowChange(i, { brId: v })}
                      menuWidth="310px"
                      cellLook
                    />
                  </div>
                  {textCell(i, "txtDocNo", "docNo")}
                  {textCell(i, "txtDate", "date", maskDate)}
                  {textCell(i, "txtDebit", "debit", cleanNumber, "text-right")}
                  {textCell(i, "txtCredit", "credit", cleanNumber, "text-right")}
                  {textCell(i, "txtDescription", "description")}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* totals sit under Debit Amt. and Credit Amt. */}
        <div className={`mx-3 grid ${COLS} items-center py-2`}>
          <div className="col-span-4 pr-2 text-right text-[14px]">Total :</div>
          <div className={`${totalCls} w-[95%] ml-1.5`}>{money(totals.debit)}</div>
          <div className={`${totalCls} w-[95%] ml-1.5`}>{money(totals.credit)}</div>
        </div>

        <footer className="flex flex-wrap justify-center gap-2 pb-3">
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
            label="Print"
            underlineIndex={0}
            disabled={mode !== "M"}
            onClick={() => window.print()}
          />
          <ActionButton
            id="btnPost"
            label="Post"
            underlineIndex={1}
            disabled={loading || mode !== "M"}
            onClick={handlePost}
          />
          <ActionButton
            id="btnCancel"
            label="Cancel"
            underlineIndex={0}
            onClick={() => handlePartyChange("")}
          />
          <ActionButton
            id="btnClose"
            label="Close"
            underlineIndex={1}
            onClick={() => window.history.back()}
          />
        </footer>

        {dialog}
      </main>
    </div>
  );
};

export default CSBeginningBalancePage;