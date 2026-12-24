import React, { useEffect, useState } from "react";
import Select from "react-select";
import Header from "../../components/common/Header";
import selectComponents from "../../components/sharecomponents/selectComponents";
import { useMessageModal } from "../../hooks/useMessageModal";

type Option = { value: string; label: string };

type Company = { id: string; name: string };

// const MIN_ROWS = 9;

/* Replace these with data from your API */
const companies: Company[] = [{ id: "1", name: "GREEN SPECTRA" }];

const selectClassNames = {
  control: ({
    isFocused,
    isDisabled,
  }: {
    isFocused: boolean;
    isDisabled: boolean;
  }) => `
    !min-h-[25px] !h-[30px] !rounded-[4px] !border !shadow-none !text-[13px]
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
    !cursor-pointer !px-[6px] !py-[5px] !text-[13px] !text-[#24364d]
    ${isSelected ? "!bg-[#e7f7ed]" : isFocused ? "!bg-[#f2faf5]" : "!bg-white"}
  `,
};

const selectProps = {
  isSearchable: false,
  isClearable: false,
  placeholder: "",
  classNames: selectClassNames,
  menuPosition: "fixed" as const,
  menuPortalTarget: typeof document !== "undefined" ? document.body : undefined,
};

const FieldLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex h-7.5 items-center justify-end  bg-[#fafbfc] pr-3 text-[14px] ">
    {children}
  </div>
);

type ChangeLoginYearProps = {
  title?: string; // window title, defaults to the selected company name
  onSelect?: (company: Company, year: string) => void;
  onClose?: () => void;
};

const ChangeLoginYear: React.FC<ChangeLoginYearProps> = ({
  onSelect,
}) => {
  const { notify } = useMessageModal("Change Login Year");
  const [yearOptions, setYearOptions] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId] = useState<string | null>(
    companies[0]?.id ?? null,
  );
  const [year, setYear] = useState<Option | null>(null);

  const selectedCompany = companies.find((c) => c.id === selectedId) ?? null;
  //   const emptyCount = Math.max(0, MIN_ROWS - companies.length);

  useEffect(() => {
    let active = true;

    const loadYears = async () => {
      const companyId = localStorage.getItem("PstrCoID")?.trim();
      if (!companyId) {
        setError("Company ID is missing. Please sign in again.");
        setLoading(false);
        return;
      }

      try {
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/ChangeLoginYear/years/${encodeURIComponent(companyId)}`,
          { credentials: "include" },
        );
        const result: {
          years?: (string | number)[];
          selectedYear?: string | number | null;
          error?: string;
        } = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Unable to load years.");
        }

        const options = (result.years ?? []).map((value) => ({
          value: String(value),
          label: String(value),
        }));
        const storedYear = localStorage.getItem("PstrYear");
        const initialYear = options.find((option) => option.value === storedYear)
          ?? options.find((option) => option.value === String(result.selectedYear))
          ?? options[0]
          ?? null;

        if (active) {
          setYearOptions(options);
          setYear(initialYear);
          if (options.length === 0) setError("No years are available for this company.");
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load years.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadYears();
    return () => {
      active = false;
    };
  }, []);

  const handleOk = async () => {
    if (!selectedCompany || !year) return;
    const previousYear = localStorage.getItem("PstrYear");
    localStorage.setItem("PstrYear", year.value);
    if (previousYear !== year.value) {
      // user audit: sent before the message, as its OK reloads the page. A failed audit does not stop the change.
      await fetch(`${import.meta.env.VITE_API_URL}/ChangeLoginYear/audit`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ PstrYear: previousYear, lkpYear: year.value }),
      }).catch(() => {});

      window.dispatchEvent(
        new CustomEvent("pstr-year-changed", {
          detail: { year: year.value },
        }),
      );
      notify.success("Year changed successfully", () => {
        window.location.reload();
      });
    }
    onSelect?.(selectedCompany, year.value);
  };

  return (
    <div className="pt-6 flex min-h-full w-full items-start justify-center bg-white px-4 pb-4">
      <div className="min-h-fit w-80 max-w-full bg-white p-0">
        <main className="w-full overflow-hidden border border-gray-400 bg-white">
          <Header Name="Change Login Year" />

          <section className="px-3.5 pb-6 pt-3">
            {/* Company grid */}
            {/* <div
              tabIndex={0}
              onKeyDown={handleGridKeyDown}
              className="h-[250px] overflow-auto border border-[#B7ECD0] bg-white outline-none focus:border-[#91a7b9]"
            >
              <table className="w-full table-fixed border-collapse text-[12px] text-[#24364d]">
                <colgroup>
                  <col className="w-[22px]" />
                  <col />
                </colgroup>
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#E7F7ED] text-[#405066]">
                    <th className="h-[28px] border border-[#B7ECD0]" />
                    <th className="h-[28px] border border-[#B7ECD0] px-2 text-left font-normal">
                      Company Name
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {companies.map((company) => {
                    const active = company.id === selectedId;
                    return (
                      <tr
                        key={company.id}
                        onClick={() => setSelectedId(company.id)}
                        onDoubleClick={handleOk}
                        className={`cursor-pointer ${active ? "bg-white" : "bg-white"}`}
                      >
                        <td className="h-[28px] border border-[#B7ECD0] bg-[#fafbfc] text-center text-[8px] text-[#405066]">
                          {active ? "▶" : ""}
                        </td>
                        <td className="h-[28px] border border-[#B7ECD0] px-2">
                          {company.name}
                        </td>
                      </tr>
                    );
                  })}

                 
                  {Array.from({ length: emptyCount }).map((_, index) => (
                    <tr key={`empty-${index}`} className="bg-white">
                      <td className="h-[28px] border border-[#B7ECD0] bg-[#fafbfc]" />
                      <td className="h-[28px] border border-[#B7ECD0]" />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div> */}

            {/* Year + actions */}
            <div className="mt-4 flex flex-wrap flex-col items-center justify-between gap-3">
              <div className="flex items-start gap-3 justify-start " >
                <FieldLabel>Year :</FieldLabel>
                <div className="w-40">
                  <Select
                    inputId="lkpYear"
                    instanceId="lkpYear"
                    options={yearOptions}
                    components={selectComponents}
                    value={year}
                    onChange={setYear}
                    isLoading={loading}
                    isDisabled={loading || yearOptions.length === 0}
                    {...selectProps}
                  />
                </div>
              </div>

              {error && <p className="text-[12px] text-red-600">{error}</p>}

              <div className="flex gap-3">
                <button
                  id="btnOK"
                  type="button"
                  onClick={handleOk}
                  disabled={loading || !selectedCompany || !year}
                  className="btn-style disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <u>O</u>K
                </button>
                {/* <button
                  id="btnClose"
                  type="button"
                  onClick={handleClose}
                  className="btn-style"
                >
                  <u>C</u>lose
                </button> */}
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
};

export default ChangeLoginYear;