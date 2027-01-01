import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import CloseButton from "./CloseButton";
import CommonTableSelect, { type TableSelectOption } from "./CommonTableSelect";

/* Copy dialog of the Customer and Supplier screens, laid out like Receipt Copy.
   A master record has no date, so the fields are Branch, new ID (the next Auto
   ID, can be typed over) and Name. */

export interface MasterCopyValues {
  branchId: string;
  id: string;
  name: string;
}

interface MasterCopyPopupProps {
  entity: "Customer" | "Supplier";
  branchOptions: { value: string; label: string }[];
  defaultBranchId: string;
  sourceName: string;
  fetchNextId: () => Promise<string | null>;
  onClose: () => void;
  /* "exists" = the ID is already used (nothing was saved) */
  onCopy: (values: MasterCopyValues) => Promise<"exists" | void>;
}

const inputClass =
  "h-[30px] rounded border border-gray-300 px-[2px] text-[14px] outline-none focus:border-[#9fdfbc] focus:ring-1 focus:ring-[#9fdfbc]";

const MasterCopyPopup: React.FC<MasterCopyPopupProps> = ({
  entity,
  branchOptions,
  defaultBranchId,
  sourceName,
  fetchNextId,
  onClose,
  onCopy,
}) => {
  const title = `${entity} Copy`;
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [id, setId] = useState("");
  const [name, setName] = useState(sourceName);
  const [loadingId, setLoadingId] = useState(true);
  const [copying, setCopying] = useState(false);
  const copyingRef = useRef(false);
  const [takenId, setTakenId] = useState("");

  // the next Auto ID, asked for once when the dialog opens
  const fetchNextIdRef = useRef(fetchNextId);
  useEffect(() => {
    let open = true;
    void fetchNextIdRef.current().then((next) => {
      if (!open) return;
      setId((typed) => typed || next || "");
      setLoadingId(false);
    });
    return () => {
      open = false;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !copyingRef.current) onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const idError = id.trim() === takenId && takenId ? "This ID already exists." : "";
  const nameError = name.trim() ? "" : `${entity} Name is required`;
  const canCopy =
    !copying && !loadingId && !!id.trim() && !idError && !nameError;

  const handleCopy = async () => {
    if (!canCopy || copyingRef.current) return;

    copyingRef.current = true;
    setCopying(true);
    try {
      const outcome = await onCopy({
        branchId,
        id: id.trim(),
        name: name.trim(),
      });
      if (outcome === "exists") setTakenId(id.trim());
    } finally {
      copyingRef.current = false;
      setCopying(false);
    }
  };

  const copyOnEnter = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void handleCopy();
  };

  const options: TableSelectOption[] = branchOptions.map((b) => ({
    value: b.value,
    label: b.label,
  }));

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/10 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !copyingRef.current)
          onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-[480px] max-w-full border border-gray-400 bg-white shadow-xl"
      >
        <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
          <h1 className="ml-2.5 text-[17px] font-semibold">{title}</h1>
          <div className="ml-auto">
            <CloseButton onClose={onClose} />
          </div>
        </header>

        <div className="px-3 py-3">
          <div className="grid grid-cols-[170px_1fr] items-center gap-x-3 gap-y-2">
            <label className="text-right text-[14px]">Copy To Branch :</label>
            <CommonTableSelect
              inputId="lkpCopyToBranch"
              options={options}
              columns={[
                { key: "label", label: "Branch" },
                { key: "value", label: "ID", width: "50px" },
              ]}
              value={options.find((o) => o.value === branchId) ?? null}
              onChange={(option) => setBranchId(option?.value || "")}
              isDisabled={copying}
              placeholder="Select Branch"
              width="250px"
              menuWidth="300px"
              controlHeight={30}
              controlFontSize="14px"
              headerFontSize="12px"
              borderColor="#d1d5db"
              hoverBorderColor="#9fdfbc"
              menuZIndex={10001}
              menuPortalTarget={document.body}
              listLook="receipt"
              noOptionsMessage={() => "No Branch Found"}
            />

            <label className="text-right text-[14px]" htmlFor="txtCopyToID">
              Copy To {entity} ID :
            </label>
            <input
              id="txtCopyToID"
              value={id}
              maxLength={12}
              onChange={(event) => setId(event.target.value)}
              disabled={copying || loadingId}
              className={`${inputClass} w-35`}
              onKeyDown={copyOnEnter}
            />
            {idError && (
              <>
                <span />
                <p role="alert" className="-mt-1 text-[12px] text-red-600">
                  {idError}
                </p>
              </>
            )}

            <label className="text-right text-[14px]" htmlFor="txtCopyToName">
              Copy To {entity} Name :
            </label>
            <input
              id="txtCopyToName"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onFocus={(event) => event.target.select()}
              disabled={copying}
              className={`${inputClass} w-full`}
              onKeyDown={copyOnEnter}
              autoFocus
            />
            {nameError && (
              <>
                <span />
                <p className="-mt-1 text-[12px] text-red-600">{nameError}</p>
              </>
            )}
          </div>

          <div className="mt-3 flex justify-center">
            <button
              type="button"
              disabled={!canCopy}
              onClick={() => void handleCopy()}
              className="btn-style"
            >
              Copy
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default MasterCopyPopup;
