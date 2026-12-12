import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Select, { type SingleValue } from "react-select";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import CloseButton from "../../../common/CloseButton";
import type { SelectOption } from "../../../../types/receiptypes";

dayjs.extend(customParseFormat);

export interface CopyReceiptValues {
  branchId: string;
  documentNo: string;
  date: string;
}

interface CopyReceiptPopupProps {
  branchOptions: SelectOption[];
  defaultBranchId: string;
  defaultDocumentNo: string;
  defaultDate: string;
  onClose: () => void;
  onCopy: (values: CopyReceiptValues) => void | Promise<void>;
}

const CopyReceiptPopup: React.FC<CopyReceiptPopupProps> = ({
  branchOptions,
  defaultBranchId,
  defaultDocumentNo,
  defaultDate,
  onClose,
  onCopy,
}) => {
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [documentNo, setDocumentNo] = useState(defaultDocumentNo);
  const [date, setDate] = useState(defaultDate);
  const [copying, setCopying] = useState(false);
  const documentNoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBranchId(defaultBranchId);
    setDocumentNo(defaultDocumentNo);
    setDate(defaultDate);
  }, [defaultBranchId, defaultDocumentNo, defaultDate]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const selectedBranch =
    branchOptions.find((option) => option.value === branchId) ?? null;

  const handleCopy = async () => {
    if (!branchId || !documentNo.trim() || !date) return;

    setCopying(true);
    try {
      await onCopy({
        branchId,
        documentNo: documentNo.trim(),
        date,
      });
    } finally {
      setCopying(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Copy Receipt"
        className="w-[720px] max-w-full border border-gray-400 bg-white shadow-xl"
      >
        <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
          <h1 className="ml-2.5 text-[17px] font-semibold">
            Copy Receipt
          </h1>
          <div className="ml-auto">
            <CloseButton onClose={onClose} />
          </div>
        </header>

        <div className="px-10 py-8">
          <div className="grid grid-cols-[190px_1fr] items-center gap-x-3 gap-y-6">
            <label className="text-right text-[16px]">Copy To Branch :</label>
            <Select
              inputId="lkpCopyToBranch"
              options={branchOptions}
              value={selectedBranch}
              onChange={(option: SingleValue<SelectOption>) =>
                setBranchId(option?.value || "")
              }
              isDisabled={copying}
              classNamePrefix="copy-receipt"
              styles={{
                control: (base) => ({
                  ...base,
                  minHeight: 34,
                  height: 34,
                  borderColor: "#d1d5db",
                  borderRadius: 4,
                }),
                valueContainer: (base) => ({
                  ...base,
                  height: 34,
                  padding: "0 8px",
                }),
                indicatorsContainer: (base) => ({
                  ...base,
                  height: 34,
                }),
                menu: (base) => ({
                  ...base,
                  zIndex: 10001,
                }),
              }}
            />

            <label className="text-right text-[16px]" htmlFor="txtCopyToDocNo">
              Copy To Receipt No. :
            </label>
            <input
              id="txtCopyToDocNo"
              ref={documentNoRef}
              value={documentNo}
              onChange={(event) => setDocumentNo(event.target.value)}
              disabled={copying}
              className="h-[34px] w-full rounded border border-gray-300 px-2 text-[16px] outline-none focus:border-[#9fdfbc] focus:ring-1 focus:ring-[#9fdfbc]"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleCopy();
                }
              }}
              autoFocus
            />

            <label className="text-right text-[16px]">Copy To Date :</label>
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <DatePicker
                value={date ? dayjs(date, "DD-MM-YYYY") : null}
                onChange={(newValue) => {
                  setDate(
                    newValue?.isValid()
                      ? newValue.format("DD-MM-YYYY")
                      : "",
                  );
                }}
                format="DD-MM-YYYY"
                disabled={copying}
                slotProps={{
                  textField: {
                    id: "dtpCopyToDate",
                    sx: {
                      width: "160px",
                      "& .MuiInputBase-root": {
                        height: "34px",
                      },
                    },
                  },
                }}
              />
            </LocalizationProvider>
          </div>

          <div className="mt-10 flex justify-end">
            <button
              type="button"
              disabled={
                copying ||
                !branchId ||
                !documentNo.trim() ||
                !date
              }
              onClick={() => void handleCopy()}
              className="h-9 min-w-[110px] rounded border border-gray-400 bg-[#e9f7ef] px-5 text-[16px] disabled:cursor-not-allowed disabled:opacity-50"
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

export default CopyReceiptPopup;
