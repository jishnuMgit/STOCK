import { useInitialFocus } from "../../../hooks/useInitialFocus";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { SquarePen, X } from "lucide-react";
import Header from "../../../components/common/Header";
import SalesInvoiceMiscCust, {
  type MiscCustomerData,
} from "../../../components/Transaction/SalesInvoice/SalesInvoiceMiscCust";
import PurchaseInoviceMiscsup, {
  type MiscSupplierData,
} from "../../../components/Transaction/PurchaseInvoice/PurchaseInoviceMiscsup";
import type {
  CashCustomer,
  SaveCashCustomerPayload,
} from "../../../hooks/useSalesInvoice";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../hooks/useMessageModal";
import { useWindowActiveRef } from "../../../components/Mdi/WindowContext";

// ============================================================
// Misc. Customer/Supplier list (Finance > Setup).
// The source is tblaccountmisccs (customers and suppliers together). Add and
// Modify reuse the popups of the Sales Invoice (Misc. Customer) and the
// Purchase Invoice (Misc. Supplier); Delete asks for a confirmation first.
// Laid out like the Customer List / Supplier List pages.
// ============================================================

const API_URL = import.meta.env.VITE_API_URL;

type MiscType = "C" | "S"; // customer / supplier

interface MiscRow {
  id: string;
  name: string;
  vatNo: string;
  type: MiscType;
}

const TYPE_LABEL: Record<MiscType, string> = {
  C: "Misc. Customer",
  S: "Misc. Supplier",
};

const request = async <T,>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> => {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(result.message || "Request failed");
  }
  return result as T;
};

// the Sales Invoice popup works through these three calls (same endpoints as useSalesInvoice)
const fetchCashCustomers = async (): Promise<CashCustomer[]> => {
  const result = await request<{
    data: { fcashcustomerid: string; fcashcustomername: string | null; fvatno: string | null }[];
  }>("GET", "/sales-invoice/cash-customer");
  return result.data.map((r) => ({
    id: r.fcashcustomerid,
    name: r.fcashcustomername ?? "",
    vatNo: r.fvatno ?? "",
  }));
};
const fetchNextCashCustomerId = async (): Promise<string> => {
  const result = await request<{ data: { id: string } }>(
    "GET",
    "/sales-invoice/cash-customer/next-id",
  );
  return result.data.id ?? "";
};
const saveCashCustomer = async (payload: SaveCashCustomerPayload): Promise<void> => {
  await request("POST", "/sales-invoice/cash-customer", payload);
};

const TH =
  "border-b border-slate-400 bg-[#f4f8fb] px-2 text-[11px] font-semibold text-slate-800 whitespace-nowrap";
const TD =
  "overflow-hidden whitespace-nowrap border-b border-slate-400 px-2 text-[11px] text-slate-700";

// widths are in px; the table and the container size themselves from the sum
const COLUMNS = [
  { label: "Customer/Supplier ID", width: 160, align: "text-left" },
  { label: "Customer/Supplier Name", width: 550, align: "text-left" },
  { label: "Modify", width: 70, align: "text-center" },
  { label: "Delete", width: 70, align: "text-center" },
];
const TABLE_WIDTH = COLUMNS.reduce((sum, c) => sum + c.width, 0);
const SEARCH_WIDTH = COLUMNS[0].width + COLUMNS[1].width;
const MESSAGE_ROW = "h-17.5 text-center text-[12px]";

