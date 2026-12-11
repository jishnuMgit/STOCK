import React, { useEffect, useRef, useState } from "react";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import SearchPopup from "../../../components/common/SearchPopup";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../hooks/useMessageModal";
import TransactionActions from "../../../components/common/TransactionActions";
import { useInitialFocus } from "../../../hooks/useInitialFocus";
import CommonTableSelect from "../../../components/common/CommonTableSelect";
import Header from "../../../components/common/Header";
import { tryGetServerDate } from "../../../utils/serverDate";

// ============================================================
// TYPES
// ============================================================

type Option = {
  value: string;
  label: string;
  // the percentage the slab carries (tblvatslab.fvatper) - shown in the VAT % box
  txtVATPer?: string;
  // the slab's description (tblvatslab.fdescription) - the second column of the VAT Slab list
  txtDescription?: string;
  // what the chosen box shows (VAT Slab: the description)
  txtBoxText?: string;
};

// ============================================================
// STOCK / NON-STOCK LIST
// The same list as the Branch list of the reports: the name first (as wide as the box), the ID in a 70 px column that hangs out
// past the right edge of the box, a header line on top. The box shows the name (fpname); lkpFSN keeps the ID (fpid).
// ============================================================

const SN_COLUMNS = [
  { key: "label", label: "Type", width: "1fr" },
  { key: "value", label: "ID", width: "70px", align: "right" as const },
];

// the VAT slab list: "Description | ID", as the Stock / Non-stock list. The Description column is as wide as the box
// (30% of the fixed-width window), so the ID column starts where the box ends
const VAT_SLAB_COLUMNS = [
  { key: "txtDescription", label: "Description", width: "147px" },
  { key: "label", label: "ID", width: "1fr", align: "right" as const },
];

// typing in the VAT Slab box filters its list by the ID or the description
const filterVATSlab = (option: { data: { label: string; txtDescription?: unknown } }, input: string) => {
  const search = input.trim().toLowerCase();

  return (
    !search ||
    option.data.label.toLowerCase().includes(search) ||
    String(option.data.txtDescription ?? "").toLowerCase().includes(search)
  );
};

// ============================================================
// ITEM GROUP
// ============================================================


// dbo.tblmenu fmenuid for the Item Group page (fmenucaption = "Item Group").
const MENU_ID = "010202";

