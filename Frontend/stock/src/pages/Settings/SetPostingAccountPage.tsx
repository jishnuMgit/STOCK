import React, { useEffect, useRef, useState } from "react";
import Header from "../../components/common/Header";
import Select, {
  components as selectParts,
  type ClearIndicatorProps,
  type SingleValue,
  type StylesConfig,
} from "react-select";
import { X } from "lucide-react";
import { useCtrlShortcuts } from "../../hooks/useCtrlShortcuts";
import { useConfirmModal } from "../../hooks/useConfirmModal";
import { useEnterAsTab } from "../../hooks/useEnterAsTab";
import { useButtonPermissions } from "../../hooks/useButtonPermissions";
import { useGridCellFocus } from "../../hooks/useGridCellFocus";
import { tryGetServerDate } from "../../utils/serverDate";
import { useMessageModal } from "../../hooks/useMessageModal";
import TransactionActions from "../../components/common/TransactionActions";
import { usePairMenuHang } from "../../hooks/usePairMenuHang";
import {
  filterLabelOrValue,
  makeNameIdMenuComponents,
  branchMenuStyles,
} from "../../components/BranchSelect/branchSelectParts";

// Branch list with a divider between the Branch and the ID column
const branchComponents = makeNameIdMenuComponents("Branch", true);
import {
  makePairComponents,
  makePairDividedMenuStyles,
  pairDividedNameMenuStyles as accountNameMenuStyles,
  filterPairOption as accountFilterOption,
} from "../../components/PairSelect/pairSelectParts";

// Same list look as the Branch dropdown: grey "Account ID | Account Name"
// header and a divider between the columns (the Name box shows
// "Account Name | Account ID"). Created once,
// outside the page component, so react-select doesn't remount the menu.
// the little x that clears a box: the same 12px x as the delete x of the grids (slate grey, red on hover)
const SmallClearIndicator = (props: ClearIndicatorProps<any, false>) => (
  <selectParts.ClearIndicator {...props}>
    <X size={12} />
  </selectParts.ClearIndicator>
);

// the Branch box has the same little x as the account boxes (it had the big default one)
const branchSelectComponents = {
  ...branchComponents,
  ClearIndicator: SmallClearIndicator,
};

const accountIdComponents = {
  ...makePairComponents("Account ID", "Account Name", false, true),
  ClearIndicator: SmallClearIndicator,
};
const accountNameComponents = {
  ...makePairComponents("Account ID", "Account Name", true, true),
  ClearIndicator: SmallClearIndicator,
};
// ============================================================
// TYPES
// ============================================================

interface SelectOption {
  value: string;
  label: string;
  // set on the account ID / Name boxes, whose open list shows both
  // columns and filters on either
  id?: string;
  name?: string;
}

interface AccountOption {
  lkpAccountID: string;
  txtAccountName: string;
}
//@ts-ignore
interface AccountRow {
  key: string;
  label: string;
  idPlaceholder: string;
  namePlaceholder: string;
}

interface FormValues {
  lkpBranch: string;
  [key: string]: string;
}

// ============================================================
// INITIAL FORM VALUES
// ============================================================

const initialValues: FormValues = {
  lkpBranch: "",
  lkpCashSupplierAccountID: "",
  lkpCashSupplierAccountName: "",
  lkpCashCustomerAccountID: "",
  lkpCashCustomerAccountName: "",
  lkpStockAccountID: "",
  lkpStockAccountName: "",
  lkpSalesAccountID: "",
  lkpSalesAccountName: "",
  lkpSalesReturnAccountID: "",
  lkpSalesReturnAccountName: "",
  lkpCostOfSalesAccountID: "",
  lkpCostOfSalesAccountName: "",
  lkpCostOfSalesReturnAccountID: "",
  lkpCostOfSalesReturnAccountName: "",
  lkpStockAdjustmentAccountID: "",
  lkpStockAdjustmentAccountName: "",
  lkpRoundOffAccountID: "",
  lkpRoundOffAccountName: "",
  lkpInputVATAccountID: "",
  lkpInputVATAccountName: "",
  lkpOutputVATAccountID: "",
  lkpOutputVATAccountName: "",
};

