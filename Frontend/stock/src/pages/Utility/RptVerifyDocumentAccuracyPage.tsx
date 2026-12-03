import React, { useEffect, useState } from "react";
import { CustomRadio, RadioPanel } from "../../components/common/ReportFormParts";
import {
  BranchFilter,
  FilterRow,
  PeriodFilter,
  ReportForm,
  ReportPrintRow,
} from "../../components/common/ReportFilters";
import { useMessageModal } from "../../hooks/useMessageModal";
import { apiFetch } from "../../utils/session";

// Verify Document Accuracy uses the common report form template; its branch filter is loaded from the branch API.

type Option = { value: string; label: string };

type BranchApiResponse = {
  success: boolean;
  data: { fbrid: string; fbrname: string | null }[];
};

const RptVerifyDocumentAccuracyPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [branchMode, setBranchMode] = useState("One Branch"); // rdgBranch
  const [branch, setBranch] = useState<Option | null>(null); // lkpBranch

  const [accuracyMode, setAccuracyMode] = useState("Posting"); // rdgAccuracy
  const [fromDate, setFromDate] = useState(""); // dtpFromDate
  const [toDate, setToDate] = useState(""); // dtpToDate

  useEffect(() => {
    let cancelled = false;

    const loadBranches = async () => {
      try {
        const apiUrl = import.meta.env.VITE_API_URL ?? "";
        const [branchesResponse, defaultResponse] = await Promise.all([
          apiFetch(`${apiUrl}/branch`),
          apiFetch(`${apiUrl}/branch/default`),
        ]);
        const [branchesResult, defaultResult] = (await Promise.all([
          branchesResponse.json(),
          defaultResponse.json(),
        ])) as [BranchApiResponse, { success: boolean; data: string }];

        if (cancelled) return;
        if (!branchesResponse.ok || !branchesResult.success) {
          notify.error("Failed to load branches");
          return;
        }
        if (!defaultResponse.ok || !defaultResult.success) {
          notify.error("Failed to load the default branch");
          return;
        }
        const options = branchesResult.data.map((item) => ({
          value: item.fbrid,
          label: item.fbrname ?? "",
        }));
        const defaultBranch =
          options.find((option) => option.value === defaultResult.data) ??
          options[0] ??
          null;

        setBranchOptions(options);
        setBranch(defaultBranch);
      } catch (error) {
        if (!cancelled) {
          notify.error(
            error instanceof Error ? error.message : "Failed to load branches",
          );
        }
      }
    };

    loadBranches();
    return () => {
      cancelled = true;
    };
  }, [notify]);

  const handlePrint = () => {
    console.log({
      branchMode,
      branch: branchMode === "One Branch" ? branch : null,
      accuracyMode, // "Posting" = posting accuracy in A/R & A/P, "Arithmetic" = arithmetic accuracy in GL
      fromDate,
      toDate,
    });
  };

  return (
    // "Posting Accuracy in A/R & A/P" is much longer than the usual 150 px label column: the whole form gets a 250 px one
    // (every panel and label ends at the same place), so all its boxes still line up
    <ReportForm title="Verify Document Accuracy" labelWidth={250}>
      {messageDialog}
      <BranchFilter
        mode={branchMode}
        onModeChange={setBranchMode}
        options={branchOptions}
        value={branch}
        onChange={setBranch}
      />

      {/* Accuracy type */}
      <FilterRow
        panel={
          <RadioPanel id="rdgAccuracy" className="h-17.5 w-[var(--filter-panel,9.5rem)]">
            <CustomRadio
              name="rdgAccuracy"
              value="Posting"
              label="Posting Accuracy in A/R & A/P"
              checked={accuracyMode === "Posting"}
              onChange={() => setAccuracyMode("Posting")}
            />
            <CustomRadio
              name="rdgAccuracy"
              value="Arithmetic"
              label="Arithmetic Accuracy in GL"
              checked={accuracyMode === "Arithmetic"}
              onChange={() => setAccuracyMode("Arithmetic")}
            />
          </RadioPanel>
        }
      />

      <PeriodFilter
        from={fromDate}
        to={toDate}
        onFromChange={setFromDate}
        onToChange={setToDate}
      />

      <ReportPrintRow onPrint={handlePrint} />
    </ReportForm>
  );
};

export default RptVerifyDocumentAccuracyPage;
