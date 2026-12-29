import React, { useEffect, useState } from "react";
import Header from "../../components/common/Header";
import CommonTableSelect from "../../components/common/CommonTableSelect";
import { filterLabelOrValue } from "../../components/BranchSelect/branchSelectParts";
import { useConfirmModal } from "../../hooks/useConfirmModal";
import { useMessageModal } from "../../hooks/useMessageModal";

type Option = {
  value: string;
  label: string;
  status?: string;
};

type FinanceYearCloseProps = {
  onClose?: () => void;
  onCancel?: () => void;
  onConfirm?: (data: {
    branch: Option | null;
    year: string;
    closingType: "Temporary" | "Final";
  }) => void;
};

const API_URL = import.meta.env.VITE_API_URL ?? "";
const NO_HEAD_OFFICE = "Please set the Head Office for a branch in 'Set Branch Info'";

// fetch helper: base url, cookie auth, JSON parsing, error message
const request = async (path: string, options: RequestInit = {}) => {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
    credentials: "include",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.success === false) {
    throw new Error(json?.message ?? "Request failed");
  }
  return json;
};

// /years returns { success, years: [{ fYear }] }
const mapYears = (res: any): Option[] =>
  (res?.years ?? res?.data ?? []).map((y: any) => {
    const value = String(y.fYear ?? y.fyear ?? y.year);
    return {
      value,
      label: value,
      status: y.fYearCloseStatus ?? y.fyearclosestatus,
    };
  });

// the Branch list: "Branch | ID", as on every other screen. With the 70 px ID column and a list of box + 70 px, the ID
// column starts exactly where the 250 px box ends.
const branchColumns = [
  { key: "label", label: "Branch", width: "1fr" },
  { key: "value", label: "ID", width: "70px", align: "right" as const },
];

