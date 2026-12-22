import { useEffect, useMemo, useState } from "react";
import Header from "../../components/common/Header";
import Select from "react-select";
import type { SelectOption } from "../../types/receiptypes";
import { useEnterAsTab } from "../../hooks/useEnterAsTab";
import { useCtrlShortcuts } from "../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../hooks/useButtonPermissions";
import { useGridCellFocus } from "../../hooks/useGridCellFocus";
import { useMessageModal } from "../../hooks/useMessageModal";
import TransactionActions from "../../components/common/TransactionActions";
import { useAdvanceAfterSelect } from "../../hooks/useAdvanceAfterSelect";
import { useInitialFocus } from "../../hooks/useInitialFocus";
import {
  makeNameIdMenuComponents,
  branchMenuStyles,
} from "../../components/BranchSelect/branchSelectParts";

// Company list: "Company | ID", same layout as the Branch dropdown.
const companyMenuComponents = makeNameIdMenuComponents("Company");

interface CompanyOption {
  lkpCoID: string;
  txtCoName: string;
}

/* =========================================================
   SELECT STYLING — same look as the Branch select on
   Transaction/Receipt (ReceitComp.tsx selectStylesLocal)
========================================================= */

const companySelectStyles = {
  control: (base: any, state: any) => ({
    ...base,
    minHeight: "30px",
    height: "30px",
    // the cursor in the box: the same mint line as the text boxes of the form (.input-style:focus in index.css)
    border: `1px solid ${state.isFocused ? "#9fdfbc" : "#d1d5db"}`,
    borderRadius: "4px",
    boxShadow: state.isFocused ? "0 0 0 1px #9fdfbc" : "none",
    backgroundColor: state.isFocused ? "#eefbf4" : "#ffffff",
    fontSize: "14px",
    cursor: "pointer",

    "&:hover": {
      borderColor: "#9fdfbc",
    },
  }),

  valueContainer: (base: any) => ({
    ...base,
    height: "23px",
    minHeight: "23px",
    padding: "0 6px",
  }),

  singleValue: (base: any) => ({
    ...base,
    margin: 0,
    color: "#374151",
    fontSize: "14px",
  }),

  placeholder: (base: any) => ({
    ...base,
    margin: 0,
    color: "#808080",
    fontSize: "14px",
  }),

  input: (base: any) => ({
    ...base,
    margin: 0,
    padding: 0,
    fontSize: "14px",
    color: "#374151",
  }),

  indicatorsContainer: (base: any) => ({
    ...base,
    height: "23px",
  }),

  dropdownIndicator: (base: any) => ({
    ...base,
    color: "#aeb8c2",
    padding: "4px",

    "&:hover": {
      color: "#808080",
    },
  }),

  indicatorSeparator: () => ({
    display: "none",
  }),

  clearIndicator: (base: any) => ({
    ...base,
    color: "#aeb8c2",
    padding: "4px",

    "&:hover": {
      color: "#808080",
    },
  }),

  menu: (base: any) => ({
    ...base,
    fontSize: "14px",
    zIndex: 100,
    marginTop: "2px",
    borderRadius: "4px",
    overflow: "hidden",
  }),

  menuList: (base: any) => ({
    ...base,
    padding: "3px 0",
    maxHeight: "272px",
    overflowY: "auto",
  }),

  option: (base: any, state: any) => ({
    ...base,
    fontSize: "14px",
    cursor: "pointer",

    backgroundColor:
      state.isSelected || state.isFocused ? "#eefbf4" : "#ffffff",

    color: "#344054",
    padding: "7px 10px",

    "&:active": {
      backgroundColor: "#dff5e9",
    },
  }),
};

const companyFilterOption = (
  option: { label: string; value: string; data: SelectOption },
  inputValue: string
) => {
  const search = inputValue.toLowerCase().trim();

  if (!search) {
    return true;
  }

  return (
    option.data.label.toLowerCase().includes(search) ||
    option.data.value.toLowerCase().includes(search)
  );
};

interface AuditorFormData {
  txtAuditorName: string;
  txtAuditorEmail: string;
}

const emptyFormData: AuditorFormData = {
  txtAuditorName: "",
  txtAuditorEmail: "",
};

const AUDITOR_NAME_MAX = 100;
const AUDITOR_EMAIL_MAX = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// dbo.tblmenu fmenuid for the Set Auditor Info page (mnuSetAuditorInfo).
const MENU_ID = "9117";

