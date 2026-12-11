import React, {
  memo,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";

import { FaEye } from "react-icons/fa";
import { X } from "lucide-react";

import Select, {
  components,
  type SingleValue,
  type DropdownIndicatorProps,
  type OptionProps,
  type MenuListProps,
  type SelectInstance,
} from "react-select";

import {
  selectStyles,
  accountDropdownStyles,
} from "../Receipt/save/ReactSelectStyles";

import "../Receipt/save/commanReceipt.css";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../common/CommonTableSelect";
import { useConfirmModal } from "../../../hooks/useConfirmModal";

/* =========================================================
   TYPES
========================================================= */

export interface JournalRow {
  id: number;
  accountId: string;
  accountName: string;
  fgcs: string;
  division: string;
  ccId: string;
  debitAmount: string;
  creditAmount: string;
  match: boolean;
  description?: string;
}

export interface CostCenter {
  fccid: string;
  fccname: string;
  fpositionno: number;
}

export interface CustomerDivision {
  fdivid: string;
  fdivname: string;
}

export type TableField =
  | "accountId"
  | "accountName"
  | "division"
  | "ccId"
  | "debitAmount"
  | "creditAmount"
  | "match"
  | "view";

export interface AccountData {
  fcoid: string;
  faccountid: string;
  faccountgroupid?: string;
  fgph: string;
  fgcs: string;
  faccountname: string;
  /* cost center allowed for this account */
  fhavecc?: boolean;
}

interface AccountOption {
  value: string;
  label: string;
  accountId: string;
  accountName: string;
  fgcs: string;
  haveCc: boolean;
}

interface SelectOption {
  value: string;
  label: string;
}

interface JournalTableProps {
  rows: JournalRow[];

  handleRowChange: (
    id: number,
    field: keyof JournalRow,
    value: string | boolean
  ) => void;

  onFieldEnter: (rowIndex: number, field: TableField) => void;

  onTableEscape: () => void;

  onRowDelete: (id: number) => void;

  /* called when focus enters a row (loads that row's description) */
  onRowFocus?: (rowIndex: number) => void;

  accountOptions?: AccountData[];

  costCenters?: CostCenter[];

  /* customer divisions of an account (useJournal.fetchDivisions) */
  fetchDivisions?: (accountId: string) => Promise<CustomerDivision[]>;
}

export interface JournalTableRef {
  focusFirstAccountId: () => void;
  focusField: (rowIndex: number, field: TableField) => void;
}

/* =========================================================
   DROPDOWN INDICATOR
========================================================= */

interface CustomDropdownIndicatorProps
  extends DropdownIndicatorProps<AccountOption, false> {
  showArrow: boolean;
}

const CustomDropdownIndicator = (props: CustomDropdownIndicatorProps) => {
  if (!props.showArrow) {
    return null;
  }

  return (
    <components.DropdownIndicator {...props}>
      <span className="receipt-dropdown-arrow">▼</span>
    </components.DropdownIndicator>
  );
};

/* =========================================================
   ACCOUNT DROPDOWN OPTION / MENU LIST
========================================================= */

interface AccountOptionProps extends OptionProps<AccountOption, false> {
  displayMode: "id" | "name";
}

const AccountDropdownOption = ({
  displayMode,
  ...props
}: AccountOptionProps) => {
  return (
    <components.Option {...props}>
      <div className="account-dropdown-row">
        {displayMode === "id" ? (
          <>
            <div className="account-dropdown-id">{props.data.accountId}</div>

            <div className="account-dropdown-name">
              {props.data.accountName}
            </div>
          </>
        ) : (
          <>
            <div className="account-dropdown-name">
              {props.data.accountName}
            </div>

            <div className="account-dropdown-id">{props.data.accountId}</div>
          </>
        )}
      </div>
    </components.Option>
  );
};

const MENU_ROWS = 14;
const HEADER_HEIGHT = 30;
const MENU_MAX_HEIGHT = HEADER_HEIGHT + MENU_ROWS * 30;

type MenuLayout = { placement: "top" | "bottom"; maxHeight: number };

const DEFAULT_MENU_LAYOUT: MenuLayout = {
  placement: "bottom",
  maxHeight: MENU_MAX_HEIGHT,
};

/* decide whether the menu opens downward or upward from the control */
const getMenuLayout = (inputId: string): MenuLayout => {
  const element = document.getElementById(inputId);

  if (!element) return DEFAULT_MENU_LAYOUT;

  const rect = element.getBoundingClientRect();

  const below = window.innerHeight - rect.bottom - 12;
  const above = rect.top - 12;

  if (below >= MENU_MAX_HEIGHT) {
    return { placement: "bottom", maxHeight: MENU_MAX_HEIGHT };
  }

  return {
    placement: above > below ? "top" : "bottom",
    maxHeight: Math.max(
      Math.min(MENU_MAX_HEIGHT, Math.max(above, below)),
      120,
    ),
  };
};

interface AccountMenuListProps extends MenuListProps<AccountOption, false> {
  displayMode: "id" | "name";
}

const AccountDropdownMenuList = ({
  displayMode,
  ...props
}: AccountMenuListProps) => {
  const optionsMaxHeight = Math.max(
    (props.maxHeight ?? MENU_MAX_HEIGHT) - HEADER_HEIGHT,
    81,
  );

  return (
    <components.MenuList {...props}>
      <div className="account-dropdown-header">
        {displayMode === "id" ? (
          <>
            <div className="account-dropdown-header-id">Account ID</div>
            <div className="account-dropdown-header-name">Account Name</div>
          </>
        ) : (
          <>
            <div className="account-dropdown-header-name">Account Name</div>
            <div className="account-dropdown-header-id">Account ID</div>
          </>
        )}
      </div>

      <div
        className="account-dropdown-options"
        style={{ maxHeight: optionsMaxHeight }}
      >
        {props.children}
      </div>
    </components.MenuList>
  );
};

/* =========================================================
   FILTERS
========================================================= */

const accountFilterOption = (
  option: { label: string; value: string; data: AccountOption },
  inputValue: string
) => {
  const search = inputValue.toLowerCase().trim();

  if (!search) {
    return true;
  }

  return (
    option.data.accountId.toLowerCase().includes(search) ||
    option.data.accountName.toLowerCase().includes(search)
  );
};

const selectFilterOption = (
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

/* =========================================================
   ROW REFS
========================================================= */

type RowRefValue =
  | SelectInstance<AccountOption, false>
  | SelectInstance<TableSelectOption, false>
  | SelectInstance<SelectOption, false>
  | HTMLInputElement
  | HTMLButtonElement
  | null;

type RowRefs = Partial<Record<TableField, RowRefValue>>;

/* =========================================================
   JOURNAL ROW
========================================================= */

interface JournalRowProps {
  row: JournalRow;
  index: number;
  isSelected: boolean;
  realAccountOptions: AccountOption[];
  ccIdOptions: SelectOption[];
  fetchDivisions?: (accountId: string) => Promise<CustomerDivision[]>;
  setSelectedRowId: (id: number) => void;
  setRowRef: (rowIndex: number, field: TableField, value: RowRefValue) => void;
  handleRowChange: (
    id: number,
    field: keyof JournalRow,
    value: string | boolean
  ) => void;
  onDeleteRow: (id: number, index: number) => void;
  onFieldEnter: (rowIndex: number, field: TableField) => void;
  onTableEscape: () => void;
  onRowFocus?: (rowIndex: number) => void;
}

const JournalRow = memo(
  ({
    row,
    index,
    isSelected,
    realAccountOptions,
    ccIdOptions,
    fetchDivisions,
    setSelectedRowId,
    setRowRef,
    handleRowChange,
    onDeleteRow,
    onFieldEnter,
    onTableEscape,
    onRowFocus,
  }: JournalRowProps) => {
    /* MENU OPEN REFS */

    const accountIdMenuOpenRef = useRef(false);
    const accountNameMenuOpenRef = useRef(false);
    const divisionMenuOpenRef = useRef(false);
    const ccIdMenuOpenRef = useRef(false);

    /* =====================================================
       DIVISIONS (from the API, per selected account)
    ===================================================== */

    const [divisions, setDivisions] = useState<CustomerDivision[]>([]);

    const [divisionLoading, setDivisionLoading] = useState(false);

    useEffect(() => {
      let active = true;

      if (!row.accountId || !fetchDivisions) {
        setDivisions([]);
        setDivisionLoading(false);

        return;
      }

      setDivisionLoading(true);

      fetchDivisions(row.accountId)
        .then((list) => {
          if (!active) {
            return;
          }

          setDivisions(list);

          if (list.length === 0) {
            /* account has no divisions */
            handleRowChange(row.id, "division", "");
          } else if (list.length === 1) {
            /* a single division is selected automatically */
            handleRowChange(row.id, "division", String(list[0].fdivid));
          } else if (
            row.division &&
            !list.some((item) => String(item.fdivid) === String(row.division))
          ) {
            /* saved division no longer belongs to this account */
            handleRowChange(row.id, "division", "");
          }
        })
        .catch((error: unknown) => {
          console.error("Get Customer Divisions Error:", error);

          if (active) {
            setDivisions([]);
          }
        })
        .finally(() => {
          if (active) {
            setDivisionLoading(false);
          }
        });

      return () => {
        active = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [row.accountId, fetchDivisions]);

    const divisionOptions = useMemo<TableSelectOption[]>(
      () =>
        divisions.map((division) => ({
          value: String(division.fdivid),
          label: division.fdivname,
          id: String(division.fdivid),
          name: division.fdivname,
        })),
      [divisions]
    );

    const [accountIdMenuLayout, setAccountIdMenuLayout] =
      useState<MenuLayout>(DEFAULT_MENU_LAYOUT);

    const [accountNameMenuLayout, setAccountNameMenuLayout] =
      useState<MenuLayout>(DEFAULT_MENU_LAYOUT);

    /* SELECTED VALUES */

    const selectedAccount = useMemo(
      () =>
        realAccountOptions.find(
          (account) => account.accountId === row.accountId
        ) || null,
      [realAccountOptions, row.accountId]
    );

    const selectedAccountName = useMemo(() => {
      if (!selectedAccount) {
        return null;
      }

      return {
        value: selectedAccount.accountId,
        label: selectedAccount.accountName,
        accountId: selectedAccount.accountId,
        accountName: selectedAccount.accountName,
        fgcs: selectedAccount.fgcs,
        haveCc: selectedAccount.haveCc,
      };
    }, [selectedAccount]);

    const selectedDivision = useMemo(
      () =>
        divisionOptions.find(
          (option) => option.value === String(row.division)
        ) || null,
      [divisionOptions, row.division]
    );

    const selectedCcId = useMemo(
      () => ccIdOptions.find((option) => option.value === row.ccId) || null,
      [ccIdOptions, row.ccId]
    );

    /* ACCOUNT CHANGE */

    const handleAccountChange = useCallback(
      (option: AccountOption) => {
        setSelectedRowId(row.id);

        handleRowChange(row.id, "accountId", option.accountId);
        handleRowChange(row.id, "accountName", option.accountName);
        handleRowChange(row.id, "fgcs", option.fgcs);

        /* division is reloaded by the effect above */
        handleRowChange(row.id, "division", "");
        handleRowChange(row.id, "ccId", "");
      },
      [row.id, setSelectedRowId, handleRowChange]
    );

    /* KEY DOWN (selects) */

    const handleSelectKeyDown = useCallback(
      (
        event: React.KeyboardEvent,
        field: TableField,
        menuOpenRef: React.MutableRefObject<boolean>
      ) => {
        if (event.key === "Escape") {
          if (menuOpenRef.current) {
            return;
          }

          event.preventDefault();
          event.stopPropagation();

          onTableEscape();

          return;
        }

        if (event.key !== "Enter") {
          return;
        }

        if (menuOpenRef.current) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();

        onFieldEnter(index, field);
      },
      [index, onFieldEnter, onTableEscape]
    );

    const handleAccountSelectKeyDownCapture = useCallback(
      (
        event: React.KeyboardEvent<HTMLTableCellElement>,
        field: "accountId" | "accountName",
        menuOpenRef: React.MutableRefObject<boolean>
      ) => {
        if (event.key !== "Enter" || menuOpenRef.current) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        onFieldEnter(index, field);
      },
      [index, onFieldEnter]
    );

    /* KEY DOWN (inputs / buttons) */

    const handleControlKeyDown = useCallback(
      (event: React.KeyboardEvent, field: TableField) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();

          onTableEscape();

          return;
        }

        if (event.key !== "Enter") {
          return;
        }

        event.preventDefault();
        event.stopPropagation();

        /* format amount fields to 2 decimals (100 -> 100.00) */
        if (field === "debitAmount" || field === "creditAmount") {
          const raw = (event.target as HTMLInputElement).value;
          const num = Number(raw);

          if (raw.trim() !== "" && Number.isFinite(num)) {
            handleRowChange(row.id, field, num.toFixed(2));
          }
        }

        onFieldEnter(index, field);
      },
      [index, row.id, handleRowChange, onFieldEnter, onTableEscape]
    );

    const formatAmountField = useCallback(
      (raw: string, field: "debitAmount" | "creditAmount") => {
        const num = Number(raw);

        if (raw.trim() !== "" && Number.isFinite(num)) {
          const formatted = num.toFixed(2);

          if (formatted !== raw) {
            handleRowChange(row.id, field, formatted);
          }
        }
      },
      [row.id, handleRowChange]
    );

    const handleRowClick = useCallback(() => {
      setSelectedRowId(row.id);
    }, [row.id, setSelectedRowId]);

    /* focus anywhere in the row (bubbles from every select / input) */
    const handleRowFocus = useCallback(() => {
      setSelectedRowId(row.id);
      onRowFocus?.(index);
    }, [row.id, index, setSelectedRowId, onRowFocus]);

    /* MENU OPEN / CLOSE */

    const handleAccountIdMenuOpen = useCallback(() => {
      accountIdMenuOpenRef.current = true;
      setSelectedRowId(row.id);
    }, [row.id, setSelectedRowId]);

    const handleAccountIdMenuClose = useCallback(() => {
      accountIdMenuOpenRef.current = false;
    }, []);

    const handleAccountNameMenuOpen = useCallback(() => {
      accountNameMenuOpenRef.current = true;
      setSelectedRowId(row.id);
    }, [row.id, setSelectedRowId]);

    const handleAccountNameMenuClose = useCallback(() => {
      accountNameMenuOpenRef.current = false;
    }, []);

    const handleDivisionMenuOpen = useCallback(() => {
      divisionMenuOpenRef.current = true;
      setSelectedRowId(row.id);
    }, [row.id, setSelectedRowId]);

    const handleDivisionMenuClose = useCallback(() => {
      divisionMenuOpenRef.current = false;
    }, []);

    const handleCcMenuOpen = useCallback(() => {
      ccIdMenuOpenRef.current = true;
      setSelectedRowId(row.id);
    }, [row.id, setSelectedRowId]);

    const handleCcMenuClose = useCallback(() => {
      ccIdMenuOpenRef.current = false;
    }, []);

    /* INDICATORS */

    const RowAccountIdIndicator = useCallback(
      (props: DropdownIndicatorProps<AccountOption, false>) => (
        <CustomDropdownIndicator {...props} showArrow={isSelected} />
      ),
      [isSelected]
    );

    const RowAccountNameIndicator = useCallback(
      (props: DropdownIndicatorProps<AccountOption, false>) => (
        <CustomDropdownIndicator {...props} showArrow={isSelected} />
      ),
      [isSelected]
    );

    const RowNormalDropdownIndicator = useCallback(
      (props: DropdownIndicatorProps<SelectOption, false>) => (
        <components.DropdownIndicator {...props}>
          <span className="receipt-dropdown-arrow">▼</span>
        </components.DropdownIndicator>
      ),
      []
    );

    return (
      <tr
        onClick={handleRowClick}
        onFocus={handleRowFocus}
        className={isSelected ? "receipt-row-selected" : ""}
      >
        {/* SERIAL */}

        <td className="receipt-cell serial-cell">{index + 1}</td>

        {/* ACCOUNT ID */}

        <td
          className="receipt-cell"
          onKeyDownCapture={(event) =>
            handleAccountSelectKeyDownCapture(
              event,
              "accountId",
              accountIdMenuOpenRef
            )
          }
        >
          <Select<AccountOption, false>
            inputId={`lkpAccountId-${row.id}`}
            ref={(instance) => setRowRef(index, "accountId", instance)}
            value={selectedAccount}
            onKeyDown={(event) =>
              handleSelectKeyDown(event, "accountId", accountIdMenuOpenRef)
            }
            onMenuOpen={() => {
              setAccountIdMenuLayout(getMenuLayout(`lkpAccountId-${row.id}`));
              handleAccountIdMenuOpen();
            }}
            onMenuClose={handleAccountIdMenuClose}
            onChange={(option: SingleValue<AccountOption>) => {
              if (!option) {
                return;
              }

              handleAccountChange(option);
            }}
            options={realAccountOptions}
            placeholder=""
            styles={accountDropdownStyles}
            components={{
              DropdownIndicator: RowAccountIdIndicator,

              Option: (props) => (
                <AccountDropdownOption {...props} displayMode="id" />
              ),

              MenuList: (props) => (
                <AccountDropdownMenuList {...props} displayMode="id" />
              ),
            }}
            filterOption={accountFilterOption}
            isSearchable
            isClearable={false}
            menuPlacement={accountIdMenuLayout.placement}
            maxMenuHeight={accountIdMenuLayout.maxHeight}
            menuPosition="fixed"
            menuPortalTarget={document.body}
            menuShouldScrollIntoView={false}
            closeMenuOnSelect
            tabSelectsValue={false}
            noOptionsMessage={() => "No Account Found"}
          />
        </td>

        {/* ACCOUNT NAME */}

        <td
          className="receipt-cell"
          onKeyDownCapture={(event) =>
            handleAccountSelectKeyDownCapture(
              event,
              "accountName",
              accountNameMenuOpenRef
            )
          }
        >
          <Select<AccountOption, false>
            inputId={`lkpAccountName-${row.id}`}
            ref={(instance) => setRowRef(index, "accountName", instance)}
            value={selectedAccountName}
            onKeyDown={(event) =>
              handleSelectKeyDown(event, "accountName", accountNameMenuOpenRef)
            }
            onMenuOpen={() => {
              setAccountNameMenuLayout(
                getMenuLayout(`lkpAccountName-${row.id}`),
              );
              handleAccountNameMenuOpen();
            }}
            onMenuClose={handleAccountNameMenuClose}
            onChange={(option: SingleValue<AccountOption>) => {
              if (!option) {
                return;
              }

              handleAccountChange(option);
            }}
            options={realAccountOptions}
            placeholder=""
            styles={accountDropdownStyles}
            components={{
              DropdownIndicator: RowAccountNameIndicator,

              Option: (props) => (
                <AccountDropdownOption {...props} displayMode="name" />
              ),

              MenuList: (props) => (
                <AccountDropdownMenuList {...props} displayMode="name" />
              ),
            }}
            filterOption={accountFilterOption}
            isSearchable
            isClearable={false}
            menuPlacement={accountNameMenuLayout.placement}
            maxMenuHeight={accountNameMenuLayout.maxHeight}
            menuPosition="fixed"
            menuPortalTarget={document.body}
            menuShouldScrollIntoView={false}
            closeMenuOnSelect
            tabSelectsValue={false}
            noOptionsMessage={() => "No Account Found"}
          />
        </td>

        {/* DIVISION (enabled only when the account has divisions) */}

        <td className="receipt-cell">
          <CommonTableSelect
            inputId={`lkpDivision-${row.id}`}
            selectRef={(instance) => setRowRef(index, "division", instance)}
            value={selectedDivision}
            options={divisionOptions}
            columns={[
              { key: "id", label: "ID", width: "72px" },
              { key: "name", label: "Division" },
            ]}
            placeholder=""
            width="100%"
            menuWidth="170px"
            menuMaxHeight="260px"
            valueKey="value"
            isSearchable
            isClearable={false}
            isDisabled={
              !row.accountId || divisionLoading || divisionOptions.length === 0
            }
            menuPlacement="auto"
            menuPortalTarget={document.body}
            filterOption={selectFilterOption}
            noOptionsMessage={() => {
              if (!row.accountId) {
                return "Select Account First";
              }

              if (divisionLoading) {
                return "Loading Divisions...";
              }

              return "No Division Found";
            }}
            onMenuOpen={handleDivisionMenuOpen}
            onMenuClose={handleDivisionMenuClose}
            onKeyDown={(event) =>
              handleSelectKeyDown(event, "division", divisionMenuOpenRef)
            }
            onChange={(option) => {
              handleRowChange(row.id, "division", option?.value || "");

              setSelectedRowId(row.id);
            }}
          />
        </td>

        {/* CC ID (enabled only when the account allows a cost center) */}

        <td className="receipt-cell">
          <Select<SelectOption, false>
            ref={(instance) => setRowRef(index, "ccId", instance)}
            value={selectedCcId}
            onKeyDown={(event) =>
              handleSelectKeyDown(event, "ccId", ccIdMenuOpenRef)
            }
            onMenuOpen={handleCcMenuOpen}
            onMenuClose={handleCcMenuClose}
            onChange={(option: SingleValue<SelectOption>) => {
              handleRowChange(row.id, "ccId", option?.value || "");

              setSelectedRowId(row.id);
            }}
            options={ccIdOptions}
            placeholder=""
            styles={selectStyles}
            components={{ DropdownIndicator: RowNormalDropdownIndicator }}
            isSearchable
            isClearable={false}
            isDisabled={
              !selectedAccount?.haveCc || ccIdOptions.length === 0
            }
            menuPlacement="auto"
            menuPosition="fixed"
            menuPortalTarget={document.body}
            menuShouldScrollIntoView={false}
            filterOption={selectFilterOption}
            noOptionsMessage={() => "No CC ID Found"}
          />
        </td>

        {/* DEBIT AMOUNT */}

        <td className="receipt-cell">
          <input
            ref={(element) => setRowRef(index, "debitAmount", element)}
            type="number"
            min="0"
            step="0.01"
            value={row.debitAmount}
            onChange={(event) => {
              handleRowChange(row.id, "debitAmount", event.target.value);
            }}
            onFocus={() => {
              setSelectedRowId(row.id);
            }}
            onBlur={(event) =>
              formatAmountField(event.target.value, "debitAmount")
            }
            onKeyDown={(event) => handleControlKeyDown(event, "debitAmount")}
            className="receipt-grid-input"
          />
        </td>

        {/* CREDIT AMOUNT */}

        <td className="receipt-cell">
          <input
            ref={(element) => setRowRef(index, "creditAmount", element)}
            type="number"
            min="0"
            step="0.01"
            value={row.creditAmount}
            onChange={(event) => {
              handleRowChange(row.id, "creditAmount", event.target.value);
            }}
            onFocus={() => {
              setSelectedRowId(row.id);
            }}
            onBlur={(event) =>
              formatAmountField(event.target.value, "creditAmount")
            }
            onKeyDown={(event) => handleControlKeyDown(event, "creditAmount")}
            className="receipt-grid-input"
          />
        </td>

        {/* MATCH */}

        <td className="receipt-cell">
          <div className="receipt-checkbox-wrapper">
            <input
              ref={(element) => setRowRef(index, "match", element)}
              type="checkbox"
              checked={row.match}
              onChange={(event) => {
                setSelectedRowId(row.id);

                handleRowChange(row.id, "match", event.target.checked);
              }}
              onKeyDown={(event) => handleControlKeyDown(event, "match")}
            />
          </div>
        </td>

        {/* VIEW */}

        <td className="receipt-cell">
          <button
            ref={(element) => setRowRef(index, "view", element)}
            type="button"
            onClick={(event) => {
              event.stopPropagation();

              setSelectedRowId(row.id);
            }}
            onKeyDown={(event) => handleControlKeyDown(event, "view")}
            className="receipt-view-button"
            tabIndex={0}
          >
            <FaEye size={12} />
          </button>
        </td>

        <td className="receipt-cell text-center">
          {isSelected &&
            Boolean(
              row.accountId ||
              row.accountName ||
              row.division ||
              row.ccId ||
              row.debitAmount ||
              row.creditAmount ||
              row.match ||
              row.description,
            ) && (
              <button
                type="button"
                tabIndex={-1}
                aria-label={`Delete journal line ${index + 1}`}
                title="Delete line"
                onClick={(event) => {
                  event.stopPropagation();
                  onDeleteRow(row.id, index);
                }}
                className="inline-flex h-[20px] w-[20px] cursor-pointer items-center justify-center rounded-sm text-slate-500 hover:bg-red-100 hover:text-red-600"
              >
                <X size={14} />
              </button>
            )}
        </td>
      </tr>
    );
  }
);

JournalRow.displayName = "JournalRow";

/* =========================================================
   MAIN JOURNAL TABLE
========================================================= */

const JournalTable = forwardRef<JournalTableRef, JournalTableProps>(
  (
    {
      rows,
      handleRowChange,
      onRowDelete,
      onFieldEnter,
      onTableEscape,
      onRowFocus,
      accountOptions = [],
      costCenters = [],
      fetchDivisions,
    },
    ref
  ) => {
    const { confirm, dialog } = useConfirmModal();

    const [selectedRowId, setSelectedRowIdState] = useState<number | null>(
      null
    );

    const rowRefs = useRef<RowRefs[]>([]);

    const setSelectedRowId = useCallback((id: number) => {
      setSelectedRowIdState(id);
    }, []);

    const setRowRef = useCallback(
      (rowIndex: number, field: TableField, value: RowRefValue) => {
        if (!rowRefs.current[rowIndex]) {
          rowRefs.current[rowIndex] = {};
        }

        if (value) {
          rowRefs.current[rowIndex][field] = value;
        } else {
          delete rowRefs.current[rowIndex][field];
        }
      },
      []
    );

    /* ACCOUNT OPTIONS */

    const realAccountOptions = useMemo<AccountOption[]>(() => {
      if (!Array.isArray(accountOptions)) {
        return [];
      }

      return accountOptions
        .filter((account) => Boolean(account && account.faccountid))
        .map((account) => ({
          value: account.faccountid,
          label: account.faccountid,
          accountId: account.faccountid,
          accountName: account.faccountname || "",
          fgcs: account.fgcs || "",
          haveCc: account.fhavecc === true,
        }));
    }, [accountOptions]);

    /* COST CENTER OPTIONS */

    const ccIdOptions = useMemo<SelectOption[]>(() => {
      if (!Array.isArray(costCenters)) {
        return [];
      }

      return [...costCenters]
        .sort((first, second) => first.fpositionno - second.fpositionno)
        .map((costCenter) => ({
          value: costCenter.fccid,
          label: costCenter.fccid,
        }));
    }, [costCenters]);

    /* FOCUS FIELD */

    const focusField = useCallback((rowIndex: number, field: TableField) => {
      const element = rowRefs.current[rowIndex]?.[field];

      if (!element) {
        console.warn("JournalTable: field not found:", { rowIndex, field });

        return;
      }

      requestAnimationFrame(() => {
        element.focus();

        if (element instanceof HTMLInputElement) {
          if (element.type !== "checkbox") {
            element.select();
          }
        }
      });
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        focusFirstAccountId: () => {
          focusField(0, "accountId");
        },

        focusField,
      }),
      [focusField]
    );

    const handleDeleteRow = useCallback(
      async (id: number, index: number) => {
        const ok = await confirm({
          title: "Journal",
          message: `Do you want to delete Line ${index + 1} ?`,
        });
        if (!ok) return;

        const focusIndex = Math.max(0, Math.min(index, rows.length - 2));
        onRowDelete(id);
        setSelectedRowIdState(focusIndex + 1);
        requestAnimationFrame(() => focusField(focusIndex, "accountId"));
      },
      [confirm, focusField, onRowDelete, rows.length]
    );

    return (
      <>
        <div className="receipt-table-wrapper">
          <table className="receipt-table">
            <colgroup>
              <col style={{ width: "38px" }} />
              <col style={{ width: "105px" }} />
              <col style={{ width: "auto" }} />
              <col style={{ width: "75px" }} />
              <col style={{ width: "75px" }} />
              <col style={{ width: "100px" }} />
              <col style={{ width: "100px" }} />
              <col style={{ width: "60px" }} />
              <col style={{ width: "60px" }} />
              <col style={{ width: "28px" }} />
            </colgroup>

            <thead>
              <tr>
                <th className="text-right">Line</th>

                <th>Account ID</th>

                <th>Account Name</th>

                <th id="lkpDivID">Div.ID</th>

                <th id="lkpCCID">CC. ID</th>

                <th id="txtDebitAmount" className="text-right">
                  Debit Amt.
                </th>

                <th id="txtCreditAmt" className="text-right">
                  Credit Amt.
                </th>

                <th id="chkMatch" className="text-center">
                  Match
                </th>

                <th id="Viewbtn" className="text-center">
                  View
                </th>
                <th aria-label="Delete line" />
              </tr>
            </thead>

            <tbody>
              {rows.map((row, index) => (
                <JournalRow
                  key={row.id}
                  row={row}
                  index={index}
                  isSelected={selectedRowId === row.id}
                  realAccountOptions={realAccountOptions}
                  ccIdOptions={ccIdOptions}
                  fetchDivisions={fetchDivisions}
                  setSelectedRowId={setSelectedRowId}
                  setRowRef={setRowRef}
                  handleRowChange={handleRowChange}
                  onDeleteRow={handleDeleteRow}
                  onFieldEnter={onFieldEnter}
                  onTableEscape={onTableEscape}
                  onRowFocus={onRowFocus}
                />
              ))}
            </tbody>
          </table>
        </div>
        {dialog}
      </>
    );
  }
);

JournalTable.displayName = "JournalTable";

export default JournalTable;