const MiscCustomerSupplierList: React.FC = () => {
  // the cursor starts here when the page opens
  useInitialFocus(true, "txtSearch");

  const { notify, dialog: messageDialog } = useMessageModal("Misc. Customer/Supplier");
  const { confirm, dialog: confirmDialog } = useConfirmModal();

  const [rows, setRows] = useState<MiscRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  // the Add chooser (customer or supplier?), and the popup that is open
  const [chooseOpen, setChooseOpen] = useState(false);
  const [popup, setPopup] = useState<{
    type: MiscType;
    record: MiscRow | null; // null = Add
  } | null>(null);

  // stable objects for the popups (they reset their fields when this changes)
  const customerEdit = useMemo<MiscCustomerData | null>(
    () =>
      popup?.type === "C" && popup.record
        ? {
            miscCustId: popup.record.id,
            miscCustName: popup.record.name,
            vatNo: popup.record.vatNo,
          }
        : null,
    [popup],
  );
  const supplierEdit = useMemo<MiscSupplierData | null>(
    () =>
      popup?.type === "S" && popup.record
        ? {
            miscSupId: popup.record.id,
            miscSupName: popup.record.name,
            vatNo: popup.record.vatNo,
          }
        : null,
    [popup],
  );

  const fetchRows = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const result = await request<{ data: MiscRow[] }>("GET", "/misc-account");
      setRows(result.data ?? []);
    } catch (err: unknown) {
      setRows([]);
      setError(err instanceof Error ? err.message : "Failed to fetch misc list");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRows();
  }, [fetchRows]);

  const windowActive = useWindowActiveRef();
  useEffect(() => {
    if (!chooseOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (e.key === "Escape") setChooseOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chooseOpen]);

  // ---------------- SEARCH ----------------

  const filtered = useMemo(() => {
    const value = search.trim().toLowerCase();
    if (!value) return rows;
    return rows.filter((r) =>
      [r.id, r.name, r.vatNo].some((f) => f.toLowerCase().includes(value)),
    );
  }, [search, rows]);

  // ---------------- DELETE ----------------

  const handleDelete = async (row: MiscRow) => {
    const ok = await confirm({
      message: `Do you want to delete ${TYPE_LABEL[row.type]} "${row.name}" ?`,
    });
    if (!ok) return;
    try {
      await request("DELETE", `/misc-account/${row.type}/${encodeURIComponent(row.id)}`);
      notify.success("Deleted");
      await fetchRows();
    } catch (err: unknown) {
      notify.error(err instanceof Error ? err.message : "Not deleted, try again");
    }
  };

  // ---------------- RENDER ----------------

  return (
    <div className="pt-6 mx-auto flex min-h-screen items-start justify-center bg-white px-4">
      {messageDialog}
      {confirmDialog}

      <div className="w-fit border border-slate-300 bg-white shadow-sm">
        <Header Name="Misc. Customer/Supplier" />

        {/* SEARCH + ADD */}
        <div className="flex items-center gap-3 px-2.5 py-3">
          <div className="relative" style={{ width: SEARCH_WIDTH }}>
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[21px] text-slate-600">
              ⌕
            </span>
            <input
              id="txtSearch"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by ID or Name"
              className="h-8.5 w-full rounded-[5px] border border-slate-400 bg-white pl-10 pr-4 text-[12px] text-slate-700 outline-none placeholder:text-slate-400 focus:border-[#8daac5] focus:ring-0"
            />
          </div>

          <button
            id="btnAdd"
            type="button"
            onClick={() => setChooseOpen(true)}
            className="flex h-8.5 w-25 cursor-pointer shrink-0 items-center justify-center gap-1 rounded-sm border border-[#b7c8db] bg-[#e6f0fa] text-[12px] text-green-600 shadow-sm hover:bg-[#dceafa] focus:outline-none"
          >
            <span className="flex h-3.75 w-3.75 items-center justify-center rounded-full bg-green-600 text-[13px] font-bold leading-none text-white">
              +
            </span>
            <span>Add</span>
          </button>
        </div>

        {/* TABLE */}
        <div className="mx-2.5 w-fit overflow-hidden border border-slate-400">
          <div className="customer-table-scroll max-h-[calc(100vh-180px)] overflow-x-hidden overflow-y-auto">
            <table className="table-fixed border-collapse" style={{ width: TABLE_WIDTH }}>
              <thead className="sticky top-0 z-10">
                <tr className="h-8 bg-[#f4f8fb]">
                  {COLUMNS.map((col, i) => (
                    <th
                      key={col.label}
                      style={{ width: col.width }}
                      className={`${TH} ${col.align} ${i < COLUMNS.length - 1 ? "border-r" : ""}`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={COLUMNS.length} className={`${MESSAGE_ROW} text-slate-500`}>
                      Loading...
                    </td>
                  </tr>
                )}

                {!loading && error && (
                  <tr>
                    <td colSpan={COLUMNS.length} className={`${MESSAGE_ROW} text-red-600`}>
                      {error}{" "}
                      <button
                        type="button"
                        onClick={() => void fetchRows()}
                        className="ml-2 text-blue-600 underline"
                      >
                        Retry
                      </button>
                    </td>
                  </tr>
                )}

                {!loading && !error && filtered.length === 0 && (
                  <tr>
                    <td colSpan={COLUMNS.length} className={`${MESSAGE_ROW} text-slate-500`}>
                      No records found
                    </td>
                  </tr>
                )}

                {!loading &&
                  !error &&
                  filtered.map((r, i) => (
                    <tr key={r.id} className="h-8 hover:bg-[#f8fafc]">
                      <td className={`${TD} border-r`}>{r.id}</td>
                      <td title={r.name} className={`${TD} border-r`}>
                        {r.name}
                      </td>

                      {/* MODIFY */}
                      <td className={`${TD} border-r p-0 text-center`}>
                        <button
                          id={`btnModify-${i}`}
                          type="button"
                          title="Modify"
                          onClick={() => setPopup({ type: r.type, record: r })}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-500 text-white hover:bg-blue-600 focus:outline-none"
                        >
                          <SquarePen width={15} height={15} />
                        </button>
                      </td>

                      {/* DELETE */}
                      <td className={`${TD} p-0 text-center`}>
                        <button
                          id={`btnDelete-${i}`}
                          type="button"
                          title="Delete"
                          onClick={() => void handleDelete(r)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-500 hover:bg-red-100 hover:text-red-600"
                        >
                          <X width={16} height={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="h-2.5" />
      </div>

      {/* ADD: customer or supplier? (the popups themselves are the invoices' ones) */}
      {chooseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setChooseOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-85 border border-slate-400 bg-white text-[12px] shadow-2xl"
          >
            <div className="flex h-7.5 items-center border-b border-slate-300 bg-[#78d4a4] px-2.5 text-[15px] font-semibold text-slate-700">
              Add
            </div>
            <div className="flex justify-center gap-3 px-4 py-5">
              {(["C", "S"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setChooseOpen(false);
                    setPopup({ type: t, record: null });
                  }}
                  className="btn-style"
                >
                  {TYPE_LABEL[t]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <SalesInvoiceMiscCust
        open={popup?.type === "C"}
        editRecord={customerEdit}
        onClose={() => setPopup(null)}
        onSaved={() => void fetchRows()}
        fetchNextCashCustomerId={fetchNextCashCustomerId}
        fetchCashCustomers={fetchCashCustomers}
        saveCashCustomer={saveCashCustomer}
      />

      <PurchaseInoviceMiscsup
        open={popup?.type === "S"}
        editRecord={supplierEdit}
        onClose={() => setPopup(null)}
        onSaved={() => void fetchRows()}
      />
    </div>
  );
};

export default MiscCustomerSupplierList;