const API = import.meta.env.VITE_API_URL;

const SetAuditorInfo = () => {
  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  const { notify, dialog: messageDialog } = useMessageModal("Set Auditor Info");
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();

  // the company list has been asked for (found or not): the cursor can start
  const [companyListLoaded, setCompanyListLoaded] = useState(false);

  const [companyOptions, setCompanyOptions] = useState<CompanyOption[]>([]);
  const [lkpCoName, setLkpCoName] = useState("");
  // forces the auditor details to be loaded again (used by Clear)
  const [reloadKey, setReloadKey] = useState(0);
  const [formData, setFormData] = useState<AuditorFormData>(emptyFormData);

  const companySelectOptions = useMemo<SelectOption[]>(
    () =>
      companyOptions.map((company) => ({
        value: company.lkpCoID,
        label: company.txtCoName,
      })),
    [companyOptions]
  );

  const selectedCompanyOption =
    companySelectOptions.find((option) => option.value === lkpCoName) || null;

  const handleFieldChange = (field: keyof AuditorFormData, value: string) => {
    setFormData((current) => ({ ...current, [field]: value }));
  };

  /* =======================================================
     LOAD COMPANY LIST (the same endpoint as Set Company Info)
  ======================================================= */

  useEffect(() => {
    const loadCompanyList = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("Company ID not found. Please log in again.");
          return;
        }

        const response = await fetch(
          `${API}/CompanyInfo/getCompanyList?PstrCoID=${encodeURIComponent(PstrCoID)}`
        );

        if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);

        const result = await response.json();

        if (!result.success) {
          console.error("getCompanyList failed:", result.message);
          return;
        }

        const companies: CompanyOption[] = result.data || [];
        setCompanyOptions(companies);

        // preselect the logged-in company; the effect below then fills the form
        if (companies.some((company) => company.lkpCoID === PstrCoID)) {
          setLkpCoName(PstrCoID);
        }
      } catch (error) {
        console.error("getCompanyList error:", error);
      } finally {
        setCompanyListLoaded(true);
      }
    };

    loadCompanyList();
  }, []);

  /* =======================================================
     FILL THE TWO BOXES WHEN A COMPANY IS SELECTED
     (no auditor saved yet = empty boxes)
  ======================================================= */

  useEffect(() => {
    if (!lkpCoName) {
      setFormData(emptyFormData);
      return;
    }

    let cancelled = false;

    const loadAuditorInfo = async () => {
      try {
        const response = await fetch(`${API}/AuditorInfo/getAuditorInfo`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lkpCoName }),
        });

        const result = await response.json();
        if (cancelled) return;

        if (!response.ok || !result.success || !result.data) {
          console.error("getAuditorInfo failed:", result.message);
          setFormData(emptyFormData);
          return;
        }

        setFormData({
          txtAuditorName: result.data.auditorName || "",
          txtAuditorEmail: result.data.auditorEmail || "",
        });
      } catch (error) {
        console.error("getAuditorInfo error:", error);
        if (!cancelled) setFormData(emptyFormData);
      }
    };

    loadAuditorInfo();

    return () => {
      cancelled = true;
    };
  }, [lkpCoName, reloadKey]);

  /* =======================================================
     SAVE
  ======================================================= */

  // Runs before every Save: shows the message, moves the cursor to the field
  // and returns false as soon as ONE rule fails.
  const validateMe = (): boolean => {
    const fail = (message: string, fieldId: string): boolean => {
      notify.warning(message);
      document.getElementById(fieldId)?.focus();
      return false;
    };

    if (!lkpCoName) {
      return fail("Please select a 'Company'", "lkpCoName");
    }

    const email = formData.txtAuditorEmail.trim();
    if (email && !EMAIL_RE.test(email)) {
      return fail("Please enter a valid 'Auditor Email'", "txtAuditorEmail");
    }

    return true;
  };

  // works with the MODIFY right (letter M of the menu's buttons)
  const handleSave = async () => {
    if (!perms.modify) {
      notify.error("You do not have permission to Save.");
      return;
    }

    if (!validateMe()) return;

    try {
      const response = await fetch(`${API}/AuditorInfo/saveAuditorInfo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lkpCoName,
          txtAuditorName: formData.txtAuditorName.trim(),
          txtAuditorEmail: formData.txtAuditorEmail.trim(),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not saved, try again");
        if (result.field) document.getElementById(result.field)?.focus();
        return;
      }

      notify.success("Saved Successfully");
    } catch (error) {
      console.error("saveAuditorInfo error:", error);
      notify.error("Cannot connect to Auditor Info API.");
    }
  };

  /* =======================================================
     CLEAR FORM
  ======================================================= */

  const handleClear = () => {
    // back to the page-open state: the logged-in company, reloaded
    setLkpCoName(localStorage.getItem("PstrCoID") ?? "");
    setFormData(emptyFormData);
    setReloadKey((previous) => previous + 1);
  };

  // the cursor starts on the Company Name box
  useInitialFocus(companyListLoaded, "lkpCoName");

  useCtrlShortcuts({
    s: handleSave,
  });

  return (
    <div
      onKeyDown={handleEnterAsTab}
      className="pt-6 flex min-h-screen w-full items-start justify-center bg-white"
    >
      {messageDialog}
      <div className="w-[870px] overflow-hidden border border-slate-400 bg-white shadow-sm">

        <Header Name="Set Auditor Info." />

        {/* Form */}
        <div className="p-3">

          {/* Company Name */}
          <div className="grid grid-cols-[195px_1fr] items-center mb-[8px]">
            <label
              htmlFor="lkpCoName"
              className="relative pr-3 text-right text-[14px] text-gray-600"
            >
              <span className="absolute right-[15px] -top-0.5 h-[4px] w-[4px] text-red-500">*</span>
              Company Name :
            </label>

            <div
              className={`relative ${cellFocusClass}`}
              onKeyDown={(event) => advanceOnEnter(event)}
            >
              <Select<SelectOption, false>
                inputId="lkpCoName"
                name="lkpCoName"
                value={selectedCompanyOption}
                onChange={(option) => {
                  setLkpCoName(option?.value || "");

                  // a company chosen: on to the next box
                  if (option) advanceAfterPick("lkpCoName");
                }}
                options={companySelectOptions}
                filterOption={companyFilterOption}
                styles={{ ...companySelectStyles, ...branchMenuStyles }}
                components={companyMenuComponents}
                placeholder="Select"
                isSearchable
                isClearable={false}
                noOptionsMessage={() => "No Company Found"}
              />
            </div>
          </div>

          <div className="grid grid-cols-[195px_1fr] items-center mb-[8px]">
            <label
              htmlFor="txtAuditorName"
              className="relative pr-3 text-right text-[14px] text-gray-600"
            >
              Auditor Name :
            </label>

            <div className="relative">
              <div className={`w-full ${cellFocusClass}`}>
                <input
                  id="txtAuditorName"
                  maxLength={AUDITOR_NAME_MAX}
                  name="txtAuditorName"
                  type="text"
                  autoComplete="off"
                  value={formData.txtAuditorName}
                  onFocus={selectOnFocus}
                  onChange={(event) =>
                    handleFieldChange("txtAuditorName", event.target.value)
                  }
                  className="w-full input-style"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-[195px_1fr] items-center mb-[8px]">
            <label
              htmlFor="txtAuditorEmail"
              className="relative pr-3 text-right text-[14px] text-gray-600"
            >
              Auditor Email :
            </label>

            <div className="relative">
              <div className={`w-[50%] ${cellFocusClass}`}>
                <input
                  id="txtAuditorEmail"
                  maxLength={AUDITOR_EMAIL_MAX}
                  name="txtAuditorEmail"
                  type="email"
                  autoComplete="off"
                  value={formData.txtAuditorEmail}
                  onFocus={selectOnFocus}
                  onChange={(event) =>
                    handleFieldChange("txtAuditorEmail", event.target.value)
                  }
                  className="w-full input-style"
                />
              </div>
            </div>
          </div>

          {/* ================= BUTTONS ================= */}
          <TransactionActions
            className="mt-[14px] flex justify-center gap-3"
            actions={[
              {
                id: "btnSave",
                label: "Save",
                underlineIndex: 0,
                onClick: handleSave,
                disabled: !perms.modify,
              },
              { id: "btnClear", label: "Clear", onClick: handleClear },
            ]}
          />

        </div>
      </div>
    </div>
  );
};

export default SetAuditorInfo;
