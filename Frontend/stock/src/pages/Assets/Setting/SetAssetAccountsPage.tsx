import React, { useMemo, useState } from "react";
import Header from "../../../components/common/Header";
import { X } from "lucide-react";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useGridCellFocus } from "../../../hooks/useGridCellFocus";
import { useMessageModal } from "../../../hooks/useMessageModal";
import TransactionActions from "../../../components/common/TransactionActions";
import { useAdvanceAfterSelect } from "../../../hooks/useAdvanceAfterSelect";
import Select, {
  components,
  type MenuListProps,
  type StylesConfig,
} from "react-select";
import selectComponents from "../../../components/sharecomponents/selectComponents";

// ============================================================
// TYPES
// ============================================================

// UI only for now: the screen is not connected to the backend yet.

// one grid row. The account NAME is not stored - both the ID and the
// Name cells are looked up from lkpAccountID (names can repeat).
interface AccountSetting {
  txtSlNo: number;
  lkpParameterType: string;
  lkpAccountID: string;
  txtGPH: string;
}

interface DropdownOption {
  value: string;
  label: string;
  secondary?: string;
  gph?: string;
}

interface ParameterOption {
  lkpParameterName: string;
  lkpParameterType: string;
}

interface AccountOption {
  lkpAccountID: string;
  lkpAccountName: string;
  lkpGPH: string;
}

// the dropdown lists stay empty until the backend is added
const parameterList: ParameterOption[] = [];
const accountList: AccountOption[] = [];

// ============================================================
// EMPTY ROW
// ============================================================

const blankRow = (txtSlNo: number): AccountSetting => ({
  txtSlNo,
  lkpParameterType: "",
  lkpAccountID: "",
  txtGPH: "",
});

// ============================================================
// CUSTOM DROPDOWN HEADER
// secondHeader = null renders a single-column header.
// ============================================================