// ============================================================
// THE 11 ACCOUNT FIELDS THAT ARE SAVED
// (the Name fields are not stored - they are looked up from the
// account list)
// ============================================================

const postingAccountFields: string[] = [
  "lkpCashSupplierAccountID",
  "lkpCashCustomerAccountID",
  "lkpStockAccountID",
  "lkpSalesAccountID",
  "lkpSalesReturnAccountID",
  "lkpCostOfSalesAccountID",
  "lkpCostOfSalesReturnAccountID",
  "lkpStockAdjustmentAccountID",
  "lkpRoundOffAccountID",
  "lkpInputVATAccountID",
  "lkpOutputVATAccountID",
];

// the rows whose lookups are the customers and suppliers (dbo.tblaccountcs): the field name ("lkpCashSupplierAccountID") or the row key ("CashSupplier")
const isCashRow = (name: string) => name.includes("CashSupplier") || name.includes("CashCustomer");

// dbo.tblmenu fmenuid for the Set Stock Posting Account page.
const MENU_ID = "9111";


// ============================================================
// REACT SELECT STYLES
// ============================================================

const selectStyles: StylesConfig<SelectOption, false> = {
  control: (base, state) => ({
    ...base,
    minHeight: "30px",
    height: "30px",
    width: "100%",
    borderRadius: "4px",
    border: "1px solid #d1d5db",
    boxShadow: "none",
    backgroundColor: state.isFocused ? "#eefbf4" : "#ffffff",
    fontSize: "13px",
    cursor: "pointer",
    "&:hover": {
      borderColor: "#9fdfbc",
    },
  }),

  valueContainer: (base) => ({
    ...base,
    height: "23px",
    minHeight: "23px",
    // the text starts 2px in, as in the other Settings grids (Default Branch, Document No, Chart Of Account)
    padding: "0 6px 0 2px",
  }),

  input: (base) => ({
    ...base,
    margin: "0",
    padding: "0",
    fontSize: "13px",
  }),

  singleValue: (base) => ({
    ...base,
    color: "#263449",
    fontSize: "13px",
  }),

  placeholder: (base) => ({
    ...base,
    color: "#737b86",
    fontSize: "13px",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  }),

  indicatorsContainer: (base) => ({
    ...base,
    height: "23px",
  }),

  // the arrow first, then the x (the delete) at the end of the box: the x is moved behind the arrow with `order`
  dropdownIndicator: (base) => ({
    ...base,
    order: 1,
    padding: "3px",
    color: "#596575",
  }),

  clearIndicator: (base) => ({
    ...base,
    order: 2,
    padding: "0 4px",
    color: "#94a3b8",
    cursor: "pointer",
    "&:hover": { color: "#ef4444" },
  }),

  indicatorSeparator: () => ({
    display: "none",
  }),

  menu: (base) => ({
    ...base,
    zIndex: 100,
    fontSize: "13px",
    marginTop: "1px",
    borderRadius: "2px",
  }),

  menuList: (base) => ({
    ...base,
    maxHeight: "180px",
    padding: "2px",
  }),

  option: (base, state) => ({
    ...base,
    fontSize: "13px",
    padding: "5px 8px",
    backgroundColor: state.isSelected
      ? "#dce9f7"
      : state.isFocused
        ? "#edf3fa"
        : "#ffffff",
    color: "#263449",
    cursor: "pointer",
  }),
};

// ============================================================
// COMPONENT
// ============================================================

