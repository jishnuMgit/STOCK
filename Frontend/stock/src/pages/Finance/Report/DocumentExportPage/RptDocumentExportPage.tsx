import React, { useEffect, useRef, useState } from "react";
import { getLoginYearDate, getLoginYearDateLimits } from "../../../../utils/loginYearDate";
import Header from "../../../../components/common/Header";
import {
  LocalizationProvider,
} from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import { apiFetch } from "../../../../utils/session";
import {
  allowWriting,
  canPickFolder,
  downloadFile,
  pickFolder,
  recallFolder,
  rememberFolder,
  writeToFolder,
  type ExportFolder,
} from "./exportFolder";
import { buildExportPdfs, type ExportDocument } from "./buildExportPdf";
dayjs.extend(customParseFormat);

const DATE_FORMAT = "DD-MM-YYYY";

const API_URL = import.meta.env.VITE_API_URL;

// shown in Export Path where a folder cannot be chosen: the file is downloaded
const DOWNLOADS = "Downloads";
const NO_FOLDER = "A folder cannot be chosen on this address. The files will be saved by your browser's download.";

const toIsoDate = (value: string) => dayjs(value, DATE_FORMAT, true).format("YYYY-MM-DD");

// the box the cursor is in gets the green outline, as on the other report pages
const CELL_FOCUS = "rounded-[4px] focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-[#9fdfbc]";

type Progress = { done: number; total: number };

/* the same loader as Document Print's Download */
const ExportLoader: React.FC<Progress> = ({ done, total }) => (
  <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/40 p-3">
    <div role="status" className="w-full max-w-80 overflow-hidden rounded-[3px] border border-[#91a7bb] bg-white shadow-lg">
      <div className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] px-2.5">
        <h2 className="text-[17px] font-semibold text-slate-800">Export</h2>
      </div>
      <div className="flex flex-col items-center gap-3 px-5 py-5">
        <span aria-hidden="true" className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#00a83b]" />
        <p className="text-center text-[14px] font-semibold text-[#172b43]">Export in progress, please wait</p>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
          <div className="h-full rounded-full bg-[#00a83b]" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
        <p className="text-[13px] text-slate-600">{total ? `${Math.min(done + 1, total)} of ${total}` : "Starting..."}</p>
      </div>
    </div>
  </div>
);

type AppDatePickerProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  minDate?: string;
  maxDate?: string;
};

