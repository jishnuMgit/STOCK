import React, { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useGridCellFocus } from "../../../hooks/useGridCellFocus";
import { useInitialFocus } from "../../../hooks/useInitialFocus";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import SearchPopup from "../../../components/common/SearchPopup";
import { useMessageModal } from "../../../hooks/useMessageModal";
import TransactionActions from "../../../components/common/TransactionActions";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import { filterLabelOrValue } from "../../../components/BranchSelect/branchSelectParts";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../../components/common/CommonTableSelect";
import CustomLinkedPairSelect, {
  type PairSelectOption,
} from "../../../components/common/CustomLinkedPairSelect";
import Header from "../../../components/common/Header";
import { tryGetServerDate } from "../../../utils/serverDate";

/* =========================================================
   TYPES
========================================================= */

interface BranchRow {
  id: number;
  lkpBranch: string;
  txtItemLocation: string;
  chkInactive: boolean;
  chkAllowSaleBelowCost: boolean;
  // added by the All Branches tick: unticking takes this row out again
  fromAllBranches?: boolean;
}

interface SelectOption {
  value: string;
  label: string;
  // Only set on the Item Group / Supplier ID + Name selects, which
  // show both columns in the open list and filter on either.
  id?: string;
  name?: string;
}

/* =========================================================
   ID | NAME DROPDOWN (Item Group, Supplier)

   The helper itself (the two-column "ID | Name" list, the search on
   either column, the menu styles) is shared with other pages - see
   components/PairSelect/pairSelectParts.tsx.
========================================================= */

// The Branch list of a row of the grid: "Branch | ID", as on every other screen (components/common/CommonTableSelect.tsx).
// With the 70 px ID column the list is as wide as the cell plus 70 px, so the ID column hangs out to the right.
const BRANCH_COLUMNS = [
  { key: "label", label: "Branch", width: "1fr" },
  { key: "value", label: "ID", width: "70px", align: "right" as const },
];
const UNIT_COLUMNS = [{ key: "label", label: "Unit", width: "1fr" }];

// the two rows with three fields (Unit / Packing / CBM and Supplier Item ID / Reorder Level / Reorder Qty): the same
// columns, so the second and third fields sit one above the other, the third ending where Item Name ends
const ROW_OF_THREE =
  "mb-2 grid grid-cols-[130px_minmax(140px,1fr)_120px_minmax(0,105px)_120px_minmax(0,105px)] items-center gap-[5px]";

/* =========================================================
   ITEM PAGE
========================================================= */

// dbo.tblmenu fmenuid for the Item page (fmenucaption = "Item").
const MENU_ID = "010201";

