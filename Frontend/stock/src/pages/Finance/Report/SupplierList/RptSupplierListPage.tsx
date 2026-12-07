import React, { useEffect, useState } from "react";
import Header from "../../../../components/common/Header";
import ReportPreview from "../../../../components/common/ReportPreview";
import {
  buildHtml,
  printSupplierListReport,
  type PrintReport,
} from "../../../../components/Finance/Report/RptSupplierList/RptSupplierListRpt";
import { buildSupplierListPdf } from "../../../../components/Finance/Report/RptSupplierList/RptSupplierListPdf";
import { useMessageModal } from "../../../../hooks/useMessageModal";

const API = `${import.meta.env.VITE_API_URL}/RptSupplierList`;

// Sends the login cookie, and the company / user kept at sign-in as a stopgap
// (the server uses its session first and only falls back to these).
const apiFetch = (url: string, init: RequestInit = {}) => {
  const coId = localStorage.getItem("PstrCoID") ?? "";
  const userId = localStorage.getItem("PstrUserID") ?? "";
  const sep = url.includes("?") ? "&" : "?";

  return fetch(
    `${url}${sep}coId=${encodeURIComponent(coId)}&userId=${encodeURIComponent(userId)}`,
    { credentials: "include", ...init },
  );
};

type Format = 1 | 2; // 1 = strMode "S" (selected columns), 2 = strMode "A" (all data)

type PrintResponse = {
  success: boolean;
  message?: string;
  report: PrintReport;
  fileBase: string;
};

type RptSupplierListPageProps = { onClose?: () => void };

const RptSupplierListPage: React.FC<RptSupplierListPageProps> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const [format, setFormat] = useState<Format>(1);
  const [printing, setPrinting] = useState(false);

  // print preview: shown after Print
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    format: Format;
  } | null>(null);

  // gets the .xlsx made by the server (null after an error message)
  const fetchExcel = async (fmt: Format): Promise<Blob | null> => {
    const res = await apiFetch(`${API}/excel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format: fmt }),
    });

    if (!res.ok) {
      let message = "Could not create the Excel file";
      try {
        const data = await res.json();
        message = data.message || message;
      } catch {
        message =
          res.status === 404
            ? "Excel is not available: the /excel route was not found (404)"
            : `Could not create the Excel file (error ${res.status})`;
      }
      notify.error(message);
      return null;
    }
    return res.blob();
  };

  const handlePrint = async () => {
    if (printing || preview) return;

    setPrinting(true);
    try {
      const res = await apiFetch(`${API}/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format }),
      });

      // read the body as text first: a missing route (404) or a crash answers with HTML, not JSON
      const text = await res.text();
      let data: PrintResponse | null = null;
      try {
        data = JSON.parse(text) as PrintResponse;
      } catch {
        data = null;
      }

      if (!data) {
        notify.error(
          res.status === 404
            ? "Supplier List route not found (404): register /api/RptSupplierList in the server"
            : `The server did not return a report (error ${res.status})`,
        );
        return;
      }

      if (!res.ok || !data.success) {
        notify.error(data.message || `Could not prepare the report (error ${res.status})`);
        return;
      }
      setPreview({ report: data.report, fileBase: data.fileBase, format });
    } catch (error) {
      // the request itself failed: the server is not running, or the API address is wrong
      console.error("Supplier List print error:", error);
      notify.error(`Could not reach the server (${API})`);
    } finally {
      setPrinting(false);
    }
  };

  const handleClose = () => {
    setPreview(null);
    if (onClose) onClose();
    else window.history.back();
  };

  // Alt+P prints, Alt+C closes. Re-attached every render so it sees the latest state.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (preview) {
        if (event.key === "Escape") setPreview(null);
        return;
      }
      if (!event.altKey || event.ctrlKey || event.metaKey) return;

      if (event.code === "KeyP") {
        event.preventDefault();
        handlePrint();
      } else if (event.code === "KeyC") {
        event.preventDefault();
        handleClose();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="pt-6 flex min-h-full w-full items-start justify-center bg-white px-4 pb-4">
      {messageDialog}
      <div className="min-h-fit w-150 max-w-full bg-white p-0">
        <main className="w-full overflow-hidden border border-[#d5dce2] bg-white">
          <Header Name="Supplier List" />

          <section id="trlSupplier" className="px-3.5 pb-6 pt-3">
            {/* rdgFormat */}
            <fieldset
              className="mb-4 flex justify-center gap-8 border-0 p-0"
              disabled={printing}
            >
              <legend className="sr-only">Format</legend>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="rdgFormat"
                  value="1"
                  checked={format === 1}
                  onChange={() => setFormat(1)}
                />
                Format 1
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="rdgFormat"
                  value="2"
                  checked={format === 2}
                  onChange={() => setFormat(2)}
                />
                Format 2
              </label>
            </fieldset>

            <div className="flex justify-center gap-3">
              <button
                id="btnPrint"
                type="button"
                onClick={handlePrint}
                disabled={printing}
                title="Alt+P"
                className="btn-style disabled:cursor-not-allowed disabled:opacity-40"
              >
                <u>P</u>rint
              </button>
            </div>
          </section>
        </main>
      </div>

      {preview && (
        <ReportPreview
          showClose={false}
          html={buildHtml(preview.report)}
          fileBase={preview.fileBase}
            showPrint={preview.format === 1} 
          onPrint={() => printSupplierListReport(preview.report)}
          buildPdf={() => buildSupplierListPdf(preview.report)}
          fetchExcel={() => fetchExcel(preview.format)}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
};

export default RptSupplierListPage;
