import React, { useEffect, useMemo, useState } from "react";
import {
  BranchFilter,
  LabelSelectFilter,
  ReportForm,
  ReportPrintRow,
} from "../../components/common/ReportFilters";
import ReportPreview from "../../components/common/ReportPreview";
import {
  buildHtml,
  printDocsAfterYearCloseReport,
  type PrintReport,
} from "../../components/Utility/RptDocsAfterYearClose/RptDocsAfterYearCloseRpt";
import { buildDocsAfterYearClosePdf } from "../../components/Utility/RptDocsAfterYearClose/RptDocsAfterYearClosePdf";
import { useEnterAsTab } from "../../hooks/useEnterAsTab";
import { useMessageModal } from "../../hooks/useMessageModal";
import { apiFetch } from "../../utils/session";

// Utility > Documents After Year Close (the old rptDocAfterYearClose): the documents of a year that were entered or posted
// after it was closed, for one branch or all the user's branches, in a Print Preview.

type Option = { value: string; label: string };
type Year = { lkpBranch: string; lkpYear: string; txtStatus: string };

const api = import.meta.env.VITE_API_URL ?? "";

// the Year box is 120 px wide (boxWidth + 10, as LabelSelectFilter draws it)
const YEAR_BOX_WIDTH = 110;

const focusBox = (id: string) => document.getElementById(id)?.focus();

const RptDocsAfterYearClosePage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const handleEnterAsTab = useEnterAsTab();

  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [years, setYears] = useState<Year[]>([]);
  const [rdgBranch, setRdgBranch] = useState("One Branch");
  const [lkpBranch, setLkpBranch] = useState("");
  const [lkpYear, setLkpYear] = useState("");

  const [printing, setPrinting] = useState(false);
  // the Print Preview: the report the server sent, its file name and what it was made from
  const [preview, setPreview] = useState<{ report: PrintReport; fileBase: string; params: Record<string, string> } | null>(null);

  // the branches the user has a right to (the default one chosen) and their years
  useEffect(() => {
    let cancelled = false;

    const loadLookups = async () => {
      try {
        const response = await apiFetch(`${api}/RptDocsAfterYearClose/lookups`);
        const result = await response.json();
        if (cancelled) return;

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load branches");
          return;
        }

        const options: Option[] = result.branches.map((b: { lkpBranch: string; txtBranchName: string }) => ({
          value: b.lkpBranch,
          label: b.txtBranchName,
        }));

        setBranchOptions(options);
        setYears(result.years);
        setLkpBranch((options.find((o) => o.value === result.lkpDefaultBranch) ?? options[0])?.value ?? "");
        // the cursor starts in the Branch box
        window.setTimeout(() => focusBox("lkpBranch"), 0);
      } catch {
        if (!cancelled) notify.error("Cannot connect to the Documents After Year Close API.");
      }
    };

    void loadLookups();
    return () => {
      cancelled = true;
    };
  }, [notify]);

  // One Branch: the years of that branch. All Branch: every year once
  const yearOptions = useMemo(() => {
    const options = new Map<string, Option & { status: string }>();

    for (const y of years) {
      if (rdgBranch === "One Branch" && y.lkpBranch !== lkpBranch) continue;

      options.set(y.lkpYear, { value: y.lkpYear, label: y.lkpYear, status: y.txtStatus });
    }

    return [...options.values()];
  }, [years, rdgBranch, lkpBranch]);

  // a year that the chosen branch does not have is not chosen any more
  const year = yearOptions.find((o) => o.value === lkpYear) ?? null;
  // the One Branch list (the year and its Year Close status; All Branch lists the years only): as in the Branch list, the
  // second column starts where the box ends. It is as wide as the longest status with 4 characters of space (8 px each)
  const statusWidth = (Math.max("Status".length, ...yearOptions.map((o) => o.status.length)) + 4) * 8;
  const yearColumns = [
    { key: "label", label: "Year", width: "1fr" },
    { key: "status", label: "Status", width: `${statusWidth}px` },
  ];
  const yearMenuWidth = `${YEAR_BOX_WIDTH + 10 + statusWidth}px`;

  const handlePrint = async () => {
    if (printing || preview) return;

    if (rdgBranch === "One Branch" && !lkpBranch) {
      notify.warning("Please select a 'Branch'");
      focusBox("lkpBranch");
      return;
    }
    if (!year) {
      notify.warning("Please select a 'Year'");
      focusBox("lkpYear");
      return;
    }

    const params: Record<string, string> = {
      rdgBranch: rdgBranch === "One Branch" ? "One" : "All",
      lkpBranch: rdgBranch === "One Branch" ? lkpBranch : "",
      lkpYear: year.value,
    };

    setPrinting(true);

    try {
      const response = await apiFetch(`${api}/RptDocsAfterYearClose/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.warning(result.message || "The report could not be printed.");
        if (result.field) window.setTimeout(() => focusBox(result.field), 0);
        return;
      }

      setPreview({ report: result.report, fileBase: result.fileBase, params });
    } catch (error: unknown) {
      console.error("rptDocsAfterYearClose print error:", error);
      notify.error("Cannot connect to the Documents After Year Close API.");
    } finally {
      setPrinting(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    try {
      const response = await apiFetch(`${api}/RptDocsAfterYearClose/excel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preview.params),
      });

      // an error comes back as JSON, the file as a blob
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        notify.error(result.message || "Could not create the Excel file");
        return null;
      }

      return await response.blob();
    } catch {
      notify.error("Could not create the Excel file");
      return null;
    }
  };

  // Ctrl+P (as in the old form) and Alt+P (as on the button) print. Re-attached every render so it always sees the latest state.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "KeyP" && (event.altKey || event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void handlePrint();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="w-full h-full bg-white flex justify-center items-start">
      <div className="w-138">
        <ReportForm
          title="Documents After Year Close"
          onKeyDown={handleEnterAsTab}
          cellFocus
          overlay={
            preview && (
              <ReportPreview
                showClose={false}
                html={buildHtml(preview.report)}
                fileBase={preview.fileBase}
                onPrint={() => printDocsAfterYearCloseReport(preview.report)}
                buildPdf={() => buildDocsAfterYearClosePdf(preview.report)}
                fetchExcel={fetchExcel}
                onClose={() => setPreview(null)}
              />
            )
          }
        >
          {messageDialog}
          <BranchFilter
            mode={rdgBranch}
            onModeChange={setRdgBranch}
            options={branchOptions}
            value={branchOptions.find((o) => o.value === lkpBranch) ?? null}
            onChange={(option) => setLkpBranch(option?.value ?? "")}
          />

          <LabelSelectFilter
            label="Year"
            id="lkpYear"
            options={yearOptions}
            value={year}
            onChange={(option) => setLkpYear(option?.value ?? "")}
            columns={rdgBranch === "One Branch" ? yearColumns : undefined}
            menuWidth={rdgBranch === "One Branch" ? yearMenuWidth : undefined}
            boxWidth={YEAR_BOX_WIDTH}
            noOptionsMessage="No Year Found"
          />

          <ReportPrintRow onPrint={() => void handlePrint()} disabled={printing} />
        </ReportForm>
      </div>
    </div>
  );
};

export default RptDocsAfterYearClosePage;
