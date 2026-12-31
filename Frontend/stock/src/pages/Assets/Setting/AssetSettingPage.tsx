import React, { useEffect, useRef, useState } from "react";

import Header from "../../../components/common/Header";
import "../../../components/Transaction/Receipt/save/commanReceipt.css";

import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";

import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../../components/common/CommonTableSelect";

dayjs.extend(customParseFormat);

type Option = TableSelectOption;

type AccountField =
  | "assetAccount"
  | "accumulatedDepreciationAccount"
  | "depreciationExpenseAccount";

type AssetSettingRow = { id: number } & Record<AccountField, Option | null>;

const DATE_FORMAT = "DD-MM-YYYY";

// ==================================================
// SAMPLE ACCOUNT OPTIONS
// Replace with API data
// ==================================================

const accountOptions: Option[] = [
  { value: "1001", label: "1001 - Fixed Assets", accountName: "Fixed Assets" },
  { value: "1002", label: "1002 - Furniture", accountName: "Furniture" },
  { value: "1003", label: "1003 - Computer Equipment", accountName: "Computer Equipment" },
  { value: "2001", label: "2001 - Accumulated Depreciation", accountName: "Accumulated Depreciation" },
  { value: "3001", label: "3001 - Depreciation Expense", accountName: "Depreciation Expense" },
];

const accountColumns = [
  { key: "accountName", label: "Account Name", width: "1fr" },
  { key: "value", label: "Account ID", width: "100px", align: "right" as const },
];

// The three account columns of the grid
const accountFields: { field: AccountField; inputId: string; title: string }[] = [
  { field: "assetAccount", inputId: "assetAccount", title: "Asset Account" },
  {
    field: "accumulatedDepreciationAccount",
    inputId: "accumulatedAccount",
    title: "Accumulated Depreciation Account",
  },
  {
    field: "depreciationExpenseAccount",
    inputId: "expenseAccount",
    title: "Depreciation Expense Account",
  },
];

// ==================================================
// DATE PICKER
// ==================================================

const AppDatePicker: React.FC<{
  id: string;
  value: string;
  onChange: (value: string) => void;
  yellow?: boolean;
}> = ({ id, value, onChange, yellow = false }) => (
  <LocalizationProvider dateAdapter={AdapterDayjs}>
    <DatePicker
      value={value ? dayjs(value, DATE_FORMAT) : null}
      onChange={(newValue) => {
        onChange(newValue?.isValid() ? newValue.format(DATE_FORMAT) : "");
      }}
      format={DATE_FORMAT}
      slotProps={{
        textField: { id, fullWidth: true },
        openPickerButton: { sx: { padding: "2px", margin: 0 } },
        inputAdornment: { sx: { margin: 0, padding: 0 } },
      }}
      sx={{
        width: "100%",
        "& .MuiPickersInputBase-root": {
          height: "30px",
          minHeight: "30px",
          borderRadius: "4px",
          backgroundColor: yellow ? "#ffffd9" : "#ffffff",
          fontSize: "14px",
          padding: 0,
        },
        "& .MuiPickersInputBase-sectionsContainer": {
          paddingLeft: "6px !important",
          marginBottom: "-5px !important",
        },
        "& .MuiPickersInputBase-sectionContent": {
          fontSize: "14px",
          color: "#172b43",
        },
        "& .MuiIconButton-root": {
          width: "20px",
          height: "20px",
          padding: "2px",
        },
        "& .MuiSvgIcon-root": { fontSize: "14px" },
        "& .MuiPickersOutlinedInput-notchedOutline": {
          borderColor: "#B7C7D7 !important",
        },
        "& .MuiPickersInputBase-root.Mui-focused .MuiPickersOutlinedInput-notchedOutline":
          {
            borderColor: "#91a7bb !important",
            borderWidth: "1px",
          },
      }}
    />
  </LocalizationProvider>
);

// ==================================================
// INITIAL ROWS
// ==================================================

const createRow = (id: number): AssetSettingRow => ({
  id,
  assetAccount: null,
  accumulatedDepreciationAccount: null,
  depreciationExpenseAccount: null,
});

const createInitialRows = (): AssetSettingRow[] =>
  Array.from({ length: 13 }, (_, index) => createRow(index + 1));

// ==================================================
// MAIN COMPONENT
// ==================================================