const createMenuList = (
  firstHeader: string,
  secondHeader: string | null,
  gridColumns: string
) => {
  const CustomMenuList = (
    props: MenuListProps<DropdownOption, false>
  ) => (
    <components.MenuList {...props}>
      <div
        className="
          sticky top-0 z-[2]
          grid h-[30px]
          border-b border-slate-300
          bg-[#eeeeee]
          text-[14px] font-medium text-slate-800
        "
        style={{ gridTemplateColumns: gridColumns }}
      >
        <div
          className={`flex min-w-0 items-center px-[7px] ${
            secondHeader ? "border-r border-slate-300" : ""
          }`}
        >
          {firstHeader}
        </div>

        {secondHeader && (
          <div className="flex min-w-0 items-center px-[7px]">
            {secondHeader}
          </div>
        )}
      </div>

      {props.children}
    </components.MenuList>
  );

  CustomMenuList.displayName = `MenuList-${firstHeader}`;

  return CustomMenuList;
};

const ParameterMenuList = createMenuList(
  "Parameter",
  "ID",
  "266px minmax(120px, 1fr)"
);

const AccountIdMenuList = createMenuList(
  "Account ID",
  "Account Name",
  "120px minmax(200px, 1fr)"
);

// Account Name dropdown: name + Account ID shown as a label column
const AccountNameMenuList = createMenuList(
  "Account Name",
  "Account ID",
  "minmax(0, 1fr) 120px"
);

// ============================================================
// REUSABLE REACT SELECT STYLES
// ============================================================

const createSelectStyles = (
  menuWidth: number,
  gridColumns: string
): StylesConfig<DropdownOption, false> => ({
  container: (base) => ({
    ...base,
    width: "100%",
    height: "100%",
    minWidth: 0,
  }),

  control: (base, state) => ({
    ...base,
    minHeight: "34px",
    height: "34px",
    width: "100%",
    border: "none",
    borderRadius: 0,
    boxShadow: "none",
    backgroundColor: "transparent",
    cursor: "text",

    "&:hover": {
      border: "none",
    },

    ...(state.isFocused
      ? { backgroundColor: "transparent" }
      : {}),
  }),

  valueContainer: (base) => ({
    ...base,
    height: "34px",
    minWidth: 0,
    padding: "0 7px 0 2px",
    overflow: "hidden",
  }),

  input: (base) => ({
    ...base,
    margin: 0,
    padding: 0,
    color: "#334155",
    fontSize: "13px",
  }),

  singleValue: (base) => ({
    ...base,
    margin: 0,
    color: "#334155",
    fontSize: "13px",
    lineHeight: "34px",
  }),

  placeholder: (base) => ({
    ...base,
    margin: 0,
    color: "#94a3b8",
    fontSize: "13px",
  }),

  indicatorsContainer: (base) => ({
    ...base,
    width: "17px",
    height: "34px",
    flexShrink: 0,
  }),

  dropdownIndicator: (base) => ({
    ...base,
    // centre the arrow in the 34px row (same line as the text and the X)
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "17px",
    height: "34px",
    padding: 0,
    color: "#64748b",

    "&:hover": {
      color: "#334155",
    },
  }),

  indicatorSeparator: () => ({
    display: "none",
  }),

  clearIndicator: (base) => ({
    ...base,
    display: "none",
  }),

  menuPortal: (base) => ({
    ...base,
    zIndex: 99999,
  }),

  menu: (base) => ({
    ...base,
    width: `${menuWidth}px`,
    minWidth: `${menuWidth}px`,
    marginTop: 0,
    border: "1px solid #94a3b8",
    borderRadius: 0,
    boxShadow: "0 5px 12px rgba(0,0,0,0.18)",
    overflow: "hidden",
  }),

  // no fixed maxHeight here (react-select uses its own, up to 300px).
  // Together with minMenuHeight on each Select, the list opens BELOW the
  // row only when the whole list fits there; otherwise it opens ABOVE with
  // the whole list - it is never squeezed into a short scrolling list.
  menuList: (base) => ({
    ...base,
    padding: 0,
    overflowX: "hidden",
    overflowY: "auto",
  }),

  option: (base, state) => ({
    ...base,
    display: "grid",
    gridTemplateColumns: gridColumns,
    alignItems: "center",
    minHeight: "30px",
    height: "30px",
    padding: 0,
    backgroundColor: state.isFocused
      ? "#eef9f3"
      : "#ffffff",
    color: "#334155",
    fontSize: "14px",
    cursor: "pointer",

    "&:active": {
      backgroundColor: "#e0f2e9",
    },
  }),
});

// ============================================================
// MAIN COMPONENT
// ============================================================

const SetAssetAccountsPage: React.FC = () => {
  const [rows, setRows] = useState<AccountSetting[]>([]);
  const { notify, dialog: messageDialog } = useMessageModal("Set Asset Accounts");
  const handleEnterAsTab = useEnterAsTab();
  // the cell the cursor is in is outlined
  const { cellFocusClass } = useGridCellFocus();
  // after a dropdown pick (or Enter on a closed one) the cursor goes on
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();

  // ==========================================================
  // OPTIONS FOR REACT SELECT
  // ==========================================================

  // value = lkpParameterType (the type that gets saved),
  // label = lkpParameterName (what the user sees),
  // secondary = the type, shown in the "Type" column of the menu
  const parameterDropdownOptions = useMemo<DropdownOption[]>(
    () =>
      parameterList.map((option) => ({
        value: option.lkpParameterType,
        label: option.lkpParameterName,
        secondary: option.lkpParameterType,
      })),
    []
  );

  // The parameter header and up to seven 30px rows.
  const parameterMenuHeight = (Math.min(parameterList.length, 7) + 1) * 30 + 2;

  // Both account dropdowns save the account ID (value). They only
  // differ in what they show: the ID list shows the ID, the Name
  // list shows the name (sorted by name, like the old form).
  // gph = G / H / P of that account, copied into the G/P/H cell.
  const accountIdDropdownOptions = useMemo<DropdownOption[]>(
    () =>
      accountList.map((option) => ({
        value: option.lkpAccountID,
        label: option.lkpAccountID,
        secondary: option.lkpAccountName,
        gph: option.lkpGPH,
      })),
    []
  );

  // sorted by account name, like the old form's Account Name list
  const accountNameDropdownOptions = useMemo<DropdownOption[]>(
    () =>
      [...accountList]
        .sort((a, b) => a.lkpAccountName.localeCompare(b.lkpAccountName))
        .map((option) => ({
          value: option.lkpAccountID,
          label: option.lkpAccountName,
          secondary: option.lkpAccountID,
          gph: option.lkpGPH,
        })),
    []
  );

  // ==========================================================
  // SELECT STYLES
  // ==========================================================

  const parameterStyles = useMemo(
     () => createSelectStyles(350, "minmax(-400px, 1fr) 120px"),
    []
  );

  // Widths of the two account lists, measured when one opens: the Account ID list
  // covers the Account ID box AND the Account Name box next to it (to the Name
  // box's right edge); the Account Name list is as wide as its own box.
  // Place account lists where the header and seven rows fit, or use the side
  // with more room when neither side has enough space.
  const [accountMenuLayout, setAccountMenuLayout] = useState<{ placement: "top" | "bottom"; maxHeight: number }>({
    placement: "bottom",
    maxHeight: 240,
  });
  const [idMenuWidth, setIdMenuWidth] = useState<number>(850);
  const [nameMenuWidth, setNameMenuWidth] = useState<number>(850);

  const measureAccountMenus = (rowIndex: number) => {
    const boxOf = (inputId: string) =>
      document.getElementById(inputId)?.closest('div[class$="-control"]');

    const idBox = boxOf(`lkpAccountID-${rowIndex}`);
    const nameBox = boxOf(`lkpAccountName-${rowIndex}`);

    if (!idBox || !nameBox) return;

    const idRect = idBox.getBoundingClientRect();
    const nameRect = nameBox.getBoundingClientRect();

    // The Account ID list runs from the Account ID box to the end of the G/P/H column - the right edge of the row - and never past the
    // right edge of the window. The Account Name list is as wide as its own box plus the Account ID column (120px), so the Account
    // ID column starts exactly where the Account Name box ends.
    const room = (left: number) => Math.max(window.innerWidth - left - 16, 320);
    const rowRight = idBox.closest("div.grid")?.getBoundingClientRect().right ?? nameRect.right;

    setIdMenuWidth(Math.round(Math.min(rowRight - idRect.left, room(idRect.left))));

    const below = window.innerHeight - idRect.bottom - 12;
    const above = idRect.top - 12;

    setAccountMenuLayout(
      below >= 240
        ? { placement: "bottom", maxHeight: 240 }
        : {
            placement: above > below ? "top" : "bottom",
            maxHeight: Math.max(Math.min(240, Math.max(above, below)), 120),
          }
    );
    // +15px: the scroll bar of the list takes about 15px of its width, which would push the Account ID column that much to the left
    setNameMenuWidth(Math.round(Math.min(nameRect.width + 120 + 15, room(nameRect.left))));
  };

  const accountIdStyles = useMemo(
    () =>
      createSelectStyles(
        idMenuWidth,
        "0px minmax(0px, 1fr)"
      ),
    [idMenuWidth]
  );

  const accountNameStyles = useMemo(
    () => createSelectStyles(nameMenuWidth, "minmax(-400px, 1fr) 120px"),
    [nameMenuWidth]
  );

  // ==========================================================
  // UPDATE ONE CELL
  // ==========================================================

  const updateCell = (
    rowIndex: number,
    field: keyof AccountSetting,
    value: string
  ) => {
    setRows((previous) => {
      const next = [...previous];

      while (next.length <= rowIndex) {
        next.push(blankRow(next.length + 1));
      }

      next[rowIndex] = {
        ...next[rowIndex],
        txtSlNo: rowIndex + 1,
        [field]: value,
      };

      return next;
    });
  };

  // ==========================================================
  // PARAMETER SELECTION
  // ==========================================================

  const handleSelectParameter = (
    rowIndex: number,
    option: DropdownOption | null
  ) => {
    updateCell(
      rowIndex,
      "lkpParameterType",
      option?.value ?? ""
    );
  };

  // ==========================================================
  // ACCOUNT SELECTION (used by BOTH the Account ID and the Account
  // Name dropdown - each option's value is the account ID, so the
  // other cell and the G/P/H cell follow automatically)
  // ==========================================================

  const handleSelectAccount = (
    rowIndex: number,
    option: DropdownOption | null
  ) => {
    updateCell(rowIndex, "lkpAccountID", option?.value ?? "");
    updateCell(rowIndex, "txtGPH", option?.gph ?? "");
  };

  // ==========================================================
  // DELETE ROW (the X button) / SAVE / CLEAR - on screen only
  // ==========================================================

  const handleDeleteRow = (row: AccountSetting) => {
    setRows((previous) => previous.filter((item) => item !== row));
  };

  const handleSave = () => {
    notify.info("Saving is not available yet.");
  };

  const handleClear = () => {
    setRows([]);
  };

  // Ctrl+S Save
  useCtrlShortcuts({
    s: handleSave,
  });

  // ==========================================================
  // DISPLAY ROWS
  // Three blank rows are available for new entries.
  // No additional entry row is created below the table.
  // ==========================================================

  const displayRows = Array.from(
    {
      length: Math.max(10, rows.length + 3),
    },
    (_, index) => rows[index] ?? blankRow(index + 1)
  );

  // ==========================================================
  // TABLE LAYOUT
  // ==========================================================

  const columns =
    "18px 34px 266px 120px minmax(180px, 1fr) 58px";

  const headerCellClass =
    "flex h-[34px] min-w-0 items-center border-r border-[#bfe8d0] pl-[2px] pr-[7px] text-[14px] text-gray-600";

  const cellClass =
    `relative h-[34px] min-w-0 border-r border-[#bfe8d0] p-0 ${cellFocusClass}`;

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <>
    {/* the scroll bar of the page is not shown on this screen (the page still scrolls with the mouse wheel and the keys) */}
    <style>{`
      .app-shell-main { scrollbar-width: none; }
      .app-shell-main::-webkit-scrollbar { display: none; }
      /* the lists are drawn in the page body, which makes the window scroll when one runs past its bottom edge: no bar for that either */
      html, body { scrollbar-width: none; }
      html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; }
    `}</style>
    <div
      onKeyDown={handleEnterAsTab}
      className="pt-6 flex min-h-full w-full items-start justify-center text-slate-700"
    >
      {/* no overflow-hidden on the card: dropdowns must remain visible */}
      <div className="w-[944px] max-w-full border border-slate-400 bg-white shadow-sm">
        <Header Name="Set Asset Accounts" />

        {/* FORM */}

        <div className="p-3">

        {/* TABLE */}
        {/* Do not add overflow-hidden here: dropdowns must remain visible. */}

        <div className="overflow-visible border border-[#bfe8d0]">
          <div className="w-full">
            {/* TABLE HEADINGS */}

            <div
              className="grid border-b border-[#bfe8d0] bg-[#edf9f2]"
              style={{ gridTemplateColumns: columns }}
            >
              <div className="h-[34px] border-r border-[#bfe8d0]" />

              <div className={`${headerCellClass} justify-center`}>
                Line
              </div>

              <div className={headerCellClass}>
                Parameter
              </div>

              <div className={headerCellClass}>
                Account ID
              </div>

              <div className={headerCellClass}>
                Account Name
              </div>

              <div className="flex h-[34px] min-w-0 items-center pl-[2px] pr-[5px] text-[14px] text-gray-600">
                G/P/H
              </div>
            </div>

            {/* TABLE ROWS */}

            {displayRows.map((row, index) => {
              const parameterValue =
                parameterDropdownOptions.find(
                  (option) => option.value === row.lkpParameterType
                ) ??
                (row.lkpParameterType
                  ? {
                      value: row.lkpParameterType,
                      label: row.lkpParameterType,
                    }
                  : null);

              // both account cells are looked up from the row's account ID
              const accountIdValue =
                accountIdDropdownOptions.find(
                  (option) => option.value === row.lkpAccountID
                ) ??
                (row.lkpAccountID
                  ? { value: row.lkpAccountID, label: row.lkpAccountID }
                  : null);

              const accountNameValue =
                accountNameDropdownOptions.find(
                  (option) => option.value === row.lkpAccountID
                ) ?? null;

              return (
                <div
                  key={`asset-account-row-${index}`}
                  className="grid border-b border-[#bfe8d0] bg-white text-[13px]"
                  style={{ gridTemplateColumns: columns }}
                >
                  {/* ROW SELECTOR */}

                  <div className="h-[34px] border-r border-[#bfe8d0]" />

                  {/* SERIAL NUMBER */}

                  <div
                    id={`txtSlNo-${index}`}
                    className="flex h-[34px] items-center justify-center border-r border-[#bfe8d0]"
                  >
                    {index + 1}
                  </div>

                  {/* PARAMETER SELECT */}

                  <div className={`${cellClass} flex items-stretch`}>
                    <div
                      className="h-full min-w-0 flex-1"
                      onKeyDown={(event) => advanceOnEnter(event)}
                    >
                    <Select<DropdownOption, false>
                      inputId={`lkpParameterType-${index}`}
                      name="lkpParameterType"
                      aria-label={`Parameter row ${index + 1}`}
                      options={parameterDropdownOptions}
                      value={parameterValue}
                      onChange={(option) => {
                        handleSelectParameter(index, option);
                        if (option) advanceAfterPick(`lkpParameterType-${index}`);
                      }}
                      components={{
                        ...selectComponents,
                        MenuList: ParameterMenuList,
                        // the arrow shows in the top row only
                        ...(index > 0 && { DropdownIndicator: () => null }),
                      }}
                      formatOptionLabel={(option, { context }) =>
                        context === "value" ? (
                          option.label
                        ) : (
                          <div
                            className="grid h-[30px] w-full items-center"
                            style={{
                              gridTemplateColumns:
                                "266px minmax(120px, 1fr)",
                            }}
                          >
                            <span className="flex h-full min-w-0 items-center overflow-hidden whitespace-nowrap border-r border-slate-200 px-[7px]">
                              {option.label}
                            </span>

                            <span className="flex h-full min-w-0 items-center overflow-hidden text-ellipsis whitespace-nowrap px-[7px]">
                              {option.secondary}
                            </span>
                          </div>
                        )
                      }
                      styles={parameterStyles}
                      menuPortalTarget={
                        typeof document !== "undefined"
                          ? document.body
                          : undefined
                      }
                      menuPosition="fixed"
                      menuPlacement="auto"
                      maxMenuHeight={parameterMenuHeight}
                      minMenuHeight={parameterMenuHeight}
                      isClearable={false}
                      isSearchable
                      placeholder=""
                      noOptionsMessage={() => "No results found"}
                    />
                    </div>
                  </div>

                  {/* ACCOUNT ID SELECT */}

                  <div
                    className={cellClass}
                    onKeyDown={(event) =>
                      advanceOnEnter(event, [`lkpAccountName-${index}`])
                    }
                  >
                    <Select<DropdownOption, false>
                      inputId={`lkpAccountID-${index}`}
                      name="lkpAccountID"
                      aria-label={`Account ID row ${index + 1}`}
                      options={accountIdDropdownOptions}
                      value={accountIdValue}
                      onChange={(option) => {
                        handleSelectAccount(index, option);
                        // the Account Name box is filled by this pick: skip it
                        if (option) {
                          advanceAfterPick(`lkpAccountID-${index}`, [
                            `lkpAccountName-${index}`,
                          ]);
                        }
                      }}
                      components={{
                        ...selectComponents,
                        MenuList: AccountIdMenuList,
                        // the arrow shows in the top row only
                        ...(index > 0 && { DropdownIndicator: () => null }),
                      }}
                      formatOptionLabel={(option, { context }) =>
                        context === "value" ? (
                          option.label
                        ) : (
                          <div
                            className="grid h-[30px] w-full items-center"
                            style={{
                              gridColumn: "1 / -1",
                              gridTemplateColumns:
                                "120px minmax(200px, 1fr)",
                            }}
                          >
                            <span className="flex h-full min-w-0 items-center overflow-hidden whitespace-nowrap border-r border-slate-200 px-[7px]">
                              {option.label}
                            </span>

                            <span className="flex h-full min-w-0 items-center overflow-hidden text-ellipsis whitespace-nowrap px-[7px]">
                              {option.secondary}
                            </span>
                          </div>
                        )
                      }
                      styles={accountIdStyles}
                      onMenuOpen={() => measureAccountMenus(index)}
                      menuPortalTarget={
                        typeof document !== "undefined"
                          ? document.body
                          : undefined
                      }
                      menuPosition="fixed"
                      menuPlacement={accountMenuLayout.placement}
                      menuShouldScrollIntoView={false}
                      // the header (30px) and seven rows (30px each) when there is room; else as tall as the room
                      maxMenuHeight={accountMenuLayout.maxHeight}
                      minMenuHeight={120}
                      isClearable={false}
                      isSearchable
                      placeholder=""
                      noOptionsMessage={() => "No results found"}
                    />
                  </div>

                  {/* ACCOUNT NAME SELECT */}

                  <div
                    className={cellClass}
                    onKeyDown={(event) => advanceOnEnter(event)}
                  >
                    <Select<DropdownOption, false>
                      inputId={`lkpAccountName-${index}`}
                      name="lkpAccountName"
                      aria-label={`Account Name row ${index + 1}`}
                      options={accountNameDropdownOptions}
                      value={accountNameValue}
                      onChange={(option) => {
                        handleSelectAccount(index, option);
                        if (option) advanceAfterPick(`lkpAccountName-${index}`);
                      }}
                      components={{
                        ...selectComponents,
                        MenuList: AccountNameMenuList,
                        // the arrow shows in the top row only
                        ...(index > 0 && { DropdownIndicator: () => null }),
                      }}
                      formatOptionLabel={(option, { context }) =>
                        context === "value" ? (
                          option.label
                        ) : (
                          <div
                            className="grid h-[30px] w-full items-center"
                            style={{
                              gridColumn: "1 / -1",
                              gridTemplateColumns:
                                "minmax(0, 1fr) 120px",
                            }}
                          >
                            <span className="flex h-full min-w-0 items-center overflow-hidden whitespace-nowrap border-r border-slate-200 px-[7px]">
                              {option.label}
                            </span>

                            <span className="flex h-full min-w-0 items-center overflow-hidden text-ellipsis whitespace-nowrap px-[7px]">
                              {option.secondary}
                            </span>
                          </div>
                        )
                      }
                      styles={accountNameStyles}
                      onMenuOpen={() => measureAccountMenus(index)}
                      menuPortalTarget={
                        typeof document !== "undefined"
                          ? document.body
                          : undefined
                      }
                      menuPosition="fixed"
                      menuPlacement={accountMenuLayout.placement}
                      menuShouldScrollIntoView={false}
                      // the header (30px) and seven rows (30px each) when there is room; else as tall as the room
                      maxMenuHeight={accountMenuLayout.maxHeight}
                      minMenuHeight={120}
                      isClearable={false}
                      isSearchable
                      placeholder=""
                      noOptionsMessage={() => "No results found"}
                    />
                  </div>

                  {/* GROUP / HEAD */}

                  <div className="flex h-[34px] min-w-0 items-stretch">
                    <input
                      id={`txtGPH-${index}`}
                      name="txtGPH"
                      aria-label={`G/P/H row ${index + 1}`}
                      value={row.txtGPH}
                      readOnly
                      tabIndex={-1}
                      className="
                        h-full min-w-0 flex-1
                        border-0 bg-transparent
                        pl-[2px] pr-[7px] text-[13px] text-slate-700
                        outline-none
                        focus:bg-transparent
                      "
                    />

                    {/* DELETE ROW (X) - at the end of the row, after the G/P/H box */}

                    {index < rows.length && (
                      <button
                        id={`btnDeleteRow-${index}`}
                        name="btnDeleteRow"
                        type="button"
                        tabIndex={-1}
                        onClick={() => handleDeleteRow(rows[index])}
                        aria-label={`Delete row ${index + 1}`}
                        className="
                          relative inline-flex h-full w-5 shrink-0
                          items-center justify-center self-stretch rounded
                          text-slate-400 hover:text-red-500
                        "
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        </div>

        {/* ACTION BUTTONS - stay at the bottom of the window, so Save is always visible without scrolling */}

        <TransactionActions
          className="sticky bottom-0 z-10 flex justify-center gap-3 bg-white pb-[12px] pt-[2px]"
          actions={[
            { id: "btnSave", label: "Save", underlineIndex: 0, onClick: handleSave },
            { id: "btnClear", label: "Clear", onClick: handleClear },
          ]}
        />
      </div>
    </div>

    {messageDialog}
    </>
  );
};

export default SetAssetAccountsPage;