const ItemGroupPage: React.FC = () => {
  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  // the common themed question window (the same as on the other screens)
  const { confirm, dialog } = useConfirmModal();
  // the standard message of a delete that failed
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal("Item Group");
  // where the cursor starts: the Item Group ID box
  useInitialFocus(true, "txtItemGroupID");

  const [txtItemGroupID, setTxtItemGroupID] = useState("");
  // the number of the latest load: Clear raises it, so an answer still on its way cannot fill the emptied form again
  const findRequest = useRef(0);
  // the group as it was loaded: Modify says "There are no changes to save." when the boxes still hold it
  const loadedGroup = useRef("");
  const [txtItemGroupName, setTxtItemGroupName] = useState("");
  const [lkpFSN, setLkpFSN] = useState(""); // Stock / Non-stock: the id that is saved (tblitemgroup.fsn)

  // Stock / Non-stock list (tblstockparam, IGTP): the box shows the name, lkpFSN keeps the id
  const [snOptions, setSnOptions] = useState<Option[]>([]);

  // Does the Item Group ID already exist? false -> the button says Save
  // (new group), true -> Modify. Set by the load (leaving the ID box),
  // reset when the ID is typed.
  const [hasSavedItemGroup, setHasSavedItemGroup] = useState(false);

  // the company's VAT slabs, loaded from tblvatslab (S / Z / NT ...)
  const [vatSlabOptions, setVatSlabOptions] = useState<Option[]>([]);

  const [lkpVATSlab, setLkpVATSlab] = useState("");

  const [txtVATPer, setTxtVATPer] = useState("0.00");

  // ==========================================================
  // LOAD VAT SLABS (lkpVATSlab dropdown)
  // ==========================================================

  useEffect(() => {
    const loadVATSlabs = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getVATSlabList: no PstrCoID in localStorage");
          return;
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/ItemGroup/getVATSlabList?PstrCoID=${PstrCoID}`,
        );

        if (!response.ok) {
          throw new Error(`HTTP Error: ${response.status}`);
        }

        const result = await response.json();

        if (!result.success) {
          console.error("getVATSlabList failed:", result.message);
          notify.error(`getVATSlabList failed: ${result.message}`);
          return;
        }

        setVatSlabOptions(
          (result.data || []).map(
            (slab: { lkpVATSlab: string; txtVATPer: string; txtDescription: string | null }) => ({
              value: slab.lkpVATSlab,
              label: slab.lkpVATSlab,
              txtVATPer: slab.txtVATPer,
              txtDescription: slab.txtDescription ?? "",
              // what the box shows: the description (the ID for a slab without one)
              txtBoxText: slab.txtDescription || slab.lkpVATSlab,
            }),
          ),
        );
      } catch (error) {
        console.error("getVATSlabList error:", error);
        notify.error(
          `getVATSlabList error: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };

    loadVATSlabs();
  }, []);

  // ==========================================================
  // LOAD STOCK / NON-STOCK (lkpFSN dropdown)
  // ==========================================================

  useEffect(() => {
    const loadItemGroupTypes = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getItemGroupTypeList: no PstrCoID in localStorage");
          return;
        }

        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/ItemGroup/getItemGroupTypeList?PstrCoID=${PstrCoID}`,
        );
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load Stock / Non-stock");
          return;
        }

        setSnOptions(
          (result.data || []).map(
            (type: { lkpFSN: string; lkpFSNName: string }) => ({
              value: type.lkpFSN,
              label: type.lkpFSNName,
            }),
          ),
        );
      } catch (error) {
        console.error("getItemGroupTypeList error:", error);
        notify.error("Cannot connect to Item Group API.");
      }
    };

    loadItemGroupTypes();
  }, []);

  // ==========================================================
  // VAT SLAB CHANGE
  // ==========================================================

  const handleVATSlabChange = (
    option: Option | null,
  ) => {
    setLkpVATSlab(option?.value ?? "");

    // the percentage comes with the slab
    setTxtVATPer(Number(option?.txtVATPer ?? 0).toFixed(2));
  };

  // ==========================================================
  // FIND ITEM GROUP (mode 'G1')
  //
  // Runs when the Item Group ID box is left. An ID that doesn't exist
  // yet is the normal case for a new group, so a miss stays quiet.
  // ==========================================================

  const findItemGroup = async (itemGroupId: string): Promise<boolean> => {
    if (!itemGroupId.trim()) {
      return false;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");

    if (!PstrCoID) {
      notify.error("Company ID not found. Please log in again.");
      return false;
    }

    const requestNo = ++findRequest.current;

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/ItemGroup/getItemGroup?PstrCoID=${PstrCoID}&txtItemGroupID=${encodeURIComponent(itemGroupId.trim())}`,
      );

      const result = await response.json();

      if (requestNo !== findRequest.current) return false;

      if (!response.ok || !result.success) {
        setHasSavedItemGroup(false);
        return false;
      }

      loadedGroup.current = JSON.stringify([
        itemGroupId.trim(),
        result.data.txtItemGroupName || "",
        result.data.lkpFSN || "",
        result.data.lkpVATSlab || "",
      ]);
      setHasSavedItemGroup(true);
      setTxtItemGroupName(result.data.txtItemGroupName || "");
      setLkpFSN(result.data.lkpFSN || "");
      setLkpVATSlab(result.data.lkpVATSlab || "");
      setTxtVATPer(Number(result.data.txtVATPer ?? 0).toFixed(2));
      return true;
    } catch (error) {
      console.error("getItemGroup error:", error);
      notify.error("Cannot connect to Item Group API.");
      return false;
    }
  };

  // ==========================================================
  // SEARCH (the Search button, Ctrl+F)
  //
  // A small window with two boxes, Item Group ID and Item Group Name (as on
  // the Sales Price List), and under them Stock / Non-stock to narrow the
  // list. The group picked is loaded into the page.
  // ==========================================================

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchRows, setSearchRows] = useState<
    { lkpItemGroupID: string; txtItemGroupName: string; lkpFSN: string | null }[]
  >([]);

  const handleSearch = async () => {
    const PstrCoID = localStorage.getItem("PstrCoID");

    if (!PstrCoID) {
      notify.error("Company ID not found. Please log in again.");
      return;
    }

    setSearchOpen(true);
    setSearchLoading(true);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/ItemGroup/getItemGroupSearchList?PstrCoID=${encodeURIComponent(PstrCoID)}`,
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
      console.error("getItemGroupSearchList error:", error);
      setSearchOpen(false);
      notify.error("Search failed");
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSearchPick = async (row: { lkpItemGroupID: string }) => {
    setSearchOpen(false);
    setTxtItemGroupID(row.lkpItemGroupID);
    const found = await findItemGroup(row.lkpItemGroupID);
    if (!found) notify.info("Item Group not found");
    else document.getElementById("txtItemGroupName")?.focus();
  };

  // ==========================================================
  // SAVE / MODIFY
  //
  // The one button: Save for a new Item Group ID, Modify for one that
  // already exists (the old form switched its button text between
  // "&Save" and "&Modify").
  // ==========================================================

  const actionWord = hasSavedItemGroup ? "Modify" : "Save";
  const canSaveOrModify = hasSavedItemGroup ? perms.modify : perms.save;

  const handleSave = async () => {
    if (!canSaveOrModify) {
      notify.error(`You do not have permission to ${actionWord}.`);
      return;
    }

    // the boxes with the red *, in page order - the first empty one stops the
    // save and gets the cursor (the server checks the same list)
    const requiredBoxes: { id: string; value: string; message: string }[] = [
      { id: "txtItemGroupID", value: txtItemGroupID, message: "Please input 'Item Group ID'" },
      { id: "txtItemGroupName", value: txtItemGroupName, message: "Please input 'Item Group Name'" },
      { id: "lkpFSN", value: lkpFSN, message: "Please select 'Stock / Non-stock'" },
      { id: "lkpVATSlab", value: lkpVATSlab, message: "Please select 'VAT Slab'" },
    ];

    const missing = requiredBoxes.find((box) => !box.value.trim());

    if (missing) {
      notify.warning(missing.message);
      document.getElementById(missing.id)?.focus();
      return;
    }

    if (
      hasSavedItemGroup &&
      loadedGroup.current === JSON.stringify([txtItemGroupID.trim(), txtItemGroupName, lkpFSN, lkpVATSlab])
    ) {
      notify.info("There are no changes to save.");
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
      // the time of the save: the database server's clock (the common /datetime/server-date), written on the row(s)
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/ItemGroup/saveItemGroup`,
        {
          method: "POST",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            PstrUserID,
            dtpServerDate,
            txtItemGroupID,
            txtItemGroupName,
            lkpFSN,
            lkpVATSlab,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(
          result.message ||
          (hasSavedItemGroup
            ? "Not modified, try again."
            : "Not saved, try again."),
        );

        // the backend validator names the field that failed - same name as
        // the element id, so the cursor goes straight into it
        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      // after OK on the message the page is emptied and the cursor goes to the Item Group ID
      notify.success(hasSavedItemGroup ? "Modified Successfully" : "Saved Successfully", clearForNext);
    } catch (error) {
      console.error("saveItemGroup error:", error);
      notify.error("Cannot connect to Item Group API.");
    }
  };

  // ==========================================================
  // DELETE
  // ==========================================================

  const handleDelete = async () => {
    if (!perms.delete) {
      notify.error("You do not have permission to Delete.");
      return;
    }

    if (!txtItemGroupID.trim()) {
      notify.warning("Please input 'Item Group ID'");
      document.getElementById("txtItemGroupID")?.focus();
      return;
    }

    const shouldDelete = await confirm({
      title: "Item Group",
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
        `${import.meta.env.VITE_API_URL}/ItemGroup/deleteItemGroup`,
        {
          method: "DELETE",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            PstrUserID,
            txtItemGroupID,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not deleted, try again");
        return;
      }

      // the page is emptied after OK on the message
      notify.success("Deleted Successfully", clearForNext);
    } catch (error) {
      console.error("deleteItemGroup error:", error);
      notify.error("Cannot connect to Item Group API.");
    }
  };

  // ==========================================================
  // CLEAR
  // ==========================================================

  // everything under the Item Group ID
  const clearDetails = () => {
    loadedGroup.current = "";
    setTxtItemGroupName("");
    setLkpFSN("");
    setLkpVATSlab("");
    setTxtVATPer("0.00");
  };

  const handleClear = () => {
    findRequest.current += 1;
    setHasSavedItemGroup(false);
    setTxtItemGroupID("");
    clearDetails();
  };

  const focusItemGroupID = () => {
    window.setTimeout(() => document.getElementById("txtItemGroupID")?.focus(), 0);
  };

  // Clear, and after Save / Modify / Delete: empty the form and put the cursor in the Item Group ID
  const clearForNext = () => {
    handleClear();
    focusItemGroupID();
  };

  // The keys of the Payment screen: Ctrl+S Save / Modify, Ctrl+F Search, Ctrl+D Delete
  useCtrlShortcuts({
    s: handleSave,
    f: handleSearch,
    d: handleDelete,
  });

  return (
    <>
      {/* the page scrolls with the wheel, without showing its scroll bar */}
      <style>{`
        .app-shell-main { scrollbar-width: none; }
        .app-shell-main::-webkit-scrollbar { display: none; }
      `}</style>
      <div
        onKeyDown={handleEnterAsTab}
        className="pt-6 flex min-h-full w-full items-start justify-center bg-white"
      >
        {/* no overflow-hidden: the VAT Slab list must stay visible */}
        <div className="w-[675px] max-w-full border border-slate-400 bg-white shadow-sm">

          {/* ====================================================
            TITLE
        ==================================================== */}

          <Header Name="Item Group" />

          {/* ====================================================
            FORM
        ==================================================== */}

          <div className="p-[12px] mb-3">

            {/* ITEM GROUP ID */}

            <div className="mb-[8px] grid grid-cols-[150px_1fr] items-center">
              <label
                htmlFor="txtItemGroupID"
                className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                {/* the * between the words and the colon, as on the Company page */}
                Item Group ID<span className="inline-block w-[10px] text-center text-red-500">*</span>:
              </label>

              <div className="relative">
                <input
                  id="txtItemGroupID"
                  name="txtItemGroupID"
                  type="text"
                  autoComplete="off"
                  maxLength={12}
                  aria-required="true"
                  value={txtItemGroupID}
                  onChange={(e) => {
                    setTxtItemGroupID(e.target.value);
                    setHasSavedItemGroup(false);
                    // an answer still on its way is for the old ID
                    findRequest.current += 1;
                    // the details on the screen are those of the group that was loaded: with another ID they are emptied
                    // (what was typed for a new group stays)
                    if (loadedGroup.current) clearDetails();
                  }}
                  onBlur={() => findItemGroup(txtItemGroupID)}
                  className="w-[30%] input-style"
                />
              </div>
            </div>

            {/* ITEM GROUP NAME */}

            <div className="mb-[8px] grid grid-cols-[150px_1fr] items-center">
              <label
                htmlFor="txtItemGroupName"
                className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                {/* the * between the words and the colon, as on the Company page */}
                Item Group Name<span className="inline-block w-[10px] text-center text-red-500">*</span>:
              </label>

              <div className="relative">
                <input
                  id="txtItemGroupName"
                  name="txtItemGroupName"
                  type="text"
                  autoComplete="off"
                  maxLength={60}
                  aria-required="true"
                  value={txtItemGroupName}
                  onChange={(e) => setTxtItemGroupName(e.target.value)}
                  className="w-full input-style"
                />
              </div>
            </div>

            {/* STOCK / NON-STOCK */}

            <div className="mb-[8px] grid grid-cols-[150px_1fr] items-center">
              <label
                htmlFor="lkpFSN"
                className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                {/* the * between the words and the colon, as on the Company page */}
                Stock / Non-stock<span className="inline-block w-[10px] text-center text-red-500">*</span>:
              </label>

              <div className="w-[30%]">
                <CommonTableSelect
                  listLook="receipt"
                  inputId="lkpFSN"
                  options={snOptions}
                  value={snOptions.find((option) => option.value === lkpFSN) || null}
                  onChange={(option) => setLkpFSN(option?.value ?? "")}
                  columns={SN_COLUMNS}
                  width="100%"
                  menuWidth="calc(100% + 70px)"
                  isSearchable={false}
                  placeholder=""
                  menuPortalTarget={
                    typeof document !== "undefined" ? document.body : undefined
                  }
                />
              </div>
            </div>

            {/* VAT SLAB */}

            <div className="mb-[8px] grid grid-cols-[150px_1fr] items-center">
              <label
                htmlFor="lkpVATSlab"
                className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                {/* the * between the words and the colon, as on the Company page */}
                VAT Slab<span className="inline-block w-[10px] text-center text-red-500">*</span>:
              </label>

              <div className="w-[30%]">
                <CommonTableSelect
                  listLook="receipt"
                  inputId="lkpVATSlab"
                  options={vatSlabOptions}
                  value={
                    vatSlabOptions.find(
                      (option) => option.value === lkpVATSlab,
                    ) || null
                  }
                  onChange={(option) => handleVATSlabChange(option as Option | null)}
                  columns={VAT_SLAB_COLUMNS}
                  valueKey="txtBoxText"
                  width="100%"
                  menuWidth="calc(100% + 70px)" /* the 70 px past the box are the ID column */
                  isSearchable
                  filterOption={filterVATSlab}
                  noOptionsMessage={() => "No VAT Slab Found"}
                  placeholder=""
                  menuPortalTarget={
                    typeof document !== "undefined" ? document.body : undefined
                  }
                />
              </div>
            </div>

            {/* VAT % (follows the slab) */}

            <div className="mb-[8px] grid grid-cols-[150px_1fr] items-center">
              <label
                htmlFor="txtVATPer"
                className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600"
              >
                {/* the * between the words and the colon, as on the Company page */}
                VAT %<span className="inline-block w-[10px] text-center text-red-500">*</span>:
              </label>

              <div className="relative">
                <input
                  id="txtVATPer"
                  name="txtVATPer"
                  type="text"
                  inputMode="decimal"
                  value={txtVATPer}
                  readOnly
                  tabIndex={-1}
                  className="w-[30%] input-style cursor-not-allowed !bg-slate-50 text-right !text-slate-500"
                />
              </div>
            </div>

            {/* ==================================================
              BUTTONS
          ================================================== */}

            <div className="-mb-3">
              <TransactionActions
                className="mt-[14px] flex justify-center gap-3"
                actions={[
                  {
                    id: hasSavedItemGroup ? "btnModify" : "btnSave",
                    label: actionWord,
                    underlineIndex: 0,
                    onClick: handleSave,
                    disabled: !canSaveOrModify,
                  },
                  { id: "btnSearch", label: "Search", underlineIndex: 0, onClick: handleSearch },
                  {
                    id: "btnDelete",
                    label: "Delete",
                    underlineIndex: 0,
                    onClick: handleDelete,
                    disabled: !perms.delete,
                  },
                  { id: "btnClear", label: "Clear", onClick: clearForNext },
                ]}
              />
            </div>
          </div>
        </div>

      </div>

      {/* the "Do you want to delete ?" question - outside the root div: the page's
        Enter-as-Tab must not take the Enter of the Yes / No buttons */}
      {searchOpen && (
        <SearchPopup
          optionRowHeight={28}
          title="Item Group Search"
          label="Item Group"
          labelWidth={98}
          // two boxes: Item Group ID 150 px (as on the form), 5 px, Item Group Name 440 px. The columns have the same widths in both
          // lists: Item Group ID 155 px (its box and the gap), Item Group Name 440 px (its box), S/N 60 px. The ID box's list is
          // "Item Group ID | Item Group Name | S/N" (by ID), the Name box's list "Item Group Name | Item Group ID | S/N" (by name);
          // the window ends just after the Name box; the Name box's list runs past it (still on the screen: the window is centred)
          width="595px"
          // the same small margin as the Item search: the word "Item Group :" (82 px wide) starts about 17 px from the left edge of the
          // window (12 px padding + 5)
          pair={{ idWidth: 150, nameListIdWidth: 155, thirdListWidth: 215, idListThirdWidth: 60, sortNameList: true, rightSpace: 4 }}
          // no filterOwnColumn: the text typed in either box is looked for anywhere in the Item Group ID, the Item Group Name or the
          // S/N, so every group that contains it is listed
          // the sides (26), the label (98), the two boxes (595) and the space at the right (4): the same 17 px after the boxes as before
          // the word "Item Group :"
          popupWidth="723px"
          // the window ends where the heading row of the open list ends (as on the Company page)
          bodyHeight="92px"
          // 14 rows before the scroll bar (fewer on a low screen)
          maxVisibleRows={14}
          columns={[
            { key: "lkpItemGroupID", label: "Item Group ID" },
            { key: "txtItemGroupName", label: "Item Group Name" },
            { key: "lkpFSN", label: "S/N" },
          ]}
          rows={searchRows}
          getKey={(row) => row.lkpItemGroupID}
          loading={searchLoading}
          onSelect={handleSearchPick}
          onClose={() => {
            setSearchOpen(false);
            document.getElementById("txtItemGroupID")?.focus();
          }}
        />
      )}
      {dialog}
      {messageDialog}
    </>
  );
};

export default ItemGroupPage;