const AssetSettingPage: React.FC = () => {
  const [rows, setRows] = useState<AssetSettingRow[]>(createInitialRows);
  const [depreciationStartDate, setDepreciationStartDate] = useState("");
  const [depreciationGenStartDate, setDepreciationGenStartDate] = useState("");

  // Current row
  const [activeRow, setActiveRow] = useState<number>(1);
  // true while the current pointer press started in the table or one of its menus
  const pointerInTableRef = useRef(false);

  useEffect(() => {
    const handleOutsideClick = () => {
      if (pointerInTableRef.current) {
        pointerInTableRef.current = false;
        return;
      }
      setActiveRow(1);
    };

    document.addEventListener("pointerdown", handleOutsideClick);
    return () => document.removeEventListener("pointerdown", handleOutsideClick);
  }, []);

  // Update individual table cell
  const handleCellChange = (
    rowId: number,
    field: AccountField,
    value: Option | null,
  ) => {
    setRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, [field]: value } : row)),
    );
  };

  // Save
  const handleSave = () => {
    const data = {
      rows: rows.filter(
        (row) =>
          row.assetAccount ||
          row.accumulatedDepreciationAccount ||
          row.depreciationExpenseAccount,
      ),
      depreciationStartDate,
      depreciationGenStartDate,
    };

    console.log("Asset Setting:", data);
  };

  return (
    <div className="pt-6 min-h-full w-full bg-white px-1 pb-1 sm:px-2 sm:pb-2">
      <main className="receipt-screen mx-auto w-full max-w-275 overflow-hidden rounded-[3px] border border-[#91a7bb] bg-white shadow-sm">
        <Header Name="Map Asset Accounts" />

        <section className="px-2.5 pb-3 pt-2">
          {/* TABLE */}
          <div
            className="receipt-table-wrapper"
            onPointerDownCapture={() => {
              // also fires for the portaled menus, because React events bubble through portals
              pointerInTableRef.current = true;
            }}
          >
            <table className="receipt-table">
              <colgroup>
                <col style={{ width: "24px" }} />
                <col style={{ width: "33%" }} />
                <col style={{ width: "33%" }} />
                <col style={{ width: "33%" }} />
              </colgroup>

              <thead>
                <tr>
                  <th />
                  {accountFields.map(({ field, title }) => (
                    <th key={field} className="text-left">
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setActiveRow(row.id)}
                    className={activeRow === row.id ? "receipt-row-selected" : ""}
                  >
                    {/* ROW INDICATOR */}
                    <td className="serial-cell">
                      {activeRow === row.id ? "▶" : ""}
                    </td>

                    {accountFields.map(({ field, inputId }) => (
                      <td key={field}>
                        <CommonTableSelect
                          inputId={`${inputId}-${row.id}`}
                          options={accountOptions}
                          value={row[field]}
                          onChange={(option) =>
                            handleCellChange(row.id, field, option)
                          }
                          onMenuOpen={() => setActiveRow(row.id)}
                          showArrow={activeRow === row.id}
                          columns={accountColumns}
                          placeholder=""
                          width="100%"
                          menuWidth="450px"
                          menuMaxHeight="260px"
                          controlHeight={27}
                          controlFontSize="12px"
                          borderColor="transparent"
                          hoverBorderColor="transparent"
                          menuPlacement="auto"
                          menuPortalTarget={
                            typeof document !== "undefined"
                              ? document.body
                              : undefined
                          }
                          listLook="receipt"
                          valueKey="value"
                          isSearchable
                          isClearable={false}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* BOTTOM DATE SECTION */}
          <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid grid-cols-[165px_minmax(0,140px)] items-center gap-1">
              <label className="whitespace-nowrap text-[14px] text-[#172b43]">
                Depreciation Start Date :
              </label>

              {/* shifted right with relative/left (not margin) so the box keeps its 140px width */}
              <div className="relative left-2">
                <AppDatePicker
                  id="depreciationStartDate"
                  value={depreciationStartDate}
                  onChange={setDepreciationStartDate}
                />
              </div>
            </div>

            <div className="grid grid-cols-[200px_minmax(0,140px)] items-center gap-1">
              <label className="whitespace-nowrap text-[14px] text-[#172b43]">
                Depreciation Gen. Start Date :
              </label>

              <div className="relative left-2">
                <AppDatePicker
                  id="depreciationGenStartDate"
                  value={depreciationGenStartDate}
                  onChange={setDepreciationGenStartDate}
                  yellow
                />
              </div>
            </div>
          </div>

          {/* BUTTONS */}
          <div className="mt-4 flex justify-center gap-1">
            <button
              type="button"
              onClick={handleSave}
              className="h-9 w-20 min-w-20 btn-style whitespace-nowrap"
            >
              Save
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};

export default AssetSettingPage;