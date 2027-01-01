// RptVATReturnPage.tsx
// Finance > Reports > VAT Return. The old "VAT Submission" form (rptVATSubmission) in the design of the other report forms.
//
// Print asks the server for the Sales or Purchase report, Detail or Summary (POST /RptVATReturn/print,
// dbo.sp_rptvatreturnsales / dbo.sp_rptvatreturnpurchase), and opens the Print Preview (Print = the browser's print window, Download = Excel / PDF).
// Submission (POST /RptVATReturn/submission, dbo.sp_rptvatreturnsubmission) opens the one-page VAT Submission in the same
// Print Preview; it takes the branch and the period only.
// The branches: GET /RptVATReturn/lookups.
//
//   rdgBranch      One Branch / All Branches (One Branch, with the cursor on the branch, as the other reports)
//   lkpBranch      the branch (One Branch)
//   rdgSOrP        Sales / Purchase
//   dtpFromDate    dd-mm-yyyy
//   dtpToDate      dd-mm-yyyy
//   rdgDetOrSum    Detail / Summary
//
// The old form's Exception button is hidden in its code, so it is not here.
import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";

import { getLoginYearDate } from "../../../../utils/loginYearDate";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import { useAltShortcuts } from "../../../../hooks/useAltShortcuts";
import { useCtrlShortcuts } from "../../../../hooks/useCtrlShortcuts";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import {
  BranchFilter,
  FilterRow,
  PeriodFilter,
  ReportForm,
  ReportPrintRow,
} from "../../../../components/common/ReportFilters";
import ReportPreview from "../../../../components/common/ReportPreview";
import {
  buildHtml,
  printVATReturnReport,
  type PrintReport,
} from "../../../../components/Finance/Report/RptVATReturn/RptVATReturnRpt";
import { buildVATReturnPdf } from "../../../../components/Finance/Report/RptVATReturn/RptVATReturnPdf";
import {
  buildSubmissionHtml,
  printVATSubmissionReport,
  type SubmissionReport,
} from "../../../../components/Finance/Report/RptVATReturn/RptVATSubmissionRpt";
import { buildVATSubmissionPdf } from "../../../../components/Finance/Report/RptVATReturn/RptVATSubmissionPdf";
import { CustomRadio, RadioPanel } from "../../../../components/common/ReportFormParts";

dayjs.extend(customParseFormat);

type Option = { value: string; label: string };

const DATE_FORMAT = "DD-MM-YYYY";

const api = import.meta.env.VITE_API_URL;

const RptVATReturnPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const handleEnterAsTab = useEnterAsTab();

  const [rdgBranch, setRdgBranch] = useState("One Branch"); // rdgBranch
  const [lkpBranch, setLkpBranch] = useState<Option | null>(null); // lkpBranch
  const [rdgSOrP, setRdgSOrP] = useState("Sales"); // rdgSOrP
  const [dtpFromDate, setDtpFromDate] = useState(getLoginYearDate("-")); // dtpFromDate
  const [dtpToDate, setDtpToDate] = useState(getLoginYearDate("-")); // dtpToDate
  const [rdgDetOrSum, setRdgDetOrSum] = useState("Detail"); // rdgDetOrSum

  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [lookupsLoaded, setLookupsLoaded] = useState(false);

  useEffect(() => {
    const loadLookups = async () => {
      try {
        const response = await fetch(`${api}/RptVATReturn/lookups`, {
          credentials: "include",
        });
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load the Branches");
          return;
        }

        const branches: Option[] = (result.branches || []).map(
          (row: { lkpBranch: string; txtBranchName: string }) => ({
            value: row.lkpBranch,
            label: row.txtBranchName,
          }),
        );

        setBranchOptions(branches);
        setLkpBranch(branches.find((option) => option.value === result.lkpDefaultBranch) ?? null);
      } catch (error: unknown) {
        console.error("rptVATReturn lookups error:", error);
        notify.error("Cannot connect to the server.");
      } finally {
        setLookupsLoaded(true);
      }
    };

    void loadLookups();
  }, [notify]);

  // the cursor starts on the Branch, once the branches have loaded
  useInitialFocus(lookupsLoaded, "lkpBranch");

  // dd-mm-yyyy of the box -> yyyy-mm-dd ("" when it is not a date)
  const toIsoDate = (value: string) =>
    dayjs(value, DATE_FORMAT, true).isValid()
      ? dayjs(value, DATE_FORMAT).format("YYYY-MM-DD")
      : "";

  // the checks of the old form, in its order
  const validateMe = () => {
    const warn = (message: string, id: string) => {
      notify.warning(message);
      document.getElementById(id)?.focus();
      return false;
    };

    const fromDate = toIsoDate(dtpFromDate);
    const toDate = toIsoDate(dtpToDate);

    if (rdgBranch === "One Branch" && !lkpBranch) return warn("Please select a 'Branch'", "lkpBranch");

    if (!fromDate) return warn("Please select 'From Date'", "dtpFromDate");
    if (!toDate) return warn("Please select 'To Date'", "dtpToDate");

    // yyyy-mm-dd texts compare as dates
    if (fromDate > toDate) {
      return warn("'To Date' should be greater than or equal to 'From Date'", "dtpToDate");
    }

    if (fromDate.slice(0, 4) !== toDate.slice(0, 4)) {
      return warn("'From Date' and 'To Date' should be in the same year", "dtpFromDate");
    }

    return true;
  };

  // the Print Preview (after Print) and the Print button while the server makes the report
  const [printing, setPrinting] = useState(false);
  const [preview, setPreview] = useState<{
    report: PrintReport;
    fileBase: string;
    params: ReturnType<typeof buildVATReturnParams>;
  } | null>(null);

  // the Print Preview of the Submission
  const [submission, setSubmission] = useState<{
    report: SubmissionReport;
    fileBase: string;
    params: ReturnType<typeof buildVATReturnParams>;
  } | null>(null);

  // what the server takes: the element ids of the page, the radios as their codes
  const buildVATReturnParams = () => ({
    rdgBranch: rdgBranch === "One Branch" ? 0 : 1,
    lkpBranch: rdgBranch === "One Branch" ? (lkpBranch?.value ?? "") : "",
    rdgSOrP: rdgSOrP === "Sales" ? 0 : 1,
    dtpFromDate: toIsoDate(dtpFromDate),
    dtpToDate: toIsoDate(dtpToDate),
    rdgDetOrSum: rdgDetOrSum === "Detail" ? 0 : 1,
  });

  // Print: the server sends the report and the Print Preview opens
  const handlePrint = async () => {
    if (printing || preview || submission || !validateMe()) return;

    const params = buildVATReturnParams();
    setPrinting(true);

    try {
      const response = await fetch(`${api}/RptVATReturn/print`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.warning(result.message || "The VAT Return report could not be printed.");
        if (result.field) document.getElementById(result.field)?.focus();
        return;
      }

      setPreview({ report: result.report, fileBase: result.fileBase, params });
    } catch (error: unknown) {
      console.error("rptVATReturn print error:", error);
      notify.error("Cannot connect to the VAT Return API.");
    } finally {
      setPrinting(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (
    path: "excel" | "submissionExcel",
    params: ReturnType<typeof buildVATReturnParams>,
  ): Promise<Blob | null> => {
    const response = await fetch(`${api}/RptVATReturn/${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });

    // an error comes back as JSON, the file as a blob
    if (!response.ok) {
      let message = "Could not create the Excel file";

      try {
        const result = await response.json();
        message = result.message || message;
      } catch {
        message = `Could not create the Excel file (error ${response.status})`;
      }

      notify.error(message);
      return null;
    }

    return response.blob();
  };

  // Submission: the one-page VAT Submission (it takes no notice of Sales / Purchase or Detail / Summary)
  const handleSubmission = async () => {
    if (printing || preview || submission || !validateMe()) return;

    const params = buildVATReturnParams();
    setPrinting(true);

    try {
      const response = await fetch(`${api}/RptVATReturn/submission`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.warning(result.message || "The VAT Submission could not be printed.");
        if (result.field) document.getElementById(result.field)?.focus();
        return;
      }

      setSubmission({ report: result.report, fileBase: result.fileBase, params });
    } catch (error: unknown) {
      console.error("rptVATReturn submission error:", error);
      notify.error("Cannot connect to the VAT Return API.");
    } finally {
      setPrinting(false);
    }
  };

  // Alt+P -> Print
  useAltShortcuts({ p: () => void handlePrint() });

  // Ctrl+P -> Print. With the Print Preview open it prints the report that is shown.
  useCtrlShortcuts({
    p: () => {
      if (preview) printVATReturnReport(preview.report);
      else if (submission) printVATSubmissionReport(submission.report);
      else void handlePrint();
    },
  });

  return (
    <div className="w-full min-h-full flex justify-center items-start">
      <div className="w-214">
        <ReportForm
          title="VAT Return"
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            // the Print Preview (after Print or Submission)
            preview ? (
              <ReportPreview
                showClose={false}
                html={buildHtml(preview.report)}
                fileBase={preview.fileBase}
                onPrint={() => printVATReturnReport(preview.report)}
                buildPdf={() => buildVATReturnPdf(preview.report)}
                fetchExcel={() => fetchExcel("excel", preview.params)}
                onClose={() => setPreview(null)}
              />
            ) : submission ? (
              <ReportPreview
                showClose={false}
                html={buildSubmissionHtml(submission.report)}
                fileBase={submission.fileBase}
                onPrint={() => printVATSubmissionReport(submission.report)}
                buildPdf={() => buildVATSubmissionPdf(submission.report)}
                fetchExcel={() => fetchExcel("submissionExcel", submission.params)}
                onClose={() => setSubmission(null)}
              />
            ) : null
          }
        >
          {messageDialog}

          {/* Sales / Purchase sits at the right end, outside the Branch row, so that the Branch box keeps its place beside
              "One Branch" as on the other reports */}
          <div className="relative w-full">
            <BranchFilter
              mode={rdgBranch}
              onModeChange={setRdgBranch}
              options={branchOptions}
              value={lkpBranch}
              onChange={setLkpBranch}
            />

            <div className="absolute right-0 top-0">
              <RadioPanel id="rdgSOrP" className="h-18.5 w-[var(--filter-panel,9.5rem)] gap-1">
                <CustomRadio
                  name="rdgSOrP"
                  value="Sales"
                  label="Sales"
                  checked={rdgSOrP === "Sales"}
                  onChange={() => setRdgSOrP("Sales")}
                />
                <CustomRadio
                  name="rdgSOrP"
                  value="Purchase"
                  label="Purchase"
                  checked={rdgSOrP === "Purchase"}
                  onChange={() => setRdgSOrP("Purchase")}
                />
              </RadioPanel>
            </div>
          </div>

          <PeriodFilter
            from={dtpFromDate}
            to={dtpToDate}
            onFromChange={setDtpFromDate}
            onToChange={setDtpToDate}
          />

          <FilterRow
            panel={
              <RadioPanel id="rdgDetOrSum" className="h-18.5 w-[var(--filter-panel,9.5rem)] gap-1">
                <CustomRadio
                  name="rdgDetOrSum"
                  value="Detail"
                  label="Detail"
                  checked={rdgDetOrSum === "Detail"}
                  onChange={() => setRdgDetOrSum("Detail")}
                />
                <CustomRadio
                  name="rdgDetOrSum"
                  value="Summary"
                  label="Summary"
                  checked={rdgDetOrSum === "Summary"}
                  onChange={() => setRdgDetOrSum("Summary")}
                />
              </RadioPanel>
            }
          />

          <ReportPrintRow onPrint={() => void handlePrint()} disabled={printing}>
            <button id="btnSubmission" type="button" onClick={() => void handleSubmission()} disabled={printing} className="btn-style">
              Submission
            </button>
          </ReportPrintRow>
        </ReportForm>
      </div>
    </div>
  );
};

export default RptVATReturnPage;
