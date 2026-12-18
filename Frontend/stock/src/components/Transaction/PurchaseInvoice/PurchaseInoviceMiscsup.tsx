import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  usePurchaseInvoice,
  type CashSupplier,
} from "../../../hooks/Purchase/Transaction/usePurchaseInvoice";
import { useWindowActiveRef } from "../../Mdi/WindowContext";

export interface MiscSupplierData {
  miscSupId: string;
  miscSupName: string;
  vatNo: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved?: (data: MiscSupplierData) => void;
  /* Misc. Customer/Supplier list: open the popup for this existing record (Modify) */
  editRecord?: MiscSupplierData | null;
}

const inputClassmiscName = "w-[456px] input-style";
const inputClassvat = "w-[260px] input-style";
const buttonClass = "btn-style";

const PurchaseInoviceMiscsup: React.FC<Props> = ({
  open,
  onClose,
  onSaved,
  editRecord = null,
}) => {
  const { fetchNextCashSupplierId, saveCashSupplier, fetchCashSuppliers } =
    usePurchaseInvoice();

  const [miscSupId, setMiscSupId] = useState("");
  const [miscSupName, setMiscSupName] = useState("");
  const [vatNo, setVatNo] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [suppliers, setSuppliers] = useState<CashSupplier[]>([]);
  // const [searchText, setSearchText] = useState("");

  const nameInputRef = useRef<HTMLInputElement>(null);
  const vatInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  /* Each time the popup opens: reset, load the next ID + existing list, focus the name */
  useEffect(() => {
    if (!open) return;
    setMiscSupId(editRecord?.miscSupId ?? "");
    setMiscSupName(editRecord?.miscSupName ?? "");
    setVatNo(editRecord?.vatNo ?? "");
    setError("");
    // setSearchText("");
    nameInputRef.current?.focus();

    let cancelled = false;

    // Modify keeps the record's own ID; Add gets the next one
    if (!editRecord) {
      fetchNextCashSupplierId()
        .then((id) => {
          if (!cancelled) setMiscSupId(id);
        })
        .catch((err: unknown) => {
          if (!cancelled)
            setError(err instanceof Error ? err.message : "Failed to get ID");
        });
    }

    fetchCashSuppliers()
      .then((list) => {
        if (!cancelled) setSuppliers(list);
      })
      .catch(() => {
        if (!cancelled) setSuppliers([]);
      });

    return () => {
      cancelled = true;
    };
  }, [open, editRecord, fetchNextCashSupplierId, fetchCashSuppliers]);

  /* Esc closes the popup */
  const windowActive = useWindowActiveRef();
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  /* names matching the search box */
  // const searchResults = useMemo(() => {
  //   const q = searchText.trim().toUpperCase();
  //   if (!q) return [];
  //   return suppliers.filter((x) => x.name.toUpperCase().includes(q));
  // }, [suppliers, searchText]);

  /* typed name already exists */
  const nameExists = useMemo(() => {
    const q = miscSupName.trim().toUpperCase();
    return (
      !!q &&
      suppliers.some(
        (x) => x.id !== miscSupId && x.name.trim().toUpperCase() === q,
      )
    );
  }, [suppliers, miscSupName, miscSupId]);

  if (!open) return null;

  const handleSave = async () => {
    if (saving) return;

    if (!miscSupId.trim()) {
      setError("Please input 'Cash Supplier ID'");
      return;
    }
    if (!miscSupName.trim()) {
      setError("Please input 'Cash Supplier Name'");
      return;
    }
    if (nameExists) {
      setError("Name already exists");
      return;
    }
    if (vatNo.trim() && vatNo.trim().length < 15) {
      setError("'VAT No.' Should be 15 digits width");
      return;
    }

    const data: MiscSupplierData = {
      miscSupId: miscSupId.trim(),
      miscSupName: miscSupName.trim().toUpperCase(),
      vatNo: vatNo.trim(),
    };

    try {
      setSaving(true);
      setError("");
      await saveCashSupplier({
        mode: editRecord ? "M" : "S",
        cashSupplierId: data.miscSupId,
        cashSupplierName: data.miscSupName,
        vatNo: data.vatNo,
      });
      onSaved?.(data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Not saved, try again");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40"
      onMouseDown={(e) => {
        // click on the dark backdrop closes; clicks inside the box do not
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="miscSupTitle"
        className="w-[676px] overflow-hidden border border-slate-400 bg-white text-[12px] text-slate-800 shadow-xl"
      >
        {/* TITLE */}
        <div className="relative flex h-[30px] w-full shrink-0 items-center border-b border-slate-300 bg-[#78d4a4]">
          <h1
            id="miscSupTitle"
            className="ml-[10px] text-[17px] font-semibold text-slate-700"
          >
            Misc. Customer/Supplier
          </h1>

          <button
            id="btnMiscClose"
            type="button"
            title="Close"
            aria-label="Close"
            onClick={onClose}
            className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white text-slate-500 shadow hover:bg-slate-100 hover:text-red-500 focus:outline-none"
          >
            <X size={15} strokeWidth={2} />
          </button>
        </div>

        {/* FORM */}
        <div className="pb-0 pl-[25px] pr-[15px] pt-[12px]">
          {/* Search existing */}
          {/* <div className="mb-[12px] flex items-start">
            <label
              htmlFor="txtMiscSearch"
              className="w-[170px] shrink-0 whitespace-nowrap pt-[6px] text-right text-[13px] text-slate-700"
            >
              Search :
            </label>
            <div className="ml-[10px]">
              <input
                id="txtMiscSearch"
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search existing name..."
                autoComplete="off"
                className={inputClassmiscName}
              />
              {searchText.trim() && (
                <div className="mt-[4px] max-h-[90px] w-[456px] overflow-y-auto border border-slate-300 bg-white">
                  {searchResults.length === 0 ? (
                    <div className="px-2 py-1 text-slate-500">
                      No match found
                    </div>
                  ) : (
                    searchResults.map((x) => (
                      <div
                        key={x.id}
                        className="flex justify-between px-2 py-1 hover:bg-slate-100"
                      >
                        <span>
                          {x.id} - {x.name}
                        </span>
                        <span className="text-slate-500">{x.vatNo}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div> */}

          {/* Supplier ID (auto, read-only) */}
          <div className="mb-[12px] flex items-center">
            <label
              htmlFor="txtMiscSupID"
              className="w-[170px] shrink-0 whitespace-nowrap text-right text-[13px] text-slate-700"
            >
              Customer/Supplier ID :
            </label>

            <input
              id="txtMiscSupID"
              type="text"
              value={miscSupId}
              readOnly
              tabIndex={-1}
              className="input-style ml-[10px] w-[110px] bg-slate-100"
            />
          </div>

          {/* Supplier Name */}
          <div className="mb-[12px] flex items-center">
            <label
              htmlFor="txtMiscSupName"
              className="w-[170px] shrink-0 whitespace-nowrap text-right text-[13px] text-slate-700"
            >
              Customer/Supplier Name :
            </label>

            <input
              ref={nameInputRef}
              id="txtMiscSupName"
              type="text"
              value={miscSupName}
              maxLength={100}
              onChange={(e) => setMiscSupName(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  vatInputRef.current?.focus();
                }
              }}
              autoComplete="off"
              className={`${inputClassmiscName} ml-[10px] ${nameExists ? "!border-red-500" : ""
                }`}
            />
          </div>

          {nameExists && (
            <p className="-mt-[6px] mb-[10px] pl-[180px] text-[12px] text-red-600">
              Name already exists
            </p>
          )}

          {/* VAT No */}
          <div className="flex items-center">
            <label
              htmlFor="txtVatNo"
              className="w-[170px] shrink-0 whitespace-nowrap text-right text-[13px] text-slate-700"
            >
              VAT No. :
            </label>

            <input
              ref={vatInputRef}
              id="txtVatNo"
              type="text"
              value={vatNo}
              maxLength={15}
              onChange={(e) => setVatNo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSave();
                }
              }}
              autoComplete="off"
              className={`${inputClassvat} ml-[10px]`}
            />
          </div>

          {error && (
            <p className="mt-[10px] pl-[180px] text-[12px] text-red-600">
              {error}
            </p>
          )}
        </div>

        {/* BUTTONS */}
        <div className="flex justify-center gap-[6px] border-slate-300 bg-white px-[25px] py-[12px]">
          <button
            id="btnMiscSave"
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || nameExists}
            className={`${buttonClass} disabled:opacity-60`}
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default PurchaseInoviceMiscsup;