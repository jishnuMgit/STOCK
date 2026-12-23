import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Header from "./Header";

// ============================================================
// Popup that lists the existing Misc. Customers / Misc. Suppliers
// (same look as the Misc. Customer/Supplier List page: green title bar, Search + Add, ID / Name / VAT Number list).
// Picking a row returns it to the invoice; "Add" opens the add form.
// ============================================================

export interface MiscListItem {
  id: string;
  name: string;
  vatNo: string;
}

interface Props {
  open: boolean;
  title: string; // e.g. "Misc. Customer List"
  idLabel?: string; // not shown any more (the columns are the same as the Misc. Customer/Supplier List page)
  nameLabel?: string;
  fetchList: () => Promise<MiscListItem[]>;
  /* change this value (e.g. after saving a new record) to reload the list */
  refreshKey?: number;
  onSelect: (item: MiscListItem) => void;
  onAdd: () => void;
  onClose: () => void;
}

const TH =
  "border-b border-slate-400 bg-[#f4f8fb] px-2 text-[11px] font-semibold text-slate-800 whitespace-nowrap";
const TD =
  "overflow-hidden whitespace-nowrap border-b border-slate-400 px-2 text-[11px] text-slate-700";

const MiscListModal: React.FC<Props> = ({
  open,
  title,
  fetchList,
  refreshKey = 0,
  onSelect,
  onAdd,
  onClose,
}) => {
  const [items, setItems] = useState<MiscListItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    return fetchList()
      .then(setItems)
      .catch((err: unknown) => {
        setItems([]);
        setError(err instanceof Error ? err.message : "Failed to load list");
      })
      .finally(() => setLoading(false));
  }, [fetchList]);

  // load every time the popup opens, and again after a new record is saved
  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, refreshKey, load]);

  useEffect(() => {
    if (open) setSearch("");
  }, [open]);

  // Esc closes the list (the add form handles its own Esc on top)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((x) =>
      [x.id, x.name, x.vatNo].some((f) => f.toLowerCase().includes(q)),
    );
  }, [items, search]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-9500 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-[697px] max-w-full border border-slate-300 bg-white text-[12px] text-slate-800 shadow-xl"
      >
        {/* TITLE: the same green title bar as the list page; its X closes the popup */}
        <Header Name={title} onClose={onClose} />

        {/* SEARCH + ADD */}
        <div className="flex items-center gap-3 px-2.5 py-3">
          <div className="relative min-w-0 flex-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[21px] text-slate-600">
              ⌕
            </span>
            <input
              id="txtMiscListSearch"
              type="text"
              autoFocus
              autoComplete="off"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by ID, Name, or VAT Number"
              className="h-8.5 w-full rounded-[5px] border border-slate-400 bg-white pl-10 pr-4 text-[12px] text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#8daac5] focus:ring-0"
            />
          </div>

          <button
            id="btnMiscListAdd"
            type="button"
            onClick={onAdd}
            className="flex h-8.5 w-25 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-sm border border-[#b7c8db] bg-[#e6f0fa] text-[12px] text-green-600 shadow-sm hover:bg-[#dceafa] focus:outline-none"
          >
            <span className="flex h-3.75 w-3.75 items-center justify-center rounded-full bg-green-600 text-[13px] font-bold leading-none text-white">
              +
            </span>
            <span>Add</span>
          </button>
        </div>

        {/* TABLE */}
        <div className="mx-2.5 mb-2.5 overflow-hidden border border-slate-400">
          <div className="customer-table-scroll max-h-72 overflow-x-hidden overflow-y-auto">
            <table className="w-full table-fixed border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="h-8 bg-[#f4f8fb]">
                  <th className={`${TH} w-[95px] border-r text-left`}>Cust./Sup. ID</th>
                  <th className={`${TH} w-[450px] border-r text-left`}>Cust./Sup. Name</th>
                  <th className={`${TH} text-left`}>VAT Number</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={3} className="h-17.5 text-center text-slate-500">
                      Loading...
                    </td>
                  </tr>
                )}

                {!loading && error && (
                  <tr>
                    <td colSpan={3} className="h-17.5 text-center text-red-600">
                      {error}{" "}
                      <button
                        type="button"
                        onClick={() => void load()}
                        className="ml-2 text-blue-600 underline"
                      >
                        Retry
                      </button>
                    </td>
                  </tr>
                )}

                {!loading && !error && filtered.length === 0 && (
                  <tr>
                    <td colSpan={3} className="h-17.5 text-center text-slate-500">
                      No records found
                    </td>
                  </tr>
                )}

                {!loading &&
                  !error &&
                  filtered.map((x) => (
                    <tr
                      key={x.id}
                      tabIndex={0}
                      title="Click to select"
                      onClick={() => onSelect(x)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") onSelect(x);
                      }}
                      className="h-8 cursor-pointer hover:bg-[#eef6ff] focus:bg-[#eef6ff] focus:outline-none"
                    >
                      <td className={`${TD} border-r`}>{x.id}</td>
                      <td title={x.name} className={`${TD} border-r`}>
                        {x.name}
                      </td>
                      <td title={x.vatNo} className={TD}>
                        {x.vatNo}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default MiscListModal;
