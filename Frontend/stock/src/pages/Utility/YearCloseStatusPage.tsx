import React, { useCallback, useEffect, useMemo, useState } from "react";
import Header from "../../components/common/Header";
import Select from "react-select";
import selectComponents from "../../components/sharecomponents/selectComponents";
import { useMessageModal } from "../../hooks/useMessageModal";

type Option = {
  value: string;
  label: string;
};

// same spelling as the DB / VB combo
const STATUSES = ["Open", "Temporarily Closed", "Permently Closed"] as const;
type StatusValue = (typeof STATUSES)[number];

type BranchStatus = {
  branchId: string;
  branch: string;
  status: StatusValue;
  userId: string;
  userDate: string;
  exists: boolean; // already saved in DB for this year
};

const MIN_ROWS = 8;
const DEFAULT_STATUS: StatusValue = "Open";

const API_URL = import.meta.env.VITE_API_URL ?? "";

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

const statusOptions: Option[] = STATUSES.map((s) => ({ value: s, label: s }));

const formatDate = (value: unknown) => {
  if (!value) return "";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
};

const selectClassNames = {
  control: ({
    isFocused,
    isDisabled,
  }: {
    isFocused: boolean;
    isDisabled: boolean;
  }) => `
    !min-h-[25px] !h-[30px] !rounded-[4px] !border
    !shadow-none !text-[13px]
    hover:!border-[#aab8c5]
    ${isDisabled ? "!bg-[#f6f8fa]" : "!bg-white"}
    ${isFocused ? "!border-[#91a7b9]" : "!border-[#cfd7df]"}
  `,

  valueContainer: () => "!h-[23px] !py-0 !px-[5px] !overflow-hidden",
  singleValue: () => "!m-0 !text-[13px] !text-[#24364d]",
  placeholder: () => "!m-0 !text-[13px] !text-[#7a8794]",
  input: () => "!m-0 !p-0 !text-[13px] !text-[#24364d]",
  indicatorsContainer: () => "!h-[23px]",
  dropdownIndicator: () => "!p-[3px] !text-[#657486]",
  indicatorSeparator: () => "!hidden",
  clearIndicator: () => "!p-[3px]",
  menu: () =>
    "!mt-[1px] !rounded-none !border !border-[#cfd7df] !z-[999999] !shadow-md",
  menuList: () => "!p-0 !max-h-[266px]",
  option: ({
    isFocused,
    isSelected,
  }: {
    isFocused: boolean;
    isSelected: boolean;
  }) => `
    !cursor-pointer !px-[6px] !py-[5px]
    !text-[13px] !text-[#24364d]
    ${isSelected ? "!bg-[#e7f7ed]" : isFocused ? "!bg-[#f2faf5]" : "!bg-white"}
  `,
};

// borderless variant for the grid cells
const TableselectClassNames = {
  ...selectClassNames,
  control: ({
    isFocused,
    isDisabled,
  }: {
    isFocused: boolean;
    isDisabled: boolean;
  }) => `
    !min-h-[25px] !h-[30px] !rounded-[4px] !border-none
    !shadow-none !text-[13px]
    hover:!border-[#aab8c5]
    ${isDisabled ? "!bg-[#f6f8fa]" : "!bg-white"}
    ${isFocused ? "!border-[#91a7b9]" : "!border-[#cfd7df]"}
  `,
};

const baseSelectProps = {
  isSearchable: false,
  isClearable: false,
  placeholder: "",
  menuPosition: "fixed" as const,
  menuPortalTarget:
    typeof document !== "undefined" ? document.body : undefined,
  styles: {
    menuPortal: (base: object) => ({ ...base, zIndex: 999999 }),
  },
};

const selectProps = { ...baseSelectProps, classNames: selectClassNames };
const TableselectProps = {
  ...baseSelectProps,
  classNames: TableselectClassNames,
};

const FieldLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex h-7.5 items-center justify-end bg-[#fafbfc] pr-3 text-[14px] text-[#405066]">
    {children}
  </div>
);

const cell = "h-[28px] border border-[#B7ECD0] px-2";

type YearCloseStatusPageProps = {
  onClose?: () => void;
};

