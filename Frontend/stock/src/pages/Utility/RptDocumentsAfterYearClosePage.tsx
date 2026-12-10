import React, { useEffect, useState } from "react";
import {
  BranchFilter,
  LabelSelectFilter,
  ReportForm,
  ReportPrintRow,
} from "../../components/common/ReportFilters";
import { useMessageModal } from "../../hooks/useMessageModal";
import { apiFetch } from "../../utils/session";

// Documents After Year Close uses the common report form template and API-backed branch/year filters.

type Option = { value: string; label: string };

type BranchesResponse = {
  success: boolean;
  data: { fbrid: string; fbrname: string | null }[];
  message?: string;
};

type DefaultBranchResponse = {
  success: boolean;
  data: string;
  message?: string;
};

type YearsResponse = {
  success: boolean;
  years: { fYear: number | string }[];
  message?: string;
};

const RptDocumentsAfterYearClosePage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [yearOptions, setYearOptions] = useState<Option[]>([]);
  const [branchMode, setBranchMode] = useState("One Branch"); // rdgBranch
  const [branch, setBranch] = useState<Option | null>(null); // lkpBranch
  const [year, setYear] = useState<Option | null>(null); // lkpYear

  useEffect(() => {
    let cancelled = false;
    const apiUrl = import.meta.env.VITE_API_URL ?? "";

    const loadBranches = async () => {
      try {
        const response = await apiFetch(`${apiUrl}/branch`);
        const result = (await response.json()) as BranchesResponse;
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load branches");
        }

        const options = result.data.map((item) => ({
          value: item.fbrid,
          label: item.fbrname ?? "",
        }));
        let selectedBranch = options[0] ?? null;

        try {
          const defaultResponse = await apiFetch(`${apiUrl}/branch/default`);
          const defaultResult =
            (await defaultResponse.json()) as DefaultBranchResponse;
          if (!defaultResponse.ok || !defaultResult.success) {
            throw new Error(
              defaultResult.message || "Failed to load the default branch",
            );
          }
          selectedBranch =
            options.find((option) => option.value === defaultResult.data) ??
            selectedBranch;
        } catch (error) {
          if (!cancelled) {
            notify.error(
              error instanceof Error
                ? error.message
                : "Failed to load the default branch",
            );
          }
        }

        if (cancelled) return;
        setBranchOptions(options);
        setBranch(selectedBranch);
      } catch (error) {
        if (!cancelled) {
          notify.error(
            error instanceof Error ? error.message : "Failed to load branches",
          );
        }
      }
    };

    const loadYears = async () => {
      try {
        const companyId = localStorage.getItem("PstrCoID") ?? "";
        const query = new URLSearchParams({ companyId });
        const response = await apiFetch(`${apiUrl}/years?${query.toString()}`);
        const result = (await response.json()) as YearsResponse;
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load years");
        }
        if (cancelled) return;

        setYearOptions(
          result.years.map(({ fYear }) => {
            const value = String(fYear);
            return { value, label: value };
          }),
        );
      } catch (error) {
        if (!cancelled) {
          notify.error(
            error instanceof Error ? error.message : "Failed to load years",
          );
        }
      }
    };

    void loadBranches();
    void loadYears();

    return () => {
      cancelled = true;
    };
  }, [notify]);

  const handlePrint = () => {
    console.log({
      branchMode,
      branch: branchMode === "One Branch" ? branch : null,
      year,
    });
  };

  return (
    <div className="w-full h-full bg-white flex justify-center items-start">
      <div className="w-138">
        <ReportForm title="Documents After Year Close">
          {messageDialog}
          <BranchFilter
            mode={branchMode}
            onModeChange={setBranchMode}
            options={branchOptions}
            value={branch}
            onChange={setBranch}
          />

          <LabelSelectFilter
            label="Year"
            id="lkpYear"
            options={yearOptions}
            value={year}
            onChange={setYear}
            boxWidth={110}
            noOptionsMessage="No Year Found"
          />

          <ReportPrintRow onPrint={handlePrint} />
        </ReportForm>
      </div>
    </div>
  );
};

export default RptDocumentsAfterYearClosePage;