const FinanceYearClose: React.FC<FinanceYearCloseProps> = ({
  onCancel,
  onConfirm,
}) => {
  const { confirm, dialog } = useConfirmModal();
  const { notify, dialog: messageDialog } =
    useMessageModal("Finance Year Close");
  const companyId = localStorage.getItem("PstrCoID") ?? "";
  const userId = localStorage.getItem("PstrUserID") ?? "";
  const loginYear = String(
    localStorage.getItem("PstrYear") ?? new Date().getFullYear(),
  );

  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [yearOptions, setYearOptions] = useState<Option[]>([]);
  const [branch, setBranch] = useState<Option | null>(null);
  const [year, setYear] = useState(loginYear);
  const [closingType, setClosingType] = useState<"Temporary" | "Final">(
    "Temporary",
  );
  const [loading, setLoading] = useState(false);

  // the company's Year Closing Method and Head Office branch. Companywise: the Branch is the Head Office one, not chosen
  const [methodOptions, setMethodOptions] = useState<Option[]>([]);
  const [lkpYearClosingMethod, setLkpYearClosingMethod] = useState("");
  const [headOffice, setHeadOffice] = useState<Option | null>(null);
  const companywise = lkpYearClosingMethod === "C";
  const shownBranch = companywise ? headOffice : branch;

  useEffect(() => {
    request("/year-close/settings")
      .then((res) => {
        setMethodOptions(
          (res.methods ?? []).map((m: any) => ({
            value: String(m.lkpYearClosingMethod),
            label: String(m.txtYearClosingMethod),
          })),
        );
        setLkpYearClosingMethod(String(res.lkpYearClosingMethod ?? ""));
        // Companywise needs a Head Office branch: said as soon as the screen opens
        if (res.lkpYearClosingMethod === "C" && !res.lkpHeadOfficeBranch)
          notify.warning(NO_HEAD_OFFICE);
        setHeadOffice(
          res.lkpHeadOfficeBranch
            ? { value: String(res.lkpHeadOfficeBranch), label: String(res.txtHeadOfficeBranch) }
            : null,
        );
      })
      .catch((e) => notify.error(e.message || "Failed to load the Year Closing Method."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadYears = async () => {
    const qs = new URLSearchParams({ companyId });
    const res = await request(`/years?${qs.toString()}`);
    setYearOptions(mapYears(res));
  };

  // ---- branches + default branch ----
  useEffect(() => {
    const loadBranches = async () => {
      try {
        const [list, def] = await Promise.all([
          request("/branch"),
          request("/branch/default"),
        ]);
        const opts: Option[] = (list?.data ?? []).map((b: any) => ({
          value: String(b.fbrid),
          label: String(b.fbrname ?? ""),
        }));
        setBranchOptions(opts);

        const defId = String(def?.data ?? "");
        setBranch(opts.find((o) => o.value === defId) ?? opts[0] ?? null);
      } catch (e: any) {
        notify.error(e.message || "Failed to load branches.");
      }
    };
    loadBranches();
  }, []);

  // ---- years ----
  useEffect(() => {
    loadYears().catch((e) =>
      notify.error(e.message || "Failed to load years."),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // sync radio with the selected year's close status (only if the API sends one)
  useEffect(() => {
    const sel = yearOptions.find((o) => o.value === year);
    if (sel?.status) {
      setClosingType(
        sel.status === "Permanently Closed" ? "Final" : "Temporary",
      );
    }
  }, [year, yearOptions]);

  const buttonClass =
    "btn-style inline-flex h-[34px] min-w-[80px] items-center " +
    "justify-center rounded-[4px] border border-[#cfd7df] " +
    "bg-white px-4 text-[14px] text-[#344054] shadow-sm " +
    "hover:bg-[#f3f7f5] active:bg-[#e7eee9] disabled:opacity-60";

  const handleConfirm = async () => {
    if (companywise && !headOffice) {
      notify.warning(NO_HEAD_OFFICE);
      return;
    }
    if (!shownBranch) {
      notify.warning("Please select a branch.");
      return;
    }
    if (!year) {
      notify.warning("Please select a year to close.");
      return;
    }

    try {
      setLoading(true);

      // 1. validate (errors stop, warnings need confirmation)
      const qs = new URLSearchParams({
        brId: shownBranch.value,
        year,
        PstrCoID: companyId,
        PstrYear: loginYear,
        PstrUserID: userId,
      });
      const v = await request(`/year-close/validate?${qs.toString()}`);

      for (const w of v.warnings ?? []) {
        const ok = await confirm({
          title: "Finance Year Close",
          message: w,
          confirmLabel: "Yes",
          cancelLabel: "No",
        });
        if (!ok) return;
      }

      // 2. extra confirmation for final close
      if (closingType === "Final") {
        const ok = await confirm({
          title: "Finance Year Close",
          message:
            "This year will be closed Permanently. No more changes will be allowed after final year close. Are you sure to close Permanently?",
          confirmLabel: "Close",
          cancelLabel: "Cancel",
        });
        if (!ok) return;
      }

      // 3. apply
      const res = await request("/year-close/apply", {
        method: "POST",
        body: JSON.stringify({
          brId: shownBranch.value,
          year,
          closingMethod: closingType,
          PstrCoID: companyId,
          PstrYear: loginYear,
          PstrUserID: userId,
        }),
      });

      notify.success(res.message ?? "Year closed");
      onConfirm?.({ branch: shownBranch, year, closingType });

      await loadYears();
    } catch (e: any) {
      notify.error(e.message || "Year not closed, try again");
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setBranch(branchOptions[0] ?? null);
    setYear(loginYear);
    onCancel?.();
  };

  return (
    <div className="pt-6 flex min-h-full w-full items-start justify-center bg-white px-3 pb-3 sm:px-4 sm:pb-4">
      <div className="w-full max-w-[640px] bg-white">
        <main className="w-full border border-[#cfd7df] bg-white">
          {/* Header */}
          <Header Name="Finance Year Close" />

          {/* Form */}
          <section className="px-3 pb-3 pt-3 sm:px-3">
            {/* the two rows are on their own, so the Year Close Type panel (taller than both) cannot stretch the space between them */}
            <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
              <div className="grid grid-cols-1 items-start gap-x-2 gap-y-3.5 sm:grid-cols-[minmax(150px,max-content)_250px]">
                {/* Year to Close */}
                <label
                  htmlFor="year"
                  className="flex h-[30px] items-center text-[14px] text-[#405066] sm:justify-end"
                >
                  Year to Close :
                </label>

                <div className="w-27.5">
                  <CommonTableSelect
                    inputId="year"
                    options={yearOptions}
                    value={
                      yearOptions.find((option) => option.value === year) ?? null
                    }
                    onChange={(option) => {
                      setYear(option?.value ?? "");
                    }}
                    columns={[{ key: "label", label: "Year" }]}
                    showHeader={false}
                    width="110px"
                    menuWidth="110px"
                    placeholder=""
                    menuPortalTarget={
                      typeof document !== "undefined" ? document.body : undefined
                    }
                    noOptionsMessage={() => "No Year Found"}
                  />
                </div>

                {/* Year Closing Method: the company's own (Administration > Company), shown only */}
                <label
                  htmlFor="lkpYearClosingMethod"
                  className="flex h-[30px] items-center text-[14px] text-[#405066] sm:justify-end whitespace-nowrap"
                >
                  Year Closing Method :
                </label>

                <div className="min-w-0 w-[250px]">
                  <CommonTableSelect
                    inputId="lkpYearClosingMethod"
                    options={methodOptions}
                    value={methodOptions.find((o) => o.value === lkpYearClosingMethod) ?? null}
                    onChange={() => undefined}
                    columns={[{ key: "label", label: "Method" }]}
                    showHeader={false}
                    width="250px"
                    menuWidth="250px"
                    placeholder=""
                    isDisabled
                  />
                </div>

                {/* Branch */}
                <label
                  htmlFor="branch"
                  className="flex h-[30px] items-center text-[14px] text-[#405066] sm:justify-end whitespace-nowrap"
                >
                  Closing Entries To Branch :
                </label>

                <div className="min-w-0 w-[250px]">
                  <CommonTableSelect
                    inputId="branch"
                    options={branchOptions}
                    value={shownBranch}
                    onChange={(option) => {
                      setBranch(option);
                    }}
                    columns={branchColumns}
                    width="250px"
                    menuWidth="320px"
                    placeholder={companywise ? "" : "Select Branch"}
                    isDisabled={companywise}
                    filterOption={filterLabelOrValue}
                    menuPortalTarget={
                      typeof document !== "undefined" ? document.body : undefined
                    }
                    noOptionsMessage={() => "No Branch Found"}
                  />
                </div>
              </div>

              {/* Closing panel */}
              <fieldset className="w-37.5 shrink-0 rounded-[4px] border border-[#e0e5ea]">
                <legend className="px-2 text-[14px] text-[#405066]">
                  Year Close Type
                </legend>

                <div className="flex flex-col gap-2 px-3 pb-3 pt-1">
                  <label className="flex cursor-pointer items-center gap-2 text-[14px] text-[#344054]">
                    <input
                      type="radio"
                      name="closingType"
                      value="Temporary"
                      checked={closingType === "Temporary"}
                      onChange={() => {
                        setClosingType("Temporary");
                      }}
                      className="h-[13px] w-[13px] accent-[#64b77d]"
                    />
                    Temporary
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 text-[14px] text-[#344054]">
                    <input
                      type="radio"
                      name="closingType"
                      value="Final"
                      checked={closingType === "Final"}
                      onChange={() => {
                        setClosingType("Final");
                      }}
                      className="h-[13px] w-[13px] accent-[#64b77d]"
                    />
                    Final
                  </label>
                </div>
              </fieldset>
            </div>

            {/* Actions */}
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                id="btnOK"
                type="button"
                onClick={handleConfirm}
                disabled={loading}
                className={buttonClass}
              >
                <u>O</u>K
              </button>

              <button
                id="btnClear"
                type="button"
                onClick={handleClear}
                disabled={loading}
                className={buttonClass}
              >
                <u>C</u>lear
              </button>
            </div>
          </section>
        </main>
      </div>
      {dialog}
      {messageDialog}
    </div>
  );
};

export default FinanceYearClose;