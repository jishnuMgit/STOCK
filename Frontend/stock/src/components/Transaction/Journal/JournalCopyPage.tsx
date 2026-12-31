import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dayjs from "dayjs";
import { useCopyFlow, type CopyOutcome } from "../../../hooks/useCopyFlow";
import { validateCopyDocNo, type NextDocNo } from "../../../utils/copyDocNo";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import CloseButton from "../../common/CloseButton";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../common/CommonTableSelect";
import type { SelectOption } from "../../../types/receiptypes";

dayjs.extend(customParseFormat);

export interface CopyReceiptValues {
  branchId: string;
  documentNo: string;
  date: string;
  /* true = the user confirmed replacing an existing document */
  overwrite?: boolean;
}

interface JournalCopyPageProps {
  branchOptions: SelectOption[];
  defaultBranchId: string;
  defaultDocumentNo: string;
  defaultDate: string;
  /* next number of the selected (target) branch */
  fetchDocumentNo: (branchId: string) => Promise<NextDocNo>;
  onClose: () => void;
  onCopy: (
    values: CopyReceiptValues,
  ) => CopyOutcome | void | Promise<CopyOutcome | void>;
}

const JournalCopyPage: React.FC<JournalCopyPageProps> = ({
  branchOptions,
  defaultBranchId,
  defaultDocumentNo: _defaultDocumentNo,
  defaultDate,
  fetchDocumentNo,
  onClose,
  onCopy,
}) => {
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [documentNo, setDocumentNo] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [copying, setCopying] = useState(false);
  const [loadingDocumentNo, setLoadingDocumentNo] = useState(false);
  const [docNoLen, setDocNoLen] = useState(0);
  const [docNoDirty, setDocNoDirty] = useState(false);
  const { run, dialog, confirmingRef } = useCopyFlow<CopyReceiptValues>(
    onCopy,
    "Journal Copy",
  );
  const docNoError = loadingDocumentNo
    ? ""
    : validateCopyDocNo(documentNo, docNoLen, "Journal No.");
  const documentNoRequestRef = useRef(0);
  const documentNoRef = useRef<HTMLInputElement>(null);

  const loadDocumentNo = useCallback(
    async (selectedBranchId: string) => {
      if (!selectedBranchId) {
        setDocumentNo("");
        return;
      }

      // only the latest branch selection may set the number
      const requestId = ++documentNoRequestRef.current;
      setLoadingDocumentNo(true);

      try {
        const { docNo: next, docNoLen: nextLen } = await fetchDocumentNo(selectedBranchId);
        if (requestId === documentNoRequestRef.current) {
          setDocumentNo(next);
          setDocNoLen(nextLen);
          setDocNoDirty(false);
        }
      } catch (error) {
        if (requestId === documentNoRequestRef.current) {
          console.error("Copy document number API error:", error);
          setDocumentNo("");
        }
      } finally {
        if (requestId === documentNoRequestRef.current) {
          setLoadingDocumentNo(false);
        }
      }
    },
    [fetchDocumentNo],
  );

  useEffect(() => {
    setBranchId(defaultBranchId);
    setDate(defaultDate);
    setDocumentNo("");
    void loadDocumentNo(defaultBranchId);
  }, [defaultBranchId, defaultDate, loadDocumentNo]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !confirmingRef.current) onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const selectedBranch =
    branchOptions.find((option) => option.value === branchId) ?? null;
  const branchTableOptions: TableSelectOption[] = branchOptions.map(
    (option) => ({
      label: option.label,
      value: option.value,
      id: option.id,
      name: option.name,
    }),
  );
  const selectedBranchTableOption: TableSelectOption | null = selectedBranch
    ? {
        label: selectedBranch.label,
        value: selectedBranch.value,
        id: selectedBranch.id,
        name: selectedBranch.name,
      }
    : null;

  const handleCopy = async () => {
    if (!branchId || !documentNo.trim() || !date || docNoError) {
      setDocNoDirty(true);
      return;
    }

    setCopying(true);
    try {
      await run({ branchId, documentNo: documentNo.trim(), date }, documentNo.trim());
    } finally {
      setCopying(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/10 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Receipt Copy"
        className="w-[435px] max-w-full border border-gray-400 bg-white shadow-xl"
      >
        <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
          <h1 className="ml-2.5 text-[17px] font-semibold">
           Journal Copy 
          </h1>
          <div className="ml-auto">
            <CloseButton onClose={onClose} />
          </div>
        </header>

        <div className="px-3 py-3">
          <div className="grid grid-cols-[145px_1fr] items-center gap-x-3 gap-y-2">
            <label className="text-right text-[14px]">Copy To Branch :</label>
            <CommonTableSelect
              inputId="lkpCopyToBranch"
              options={branchTableOptions}
              columns={[
                { key: "label", label: "Branch" },
                { key: "value", label: "ID", width: "50px" },
              ]}
              value={selectedBranchTableOption}
              onChange={(option) => {
                const selectedBranchId = option?.value || "";
                setBranchId(selectedBranchId);
                void loadDocumentNo(selectedBranchId);
              }}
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

            <label className="text-right text-[14px]" htmlFor="txtCopyToDocNo">
              Copy To Journal No. :
            </label>
            <input
              id="txtCopyToDocNo"
              ref={documentNoRef}
              value={documentNo}
              maxLength={docNoLen > 0 ? docNoLen : undefined}
              onChange={(event) => {
                setDocNoDirty(true);
                setDocumentNo(event.target.value);
              }}
              disabled={copying || loadingDocumentNo}
              className="h-[30px] w-35 rounded border border-gray-300 px-[2px] text-[14px] outline-none focus:border-[#9fdfbc] focus:ring-1 focus:ring-[#9fdfbc]"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleCopy();
                }
              }}
              autoFocus
            />
            {docNoDirty && docNoError && (
              <>
                <span />
                <p className="-mt-1 text-[12px] text-red-600">{docNoError}</p>
              </>
            )}

            <label className="text-right text-[14px]">Copy To Date :</label>
           <LocalizationProvider dateAdapter={AdapterDayjs}>
                     <DatePicker
                       value={
                         date
                           ? dayjs(date, ["DD/MM/YYYY", "DD/MM/YYYY"], true).isValid()
                             ? dayjs(date, ["DD/MM/YYYY", "DD/MM/YYYY"], true)
                             : null
                           : null
                       }
                       onChange={(newValue) => {
                         if (newValue?.isValid()) {
                             setDate(newValue.format("DD/MM/YYYY"));
                         } else {
                           setDate("");
                         }
                       }}
                         format="DD/MM/YYYY"
                      //  inputRef={dateRef}
                       slotProps={{
                         textField: {
                           id: "dtpDate",
         
                          //  onKeyDown: (event) =>
                          //    handleInputKeyDown(event, () =>
                          //      receivedFromRef.current?.focus(),
                          //    ),
                         },
         
                         openPickerButton: {
                           sx: {
                             padding: "2px",
                             margin: 0,
                             zIndex:1000,
                           },
                         },
         
                         inputAdornment: {
                           sx: {
                             margin: 0,
                             padding: 0,
                           },
                         },
                       }}
                       sx={{
                         width: "140px",
         
                         "& .MuiPickersTextField-root": {
                           width: "120px",
                         },
         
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
         
                         "& .MuiInputAdornment-root": {
                           margin: 0,
                           padding: 0,
                         },
         
                         "& .MuiIconButton-root": {
                           width: "24px",
                           height: "24px",
                           padding: "2px",
                           margin: 0,
                         },
         
                         "& .MuiSvgIcon-root": {
                           fontSize: "16px",
                         },
         
                         "& .MuiPickersOutlinedInput-notchedOutline": {
                           borderColor: "#B7C7D7 !important",
                         },
         
                         "& .MuiPickersInputBase-root:hover .MuiPickersOutlinedInput-notchedOutline":
                         {
                           borderColor: "#B7C7D7 !important",
                         },
         
                         "& .MuiPickersInputBase-root.Mui-focused .MuiPickersOutlinedInput-notchedOutline":
                         {
                           borderColor: "#B7C7D7 !important",
         
                           borderWidth: "1px",
                         },
         
                         "& .MuiPickersInputBase-root.Mui-error .MuiPickersOutlinedInput-notchedOutline":
                         {
                           borderColor: "#B7C7D7 !important",
                         },
         
                         "& .MuiPickersInputBase-root.Mui-error:hover .MuiPickersOutlinedInput-notchedOutline":
                         {
                           borderColor: "#B7C7D7 !important",
                         },
         
                         "& .MuiPickersInputBase-root.Mui-error.Mui-focused .MuiPickersOutlinedInput-notchedOutline":
                         {
                           borderColor: "#B7C7D7 !important",
                         },
                       }}
                     />
                   </LocalizationProvider>
          </div>

          <div className="mt-3 flex justify-center">
            <button
              type="button"
              disabled={
                copying ||
                !branchId ||
                !documentNo.trim() ||
                !!docNoError ||
                !date
              }
              onClick={() => void handleCopy()}
              className="btn-style"
            >
              Copy
            </button>
          </div>
        </div>
      </div>
      {dialog}
    </div>,
    document.body,
  );
};

export default JournalCopyPage;