const SetPostingAccountPage: React.FC = () => {
  const perms = useButtonPermissions(MENU_ID);
  const { confirm, dialog } = useConfirmModal();
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal("Set Posting Account");
  const handleEnterAsTab = useEnterAsTab();
  // the box the cursor is in is outlined
  const { cellFocusClass } = useGridCellFocus();

  // the user's default branch has been asked for (found or not), and the branch
  // whose saved accounts are on the screen - the cursor can start after both
  const [branchDefaultLoaded, setBranchDefaultLoaded] = useState(false);
  const [loadedBranch, setLoadedBranch] = useState<string | null>(null);

  const [values, setValues] = useState<FormValues>({
    ...initialValues,
  });

  // ----------------------------------------------------------
  // LOAD BRANCH LIST (lkpBranch dropdown, filtered by
  // dbo.userbranches - same as SetBranchInfo / SetDocumentNo)
  // ----------------------------------------------------------

  const [branchOptions, setBranchOptions] = useState<SelectOption[]>([]);

  // the branch the page opened with, and a counter that forces the
  // saved accounts to be loaded again (used by Clear)
  const [defaultBranch, setDefaultBranch] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // an Account ID list covers the Account ID box AND the Account Name box next to
  // it, to the Name box's right edge (measured when the list opens)
  const { hang: idMenuHang, measure: measureIdMenuHang } = usePairMenuHang();

  // Does the selected branch already have posting accounts set?
  // false -> the button says Save (mode S), true -> Modify (mode M)
  const [hasSavedRow, setHasSavedRow] = useState(false);

  useEffect(() => {
    const loadBranchList = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");
        const PstrUserID = localStorage.getItem("PstrUserID");

        if (!PstrCoID || !PstrUserID) {
          notify.error("getBranchList: no PstrCoID/PstrUserID in localStorage");
          return;
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/PostingAccount/getBranchList?PstrCoID=${PstrCoID}&PstrUserID=${PstrUserID}`,
        );

        if (!response.ok) {
          throw new Error(`HTTP Error: ${response.status}`);
        }

        const result = await response.json();

        if (!result.success) {
          console.error("getBranchList failed:", result.message);
          notify.error(`getBranchList failed: ${result.message}`);
          return;
        }

        setBranchOptions(
          (result.data || []).map(
            (row: { lkpBranch: string; txtBranchName: string }) => ({
              value: row.lkpBranch,
              label: row.txtBranchName,
            }),
          ),
        );
      } catch (error) {
        console.error("getBranchList error:", error);
        notify.error(
          `getBranchList error: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };

    loadBranchList();
  }, []);

  // ----------------------------------------------------------
  // LOAD DEFAULT BRANCH (lkpBranch pre-select, live lookup via
  // dbo.getuserdefbranch - same as SetBranchInfo)
  // ----------------------------------------------------------

  useEffect(() => {
    const loadDefaultBranch = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");
        const PstrUserID = localStorage.getItem("PstrUserID");

        if (!PstrCoID || !PstrUserID) {
          notify.error("getDefaultBranch: no PstrCoID/PstrUserID in localStorage");
          return;
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/PostingAccount/getDefaultBranch?PstrCoID=${PstrCoID}&PstrUserID=${PstrUserID}`,
        );

        if (!response.ok) {
          throw new Error(`HTTP Error: ${response.status}`);
        }

        const result = await response.json();

        if (!result.success) {
          console.error("getDefaultBranch failed:", result.message);
          notify.error(`getDefaultBranch failed: ${result.message}`);
          return;
        }

        if (result.data) {
          setDefaultBranch(result.data);
          setValues((previous) => ({ ...previous, lkpBranch: result.data }));
        }
      } catch (error) {
        console.error("getDefaultBranch error:", error);
        notify.error(
          `getDefaultBranch error: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        setBranchDefaultLoaded(true);
      }
    };

    loadDefaultBranch();
  }, []);

  // ----------------------------------------------------------
  // LOAD ACCOUNT LIST (the ID / Name dropdowns of every row,
  // dbo.fillpostingaccount - company only, no branch column)
  // ----------------------------------------------------------

  const [accountList, setAccountList] = useState<AccountOption[]>([]);

  // the Cash Supplier Account and Cash Customer Account rows look up dbo.tblaccountcs (the customers and suppliers), not the chart of accounts
  const [csAccountList, setCsAccountList] = useState<AccountOption[]>([]);
  const [csAccountListLoaded, setCsAccountListLoaded] = useState(false);

  useEffect(() => {
    const loadCsAccountList = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) return;

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/PostingAccount/getCsAccountList?PstrCoID=${PstrCoID}`,
        );
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(`getCsAccountList failed: ${result.message}`);
          return;
        }

        setCsAccountList(result.data || []);
      } catch (error) {
        console.error("getCsAccountList error:", error);
        notify.error(
          `getCsAccountList error: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        setCsAccountListLoaded(true);
      }
    };

    loadCsAccountList();
  }, []);

  useEffect(() => {
    const loadAccountList = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getAccountList: no PstrCoID in localStorage");
          return;
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/PostingAccount/getAccountList?PstrCoID=${PstrCoID}`,
        );

        if (!response.ok) {
          throw new Error(`HTTP Error: ${response.status}`);
        }

        const result = await response.json();

        if (!result.success) {
          console.error("getAccountList failed:", result.message);
          notify.error(`getAccountList failed: ${result.message}`);
          return;
        }

        setAccountList(result.data || []);
      } catch (error) {
        console.error("getAccountList error:", error);
        notify.error(
          `getAccountList error: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };

    loadAccountList();
  }, []);

  // ----------------------------------------------------------
  // PREFILL THE 11 ACCOUNTS WHEN A BRANCH IS SELECTED (mode 'G').
  // Waits for the account list so the Name boxes can be filled.
  // ----------------------------------------------------------

  useEffect(() => {
    // the 22 fields (11 ID + 11 Name) for one saved row, or all
    // blank when the branch has never been saved
    const buildAccountValues = (row: Record<string, string | null> | null) => {
      const accountValues: Record<string, string> = {};

      for (const field of postingAccountFields) {
        const accountId = row?.[field] ?? "";
        // the cash rows: the customer / supplier list; an account saved earlier from the chart of accounts is still shown
        const account = isCashRow(field)
          ? csAccountList.find((item) => item.lkpAccountID === accountId) ??
            accountList.find((item) => item.lkpAccountID === accountId)
          : accountList.find((item) => item.lkpAccountID === accountId);

        accountValues[field] = account ? account.lkpAccountID : "";
        accountValues[field.replace(/ID$/, "Name")] = account?.txtAccountName ?? "";
      }

      return accountValues;
    };

    if (!values.lkpBranch) {
      setHasSavedRow(false);
      setValues((previous) => ({ ...previous, ...buildAccountValues(null) }));
      return;
    }

    if (accountList.length === 0 || !csAccountListLoaded) {
      return;
    }

    const loadPostingAccount = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getPostingAccount: no PstrCoID in localStorage");
          return;
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/PostingAccount/getPostingAccount?PstrCoID=${PstrCoID}&lkpBranch=${values.lkpBranch}`,
        );

        if (!response.ok) {
          throw new Error(`HTTP Error: ${response.status}`);
        }

        const result = await response.json();

        if (!result.success) {
          console.error("getPostingAccount failed:", result.message);
          notify.error(`getPostingAccount failed: ${result.message}`);
          return;
        }

        // null = a branch that was never saved. A row with every account
        // empty counts as "nothing set yet" too, so the button stays Save.
        setHasSavedRow(
          !!result.data &&
            postingAccountFields.some((field) => !!result.data[field]),
        );

        setValues((previous) => ({
          ...previous,
          ...buildAccountValues(result.data),
        }));
        setLoadedBranch(values.lkpBranch);
      } catch (error) {
        console.error("getPostingAccount error:", error);
        notify.error(
          `getPostingAccount error: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };

    loadPostingAccount();
  }, [values.lkpBranch, accountList, csAccountList, csAccountListLoaded, reloadKey]);

  // ----------------------------------------------------------
  // WHERE THE CURSOR STARTS (once, on page load)
  // The Branch box when no branch is chosen; else the first account box that is
  // still empty (the first one when every account is set).
  // ----------------------------------------------------------

  const cursorStarted = useRef(false);

  useEffect(() => {
    if (cursorStarted.current || !branchDefaultLoaded) return;

    let targetId = "";

    if (!values.lkpBranch) {
      targetId = "lkpBranch";
    } else if (loadedBranch === values.lkpBranch && accountList.length > 0) {
      targetId =
        postingAccountFields.find((field) => !values[field]) ??
        postingAccountFields[0];
    } else {
      return; // the saved accounts are still loading
    }

    cursorStarted.current = true;

    window.setTimeout(() => document.getElementById(targetId)?.focus(), 0);
  }, [branchDefaultLoaded, loadedBranch, accountList, values]);

  // ----------------------------------------------------------
  // GENERAL VALUE HANDLER
  // ----------------------------------------------------------

  const handleChange = (name: string, value: string) => {
    setValues((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // ----------------------------------------------------------
  // GET SELECTED OPTION
  // ----------------------------------------------------------

  const getSelectedOption = (
    options: SelectOption[],
    value: string,
  ): SelectOption | null => {
    return options.find((option) => option.value === value) ?? null;
  };

  // ----------------------------------------------------------
  // ACCOUNT OPTIONS FOR EACH ROW
  // ----------------------------------------------------------

  const getAccountOptions = (rowKey?: string): AccountOption[] => {
    if (!rowKey || !isCashRow(rowKey)) return accountList;

    // the cash rows: the customers and suppliers; an account saved earlier from the chart of accounts stays in the list while it is the
    // account of the row (so opening the page and saving does not blank it)
    const current = (values as unknown as Record<string, string>)[`lkp${rowKey}AccountID`];
    const kept =
      current && !csAccountList.some((item) => item.lkpAccountID === current)
        ? accountList.filter((item) => item.lkpAccountID === current)
        : [];

    return [...kept, ...csAccountList];
  };

  // Both boxes use the account ID as the option's value (account names can
  // repeat, the ID cannot); the box only differs in what it shows.
  const getIdOptions = (rowKey?: string): SelectOption[] => {
    return getAccountOptions(rowKey).map((account) => ({
      value: account.lkpAccountID,
      label: account.lkpAccountID,
      id: account.lkpAccountID,
      name: account.txtAccountName,
    }));
  };

  const getNameOptions = (rowKey?: string): SelectOption[] => {
    return getAccountOptions(rowKey).map((account) => ({
      value: account.lkpAccountID,
      label: account.txtAccountName,
      id: account.lkpAccountID,
      name: account.txtAccountName,
    }));
  };

  // ----------------------------------------------------------
  // ACCOUNT CHANGE - used by the ID box AND the Name box (both give the
  // account ID as the value, so picking from either fills both)
  // ----------------------------------------------------------

  const handleAccountIdChange = async (
    rowKey: string,
    selected: SingleValue<SelectOption>,
  ) => {
    // taking an account away (the x of the box) asks first
    const currentAccountId = (values as unknown as Record<string, string>)[
      `lkp${rowKey}AccountID`
    ];

    if (!selected && currentAccountId) {
      const shouldDelete = await confirm({
        title: "Set Posting Account",
        message: "Do you want to Delete?",
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
      });

      if (!shouldDelete) {
        return;
      }
    }

    const account = getAccountOptions(rowKey).find(
      (item) => item.lkpAccountID === (selected?.value ?? ""),
    );

    setValues((previous) => ({
      ...previous,
      [`lkp${rowKey}AccountID`]: account?.lkpAccountID ?? "",
      [`lkp${rowKey}AccountName`]: account?.txtAccountName ?? "",
    }));

    // an account taken away (and confirmed above): the common message of a delete
    if (!selected && currentAccountId) {
      notify.success("Deleted Successfully");
    }
  };

  // ----------------------------------------------------------
  // CLEAR FORM
  // ----------------------------------------------------------

  const handleClear = () => {
    // back to the page-open state: the default branch, with its
    // saved accounts loaded again
    setValues({ ...initialValues, lkpBranch: defaultBranch });
    setReloadKey((previous) => previous + 1);
  };

  // ----------------------------------------------------------
  // SAVE FORM
  // ----------------------------------------------------------

  // The one button, always "Save" (the old form switched its text to "Modify" once
  // the branch had a row; here it stays Save, and the right checked is still Save
  // for a new branch, Modify for a saved one).
  const actionWord = "Save";
  const canSaveOrModify = hasSavedRow ? perms.modify : perms.save;

  const handleSave = async () => {
    if (!canSaveOrModify) {
      notify.error(`You do not have permission to ${actionWord}.`);
      return;
    }

    if (!values.lkpBranch) {
      notify.warning("Please select a 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");
    const PstrUserID = localStorage.getItem("PstrUserID");

    if (!PstrCoID || !PstrYear || !PstrUserID) {
      notify.error("Company ID / Year / User ID not found. Please log in again.");
      return;
    }

    // only the 11 account ids are stored
    const accountPayload = Object.fromEntries(
      postingAccountFields.map((field) => [
        field,
        values[field] || null,
      ]),
    );

    try {
      // the time of the save: the database server's clock (the common /datetime/server-date), written on every row
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/PostingAccount/savePostingAccount`,
        {
          method: "POST",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            PstrUserID,
            dtpServerDate,
            lkpBranch: values.lkpBranch,
            ...accountPayload,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(
          result.message || "Not saved, try again.",
        );

        // the backend validator names the field that failed - same name as
        // the element id, so the cursor goes straight into it
        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      notify.success("Saved Successfully");

      // load the branch again: it now has a saved row, so the button
      // flips from Save to Modify
      setReloadKey((previous) => previous + 1);
    } catch (error) {
      console.error("savePostingAccount error:", error);
      notify.error("Cannot connect to Posting Account API.");
    }
  };

  // The key of the Payment screen: Ctrl+S Save
  useCtrlShortcuts({
    s: handleSave,
  });


  // ----------------------------------------------------------
  // RENDER
  // ----------------------------------------------------------

  return (
    <>
    {/* the scroll bar of the page is not shown on this screen (the page still scrolls with the mouse wheel and the keys) */}
    <style>{`
      .app-shell-main { scrollbar-width: none; }
      .app-shell-main::-webkit-scrollbar { display: none; }
    `}</style>
    <div
      onKeyDown={handleEnterAsTab}
      className="flex min-h-full w-full items-center justify-center bg-white"
    >
      <div className="w-[870px] overflow-hidden border border-slate-400 bg-white shadow-sm">

          <Header Name="Set Posting Account" />

          {/* FORM BODY */}
          <div className="p-3 ">

            {/* BRANCH */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpBranch"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Branch :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpBranch"
                  name="lkpBranch"
                  options={branchOptions}
                  value={getSelectedOption(branchOptions, values.lkpBranch)}
                  onChange={(selected) =>
                    handleChange("lkpBranch", selected?.value ?? "")
                  }
                  styles={{ ...selectStyles, ...branchMenuStyles }}
                  components={branchSelectComponents}
                  filterOption={filterLabelOrValue}
                  noOptionsMessage={() => "No Branch Found"}
                  placeholder=""
                  isSearchable
                />
              </div>
            </div>

            {/* CASH SUPPLIER ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpCashSupplierAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Cash Supplier Account :
              </label>

              {/* ACCOUNT ID */}
              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpCashSupplierAccountID"
                  name="lkpCashSupplierAccountID"
                  options={getIdOptions("CashSupplier")}
                  value={getSelectedOption(
                    getIdOptions("CashSupplier"),
                    values.lkpCashSupplierAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("CashSupplier", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpCashSupplierAccountID", "lkpCashSupplierAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              {/* ACCOUNT NAME */}
              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpCashSupplierAccountName"
                  name="lkpCashSupplierAccountName"
                  options={getNameOptions("CashSupplier")}
                  value={getSelectedOption(
                    getNameOptions("CashSupplier"),
                    values.lkpCashSupplierAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("CashSupplier", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>

            {/* CASH CUSTOMER ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpCashCustomerAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Cash Customer Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpCashCustomerAccountID"
                  name="lkpCashCustomerAccountID"
                  options={getIdOptions("CashCustomer")}
                  value={getSelectedOption(
                    getIdOptions("CashCustomer"),
                    values.lkpCashCustomerAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("CashCustomer", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpCashCustomerAccountID", "lkpCashCustomerAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpCashCustomerAccountName"
                  name="lkpCashCustomerAccountName"
                  options={getNameOptions("CashCustomer")}
                  value={getSelectedOption(
                    getNameOptions("CashCustomer"),
                    values.lkpCashCustomerAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("CashCustomer", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>

            {/* STOCK ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpStockAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Stock Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpStockAccountID"
                  name="lkpStockAccountID"
                  options={getIdOptions()}
                  value={getSelectedOption(
                    getIdOptions(),
                    values.lkpStockAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("Stock", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpStockAccountID", "lkpStockAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpStockAccountName"
                  name="lkpStockAccountName"
                  options={getNameOptions()}
                  value={getSelectedOption(
                    getNameOptions(),
                    values.lkpStockAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("Stock", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>

            {/* SALES ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpSalesAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Sales Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpSalesAccountID"
                  name="lkpSalesAccountID"
                  options={getIdOptions()}
                  value={getSelectedOption(
                    getIdOptions(),
                    values.lkpSalesAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("Sales", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpSalesAccountID", "lkpSalesAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpSalesAccountName"
                  name="lkpSalesAccountName"
                  options={getNameOptions()}
                  value={getSelectedOption(
                    getNameOptions(),
                    values.lkpSalesAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("Sales", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>

            {/* SALES RETURN ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpSalesReturnAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Sales Return Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpSalesReturnAccountID"
                  name="lkpSalesReturnAccountID"
                  options={getIdOptions()}
                  value={getSelectedOption(
                    getIdOptions(),
                    values.lkpSalesReturnAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("SalesReturn", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpSalesReturnAccountID", "lkpSalesReturnAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpSalesReturnAccountName"
                  name="lkpSalesReturnAccountName"
                  options={getNameOptions()}
                  value={getSelectedOption(
                    getNameOptions(),
                    values.lkpSalesReturnAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("SalesReturn", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>

            {/* COST OF SALES ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpCostOfSalesAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Cost Of Sales Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpCostOfSalesAccountID"
                  name="lkpCostOfSalesAccountID"
                  options={getIdOptions()}
                  value={getSelectedOption(
                    getIdOptions(),
                    values.lkpCostOfSalesAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("CostOfSales", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpCostOfSalesAccountID", "lkpCostOfSalesAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpCostOfSalesAccountName"
                  name="lkpCostOfSalesAccountName"
                  options={getNameOptions()}
                  value={getSelectedOption(
                    getNameOptions(),
                    values.lkpCostOfSalesAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("CostOfSales", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>

            {/* COST OF SALES RETURN ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpCostOfSalesReturnAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Cost Of Sales Return Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpCostOfSalesReturnAccountID"
                  name="lkpCostOfSalesReturnAccountID"
                  options={getIdOptions()}
                  value={getSelectedOption(
                    getIdOptions(),
                    values.lkpCostOfSalesReturnAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("CostOfSalesReturn", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpCostOfSalesReturnAccountID", "lkpCostOfSalesReturnAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpCostOfSalesReturnAccountName"
                  name="lkpCostOfSalesReturnAccountName"
                  options={getNameOptions()}
                  value={getSelectedOption(
                    getNameOptions(),
                    values.lkpCostOfSalesReturnAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("CostOfSalesReturn", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>

            {/* STOCK ADJUSTMENT ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpStockAdjustmentAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Stock Adjustment Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpStockAdjustmentAccountID"
                  name="lkpStockAdjustmentAccountID"
                  options={getIdOptions()}
                  value={getSelectedOption(
                    getIdOptions(),
                    values.lkpStockAdjustmentAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("StockAdjustment", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpStockAdjustmentAccountID", "lkpStockAdjustmentAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpStockAdjustmentAccountName"
                  name="lkpStockAdjustmentAccountName"
                  options={getNameOptions()}
                  value={getSelectedOption(
                    getNameOptions(),
                    values.lkpStockAdjustmentAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("StockAdjustment", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>


            {/* ROUND OFF ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpRoundOffAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Round Off Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpRoundOffAccountID"
                  name="lkpRoundOffAccountID"
                  options={getIdOptions()}
                  value={getSelectedOption(
                    getIdOptions(),
                    values.lkpRoundOffAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("RoundOff", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpRoundOffAccountID", "lkpRoundOffAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpRoundOffAccountName"
                  name="lkpRoundOffAccountName"
                  options={getNameOptions()}
                  value={getSelectedOption(
                    getNameOptions(),
                    values.lkpRoundOffAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("RoundOff", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>


            {/* INPUT VAT ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpInputVATAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Input VAT Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpInputVATAccountID"
                  name="lkpInputVATAccountID"
                  options={getIdOptions()}
                  value={getSelectedOption(
                    getIdOptions(),
                    values.lkpInputVATAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("InputVAT", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpInputVATAccountID", "lkpInputVATAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpInputVATAccountName"
                  name="lkpInputVATAccountName"
                  options={getNameOptions()}
                  value={getSelectedOption(
                    getNameOptions(),
                    values.lkpInputVATAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("InputVAT", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>

            {/* OUTPUT VAT ACCOUNT */}
            <div className="mb-[4px] flex items-center gap-2">
              <label
                htmlFor="lkpOutputVATAccountID"
                className="w-[230px] shrink-0 whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                Output VAT Account :
              </label>

              <div className={`-ml-3 w-[30%] min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpOutputVATAccountID"
                  name="lkpOutputVATAccountID"
                  options={getIdOptions()}
                  value={getSelectedOption(
                    getIdOptions(),
                    values.lkpOutputVATAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("OutputVAT", selected)
                  }
                  styles={{
                    ...selectStyles,
                    ...makePairDividedMenuStyles(idMenuHang),
                  }}
                  onMenuOpen={() =>
                    measureIdMenuHang("lkpOutputVATAccountID", "lkpOutputVATAccountName")
                  }
                  components={accountIdComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isSearchable
                />
              </div>

              <div className={`-ml-1 w-full min-w-0 ${cellFocusClass}`}>
                <Select<SelectOption, false>
                  inputId="lkpOutputVATAccountName"
                  name="lkpOutputVATAccountName"
                  options={getNameOptions()}
                  value={getSelectedOption(
                    getNameOptions(),
                    values.lkpOutputVATAccountID,
                  )}
                  onChange={(selected) =>
                    handleAccountIdChange("OutputVAT", selected)
                  }
                  styles={{ ...selectStyles, ...accountNameMenuStyles }}
                  components={accountNameComponents}
                  filterOption={accountFilterOption}
                  noOptionsMessage={() => "No Account Found"}
                  menuPortalTarget={document.body}
                  menuPosition="fixed"
                  menuPlacement="auto"
                  maxMenuHeight={384} /* 3 rows more than react-select's 300px: the header and about 12 rows */
                  placeholder=""
                  isClearable
                  isSearchable
                />
              </div>
            </div>

            {/* BUTTONS */}
            <TransactionActions
              className="mt-[14px] flex justify-center gap-3"
              actions={[
                {
                  id: "btnSave",
                  label: actionWord,
                  underlineIndex: 0,
                  onClick: handleSave,
                  disabled: !canSaveOrModify,
                },
                { id: "btnClear", label: "Clear", onClick: handleClear },
              ]}
            />

          </div>
      </div>
    </div>

    {/* the "Do you want to delete ?" question - outside the root div so the page's
        Enter handling does not take the Enter of the buttons */}
    {dialog}
    {messageDialog}
    </>
  );
};

export default SetPostingAccountPage;