const ItemPage: React.FC = () => {
  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  // the cell the cursor is in is outlined (a typed-in box has its text selected)
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();
  // where the cursor starts: the Item ID box
  useInitialFocus(true, "txtItemID");
  // the common themed question window (the same as on the other screens)
  const { confirm, dialog } = useConfirmModal();
  // the standard message of a delete that failed
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal("Item");

  /* =========================================================
     FORM STATE
  ========================================================= */

  const [txtItemID, setTxtItemID] = useState("");

  // Does the Item ID already exist? false -> the button says Save (new item),
  // true -> Modify. Set by the load (blur / Search), reset when the ID is typed.
  const [hasSavedItem, setHasSavedItem] = useState(false);
  // transactions already use the loaded item: its Item ID cannot be typed over (everything else can be modified)
  const [haveTrans, setHaveTrans] = useState(false);
  // the saved item whose data is in the boxes ("" = nothing loaded): when the Item ID is changed to one that
  // does not exist, that data is cleared
  const loadedItemID = useRef("");
  const [txtItemName, setTxtItemName] = useState("");
  const [txtItemDescription, setTxtItemDescription] = useState("");
  const [lkpUnit, setLkpUnit] = useState("");

  const [txtPacking, setTxtPacking] =
    useState("0");

  const [txtCBM, setTxtCBM] =
    useState("0.0000");

  const [lkpItemGroupID, setLkpItemGroupID] =
    useState("");
  //@ts-ignore
  const [lkpItemGroupName, setLkpItemGroupName] =
    useState("");

  const [lkpSupplierID, setLkpSupplierID] =
    useState("");
  //@ts-ignore
  const [lkpSupplierName, setLkpSupplierName] =
    useState("");

  const [txtSupplierItemID, setTxtSupplierItemID] =
    useState("");

  const [txtReorderLevel, setTxtReorderLevel] =
    useState("0");

  const [txtReorderQty, setTxtReorderQty] =
    useState("0");

  const [chkAllBranches, setChkAllBranches] = useState(false);

  /* =========================================================
     BRANCH TABLE
  ========================================================= */

  const [rows, setRows] = useState<BranchRow[]>([
    {
      id: 1,
      lkpBranch: "",
      txtItemLocation: "",
      chkInactive: false,
      chkAllowSaleBelowCost: false,
    },
    {
      id: 2,
      lkpBranch: "",
      txtItemLocation: "",
      chkInactive: false,
      chkAllowSaleBelowCost: false,
    },
    {
      id: 3,
      lkpBranch: "",
      txtItemLocation: "",
      chkInactive: false,
      chkAllowSaleBelowCost: false,
    },
    {
      id: 4,
      lkpBranch: "",
      txtItemLocation: "",
      chkInactive: false,
      chkAllowSaleBelowCost: false,
    },
    {
      id: 5,
      lkpBranch: "",
      txtItemLocation: "",
      chkInactive: false,
      chkAllowSaleBelowCost: false,
    },
  ]);

  /* =========================================================
     SELECT OPTIONS
  ========================================================= */

  const [unitOptions, setUnitOptions] = useState<TableSelectOption[]>([]);

  /* =========================================================
     LOAD UNIT LIST (lkpUnit dropdown)
  ========================================================= */

  useEffect(() => {
    const loadUnitList = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getUnitList: no PstrCoID in localStorage");
          return;
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/Item/getUnitList?PstrCoID=${PstrCoID}`
        );

        if (!response.ok) {
          throw new Error(`HTTP Error: ${response.status}`);
        }

        const result = await response.json();

        if (!result.success) {
          console.error("getUnitList failed:", result.message);
          notify.error(`getUnitList failed: ${result.message}`);
          return;
        }

        const options: TableSelectOption[] = (result.data || []).map(
          (row: { lkpUnit: string }) => ({
            value: row.lkpUnit,
            label: row.lkpUnit,
          })
        );

        setUnitOptions(options);
      } catch (error) {
        console.error("getUnitList error:", error);
        notify.error(`getUnitList error: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    loadUnitList();
  }, []);

  /* =========================================================
     LOAD ITEM GROUP LIST (lkpItemGroupID dropdown; selecting
     an ID fills lkpItemGroupName automatically)
  ========================================================= */

  const [itemGroupList, setItemGroupList] = useState<
    { lkpItemGroupID: string; txtItemGroupName: string }[]
  >([]);

  useEffect(() => {
    const loadItemGroupList = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getItemGroupList: no PstrCoID in localStorage");
          return;
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/Item/getItemGroupList?PstrCoID=${PstrCoID}`
        );

        if (!response.ok) {
          throw new Error(`HTTP Error: ${response.status}`);
        }

        const result = await response.json();

        if (!result.success) {
          console.error("getItemGroupList failed:", result.message);
          notify.error(`getItemGroupList failed: ${result.message}`);
          return;
        }

        setItemGroupList(result.data || []);
      } catch (error) {
        console.error("getItemGroupList error:", error);
        notify.error(`getItemGroupList error: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    loadItemGroupList();
  }, []);

  // the Item Group boxes: one list, "ID | Name" in the ID box and "Name | ID" in the Name box
  const itemGroupPairOptions: PairSelectOption[] = itemGroupList.map((group) => ({
    value: group.lkpItemGroupID,
    firstLabel: group.lkpItemGroupID,
    secondLabel: group.txtItemGroupName,
  }));

  const selectItemGroup = (itemGroupID: string) => {
    const matchedGroup = itemGroupList.find(
      (group) => group.lkpItemGroupID === itemGroupID
    );

    setLkpItemGroupID(matchedGroup?.lkpItemGroupID || "");
    setLkpItemGroupName(matchedGroup?.txtItemGroupName || "");
  };

  /* =========================================================
     LOAD SUPPLIER LIST (lkpSupplierID dropdown; selecting
     an ID fills lkpSupplierName automatically)
  ========================================================= */

  const [supplierList, setSupplierList] = useState<
    { lkpSupplierID: string; txtSupplierName: string }[]
  >([]);

  useEffect(() => {
    const loadSupplierList = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getSupplierList: no PstrCoID in localStorage");
          return;
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/Item/getSupplierList?PstrCoID=${PstrCoID}`
        );

        if (!response.ok) {
          throw new Error(`HTTP Error: ${response.status}`);
        }

        const result = await response.json();

        if (!result.success) {
          console.error("getSupplierList failed:", result.message);
          notify.error(`getSupplierList failed: ${result.message}`);
          return;
        }

        setSupplierList(result.data || []);
      } catch (error) {
        console.error("getSupplierList error:", error);
        notify.error(`getSupplierList error: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    loadSupplierList();
  }, []);

  // the Supplier boxes: one list, "ID | Name" in the ID box and "Name | ID" in the Name box
  const supplierPairOptions: PairSelectOption[] = supplierList.map((supplier) => ({
    value: supplier.lkpSupplierID,
    firstLabel: supplier.lkpSupplierID,
    secondLabel: supplier.txtSupplierName,
  }));

  const selectSupplier = (supplierID: string) => {
    const matchedSupplier = supplierList.find(
      (supplier) => supplier.lkpSupplierID === supplierID
    );

    setLkpSupplierID(matchedSupplier?.lkpSupplierID || "");
    setLkpSupplierName(matchedSupplier?.txtSupplierName || "");
  };

  /* =========================================================
     LOAD BRANCH LIST (lkpBranch dropdown, grid rows)
  ========================================================= */

  const [branchOptions, setBranchOptions] = useState<SelectOption[]>([]);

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
          `${import.meta.env.VITE_API_URL}/Item/getBranchList?PstrCoID=${PstrCoID}&PstrUserID=${PstrUserID}`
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

        const options: SelectOption[] = (result.data || []).map(
          (row: { lkpBranch: string; txtBranchName: string }) => ({
            value: row.lkpBranch,
            label: row.txtBranchName,
          })
        );

        setBranchOptions(options);
      } catch (error) {
        console.error("getBranchList error:", error);
        notify.error(`getBranchList error: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    loadBranchList();
  }, []);

  /* =========================================================
     UPDATE TABLE ROW
  ========================================================= */

  const updateRow = (
    id: number,
    field: keyof BranchRow,
    value: string | boolean,
  ) => {
    setRows((currentRows) =>
      currentRows.map((row) =>
        row.id === id
          ? {
            ...row,
            [field]: value,
          }
          : row,
      ),
    );
  };

  /* =========================================================
     BUTTON HANDLERS
  ========================================================= */

  // The one button: Save for a new Item ID, Modify for an existing one (the
  // old form switched its button text between "&Save" and "&Modify").
  const actionWord = hasSavedItem ? "Modify" : "Save";
  const canSaveOrModify = hasSavedItem ? perms.modify : perms.save;

  const handleSave = async () => {
    if (!canSaveOrModify) {
      notify.error(`You do not have permission to ${actionWord}.`);
      return;
    }

    // the boxes with the red *, in page order - the first empty one stops the
    // save and gets the cursor (the server checks the same list)
    const requiredBoxes: { id: string; value: string; message: string }[] = [
      { id: "txtItemID", value: txtItemID, message: "Please input 'Item ID'" },
      { id: "txtItemName", value: txtItemName, message: "Please input 'Item Name'" },
      { id: "lkpUnit", value: lkpUnit, message: "Please select 'Unit'" },
      { id: "lkpItemGroupID", value: lkpItemGroupID, message: "Please select 'Item Group'" },
      { id: "lkpSupplierID", value: lkpSupplierID, message: "Please select 'Supplier'" },
      { id: "txtSupplierItemID", value: txtSupplierItemID, message: "Please input 'Supplier Item ID'" },
    ];

    const missing = requiredBoxes.find((box) => !box.value.trim());

    if (missing) {
      notify.warning(missing.message);
      document.getElementById(missing.id)?.focus();
      return;
    }

    const validRows = rows.filter((row) => row.lkpBranch);

    if (validRows.length === 0) {
      notify.warning("Please select at least one 'Branch'");
      document.getElementById(`lkpBranch_${rows[0]?.id ?? 1}`)?.focus();
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrUserID = localStorage.getItem("PstrUserID");

    if (!PstrCoID || !PstrUserID) {
      notify.error("Company ID / User ID not found. Please log in again.");
      return;
    }

    try {
      // the time of the save: the database server's clock (the common /datetime/server-date), written on the row(s)
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/Item/saveItem`,
        {
          method: "POST",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrUserID,
            dtpServerDate,
            txtItemID,
            txtItemName,
            txtItemDescription: txtItemDescription || null,
            lkpUnit,
            txtPacking,
            txtCBM,
            lkpItemGroupID,
            lkpSupplierID: lkpSupplierID || null,
            txtSupplierItemID,
            txtReorderLevel,
            txtReorderQty,
            rows: validRows.map((row) => ({
              lkpBranch: row.lkpBranch,
              txtItemLocation: row.txtItemLocation || null,
              chkAllowSaleBelowCost: row.chkAllowSaleBelowCost,
              chkInactive: row.chkInactive,
            })),
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(
          result.message ||
          (hasSavedItem ? "Not modified, try again." : "Not saved, try again.")
        );

        // the backend validator names the field that failed - same name as
        // the element id, so the cursor goes straight into it
        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      // after OK on the message the page is emptied and the cursor goes to the Item ID
      notify.success(hasSavedItem ? "Modified Successfully" : "Saved Successfully", clearForNext);
    } catch (error) {
      console.error("saveItem error:", error);
      notify.error("Cannot connect to Item API.");
    }
  };

  /* =========================================================
     FIND ITEM (mode 'G')

     `silent` is used for the Item ID onBlur auto-load: leaving
     the field with an ID that doesn't exist yet is the normal
     case for a brand-new item, so that path stays quiet (no
     "required"/"not found" toasts, no success toast either).
     The explicit Find button always reports what happened.
  ========================================================= */

  const findItem = async (
    itemId: string,
    options: { silent?: boolean } = {}
  ) => {
    const { silent = false } = options;

    if (!itemId) {
      if (loadedItemID.current) clearItemData();
      if (!silent) {
        notify.warning("Item ID is required.");
      }
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");

    if (!PstrCoID) {
      notify.error("Company ID not found. Please log in again.");
      return;
    }

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/Item/getItem?PstrCoID=${PstrCoID}&txtItemID=${encodeURIComponent(itemId)}`
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        setHasSavedItem(false);
        setHaveTrans(false);

        // no such item: the data of the item loaded before goes (what was typed for a new item stays)
        if (response.status === 404 && loadedItemID.current) clearItemData();

        if (!silent) {
          notify.error(result.message || "Item not found.");
        }
        return;
      }

      setHasSavedItem(true);
      setHaveTrans(Boolean(result.haveTrans));
      loadedItemID.current = itemId;

      const header = result.header;

      setTxtItemName(header.txtItemName || "");
      setTxtItemDescription(header.txtItemDescription || "");
      setLkpUnit(header.lkpUnit || "");
      setTxtPacking(String(header.txtPacking ?? "0"));
      setTxtCBM(String(header.txtCBM ?? "0.0000"));

      setLkpItemGroupID(header.lkpItemGroupID || "");
      setLkpItemGroupName(
        itemGroupList.find((group) => group.lkpItemGroupID === header.lkpItemGroupID)
          ?.txtItemGroupName || ""
      );

      setLkpSupplierID(header.lkpSupplierID || "");
      setLkpSupplierName(
        supplierList.find((supplier) => supplier.lkpSupplierID === header.lkpSupplierID)
          ?.txtSupplierName || ""
      );

      setTxtSupplierItemID(header.txtSupplierItemID || "");
      setTxtReorderLevel(String(header.txtReorderLevel ?? "0"));
      setTxtReorderQty(String(header.txtReorderQty ?? "0"));

      const foundRows: BranchRow[] = (result.rows || []).map(
        (row: {
          lkpBranch: string;
          txtItemLocation: string | null;
          chkAllowSaleBelowCost: boolean;
          chkInactive: boolean;
        }, index: number) => ({
          id: index + 1,
          lkpBranch: row.lkpBranch,
          txtItemLocation: row.txtItemLocation || "",
          chkAllowSaleBelowCost: row.chkAllowSaleBelowCost,
          chkInactive: row.chkInactive,
        })
      );

      const blankRowsNeeded = Math.max(0, 5 - foundRows.length);
      const blankRows: BranchRow[] = Array.from(
        { length: blankRowsNeeded },
        (_, index) => ({
          id: foundRows.length + index + 1,
          lkpBranch: "",
          txtItemLocation: "",
          chkInactive: false,
          chkAllowSaleBelowCost: false,
        })
      );

      setRows([...foundRows, ...blankRows]);

      if (!silent) {
        notify.success("Item loaded.");
      }
    } catch (error) {
      console.error("getItem error:", error);
      notify.error("Cannot connect to Item API.");
    }
  };

  /* =========================================================
     SEARCH (the Search button, Ctrl+F): a small window with one
     list of the items, "Item ID | Item Name", as on the Company page
  ========================================================= */

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchRows, setSearchRows] = useState<{ lkpItemID: string; txtItemName: string; lkpItemGroupID: string | null }[]>([]);
  // the Search rows with the name of the item's group (the third column of both lists)
  const searchRowsWithGroup = useMemo(
    () =>
      searchRows.map((row) => ({
        ...row,
        txtItemGroupName: itemGroupList.find((group) => group.lkpItemGroupID === row.lkpItemGroupID)?.txtItemGroupName ?? "",
      })),
    [searchRows, itemGroupList],
  );

  const handleFind = async () => {
    const PstrCoID = localStorage.getItem("PstrCoID");

    if (!PstrCoID) {
      notify.error("Company ID not found. Please log in again.");
      return;
    }

    setSearchOpen(true);
    setSearchLoading(true);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/Item/getItemSearchList?PstrCoID=${encodeURIComponent(PstrCoID)}`,
        { credentials: "include" }, // behind the session check
      );
      const result = await response.json();

      if (!response.ok || !result.success) {
        setSearchOpen(false);
        notify.error(result.message || "Search failed");
        return;
      }

      setSearchRows(result.data || []);
    } catch (error) {
      console.error("getItemSearchList error:", error);
      setSearchOpen(false);
      notify.error("Search failed");
    } finally {
      setSearchLoading(false);
    }
  };

  // the item picked in the window is loaded into the page
  const handleSearchPick = async (row: { lkpItemID: string }) => {
    setSearchOpen(false);
    setTxtItemID(row.lkpItemID);
    await findItem(row.lkpItemID, { silent: true });
    document.getElementById("txtItemName")?.focus();
  };

  const handleItemIDBlur = () => findItem(txtItemID, { silent: true });

  const handleDelete = async () => {
    if (!perms.delete) {
      notify.error("You do not have permission to Delete.");
      return;
    }

    if (!txtItemID) {
      notify.warning("Item ID is required.");
      return;
    }

    const shouldDelete = await confirm({
      title: "Item",
      message: "Do you want to Delete?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });

    if (!shouldDelete) {
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");
    const PstrUserID = localStorage.getItem("PstrUserID");

    if (!PstrCoID || !PstrYear || !PstrUserID) {
      notify.error("Company ID / Year / User ID not found. Please log in again.");
      return;
    }

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/Item/deleteItem`,
        {
          method: "DELETE",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            PstrUserID,
            txtItemID,
            txtItemName,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not deleted, try again");
        return;
      }

      // the common message of a delete, then the page is emptied
      notify.success("Deleted Successfully", () => {
        handleClear();
      });
    } catch (error) {
      console.error("deleteItem error:", error);
      notify.error("Cannot connect to Item API.");
    }
  };

  const handleDeleteBranchRow = async (row: BranchRow) => {
    if (!perms.delete) {
      notify.error("You do not have permission to Delete.");
      return;
    }

    if (!txtItemID) {
      notify.warning("Item ID is required.");
      return;
    }

    if (!row.lkpBranch) {
      return;
    }

    const shouldDelete = await confirm({
      title: "Item",
      message: "Do you want to Delete?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });

    if (!shouldDelete) {
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");
    const PstrUserID = localStorage.getItem("PstrUserID");

    if (!PstrCoID || !PstrYear || !PstrUserID) {
      notify.error("Company ID / Year / User ID not found. Please log in again.");
      return;
    }

    const branchName =
      branchOptions.find((option) => option.value === row.lkpBranch)
        ?.label || row.lkpBranch;

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/Item/deleteItemBranchRow`,
        {
          method: "DELETE",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            PstrUserID,
            txtItemID,
            txtItemName,
            lkpBranch: row.lkpBranch,
            branchName,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not deleted, try again");
        return;
      }

      // the common message of a delete, then the row is emptied
      notify.success("Deleted Successfully");

      updateRow(row.id, "lkpBranch", "");
      updateRow(row.id, "txtItemLocation", "");
      updateRow(row.id, "chkAllowSaleBelowCost", false);
      updateRow(row.id, "chkInactive", false);
    } catch (error) {
      console.error("deleteItemBranchRow error:", error);
      notify.error("Cannot connect to Item API.");
    }
  };

  // empty every box but the Item ID
  const clearItemData = () => {
    loadedItemID.current = "";
    setHasSavedItem(false);
    setHaveTrans(false);
    setTxtItemName("");
    setTxtItemDescription("");

    setLkpUnit("");

    setTxtPacking("0");
    setTxtCBM("0.0000");

    setLkpItemGroupID("");
    setLkpItemGroupName("");

    setLkpSupplierID("");
    setLkpSupplierName("");

    setTxtSupplierItemID("");

    setTxtReorderLevel("0");
    setTxtReorderQty("0");

    setChkAllBranches(false);

    setRows((currentRows) =>
      currentRows.map((row) => ({
        ...row,
        lkpBranch: "",
        txtItemLocation: "",
        chkInactive: false,
        chkAllowSaleBelowCost: false,
        fromAllBranches: false,
      })),
    );
  };

  const handleClear = () => {
    setTxtItemID("");
    clearItemData();
  };

  // after Save / Modify: empty the page and put the cursor in the Item ID
  const clearForNext = () => {
    handleClear();
    window.setTimeout(() => document.getElementById("txtItemID")?.focus(), 0);
  };

  /* =========================================================
     KEYBOARD SHORTCUTS
     The keys of the Payment screen: Ctrl+S Save / Modify, Ctrl+F Search, Ctrl+D Delete.
  ========================================================= */

  useCtrlShortcuts({
    s: handleSave,
    f: handleFind,
    d: handleDelete,
  });

  /* =========================================================
     COMMON INPUT CLASS
  ========================================================= */

  // the shared form-input look from index.css

  /* =========================================================
     LABEL CLASS
  ========================================================= */

  const labelClass =
    "relative flex items-center justify-end whitespace-nowrap text-right text-[14px] text-gray-600";

  /* =========================================================
     JSX
  ========================================================= */

  return (
    /*
      IMPORTANT:
      Do not use mx-auto or percentage width here.

      The Item form is kept at a fixed 960px width so
      opening/closing the sidebar does not resize or
      recenter this page.
    */
    <>
      {/* the page scrolls with the wheel, without showing its scroll bar */}
      <style>{`
        .app-shell-main { scrollbar-width: none; }
        .app-shell-main::-webkit-scrollbar { display: none; }
      `}</style>
      <div
        onKeyDown={handleEnterAsTab}
        className="
        min-h-full
        w-full
        overflow-x-auto
        flex
        justify-center
        items-start pt-6
        bg-white
      "
      >

        {/* =====================================================
          FIXED CONTENT WIDTH
      ====================================================== */}

        <div
          id="pnlItem"
          className="
          w-240
          min-w-240
          max-w-240
          ml-1
          mt-0
          bg-white
          p-0
        "
        >

          {/* =====================================================
            MAIN CONTAINER
        ====================================================== */}

          {/* no overflow-hidden: the dropdown lists must stay visible */}
          <div
            className="
            w-full
            border
            border-slate-400
            shadow-sm
          "
          >

            {/* ===================================================
              HEADER
          =================================================== */}

            <Header Name="Item" />

            {/* ===================================================
              FORM
          =================================================== */}

            <div className="p-3 mb-3">
              {/* =================================================
                ITEM ID
            ================================================= */}

              <div
                className="
                mb-2
                grid
                grid-cols-[130px_minmax(0,1fr)]
                items-center
                gap-[5px]
              "
              >
                <label
                  htmlFor="txtItemID"
                  className={labelClass}
                >
                  Item ID<span className="inline-block w-[10px] text-center text-red-500">*</span>:
                </label>

                <input
                  required
                  id="txtItemID"
                  name="txtItemID"
                  type="text"
                  autoComplete="off"
                  value={txtItemID}
                  // transactions already use this item: the Item ID cannot be changed (Clear lets another one be typed)
                  readOnly={hasSavedItem && haveTrans}
                  title={hasSavedItem && haveTrans ? "Transactions already entered with this Item - the Item ID cannot be changed" : undefined}
                  onChange={(e) => {
                    setTxtItemID(e.target.value);
                    setHasSavedItem(false);
                  }}
                  onBlur={handleItemIDBlur}
                  className={`w-56.25 input-style ${hasSavedItem && haveTrans ? "cursor-not-allowed bg-slate-50 text-slate-500" : ""}`}
                />
              </div>

              {/* =================================================
                ITEM NAME
            ================================================= */}

              <div
                className="
                mb-2
                grid
                grid-cols-[130px_minmax(0,1fr)]
                items-center
                gap-[5px]
              "
              >
                <label
                  htmlFor="txtItemName"
                  className={labelClass}
                >
                  Item Name<span className="inline-block w-[10px] text-center text-red-500">*</span>:
                </label>

                <input
                  required
                  id="txtItemName"
                  name="txtItemName"
                  type="text"
                  value={txtItemName}
                  onChange={(e) => setTxtItemName(e.target.value)}
                  className="input-style"
                />
              </div>

              {/* =================================================
                DESCRIPTION
            ================================================= */}

              <div
                className="
                mb-2
                grid
                grid-cols-[130px_minmax(0,1fr)]
                items-center
                gap-[5px]
              "
              >
                <label htmlFor="txtItemDescription" className={labelClass}>
                  Description<span className="inline-block w-[10px]"></span>:
                </label>

                <input
                  id="txtItemDescription"
                  name="txtItemDescription"
                  type="text"
                  value={txtItemDescription}
                  onChange={(e) => setTxtItemDescription(e.target.value)}
                  className="input-style"
                />
              </div>

              {/* =================================================
                UNIT + PACKING + CBM
            ================================================= */}

              <div
                className={ROW_OF_THREE}
              >
                <label
                  htmlFor="lkpUnit"
                  className={labelClass}
                >
                  Unit<span className="inline-block w-[10px] text-center text-red-500">*</span>:
                </label>

                {/* as wide as the box, so the list ends where the box ends */}
                <div className="w-35">
                  <CommonTableSelect
                    optionRowHeight={28}
                    listLook="receipt"
                    inputId="lkpUnit"
                    options={unitOptions}
                    value={
                      unitOptions.find((option) => option.value === lkpUnit) || null
                    }
                    onChange={(option) => setLkpUnit(option?.value || "")}
                    columns={UNIT_COLUMNS}
                    width="140px"
                    menuWidth="140px"
                    controlHeight={30}
                    showHeader={false}
                    placeholder=""
                  />
                </div>

                <label htmlFor="txtPacking" className={labelClass}>
                  Packing<span className="inline-block w-[10px]"></span>:
                </label>

                <input
                  id="txtPacking"
                  name="txtPacking"
                  type="text"
                  value={txtPacking}
                  style={{
                    textAlign: "right",
                  }}
                  onChange={(e) =>
                    setTxtPacking(e.target.value)
                  }
                  className="input-style w-full min-w-0"
                />

                <label htmlFor="txtCBM" className={labelClass}>
                  CBM<span className="inline-block w-[10px]"></span>:
                </label>

                <input
                  id="txtCBM"
                  name="txtCBM"

                  type="text"
                  value={txtCBM}
                  style={{
                    textAlign: "right",
                  }}
                  onChange={(e) =>
                    setTxtCBM(e.target.value)
                  }
                  className="input-style w-full min-w-0"
                />
              </div>

              {/* =================================================
                ITEM GROUP
            ================================================= */}

              <div
                className="
                mb-2
                grid
                grid-cols-[130px_minmax(0,1fr)]
                items-center
                gap-[5px]
              "
              >
                <label
                  htmlFor="lkpItemGroupID"
                  className={labelClass}
                >
                  Item Group<span className="inline-block w-[10px] text-center text-red-500">*</span>:
                </label>

                <CustomLinkedPairSelect
                  optionRowHeight={28}
                  listLook="receipt"
                  maxVisibleRows={7}
                  firstInputId="lkpItemGroupID"
                  secondInputId="lkpItemGroupName"
                  options={itemGroupPairOptions}
                  firstValue={lkpItemGroupID || null}
                  secondValue={lkpItemGroupID || null}
                  firstHeader="Item Group ID"
                  secondHeader="Item Group Name"
                  // 190 px for the ID, 5 px between; the Name box takes the rest of the row, so it ends where Item Name ends
                  firstWidth={190}
                  fluid
                  nameDividerAtBoxEnd
                  gap={5}
                  menuZIndex={999999}
                  menuPortalTarget={document.body}
                  headerFontSize="12px"
                  noOptionsMessage={() => "No Item Group Found"}
                  // no filterOwnColumn: the text typed is looked for anywhere in the ID or the name (the groups that contain it)
                  onChange={(option) => selectItemGroup(option?.value || "")}
                />
              </div>

              {/* =================================================
                SUPPLIER
            ================================================= */}

              <div
                className="
                mb-2
                grid
                grid-cols-[130px_minmax(0,1fr)]
                items-center
                gap-[5px]
              "
              >
                <label htmlFor="lkpSupplierID" className={labelClass}>
                  Supplier<span className="inline-block w-[10px] text-center text-red-500">*</span>:
                </label>

                <CustomLinkedPairSelect
                  optionRowHeight={28}
                  listLook="receipt"
                  maxVisibleRows={7}
                  firstInputId="lkpSupplierID"
                  secondInputId="lkpSupplierName"
                  options={supplierPairOptions}
                  firstValue={lkpSupplierID || null}
                  secondValue={lkpSupplierID || null}
                  firstHeader="Supplier ID"
                  secondHeader="Supplier Name"
                  // 190 px for the ID, 5 px between; the Name box takes the rest of the row, so it ends where Item Name ends
                  firstWidth={190}
                  fluid
                  nameDividerAtBoxEnd
                  gap={5}
                  menuZIndex={999999}
                  menuPortalTarget={document.body}
                  headerFontSize="12px"
                  noOptionsMessage={() => "No Supplier Found"}
                  filterOwnColumn
                  onChange={(option) => selectSupplier(option?.value || "")}
                />
              </div>

              {/* =================================================
                SUPPLIER ITEM ID + REORDER LEVEL + REORDER QTY
            ================================================= */}

              <div
                className={ROW_OF_THREE}
              >
                <label
                  htmlFor="txtSupplierItemID"
                  className={labelClass}
                >
                  Supplier Item ID<span className="inline-block w-[10px] text-center text-red-500">*</span>:
                </label>

                <input
                  id="txtSupplierItemID"
                  name="txtSupplierItemID"
                  type="text"
                  value={txtSupplierItemID}
                  onChange={(e) => setTxtSupplierItemID(e.target.value)}
                  className="input-style w-full min-w-0 max-w-68.75"
                />

                <label htmlFor="txtReorderLevel" className={labelClass}>
                  Reorder Level<span className="inline-block w-[10px]"></span>:
                </label>

                <input
                  id="txtReorderLevel"
                  name="txtReorderLevel"
                  type="text"
                  value={txtReorderLevel}
                  onChange={(e) => setTxtReorderLevel(e.target.value)}
                  className="input-style w-full min-w-0"
                />

                <label htmlFor="txtReoderQty" className={labelClass}>
                  Reorder Qty<span className="inline-block w-[10px]"></span>:
                </label>

                <input
                  id="txtReoderQty"
                  name="txtReoderQty"
                  type="text"
                  value={txtReorderQty}
                  onChange={(e) => setTxtReorderQty(e.target.value)}
                  className="input-style w-full min-w-0"
                />
              </div>

              {/* =================================================
                ALL BRANCHES
            ================================================= */}

              <div className="mb-[5px] flex justify-end">
                {/* ALL BRANCHES */}

                <div
                  className="
                  flex
                  w-[16%]
                  items-center
                  gap-2
                  border
                  border-gray-300
                  p-1
                  whitespace-nowrap
                "
                >
                  <input
                    id="chkAllBranches"
                    name="chkAllBranches"
                    type="checkbox"
                    checked={chkAllBranches}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setChkAllBranches(checked);

                      if (checked) {
                        setRows((currentRows) => {
                          // the branches already in the grid stay as they are; only the missing ones are added
                          const keptRows = currentRows.filter((row) => row.lkpBranch);

                          const addedRows: BranchRow[] = branchOptions
                            .filter((branch) => !keptRows.some((row) => row.lkpBranch === branch.value))
                            .map((branch) => ({
                              id: 0,
                              lkpBranch: branch.value,
                              txtItemLocation: "",
                              chkAllowSaleBelowCost: false,
                              chkInactive: false,
                              fromAllBranches: true,
                            }));

                          const filledRows = [...keptRows, ...addedRows];

                          const blankRows: BranchRow[] = Array.from(
                            { length: Math.max(0, currentRows.length - filledRows.length) },
                            () => ({
                              id: 0,
                              lkpBranch: "",
                              txtItemLocation: "",
                              chkAllowSaleBelowCost: false,
                              chkInactive: false,
                            })
                          );

                          return [...filledRows, ...blankRows].map((row, index) => ({ ...row, id: index + 1 }));
                        });
                      } else if (!hasSavedItem) {
                        // a new item: unticking empties the grid (a saved item keeps its branches)
                        setRows(
                          Array.from({ length: 5 }, (_, index) => ({
                            id: index + 1,
                            lkpBranch: "",
                            txtItemLocation: "",
                            chkAllowSaleBelowCost: false,
                            chkInactive: false,
                          }))
                        );
                      } else {
                        // a saved item: only the rows the tick added go away, the others stay with their values
                        setRows((currentRows) => {
                          const keptRows = currentRows.filter((row) => !row.fromAllBranches);

                          const blankRows: BranchRow[] = Array.from(
                            { length: Math.max(0, 5 - keptRows.length) },
                            () => ({
                              id: 0,
                              lkpBranch: "",
                              txtItemLocation: "",
                              chkAllowSaleBelowCost: false,
                              chkInactive: false,
                            })
                          );

                          return [...keptRows, ...blankRows].map((row, index) => ({ ...row, id: index + 1 }));
                        });
                      }
                    }}
                    className="
                    h-3.75
                    w-3.75
                    accent-blue-600
                  "
                  />

                  <label
                    htmlFor="chkAllBranches"
                    className="
                    text-[12px]
                    text-slate-700
                  "
                  >
                    All Branches
                  </label>
                </div>
              </div>

              {/* =================================================
                BRANCH OPTIONS
            ================================================= */}

              <div>

                <table
                  className="
                  w-full
                  table-fixed
                  border-collapse
                  border
                  border-slate-300
                  text-[11px]
                "
                >
                  <thead>

                    <tr
                      className="
                      h-7.5
                      bg-[#eef9f3]
                      text-[14px]
                      text-gray-600
                    "
                    >

                      {/* =========================================
                        BRANCH
                    ========================================== */}

                      <th
                        className="
                        w-[28%]
                        border
                        border-slate-300
                       px-[2px]
                        text-left
                        font-normal
                      "
                      >
                        <span className="relative inline-block">
                          Branch

                          <span className="text-red-500">*</span>
                        </span>
                      </th>

                      {/* =========================================
                        ITEM LOCATION
                    ========================================== */}

                      <th
                        className="
                        w-[32%]
                        border
                        border-slate-300
                       px-[2px]
                        text-left
                        font-normal
                      "
                      >
                        Item Location
                      </th>

                      {/* =========================================
                        ALLOW SALE BELOW COST
                    ========================================== */}

                      <th
                        className="
                        w-[24%]
                        border
                        border-slate-300
                       px-[2px]
                        text-center
                        font-normal
                        whitespace-nowrap
                      "
                      >
                        Allow Sale Below Cost
                      </th>

                      {/* =========================================
                        INACTIVE
                    ========================================== */}

                      <th
                        className="
                        w-[16%]
                        border
                        border-slate-300
                       px-[2px]
                        text-center
                        font-normal
                        whitespace-nowrap
                      "
                      >
                        Inactive
                      </th>
                    </tr>

                  </thead>

                  <tbody>
                    {rows.map((row) => (

                      <tr
                        key={row.id}
                        className="h-8"
                      >

                        {/* =====================================
                          BRANCH
                      ===================================== */}

                        <td
                          className={`
                          border
                          border-slate-300
                          p-0
                          ${cellFocusClass}
                        `}
                        >
                          <div className="flex h-8 items-stretch">
                            <div className="flex-1 overflow-hidden">
                              <CommonTableSelect
                                optionRowHeight={28}
                                listLook="receipt"
                                inputId={`lkpBranch_${row.id}`}
                                options={branchOptions}
                                value={
                                  branchOptions.find(
                                    (option) =>
                                      option.value ===
                                      row.lkpBranch,
                                  ) || null
                                }
                                onChange={(option) => {
                                  updateRow(
                                    row.id,
                                    "lkpBranch",
                                    option?.value || "",
                                  );

                                  // a branch chosen: on to its Item Location
                                  if (option) {
                                    window.setTimeout(
                                      () =>
                                        document
                                          .getElementById(`txtItemLocation_${row.id}`)
                                          ?.focus(),
                                      0,
                                    );
                                  }
                                }}
                                columns={BRANCH_COLUMNS}
                                width="100%"
                                menuWidth="calc(100% + 70px)"
                                placeholder=""
                                borderColor="transparent"
                                hoverBorderColor="transparent"
                                filterOption={filterLabelOrValue}
                                noOptionsMessage={() => "No Branch Found"}
                                menuPortalTarget={document.body}
                              />
                            </div>

                          </div>
                        </td>

                        {/* =====================================
                          ITEM LOCATION
                      ===================================== */}

                        <td
                          className={`
                          border
                          border-slate-300
                          p-0
                          ${cellFocusClass}
                        `}
                        >
                          <input
                            id={`txtItemLocation_${row.id}`}
                            name={`txtItemLocation_${row.id}`}
                            type="text"
                            value={row.txtItemLocation}
                            onFocus={selectOnFocus}
                            onChange={(e) =>
                              updateRow(row.id, "txtItemLocation", e.target.value)
                            }
                            className="h-6.75 w-full border-0px-[2px] text-[11px] outline-none"
                          />
                        </td>

                        {/* =====================================
                          ALLOW SALE BELOW COST
                      ===================================== */}

                        <td className={`border border-slate-300 text-center ${cellFocusClass}`}>
                          <input
                            id={`chkAllowSaleBelowCost_${row.id}`}
                            name={`chkAllowSaleBelowCost_${row.id}`}
                            type="checkbox"
                            checked={row.chkAllowSaleBelowCost}
                            onChange={(e) =>
                              updateRow(
                                row.id,
                                "chkAllowSaleBelowCost",
                                e.target.checked,
                              )
                            }
                            className="h-3.5 w-3.5 accent-blue-600"
                          />
                        </td>

                        {/* =====================================
                          INACTIVE
                      ===================================== */}

                        <td className={`relative border border-slate-300 text-center ${cellFocusClass}`}>
                          <input
                            id={`chkInactive_${row.id}`}
                            name={`chkInactive_${row.id}`}
                            type="checkbox"
                            checked={
                              row.chkInactive
                            }
                            onChange={(e) =>
                              updateRow(
                                row.id,
                                "chkInactive",
                                e.target.checked,
                              )
                            }
                            className="h-3.5 w-3.5 accent-blue-600"
                          />

                          {/* the x that deletes the row, at the end of the row */}
                          {row.lkpBranch && perms.delete && (
                            <button
                              type="button"
                              tabIndex={-1}
                              aria-label="Delete row"
                              onClick={() => handleDeleteBranchRow(row)}
                              className="absolute inset-y-0 right-0 flex w-5 items-center justify-center text-slate-400 hover:text-red-500"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </td>
                      </tr>

                    ))}

                  </tbody>

                </table>

              </div>

              {/* ===================================================
              ACTION BUTTONS
          =================================================== */}

              <div className="-mb-3">
                <TransactionActions
                  className="mt-3.5 flex justify-center gap-3"
                  actions={[
                    {
                      id: hasSavedItem ? "Modifybtn" : "Savebtn",
                      label: actionWord,
                      underlineIndex: 0,
                      onClick: handleSave,
                      disabled: !canSaveOrModify,
                    },
                    { id: "Findbtn", label: "Search", underlineIndex: 0, onClick: handleFind },
                    {
                      id: "Deletebtn",
                      label: "Delete",
                      underlineIndex: 0,
                      onClick: handleDelete,
                      disabled: !perms.delete,
                    },
                    { id: "Clearbtn", label: "Clear", onClick: handleClear },
                  ]}
                />
              </div>

            </div>

          </div>

        </div>

      </div>

      {/* the "Do you want to delete ?" question - outside the root div: the page's
        Enter-as-Tab must not take the Enter of the Yes / No buttons */}
      {searchOpen && (
        <SearchPopup
          optionRowHeight={28}
          title="Item Search"
          label="Item"
          // two boxes: Item ID 220 px, 5 px, Item Name 435 px. The columns have the same widths in both lists:
          // Item ID 225 px (its box and the gap), Item Name 435 px (its box), Item Group Name 170 px. The ID box's list is
          // "Item ID | Item Name | Item Group Name" (by ID), the Name box's list "Item Name | Item ID | Item Group Name" (by name);
          // the window ends just after the Name box; the open lists run past it (the Name box's list still ends on a 1366 px screen)
          width="660px"
          // the label column is 52 px. The word "Item :" starts about 15 px from the left edge of the window (12 px padding + 3);
          // the boxes end the same 15 px from the right edge (12 px padding + rightSpace 3)
          labelWidth={52}
          pair={{ idWidth: 220, nameListIdWidth: 225, thirdListWidth: 395, idListThirdWidth: 170, sortNameList: true, rightSpace: 3 }}
          // no filterOwnColumn: the text typed in either box is looked for anywhere in the Item ID, the Item Name or the Item Group
          // Name, so every item that contains it is listed
          // the sides (26), the label (52), the two boxes (660) and the space at the right (3): the same 15 px after the boxes as
          // before the word "Item :"
          popupWidth="741px"
          // the window starts 20 px right of the left border of the Item form; it moves further left only when the Name box's
          // list would not end on the screen (on a 1366 px screen: with the sidebar open). The Name box is 435 px, so that the
          // longest item names show in full
          leftEdgeId="pnlItem"
          leftEdgeShift={20}
          // the window ends where the heading row of the open list ends (as on the Company page)
          bodyHeight="92px"
          // 14 rows before the scroll bar (fewer on a low screen)
          maxVisibleRows={14}
          columns={[
            { key: "lkpItemID", label: "Item ID" },
            { key: "txtItemName", label: "Item Name" },
            { key: "txtItemGroupName", label: "Item Group Name" },
          ]}
          rows={searchRowsWithGroup}
          getKey={(row) => row.lkpItemID}
          loading={searchLoading}
          onSelect={handleSearchPick}
          onClose={() => {
            setSearchOpen(false);
            document.getElementById("txtItemID")?.focus();
          }}
        />
      )}
      {dialog}
      {messageDialog}
    </>
  );
};

export default ItemPage;
