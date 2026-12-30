import React, { useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";

import Header from "../../../components/common/Header";
import TransactionActions from "../../../components/common/TransactionActions";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import "../../../components/Transaction/Receipt/save/commanReceipt.css";

import CommonTableSelect, {
  type TableSelectOption,
} from "../../../components/common/CommonTableSelect";

import CustomLinkedPairSelect, {
  type PairSelectOption,
} from "../../../components/common/CustomLinkedPairSelect";

import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
dayjs.extend(customParseFormat);

// ==================================================
// TYPES
// ==================================================

type Option = {
  value: string;
  label: string;
};

type BeginningBalanceRow = {
  id: number;
  lkpAssetID: Option | null;
  lkpAssetName: Option | null;
  ccId: string;
  purchasePrice: string;
  accumulatedDepreciation: string;
};

// ==================================================
// CONSTANTS
// ==================================================

const DATE_FORMAT = "DD-MM-YYYY";

const branchOptions: TableSelectOption[] = [
  { value: "JD", label: "JEDDAH", id: "JD" },
  { value: "RH", label: "RIYADH", id: "RH" },
];

const branchColumns = [
  { key: "label", label: "Branch", width: "1fr" },
  { key: "id", label: "ID", width: "70px", align: "right" as const },
];

// ==================================================
// ACCOUNT OPTIONS
// Replace with API data
// ==================================================

const accountIdOptions: Option[] = [
  { value: "1001", label: "1001" },
  { value: "1002", label: "1002" },
  { value: "1003", label: "1003" },
];

const accountNameOptions: Option[] = [
  { value: "1001", label: "Fixed Assets Account" },
  { value: "1002", label: "Furniture Account" },
  { value: "1003", label: "Equipment Account" },
];

const createPairOptions = (
  ids: Option[],
  names: Option[],
): PairSelectOption[] =>
  ids.map((item) => ({
    value: item.value,
    firstLabel: item.label,
    secondLabel:
      names.find((name) => name.value === item.value)?.label ?? "",
  }));

const accountPairOptions = createPairOptions(
  accountIdOptions,
  accountNameOptions,
);

// ==================================================
// ITEM OPTIONS
// ==================================================

const itemOptions: Option[] = [
  { value: "IT001", label: "IT001" },
  { value: "IT002", label: "IT002" },
  { value: "IT003", label: "IT003" },
  { value: "IT004", label: "IT004" },
];

const lkpAssetNameLabels: Record<string, string> = {
  IT001: "Computer",
  IT002: "Printer",
  IT003: "Office Furniture",
  IT004: "Air Conditioner",
};

const itemTableOptions: TableSelectOption[] = itemOptions.map((item) => ({
  value: item.value,
  label: lkpAssetNameLabels[item.value] ?? "",
  id: item.value,
  name: lkpAssetNameLabels[item.value] ?? "",
}));

// ==================================================
// COST CENTER OPTIONS
// ==================================================

const costCenterOptions: TableSelectOption[] = [
  { value: "CC1", label: "CC1", id: "CC1", name: "MAIN COST CENTER" },
  { value: "CC2", label: "CC2", id: "CC2", name: "SALES COST CENTER" },
  { value: "CC3", label: "CC3", id: "CC3", name: "ADMIN COST CENTER" },
];

// ==================================================
// INITIAL ROWS
// ==================================================

const createRows = (): BeginningBalanceRow[] =>
  Array.from({ length: 12 }, (_, index) => ({
    id: index + 1,
    lkpAssetID: null,
    lkpAssetName: null,
    ccId: "",
    purchasePrice: "",
    accumulatedDepreciation: "",
  }));

// ==================================================
// DATE PICKER
// ==================================================

const AppDatePicker: React.FC<{
  id: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ id, value, onChange }) => (
  <LocalizationProvider dateAdapter={AdapterDayjs}>
    <DatePicker
      value={value ? dayjs(value, DATE_FORMAT) : null}
      onChange={(newValue) => {
        onChange(
          newValue?.isValid()
            ? newValue.format(DATE_FORMAT)
            : "",
        );
      }}
      format={DATE_FORMAT}
      slotProps={{
        textField: {
          id,
          fullWidth: true,
        },
        openPickerButton: {
          sx: { padding: "2px", margin: 0 },
        },
        inputAdornment: {
          sx: { padding: 0, margin: 0 },
        },
      }}
      sx={{
        width: "100%",
        "& .MuiPickersInputBase-root": {
          height: "30px",
          minHeight: "30px",
          borderRadius: "4px",
          backgroundColor: "#fff",
          fontSize: "14px",
          padding: 0,
        },
        "& .MuiPickersInputBase-sectionsContainer": {
          paddingLeft: "6px !important",
          paddingRight: "0px !important",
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
        "& .MuiSvgIcon-root": {
          fontSize: "14px",
        },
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
// MAIN COMPONENT
// ==================================================

const DepreciationBeginningBalancePage: React.FC = () => {

  // Account selections

  const [assetAccount, setAssetAccount] =
    useState<Option | null>(null);

  const [accumulatedAccount, setAccumulatedAccount] =
    useState<Option | null>(null);

  const [expenseAccount, setExpenseAccount] =
    useState<Option | null>(null);

  // Branch

  const [branch, setBranch] =
    useState<TableSelectOption | null>(branchOptions[0]);

  // Date

  const [date, setDate] = useState("");

  // Table

  const [rows, setRows] = useState<BeginningBalanceRow[]>(
    createRows,
  );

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

  // Enter moves to the next field like the Tab key (the same on every screen)
  const enterAsTab = useEnterAsTab();

  // ==================================================
  // TABLE UPDATE
  // ==================================================

  const handleItemChange = (
    rowId: number,
    option: TableSelectOption | null,
  ) => {
    const lkpAssetID =
      option
        ? { value: option.value, label: option.value }
        : null;
    const lkpAssetName =
      option
        ? { value: option.value, label: option.label }
        : null;

    setRows((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              lkpAssetID,
              lkpAssetName,
            }
          : row,
      ),
    );
  };

  const handleRowChange = (
    rowId: number,
    field: "ccId" | "purchasePrice" | "accumulatedDepreciation",
    value: string,
  ) => {
    setRows((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? { ...row, [field]: value }
          : row,
      ),
    );
  };

  // ==================================================
  // TOTALS
  // ==================================================

  const totalPurchasePrice = rows.reduce(
    (total, row) => total + (Number(row.purchasePrice) || 0),
    0,
  );

  const totalAccumulatedDepreciation = rows.reduce(
    (total, row) =>
      total + (Number(row.accumulatedDepreciation) || 0),
    0,
  );

  // ==================================================
  // ADD ROW
  // ==================================================
  //@ts-ignore
  const handleAddRow = () => {
    setRows((prev) => {
      const nextId = Math.max(0, ...prev.map((row) => row.id)) + 1;

      return [
        ...prev,
        {
          id: nextId,
          lkpAssetID: null,
          lkpAssetName: null,
          ccId: "",
          purchasePrice: "",
          accumulatedDepreciation: "",
        },
      ];
    });
  };

  // ==================================================
  // SAVE
  // ==================================================

  const handleSave = () => {
    const data = {
      assetAccount,
      branch,
      date,
      accumulatedAccount,
      expenseAccount,
      rows: rows.filter(
        (row) =>
          row.lkpAssetID ||
          row.ccId ||
          row.purchasePrice ||
          row.accumulatedDepreciation,
      ),
      totalPurchasePrice,
      totalAccumulatedDepreciation,
    };

    console.log("Depreciation Beginning Balance:", data);
  };

  // ==================================================
  // PRINT
  // ==================================================

  const handlePrint = () => {
    console.log("Print Depreciation Beginning Balance");
  };

  // ==================================================
  // POST
  // ==================================================

  const handlePost = () => {
    console.log("Post Depreciation Beginning Balance");
  };

  // ==================================================
  // CANCEL
  // ==================================================

  const handleCancel = () => {
    setAssetAccount(null);
    setAccumulatedAccount(null);
    setExpenseAccount(null);
    setBranch(branchOptions[0]);
    setDate("");
    setRows(createRows());
    setActiveRow(1);
  };

  // The keys of the Payment / Receipt screens: Ctrl+S Save, Ctrl+P Print, Ctrl+O Post
  useCtrlShortcuts({ s: handleSave, p: handlePrint, o: handlePost });

  // ==================================================
  // UI
  // ==================================================

  return (
    // the frame of the Receipt screen: the grey page and the square window with the grey border
    <div
      onKeyDown={enterAsTab}
      className="pt-6 min-h-fit bg-slate-100 px-5 pb-2 flex flex-col justify-start items-center gap-2.5"
    >
      <div className="receipt-screen mx-auto max-w-300 min-w-300 border border-gray-400 bg-white">

        <Header Name="Depreciation Beginning Balance" />

        {/* =====================================================
            FORM - the spacing of the Receipt form: 20 px at the sides, 8 px between the rows, a 192 px label and
            an 8 px gap
        ===================================================== */}

        <div className="px-1 pt-3  pb-2 -ml-6 relative">

          {/* ASSET ACCOUNT */}

          <div className="mb-2 flex items-center gap-2 ml-4">
            <label className="w-48 text-right text-[14px] whitespace-nowrap">
              Asset Account :
            </label>

            <CustomLinkedPairSelect
              firstInputId="lkpAssetAccountId"
              secondInputId="lkpAssetAccountName"
              options={accountPairOptions}
              firstValue={assetAccount?.value ?? null}
              secondValue={assetAccount?.value ?? null}
              firstHeader="Account ID"
              secondHeader="Account Name"
              firstWidth={140}
              secondWidth={510}
              gap={4}
              listLook="receipt"
              headerFontSize="12px"
              menuZIndex={99999}
              onChange={(option) => {
                setAssetAccount(
                  option
                    ? { value: option.value, label: option.firstLabel }
                    : null,
                );
              }}
            />
          </div>

          <div className="flex items-center gap-2 ml-4 absolute right-3 top-3">
            <label className="w-48 text-right text-[14px] whitespace-nowrap">
              Branch :
            </label>

            <CommonTableSelect
              inputId="branch"
              options={branchOptions}
              value={branch}
              onChange={setBranch}
              columns={branchColumns}
              listLook="receipt"
              width="250px"
              menuWidth="320px"
              controlFontSize="14px"
              headerFontSize="12px"
              borderColor="#d7dee7"
              hoverBorderColor="#9fdfbc"
              menuZIndex={99999}
              placeholder=""
            />
          </div>

          {/* BRANCH and DATE (the date at the right end, as on Receipt) */}

          <div className="mb-2 flex gap-8 absolute right-5">

            <div className="flex items-center gap-2 -mr-2">
              <label className="text-right text-[14px] whitespace-nowrap">
                Date :
              </label>

              <div className="w-36">
                <AppDatePicker
                  id="beginningBalanceDate"
                  value={date}
                  onChange={setDate}
                />
              </div>
            </div>

          </div>

          {/* ACCUMULATED DEPRECIATION ACCOUNT */}

          <div className="mb-2 flex items-center gap-2 ml-3.5">
            <label className="w-48 text-right text-[14px] whitespace-nowrap">
              Accum. Depr. Account :
            </label>

            <div className="ml-0.5">
              <CustomLinkedPairSelect
                firstInputId="lkpAccumulatedAccountId"
                secondInputId="lkpAccumulatedAccountName"
                options={accountPairOptions}
                firstValue={accumulatedAccount?.value ?? null}
                secondValue={accumulatedAccount?.value ?? null}
                firstHeader="Account ID"
                secondHeader="Account Name"
                firstWidth={140}
                secondWidth={510}
                gap={4}
                listLook="receipt"
                headerFontSize="12px"
                menuZIndex={99999}
                onChange={(option) => {
                  setAccumulatedAccount(
                    option
                      ? { value: option.value, label: option.firstLabel }
                      : null,
                  );
                }}
              />
            </div>
          </div>

          {/* DEPRECIATION EXPENSE ACCOUNT */}

          <div className="flex items-center gap-2 ml-4">
            <label className="w-48 text-right text-[14px] whitespace-nowrap">
              Depr. Expense Account :
            </label>

            <CustomLinkedPairSelect
              firstInputId="lkpExpenseAccountId"
              secondInputId="lkpExpenseAccountName"
              options={accountPairOptions}
              firstValue={expenseAccount?.value ?? null}
              secondValue={expenseAccount?.value ?? null}
              firstHeader="Account ID"
              secondHeader="Account Name"
              firstWidth={140}
              secondWidth={510}
              gap={4}
              listLook="receipt"
              headerFontSize="12px"
              menuZIndex={99999}
              onChange={(option) => {
                setExpenseAccount(
                  option
                    ? { value: option.value, label: option.firstLabel }
                    : null,
                );
              }}
            />
          </div>

        </div>

        {/* =====================================================
            TABLE - the grid of the Receipt screen (the shared .receipt-table classes, commanReceipt.css)
        ===================================================== */}

        <div className="depr-beginning-table px-3">

          <div
            className="receipt-table-wrapper"
            onPointerDownCapture={() => {
              // also fires for the portaled menus, because React events bubble through portals
              pointerInTableRef.current = true;
            }}
          >
          <table className="receipt-table">

            <colgroup>
              <col style={{ width: "44px" }} />
              <col style={{ width: "140px" }} />
              <col style={{ width: "auto" }} />
              <col style={{ width: "80px" }} />
              <col style={{ width: "127px" }} />
              <col style={{ width: "127px" }} />
            </colgroup>

            <thead>
              <tr>
                <th>Line</th>
                <th>Asset ID</th>
                <th>Asset Name</th>
                <th className="text-left ">CC. ID</th>
                <th className="text-right">Purchase Price</th>
                <th className="text-right">Accum. Depr. Amt.</th>
              </tr>
            </thead>

            <tbody>

              {rows.map((row, index) => (

                <tr
                  key={row.id}
                  onClick={() => setActiveRow(row.id)}
                  className={activeRow === row.id ? "receipt-row-selected" : ""}
                >

                  {/* SERIAL NUMBER */}

                  <td className="serial-cell">{index + 1}</td>

                  {/* ITEM ID - REACT SELECT */}

                  <td>
                    <CommonTableSelect
                      inputId={`lkpAssetID-${row.id}`}
                      options={itemTableOptions}
                      value={
                        itemTableOptions.find(
                          (option) => option.value === row.lkpAssetID?.value,
                        ) ?? null
                      }
                      onChange={(option) => handleItemChange(row.id, option)}
                      onMenuOpen={() => setActiveRow(row.id)}
                      showArrow={activeRow === row.id}
                      columns={[
                        { key: "value", label: "Asset ID", width: "138px" },
                        { key: "label", label: "Asset Name" },
                      ]}
                      placeholder=""
                      width="100%"
                      menuWidth="790px"
                      menuMaxHeight="270px"
                      controlHeight={27}
                      controlFontSize="12px"
                      borderColor="transparent"
                      hoverBorderColor="transparent"
                      menuPlacement="bottom"
                      menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
                      listLook="receipt"
                      valueKey="value"
                      isSearchable
                      isClearable={false}
                    />
                  </td>

                  {/* ITEM NAME - LINKED REACT SELECT */}

                  <td>
                    <CommonTableSelect
                      inputId={`lkpAssetName-${row.id}`}
                      options={itemTableOptions}
                      value={
                        itemTableOptions.find(
                          (option) => option.value === row.lkpAssetName?.value,
                        ) ?? null
                      }
                      onChange={(option) => handleItemChange(row.id, option)}
                      onMenuOpen={() => setActiveRow(row.id)}
                      showArrow={activeRow === row.id}
                      columns={[
                        { key: "label", label: "Asset Name" },
                        { key: "value", label: "Asset ID", width: "138px" },
                      ]}
                      placeholder=""
                      width="100%"
                      menuWidth="790px"
                      menuMaxHeight="260px"
                      controlHeight={27}
                      controlFontSize="12px"
                      borderColor="transparent"
                      hoverBorderColor="transparent"
                      menuPlacement="bottom"
                      menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
                      listLook="receipt"
                      isSearchable
                      isClearable={false}
                    />
                  </td>

                  {/* COST CENTER ID */}

                  <td>
                    <CommonTableSelect
                      inputId={`ccId-${row.id}`}
                      options={costCenterOptions}
                      value={
                        costCenterOptions.find(
                          (option) => option.value === row.ccId,
                        ) ?? null
                      }
                      onChange={(option) =>
                        handleRowChange(row.id, "ccId", option?.value ?? "")
                      }
                      onMenuOpen={() => setActiveRow(row.id)}
                      showArrow={activeRow === row.id}
                      columns={[
                        { key: "value", label: "ID", width: "78px" },
                        { key: "name", label: "Cost Center" },
                      ]}
                      placeholder=""
                      width="100%"
                      menuWidth="240px"
                      menuMaxHeight="260px"
                      controlHeight={27}
                      controlFontSize="12px"
                      borderColor="transparent"
                      hoverBorderColor="transparent"
                      menuPlacement="auto"
                      menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
                      listLook="receipt"
                      valueKey="value"
                      isSearchable
                      isClearable={false}
                    />
                  </td>

                  {/* PURCHASE PRICE */}

                  <td>
                    <input
                      type="number"
                      value={row.purchasePrice}
                      onFocus={() => setActiveRow(row.id)}
                      onChange={(e) => handleRowChange(row.id, "purchasePrice", e.target.value)}
                      className="receipt-grid-input text-right"
                    />
                  </td>

                  {/* ACCUMULATED DEPRECIATION */}

                  <td>
                    <input
                      type="number"
                      value={row.accumulatedDepreciation}
                      onFocus={() => setActiveRow(row.id)}
                      onChange={(e) =>
                        handleRowChange(row.id, "accumulatedDepreciation", e.target.value)
                      }
                      className="receipt-grid-input text-right"
                    />
                  </td>

                </tr>

              ))}

            </tbody>

          </table>
          </div>

        </div>

        {/* =====================================================
            TOTAL - below the grid, at the right end, as on Receipt
        ===================================================== */}

        <div className="mt-2 mr-25   ml-auto flex w-55 items-center  text-[13px]">
          <label className="whitespace-nowrap text-[14px]">Total :</label>

          <input
            id="txtTotPurchasePrice"
            value={totalPurchasePrice.toFixed(2)}
            readOnly
            className="ml-1 h-7.5 w-32 rounded border border-gray-300 px-2  text-right outline-none text-[#344054] ml-3 "
          />
          <input
            id="txtTotAccumulatedDepreciation"
            value={totalAccumulatedDepreciation.toFixed(2)}
            readOnly
            className="ml-1 h-7.5 w-31 rounded border border-gray-300 px-2  text-right outline-none text-[#344054]"
          />
        </div>

        {/* =====================================================
            BUTTONS - the buttons and the keys of the Payment / Receipt screens
        ===================================================== */}

        <TransactionActions
          className="-mt-4 mb-3 flex flex-wrap items-center justify-center gap-3"
          actions={[
            { id: "btnSave", label: "Save", underlineIndex: 0, onClick: handleSave },
            { id: "btnPrint", label: "Print", underlineIndex: 0, onClick: handlePrint },
            { id: "btnPost", label: "Post", underlineIndex: 1, onClick: handlePost },
            { id: "btnClear", label: "Clear", onClick: handleCancel },
          ]}
        />

      </div>
    </div>
  );
};

export default DepreciationBeginningBalancePage;