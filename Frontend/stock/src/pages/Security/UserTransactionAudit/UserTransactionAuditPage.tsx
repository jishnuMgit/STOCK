import React, { useState } from "react";
import Header from "../../../components/common/Header";
import ReportPreview from "../../../components/common/ReportPreview";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useGridCellFocus } from "../../../hooks/useGridCellFocus";
import { useInitialFocus } from "../../../hooks/useInitialFocus";
import { useMessageModal } from "../../../hooks/useMessageModal";
// the report looks as the User Audit report: the same builders, with its own heading line
import { buildUserAuditPdf, userAuditPageStarts } from "../../../components/Security/UserAudit/RptUserAuditPdf";
import {
  buildHtml,
  printUserAuditReport,
  type PrintReport,
} from "../../../components/Security/UserAudit/RptUserAuditRpt";

// ============================================================
// INPUT STYLE
// ============================================================

const inputClass = `
  input-style
`;

// ============================================================
// COMPONENT
// ============================================================

// dbo.tblmenu fmenuid of the User Transaction Audit page - its one button is Print
const MENU_ID = "9305";

const UserTransactionAudit: React.FC = () => {
  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  const { notify, dialog: messageDialog } = useMessageModal("User Transaction Audit");
  // the box the cursor is in is outlined, and its text is selected
  const { cellFocusClass } = useGridCellFocus();

  const [txtDocumentNo, setTxtDocumentNo] = useState("");

  // the Print Preview (after Print): the report the server sent, and the number asked for
  // (the Excel file is made for the same number)
  const [preview, setPreview] = useState<{
    report: PrintReport;
    // where the printed pages start, for the Print Preview
    pageStarts: number[];
    txtDocumentNo: string;
    fileBase: string;
  } | null>(null);
  const [printing, setPrinting] = useState(false);

  useInitialFocus(true, "txtDocumentNo");

  const focusDocumentNo = () => window.setTimeout(() => document.getElementById("txtDocumentNo")?.focus(), 0);

  const post = (route: string, documentNo: string) =>
    fetch(`${import.meta.env.VITE_API_URL}/UserTransactionAudit/${route}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ PstrCoID: localStorage.getItem("PstrCoID"), txtDocumentNo: documentNo }),
    });

  // ==========================================================
  // PRINT - asks the server for every audit row of the number and opens the Print Preview
  // ==========================================================

  const handlePrint = async () => {
    if (printing || preview) return;

    if (!perms.print) {
      notify.error("You do not have permission to Print.");
      return;
    }

    const documentNo = txtDocumentNo.trim();

    if (documentNo === "") {
      notify.warning("Please input 'Document No./Key ID'");
      focusDocumentNo();
      return;
    }

    setPrinting(true);

    try {
      const response = await post("getUserTransactionAuditList", documentNo);
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "The user transaction audit could not be loaded.");
        focusDocumentNo();
        return;
      }

      if (!result.data || result.data.length === 0) {
        notify.info("No audit rows for this Document No./Key ID.");
        return;
      }

      // a name that is never the name of a file that is still open
      const now = new Date();
      const pad = (value: number) => String(value).padStart(2, "0");
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

      const report: PrintReport = {
        txtCompanyName: result.txtCompanyName ?? "",
        txtReportInfo: result.txtReportInfo ?? "",
        txtHeading: result.txtHeading ?? "",
        dtpFromDate: "",
        dtpToDate: "",
        rows: result.data,
      };
      // without them (the PDF could not be made) the preview is one page
      const pageStarts = await userAuditPageStarts(report).catch(() => []);

      setPreview({
        report,
        pageStarts,
        txtDocumentNo: documentNo,
        fileBase: `UserTransactionAudit_${stamp}`,
      });
    } catch (error) {
      console.error("getUserTransactionAuditList error:", error);
      notify.error("Cannot connect to User Transaction Audit API.");
    } finally {
      setPrinting(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    const response = await post("downloadUserTransactionAuditExcel", preview.txtDocumentNo);

    // an error comes back as JSON, the file as a blob
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      notify.error(result?.message || `Could not create the Excel file (error ${response.status})`);
      return null;
    }

    return response.blob();
  };

  // ==========================================================
  // CLEAR
  // ==========================================================

  const handleClear = () => {
    setTxtDocumentNo("");
    focusDocumentNo();
  };

  // Ctrl+P -> Print. With the Print Preview open it prints the report that is shown.
  useCtrlShortcuts({
    p: () => (preview ? printUserAuditReport(preview.report) : handlePrint()),
  });

  // Enter in the box = Print; Enter on a button presses it
  const handlePageKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;

    if (event.key === "Enter" && target.id === "txtDocumentNo") {
      event.preventDefault();
      void handlePrint();
      return;
    }

    handleEnterAsTab(event);
  };

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <>
    <div
      onKeyDown={handlePageKeyDown}
      className="pt-6 min-h-screen w-full flex items-start justify-center"
    >
      {/* ======================================================
          MAIN BOX
      ====================================================== */}

      <div
        className="
          w-[465px]
          border
          border-[#707070]
          bg-white
        "
      >
        <Header Name="User Transaction Audit" />

        {/* ====================================================
            FORM
        ==================================================== */}

        <div
          className="
            px-[10px]
            py-3
          "
        >
          {/* ==================================================
              DOCUMENT NO
          ================================================== */}

          <div
            className="
              relative
              -left-[10px]
              flex
              h-[30px]
              items-center
              justify-center
            "
          >
            <label
              className="
                shrink-0
                pr-2
                text-right
                text-[14px]
                text-[#344054]
                whitespace-nowrap
              "
            >
              Document No./Key ID :
            </label>

            <div className={`inline-flex ${cellFocusClass}`}>
              <input
                id="txtDocumentNo"
                name="txtDocumentNo"
                type="text"
                value={txtDocumentNo}
                onChange={(event) => setTxtDocumentNo(event.target.value)}
                // the length of dbo.tbluseraudit.fdoctypeno
                maxLength={20}
                autoComplete="off"
                className={`${inputClass} w-[240px]`}
              />
            </div>
          </div>

          {/* ==================================================
              BUTTONS
          ================================================== */}

          <div
            className="
              mt-[15px]
              flex
              justify-center
              gap-[15px]
            "
          >
            {/* PRINT */}

            <button
              id="btnPrint"
              type="button"
              onClick={handlePrint}
              disabled={!perms.print || printing}
              className="
                btn-style
              "
            >
              <u>P</u>rint
            </button>

            {/* CLEAR */}

            <button
              type="button"
              onClick={handleClear}
              className="
                btn-style
              "
            >
              Clear
            </button>
          </div>
        </div>
      </div>
    </div>

    {messageDialog}

    {/* the Print Preview (after Print) */}
    {preview && (
      <ReportPreview
        showClose={false}
        width="1280"
        html={buildHtml(preview.report, preview.pageStarts)}
        fileBase={preview.fileBase}
        onPrint={() => printUserAuditReport(preview.report)}
        buildPdf={() => buildUserAuditPdf(preview.report)}
        fetchExcel={fetchExcel}
        onClose={() => {
          setPreview(null);
          focusDocumentNo();
        }}
      />
    )}
    </>
  );
};

export default UserTransactionAudit;