/* Reusable Date Picker */
const AppDatePicker: React.FC<AppDatePickerProps> = ({
  id,
  label,
  value,
  onChange,
  minDate,
  maxDate,
}) => (
  <LocalizationProvider dateAdapter={AdapterDayjs}>
    <DatePicker
      value={value ? dayjs(value, DATE_FORMAT, true) : null}
      minDate={
        minDate
          ? dayjs(minDate, DATE_FORMAT, true)
          : dayjs(getLoginYearDateLimits().minDate)
      }
      maxDate={
        maxDate
          ? dayjs(maxDate, DATE_FORMAT, true)
          : dayjs(getLoginYearDateLimits().maxDate)
      }
      onChange={(newValue) => {
        onChange(
          newValue?.isValid()
            ? newValue.format(DATE_FORMAT)
            : "",
        );
      }}
      format={DATE_FORMAT}
      slotProps={{
        textField: {
          id,
          slotProps: {
            htmlInput: {
              "aria-label": label,
            },
          },
        },
        openPickerButton: {
          sx: {
            padding: "2px",
            margin: 0,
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
          paddingLeft: "10px !important",
          paddingRight: "0px !important",
          marginBottom: "-5px !important",
          marginLeft: "0px !important",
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

        ...(!value && {
          "&:not(:focus-within) .MuiPickersInputBase-sectionsContainer *":
            {
              color: "transparent",
            },
        }),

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
);

const RptDocumentExportPage: React.FC = () => {
  // the cursor starts here when the page opens
  useInitialFocus(true, "txtExportPath");

  const { notify, dialog: messageDialog } = useMessageModal();
  const [txtExportPath, setTxtExportPath] = useState(() => (canPickFolder() ? "" : DOWNLOADS));
  const [exportFolder, setExportFolder] = useState<ExportFolder | null>(null);

  const [dtpFromDate, setDtpFromDate] = useState(getLoginYearDate("-"));
  const [dtpToDate, setDtpToDate] = useState(getLoginYearDate("-"));
  const [progress, setProgress] = useState<Progress | null>(null);
  // the page was left while exporting: stop
  const stopped = useRef(false);

  // the folder is kept in this browser, one for each company
  const folderKey = localStorage.getItem("PstrCoID") ?? "";

  useEffect(() => {
    stopped.current = false;
    let active = true;

    (async () => {
      if (!canPickFolder()) return;

      const folder = await recallFolder(folderKey);
      if (!active) return;
      if (folder) {
        setExportFolder(folder);
        setTxtExportPath(folder.name);
        return;
      }

      // no folder kept in this browser yet: show the saved name
      try {
        const response = await apiFetch(`${API_URL}/RptDocumentExport/exportPath`);
        const result = await response.json();
        if (active && result.success) setTxtExportPath((current) => current || result.txtExportPath);
      } catch {
        /* the box stays empty */
      }
    })();

    return () => {
      active = false;
      stopped.current = true;
    };
  }, [folderKey]);

  const inputClass =
    "h-[30px] w-full rounded-[4px] border border-[#cfd7df] " +
    "bg-white px-2 text-[12px] text-[#24364d] outline-none " +
    "focus:border-[#91a7b9]";

  const buttonClass =
    "btn-style inline-flex h-[34px] min-w-[90px] items-center " +
    "justify-center rounded-[4px] border border-[#cfd7df] " +
    "bg-white px-4 text-[12px] text-[#344054] shadow-sm " +
    "hover:bg-[#f3f7f5] active:bg-[#e7eee9]";

  /* Select Export Folder: null when nothing was chosen */
  const handleBrowseFolder = async (): Promise<ExportFolder | null> => {
    if (!canPickFolder()) {
      notify.warning(NO_FOLDER);
      return null;
    }

    try {
      const folder = await pickFolder();
      if (!folder) return null;

      setExportFolder(folder);
      setTxtExportPath(folder.name);
      await rememberFolder(folderKey, folder);

      // the name is also saved in the settings; the export works without it
      apiFetch(`${API_URL}/RptDocumentExport/exportPath`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txtExportPath: folder.name }),
      }).catch(() => undefined);

      return folder;
    } catch {
      notify.error("Unable to select the export folder.");
      return null;
    }
  };

  /* From Date Change */
  const handleFromDateChange = (value: string) => {
    setDtpFromDate(value);

    if (value && dtpToDate) {
      const from = dayjs(value, DATE_FORMAT, true);
      const to = dayjs(dtpToDate, DATE_FORMAT, true);

      if (from.isValid() && to.isValid() && to.isBefore(from, "day")) {
        setDtpToDate("");
      }
    }
  };

  /* Export */
  const handleExport = async () => {
    if (progress) return;

    if (!txtExportPath) {
      notify.warning("Please select an export folder.");
      return;
    }

    if (!dtpFromDate || !dtpToDate) {
      notify.warning("Please select both From Date and To Date.");
      return;
    }

    const from = dayjs(dtpFromDate, DATE_FORMAT, true);
    const to = dayjs(dtpToDate, DATE_FORMAT, true);

    if (!from.isValid() || !to.isValid()) {
      notify.warning("Please select valid dates.");
      return;
    }

    if (to.isBefore(from, "day")) {
      notify.warning("To Date cannot be earlier than From Date.");
      return;
    }

    // the saved name is shown, but this browser does not have the folder yet: it is chosen now
    // no folder to choose on this address: null, and the files are downloaded
    const folder = canPickFolder() ? (exportFolder ?? (await handleBrowseFolder())) : null;
    if (canPickFolder() && !folder) return;

    try {
      if (folder && !(await allowWriting(folder))) {
        notify.warning("Please allow saving to the export folder.");
        return;
      }

      setProgress({ done: 0, total: 0 });

      const PstrCoID = localStorage.getItem("PstrCoID") ?? "";
      const PstrYear = localStorage.getItem("PstrYear") || String(new Date().getFullYear());

      const response = await apiFetch(`${API_URL}/RptDocumentExport/list`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ PstrYear, dtpFromDate: toIsoDate(dtpFromDate), dtpToDate: toIsoDate(dtpToDate) }),
      });
      const result = (await response.json()) as { success?: boolean; documents?: ExportDocument[]; message?: string };

      if (!response.ok || !result.success || !result.documents) {
        throw new Error(result.message || "Could not list the documents");
      }

      const documents = result.documents;
      if (!documents.length) {
        notify.warning("No 'Documents' Found");
        return;
      }

      // each document is saved as its own PDF
      const save = async (fileName: string, pdf: Blob) => {
        try {
          if (folder) await writeToFolder(folder, fileName, pdf);
          else downloadFile(fileName, pdf);
        } catch (error) {
          console.error("Document export save error:", error);
          throw new Error(`Could not save ${fileName}. Close it if it is open, or select the folder again.`, {
            cause: error,
          });
        }
      };

      const { exported, skipped } = await buildExportPdfs({
        documents,
        PstrCoID,
        PstrYear,
        save,
        onProgress: (done) => setProgress({ done, total: documents.length }),
        isStopped: () => stopped.current,
      });
      if (stopped.current) return;

      if (!exported) {
        notify.warning("No 'Documents' Found");
        return;
      }

      const message = folder
        ? `${exported} document(s) exported to ${folder.name}`
        : `${exported} document(s) downloaded`;
      if (skipped.length) notify.warning(`${message}. Nothing to print for: ${skipped.join(", ")}`);
      else notify.success(message);
    } catch (error) {
      console.error("Document export error:", error);
      notify.error(error instanceof Error ? error.message : "Could not export the documents");
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="pt-6 flex min-h-full w-full items-start justify-center px-3 pb-3 sm:px-4 sm:pb-4">
      {messageDialog}
      {progress && <ExportLoader {...progress} />}
      <div className="w-full max-w-130 bg-white">
        <main className="w-full border border-gray-400 bg-white">
          <Header Name="Document Export" />

          {/* Form */}
          <section className="  pb-5 pt-5 sm:px-6">
            <div className="grid grid-cols-[80px_minmax(0,1fr)] items-center gap-x-3 gap-y-4 sm:grid-cols-[80px_minmax(0,1fr)] sm:gap-x-4">
              {/* Export Path */}
              <label
                htmlFor="txtExportPath"
                className="text-right text-[12px] text-[#405066]"
              >
                Export Path :
              </label>

              <div className={`relative min-w-0 ${CELL_FOCUS}`}>
                <input
                  id="txtExportPath"
                  type="text"
                  value={txtExportPath}
                  readOnly
                  onClick={handleBrowseFolder}
                  placeholder="Select export folder..."
                  title={txtExportPath}
                  className={`${inputClass} cursor-pointer pr-10`}
                />

                {/* Three dots inside the input */}
                <button
                  type="button"
                  onClick={handleBrowseFolder}
                  aria-label="Browse export folder"
                  title="Browse folder"
                  className="absolute right-px top-px flex h-7 w-8.5 items-center justify-center rounded-r-[3px] bg-white text-[14px] text-[#657486] hover:bg-[#f3f7f5]"
                >
                  ...
                </button>
              </div>

              {/* Period */}
              <label className="text-right text-[12px] text-[#405066]">
                Period :
              </label>

              {/* Date Pickers */}
              <div className="flex min-w-0 flex-wrap items-center gap-1.25">
                <div className={`flex ${CELL_FOCUS}`}>
                  <AppDatePicker
                    id="dtpFromDate"
                    label="From Date"
                    value={dtpFromDate}
                    onChange={handleFromDateChange}
                    maxDate={dtpToDate || undefined}
                  />
                </div>

                <div className={`flex ${CELL_FOCUS}`}>
                  <AppDatePicker
                    id="dtpToDate"
                    label="To Date"
                    value={dtpToDate}
                    onChange={setDtpToDate}
                    minDate={dtpFromDate || undefined}
                  />
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="mt-5 flex justify-center gap-3">
              <button
                id="btnExport"
                type="button"
                onClick={() => void handleExport()}
                disabled={!!progress}
                className={buttonClass}
              >
                Export
              </button>

            </div>
          </section>
        </main>
      </div>
    </div>
  );
};

export default RptDocumentExportPage;