const YearCloseStatusPage: React.FC<YearCloseStatusPageProps> = () => {
  const { notify, dialog: messageDialog } =
    useMessageModal("Year Close Status");

  const companyId = localStorage.getItem("PstrCoID") ?? "";
  const userId = localStorage.getItem("PstrUserID") ?? "";
  const loginYear = String(
    localStorage.getItem("PstrYear") ?? new Date().getFullYear(),
  );

  const [yearOptions, setYearOptions] = useState<Option[]>([]);
  const [branches, setBranches] = useState<Option[]>([]);
  const [year, setYear] = useState<Option | null>(null);

  const [savedRows, setSavedRows] = useState<BranchStatus[]>([]);
  const [rows, setRows] = useState<BranchStatus[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);

  // ---- lookups: years + branches (same endpoints as Finance Year Close) ----
  useEffect(() => {
    const loadLookups = async () => {
      try {
        const [yearRes, branchRes] = await Promise.all([
          request(`/years?${new URLSearchParams({ companyId }).toString()}`),
          request("/branch"),
        ]);

        const years: Option[] = (yearRes?.years ?? yearRes?.data ?? []).map(
          (y: any) => {
            const value = String(y.fYear ?? y.fyear ?? y.year);
            return { value, label: value };
          },
        );
        setYearOptions(years);

        setBranches(
          (branchRes?.data ?? []).map((b: any) => ({
            value: String(b.fbrid),
            label: String(b.fbrname ?? ""),
          })),
        );

        setYear(
          years.find((o) => o.value === loginYear) ?? years[0] ?? null,
        );
      } catch (e: any) {
        notify.error(e.message || "Failed to load years and branches.");
      }
    };
    loadLookups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- statuses for the selected year (all branches, saved ones filled in) ----
  const loadStatuses = useCallback(
    async (yearValue: string) => {
      try {
        setLoading(true);
        const res = await request(
          `/year-close-status?${new URLSearchParams({ year: yearValue }).toString()}`,
        );

        const byBranch = new Map<string, any>(
          (res?.data ?? []).map((r: any) => [String(r.branchId), r]),
        );

        const merged: BranchStatus[] = branches.map((b) => {
          const saved = byBranch.get(b.value);
          return {
            branchId: b.value,
            branch: b.label,
            status: (saved?.status as StatusValue) ?? DEFAULT_STATUS,
            userId: saved?.userId ?? "",
            userDate: formatDate(saved?.userDate),
            exists: Boolean(saved),
          };
        });

        setSavedRows(merged);
        setRows(merged.map((r) => ({ ...r })));
        setActiveIndex(0);
      } catch (e: any) {
        notify.error(e.message || "Failed to load year close status.");
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [branches],
  );

  useEffect(() => {
    if (year && branches.length) loadStatuses(year.value);
  }, [year, branches, loadStatuses]);

  const emptyCount = Math.max(0, MIN_ROWS - rows.length);

  const isChanged = (row: BranchStatus, index: number) =>
    row.status !== savedRows[index]?.status;

  const changedCount = useMemo(
    () => rows.filter((row, i) => isChanged(row, i)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, savedRows],
  );

  const handleStatusChange = (index: number, status: StatusValue) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;

        const original = savedRows[index];

        // back to the saved value -> restore original user / date
        if (original && status === original.status) return { ...original };

        return { ...row, status, userId, userDate: formatDate(new Date()) };
      }),
    );
  };

  const handleSave = async () => {
    if (!year) {
      notify.warning("Please select an 'Year'");
      return;
    }

    // send rows already in DB (so they are not deleted) + rows changed now
    const payload = rows
      .filter((row, i) => row.exists || isChanged(row, i))
      .map((row) => ({ branchId: row.branchId, status: row.status }));

    try {
      setLoading(true);
      const res = await request("/year-close-status", {
        method: "PUT",
        body: JSON.stringify({ year: Number(year.value), rows: payload }),
      });
      notify.success(res.message ?? "Saved");
      await loadStatuses(year.value);
    } catch (e: any) {
      notify.error(e.message || "Not Saved, try again");
    } finally {
      setLoading(false);
    }
  };


  return (
    <div className="pt-6 flex min-h-screen w-full items-start justify-center bg-white px-4 pb-4">
      <div className="min-h-fit w-205 max-w-full bg-white p-0">
        <main className="w-full overflow-hidden border border-[#d5dce2] bg-white">
          <Header Name="Year Close Status" />

          <section className="px-3 pb-3 pt-3">
            {/* Year */}
            <div className="flex items-center gap-3">
              <FieldLabel>Year :</FieldLabel>

              <div className="w-35">
                <Select<Option, false>
                  inputId="lkpYear"
                  instanceId="lkpYear"
                  components={selectComponents}
                  options={yearOptions}
                  value={year}
                  onChange={(option) => setYear(option)}
                  isDisabled={loading}
                  {...selectProps}
                />
              </div>
            </div>

            {/* Branch Status Grid */}
            <div className="mt-3 h-65.4 overflow-auto border border-[#B7ECD0] bg-white">
              <table className="w-full table-fixed border-collapse text-[12px] text-[#24364d]">
                <colgroup>
                  <col className="w-5.5" />
                  <col className="w-57.5" />
                  <col className="w-35" />
                  <col className="w-50" />
                  <col />
                </colgroup>

                <thead className="sticky top-0 z-0">
                  <tr className="bg-[#EEFBF4] text-[#405066]">
                    <th className="h-7 border border-[#B7ECD0]" />
                    <th className="h-7 border border-[#B7ECD0] px-2 text-left font-normal">
                      Branch
                    </th>
                    <th className="h-7 border border-[#B7ECD0] px-2 text-left font-normal">
                      Status
                    </th>
                    <th className="h-7 border border-[#B7ECD0] px-2 text-left font-normal">
                      User ID
                    </th>
                    <th className="h-7 border border-[#B7ECD0] px-2 text-left font-normal">
                      User Date
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {rows.map((row, index) => {
                    const active = index === activeIndex;
                    const changed = isChanged(row, index);

                    return (
                      <tr
                        key={row.branchId}
                        onClick={() => setActiveIndex(index)}
                        className="bg-white"
                      >
                        <td className="h-7 border border-[#B7ECD0] bg-[#fafbfc] text-center text-[8px] text-[#405066]">
                          {active ? "▶" : ""}
                        </td>

                        <td className={cell}>{row.branch}</td>

                        <td
                          className={`border border-[#B7ECD0] p-0 ${changed ? "bg-[#f2faf5]" : ""
                            }`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Select<Option, false>
                            aria-label={`Status for ${row.branch}`}
                            inputId={`status-${index}`}
                            instanceId={`status-${index}`}
                            components={selectComponents}
                            options={statusOptions}
                            value={
                              statusOptions.find(
                                (option) => option.value === row.status,
                              ) ?? null
                            }
                            onFocus={() => setActiveIndex(index)}
                            onChange={(option) => {
                              if (option) {
                                handleStatusChange(
                                  index,
                                  option.value as StatusValue,
                                );
                              }
                            }}
                            isDisabled={loading}
                            {...TableselectProps}
                          />
                        </td>

                        <td className={cell}>{row.userId}</td>
                        <td className={cell}>{row.userDate}</td>
                      </tr>
                    );
                  })}

                  {/* Empty filler rows */}
                  {Array.from({ length: emptyCount }, (_, index) => (
                    <tr key={`empty-${index}`} className="bg-white">
                      <td className="h-7 border border-[#B7ECD0] bg-[#fafbfc]" />
                      <td className={cell} />
                      <td className={cell} />
                      <td className={cell} />
                      <td className={cell} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Actions */}
            <div className="mt-5 flex justify-center gap-3">
              <button
                id="btnSave"
                type="button"
                onClick={handleSave}
                disabled={loading || changedCount === 0}
                className="btn-style disabled:cursor-not-allowed disabled:opacity-60"
              >
                <u>S</u>ave
              </button>

              {/* <button
                id="btnCancel"
                type="button"
                onClick={handleCancel}
                disabled={loading}
                className="btn-style"
              >
                <u>C</u>ancel
              </button> */}
            </div>
          </section>
        </main>
      </div>
      {messageDialog}
    </div>
  );
};

export default YearCloseStatusPage;