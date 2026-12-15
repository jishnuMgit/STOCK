import { sortCustomersByName } from "../../../utils/customerSort";
import { useInitialFocus } from "../../../hooks/useInitialFocus";
import React, { useMemo, useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import CustomLinkedPairSelect, {
  type PairSelectOption,
} from "../../../components/common/CustomLinkedPairSelect";
import { FILTER_GAP } from "../../../components/common/ReportFilters";
import Header from "../../../components/sharecomponents/Header";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../hooks/useMessageModal";
import TransactionActions from "../../../components/common/TransactionActions";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useGridCellFocus } from "../../../hooks/useGridCellFocus";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { apiFetch } from "../../../utils/session";
import { tryGetServerDate } from "../../../utils/serverDate";
import { useWindowActiveRef } from "../../../components/Mdi/WindowContext";

/* =========================================================
   CUSTOMER DIVISION (Finance > Setup > Customer Division)
   The port of the old frmCustomerDivision:
     - the customer is chosen (only customers that have divisions are listed)
     - the grid shows that customer's divisions; a blank row is always at the end
     - Save sends only what changed: new divisionRows, changed divisionRows and removed divisionRows, in one transaction
     - a division that transactions already use cannot be deleted, and its ID cannot be changed
========================================================= */

type Column = "txtDivisionID" | "txtDivisionName" | "txtDivisionName_AR";

type DivisionRow = {
  key: number;
  txtDivisionID: string;
  txtDivisionName: string;
  txtDivisionName_AR: string; // Arabic name
  // the division id it had when it was loaded (null for a row typed on the page and not saved yet) - tells a
  // changed row from a new row
  txtOriginalDivisionID: string | null;
};

type LoadedDivision = {
  txtDivisionID: string;
  txtDivisionName: string | null;
  txtDivisionName_AR: string | null;
};

const CUSTOMER_DIVISION_API = `${import.meta.env.VITE_API_URL}/CustomerDivision`;

const MENU_ID = "110207"; // tblmenu: mnuCustomerDivision

// the lengths of the columns (tblcustdivision) and the message when a longer value is typed or pasted
const COLUMN_LIMITS: Record<Column, { max: number; message: string }> = {
  txtDivisionID: { max: 8, message: "Division ID can be 8 characters at most" },
  txtDivisionName: { max: 60, message: "Division Name can be 60 characters at most" },
  txtDivisionName_AR: {
    max: 60,
    message: "Division Name (Arabic) can be 60 characters at most",
  },
};
const MIN_ROWS = 11; // at least this many rows are always on the screen (filled ones + blanks)

let rowKeyCounter = 0;
const nextRowKey = () => ++rowKeyCounter;

const emptyDivisionRow = (): DivisionRow => ({
  key: nextRowKey(),
  txtDivisionID: "",
  txtDivisionName: "",
  txtDivisionName_AR: "",
  txtOriginalDivisionID: null,
});

const isEmptyDivisionRow = (row: DivisionRow) =>
  !row.txtDivisionID && !row.txtDivisionName && !row.txtDivisionName_AR;

/** keeps one empty "new" row at the end and at least MIN_ROWS rows in total */
const padDivisionRows = (divisionRows: DivisionRow[]): DivisionRow[] => {
  const result = [...divisionRows];
  if (result.length === 0 || !isEmptyDivisionRow(result[result.length - 1])) {
    result.push(emptyDivisionRow());
  }
  while (result.length < MIN_ROWS) result.push(emptyDivisionRow());
  return result;
};

const cellInputClass =
  "h-[34px] w-full bg-transparent pl-[2px] pr-2 text-[13px] text-[#24364d] outline-none focus:bg-[#f1f8ff]";

const thClass =
  "h-[34px] border border-[#B7ECD0] bg-[#EEFBF4] pl-[2px] pr-2 text-[14px] font-normal text-gray-600";

const CustomerDivisionPage: React.FC = () => {
  // the cursor starts here when the page opens
  useInitialFocus(true, "lkpCsAccountID");

  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  const { confirm, dialog } = useConfirmModal();
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal("Customer Division");
  // the cell the cursor is in is outlined (a typed-in box has its text selected)
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();

  const [lkpCsAccountID, setLkpCsAccountID] = useState<string | null>(null); // lkpCsAccountID / lkpCsAccountName

  // the customers that have divisions (Customer ID and Customer Name boxes), from the Customer Division controller
  const [lkpCsAccountOptions, setLkpCsAccountOptions] = useState<PairSelectOption[]>([]);
  // the server sends the customers in name order (the Name box's list); the ID box's list is in ID order
  const lkpCsAccountIdOptions = useMemo<PairSelectOption[]>(
    () => [...lkpCsAccountOptions].sort((a, b) => a.firstLabel.localeCompare(b.firstLabel, undefined, { numeric: true })),
    [lkpCsAccountOptions],
  );
  // the Customer Name box lists the customers alphabetically (A-Z) by name
  const lkpCsAccountNameOptions = useMemo<PairSelectOption[]>(
    () => sortCustomersByName(lkpCsAccountOptions, (o) => o.secondLabel),
    [lkpCsAccountOptions],
  );

  const [divisionRows, setDivisionRows] = useState<DivisionRow[]>(() => padDivisionRows([]));
  const [selectedRowKey, setSelectedRowKey] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // the saved values by division id (to see which rows were changed)
  const [loadedDivisions, setLoadedDivisions] = useState<Record<string, { name: string; nameAR: string }>>({});

  // saved divisions that transactions already use (true) or not (false)
  const [usedDivisionIDs, setUsedDivisionIDs] = useState<Record<string, boolean>>({});

  /* ------------------------------------------------ THE CUSTOMERS */

  useEffect(() => {
    const getCustomerDivisionLookups = async () => {
      try {
        const response = await apiFetch(`${CUSTOMER_DIVISION_API}/getLookups`);
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load the Customers");
          return;
        }

        setLkpCsAccountOptions(
          (result.customers || []).map(
            (row: { lkpCsAccountID: string; lkpCsAccountName: string }) => ({
              value: row.lkpCsAccountID,
              firstLabel: row.lkpCsAccountID,
              secondLabel: row.lkpCsAccountName,
            }),
          ),
        );
      } catch (error: unknown) {
        console.error("customerDivision lookups error:", error);
        notify.error("Cannot connect to the Customer Division CUSTOMER_DIVISION_API.");
      }
    };

    void getCustomerDivisionLookups();
  }, []);

  /* ------------------------------------- THE DIVISIONS OF A CUSTOMER */

  const showDivisionRows = (list: LoadedDivision[]) => {
    const loadedMap: Record<string, { name: string; nameAR: string }> = {};

    const fresh = padDivisionRows(
      list.map((division) => {
        loadedMap[division.txtDivisionID] = {
          name: division.txtDivisionName ?? "",
          nameAR: division.txtDivisionName_AR ?? "",
        };
        return {
          key: nextRowKey(),
          txtDivisionID: division.txtDivisionID,
          txtDivisionName: division.txtDivisionName ?? "",
          txtDivisionName_AR: division.txtDivisionName_AR ?? "",
          txtOriginalDivisionID: division.txtDivisionID,
        };
      }),
    );

    setDivisionRows(fresh);
    setLoadedDivisions(loadedMap);
    setUsedDivisionIDs({});

    // the cursor goes to the first empty row (after the last saved division), ready for a new one
    const firstEmpty = fresh.find((row) => isEmptyDivisionRow(row));
    setSelectedRowKey(firstEmpty?.key ?? null);
  };

  const getCustomerDivisions = useCallback(async (customerId: string | null) => {
    if (!customerId) {
      showDivisionRows([]);
      return;
    }

    try {
      const response = await apiFetch(`${CUSTOMER_DIVISION_API}/getDivisions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lkpCsAccountID: customerId }),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Failed to load the divisions");
        return;
      }

      showDivisionRows(result.divisions || []);
    } catch (error: unknown) {
      console.error("customerDivision divisions error:", error);
      notify.error("Cannot connect to the Customer Division CUSTOMER_DIVISION_API.");
    }
  }, []);

  const selectCustomer = (customerId: string | null) => {
    setLkpCsAccountID(customerId);
    void getCustomerDivisions(customerId);
  };

  /* ------------------------------------------------------- HELPERS */

  const indexOfRowKey = (key: number) => divisionRows.findIndex((row) => row.key === key);

  const focusCell = (column: Column, index: number) => {
    if (index < 0) return;

    requestAnimationFrame(() => {
      const input = document.getElementById(`${column}-${index}`) as HTMLInputElement | null;

      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    });
  };

  // ARE TRANSACTIONS USING THIS SAVED DIVISION? (the old HaveTrans)
  const haveDivisionTrans = async (id: string): Promise<boolean> => {
    if (!lkpCsAccountID) return false;
    if (usedDivisionIDs[id] !== undefined) return usedDivisionIDs[id];

    try {
      const response = await apiFetch(`${CUSTOMER_DIVISION_API}/used`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lkpCsAccountID, txtDivisionID: id }),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Could not check the transactions");
        return true; // when in doubt, do not allow the change
      }

      setUsedDivisionIDs((previous) => ({ ...previous, [id]: !!result.used }));
      return !!result.used;
    } catch {
      notify.error("Could not check the transactions.");
      return true;
    }
  };

  // MAY THIS CELL OF A SAVED DIVISION BE EDITED?
  //  - any change of a saved division needs the Modify right
  //  - the ID itself is refused when transactions already use it
  // A row typed on the page and not saved yet can always be edited.
  const isEditBlocked = (row: DivisionRow, column: Column): boolean => {
    if (row.txtOriginalDivisionID === null) return false;

    if (!perms.modify) {
      notify.warning("You don't have the permission to modify");
      return true;
    }

    if (column === "txtDivisionID" && usedDivisionIDs[row.txtOriginalDivisionID] === true) {
      notify.warning(
        "You can't modify the 'Division ID'. Some transactions already entered with this 'Division'",
      );
      return true;
    }

    return false;
  };

  const updateDivisionCell = (key: number, column: Column, value: string) => {
    const row = divisionRows.find((r) => r.key === key);
    if (!row || isEditBlocked(row, column)) return;

    // a longer value (typed or pasted) is cut at the limit, with a message - not silently
    const limit = COLUMN_LIMITS[column];
    if (value.length > limit.max) {
      notify.warning(limit.message);
      value = value.slice(0, limit.max);
    }

    setDivisionRows((previous) =>
      padDivisionRows(previous.map((r) => (r.key === key ? { ...r, [column]: value } : r))),
    );
  };

  // is the ID / name of this row also in another row (capitals do not matter)
  const isDuplicate = (row: DivisionRow, column: "txtDivisionID" | "txtDivisionName") => {
    const value = row[column].trim().toLowerCase();
    return value !== "" && divisionRows.some((other) => other.key !== row.key && other[column].trim().toLowerCase() === value);
  };

  const duplicateMessage = (column: "txtDivisionID" | "txtDivisionName", value: string) =>
    `${column === "txtDivisionID" ? "Division ID" : "Division Name"} '${value}' already exists`;

  // the box and value already warned about: the message shows once, so the user can still click Clear or another box
  const warnedDuplicate = useRef("");

  // LEAVING THE ID / NAME BOX (the old grdvCustDivision_ValidateRow): a value already in the grid gets a message that names
  // it. What was typed stays in the box; Save refuses it until it is changed
  const handleCellBlur = (key: number, column: "txtDivisionID" | "txtDivisionName") => {
    const row = divisionRows.find((r) => r.key === key);
    if (!row) return;

    const value = row[column].trim();
    const original =
      row.txtOriginalDivisionID === null
        ? ""
        : column === "txtDivisionID"
          ? row.txtOriginalDivisionID
          : (loadedDivisions[row.txtOriginalDivisionID]?.name ?? "");

    // an emptied box of a saved division goes back to what it was
    if (value === "") {
      if (row.txtOriginalDivisionID !== null) {
        setDivisionRows((previous) =>
          padDivisionRows(previous.map((r) => (r.key === key ? { ...r, [column]: original } : r))),
        );
      }
      return;
    }

    const warned = `${key}|${column}|${value}`;

    if (isDuplicate(row, column) && warnedDuplicate.current !== warned) {
      warnedDuplicate.current = warned;
      notify.warning(duplicateMessage(column, value));
      focusCell(column, indexOfRowKey(key));
    }
  };

  /* ------------------------------------------------- DELETE A ROW
     (the old Delete key on the grid): Ctrl+Delete, or the x button on the selected row.
     A row typed and not saved just leaves the grid. A saved division goes from the database at once, after the Delete
     right, the "used by transactions?" check and the question. */

  const deleteDivisionRow = async (key: number) => {
    const row = divisionRows.find((r) => r.key === key);
    if (!row || isEmptyDivisionRow(row)) return;

    const original = row.txtOriginalDivisionID;

    if (original !== null) {
      if (!perms.delete) {
        notify.warning("You don't have the permission to delete");
        return;
      }

      if (await haveDivisionTrans(original)) {
        notify.warning(
          "You can't delete. Some transactions already entered with this 'Division'",
        );
        return;
      }

      const shouldDelete = await confirm({
        title: "Customer Division",
        message: "Do you want to Delete?",
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
      });
      if (!shouldDelete) return;

      try {
        const response = await apiFetch(`${CUSTOMER_DIVISION_API}/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lkpCsAccountID, inserted: [], updated: [], deleted: [original] }),
        });
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "Not deleted, try again");
          return;
        }

        // the common message of a delete, then the row leaves the grid
        notify.success("Deleted Successfully");
      } catch {
        notify.error("Not deleted, try again");
        return;
      }
    }

    const index = indexOfRowKey(key);
    setDivisionRows((previous) => padDivisionRows(previous.filter((r) => r.key !== key)));
    focusCell("txtDivisionID", index);
  };

  /* ------------------------------------------------------- KEYBOARD */

  const focusSaveButton = () => document.getElementById("btnSave")?.focus();

  const handleCellKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    index: number,
    key: number,
    column: Column,
  ) => {
    // Enter on an EMPTY id, and Escape, go to Save
    if (
      (event.key === "Enter" && column === "txtDivisionID" && event.currentTarget.value.trim() === "") ||
      event.key === "Escape"
    ) {
      event.preventDefault();
      focusSaveButton();
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusCell(column, index + 1);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      focusCell(column, index - 1);
      return;
    }

    if (event.key === "Delete" && event.ctrlKey) {
      event.preventDefault();
      void deleteDivisionRow(key);
    }
  };

  // Enter on a BUTTON presses it. Enter anywhere else moves on to the next box, as on the other pages.
  const handlePageKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;

    if (event.key === "Enter" && target.tagName === "BUTTON") {
      event.preventDefault();
      target.click();
      return;
    }

    handleEnterAsTab(event);
  };

  /* ------------------------------------------ SAVE / MODIFY (sends only what changed) */

  const handleSave = async () => {
    if (!lkpCsAccountID) {
      notify.warning("Please select 'Customer'");
      document.getElementById("lkpCsAccountID")?.focus();
      return;
    }

    const inserted: { txtDivisionID: string; txtDivisionName: string; txtDivisionName_AR: string }[] = [];
    const updated: {
      txtOriginalDivisionID: string;
      txtDivisionID: string;
      txtDivisionName: string;
      txtDivisionName_AR: string;
    }[] = [];

    for (let i = 0; i < divisionRows.length; i++) {
      const row = divisionRows[i];
      if (isEmptyDivisionRow(row)) continue;

      const id = row.txtDivisionID.trim();
      const name = row.txtDivisionName.trim();
      const nameAR = row.txtDivisionName_AR.trim();

      // the Arabic name is optional (as in the old form)
      if (id === "" || name === "") {
        notify.warning("Division ID and Division Name are both required");
        focusCell(id === "" ? "txtDivisionID" : "txtDivisionName", i);
        return;
      }

      const tooLong = (["txtDivisionID", "txtDivisionName", "txtDivisionName_AR"] as Column[]).find(
        (column) => row[column].trim().length > COLUMN_LIMITS[column].max,
      );
      if (tooLong) {
        notify.warning(COLUMN_LIMITS[tooLong].message);
        focusCell(tooLong, i);
        return;
      }

      // a new or changed ID / name that another row also has
      const saved = row.txtOriginalDivisionID === null ? undefined : loadedDivisions[row.txtOriginalDivisionID];
      const repeated = (["txtDivisionID", "txtDivisionName"] as const).find((column) => {
        const typed = column === "txtDivisionID" ? id : name;
        const before = column === "txtDivisionID" ? row.txtOriginalDivisionID : saved?.name;
        return typed !== before && isDuplicate(row, column);
      });
      if (repeated) {
        notify.warning(duplicateMessage(repeated, row[repeated].trim()));
        focusCell(repeated, i);
        return;
      }

      if (row.txtOriginalDivisionID === null) {
        inserted.push({ txtDivisionID: id, txtDivisionName: name, txtDivisionName_AR: nameAR });
        continue;
      }

      const before = loadedDivisions[row.txtOriginalDivisionID];
      const changed =
        id !== row.txtOriginalDivisionID ||
        name !== (before?.name ?? "") ||
        nameAR !== (before?.nameAR ?? "");

      if (changed) {
        updated.push({
          txtOriginalDivisionID: row.txtOriginalDivisionID,
          txtDivisionID: id,
          txtDivisionName: name,
          txtDivisionName_AR: nameAR,
        });
      }
    }

    if (inserted.length === 0 && updated.length === 0) {
      notify.info("There are no changes to save.");
      return;
    }

    setIsSaving(true);
    try {
      // the time of the save: the database server's clock (the common /datetime/server-date), written on every row
      const dtpServerDate = await tryGetServerDate();

      const response = await apiFetch(`${CUSTOMER_DIVISION_API}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lkpCsAccountID, dtpServerDate, inserted, updated, deleted: [] }),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not saved, try again");
        return;
      }

      // the button is "Save" on this screen, for new and changed rows alike
      notify.success("Saved Successfully");
      await getCustomerDivisions(lkpCsAccountID);
    } catch {
      notify.error("Not saved, try again");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => selectCustomer(lkpCsAccountID);

  // a row of the grid that can be deleted: filled
  const canDeleteDivisionRow = (row: DivisionRow) => !isEmptyDivisionRow(row);

  /* ---------------------------------------- KEYBOARD SHORTCUTS (page wide)
     Ctrl+S   Save / Modify
     Ctrl+D   delete the selected row
     Ctrl+Delete   delete the selected row (also when the cursor is not in a box; in a box the box does it)
     No dependency array on purpose: the listener is attached again after every render, so it always sees the latest
     rows / rights / handlers. */

  const windowActive = useWindowActiveRef();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (
        event.ctrlKey &&
        event.key === "Delete" &&
        !(event.target instanceof HTMLInputElement) &&
        selectedRowKey !== null
      ) {
        event.preventDefault();
        void deleteDivisionRow(selectedRowKey);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Ctrl+S -> Save / Modify, Ctrl+D -> Delete the selected row
  useCtrlShortcuts({
    s: () => {
      if (!isSaving && (perms.save || perms.modify)) void handleSave();
    },
    d: () => {
      if (selectedRowKey !== null) void deleteDivisionRow(selectedRowKey);
    },
  });

  return (
    <>
      {/* the page scrolls with the wheel, without showing a scroll bar */}
      <style>{`
        html, body, .app-shell-main { scrollbar-width: none; }
        html::-webkit-scrollbar, body::-webkit-scrollbar, .app-shell-main::-webkit-scrollbar { display: none; }
      `}</style>
      <div
        onKeyDown={handlePageKeyDown}
        className="pt-6 flex min-h-full w-full items-start justify-center bg-white px-4 pb-4"
      >
        <div className="min-h-fit w-225 max-w-full bg-white p-0">
          <main className="w-full overflow-hidden border border-gray-400 bg-white">
            <Header Name="Customer Division" />
            <section className="p-3">
              {/* Customer */}
              <div className="flex items-center gap-2">
                <label
                  htmlFor="lkpCsAccountID"
                  className="w-17.5 shrink-0 text-right text-[12px] "
                >
                  Customer :
                </label>
                <div className="min-w-0 flex-1">
                  <CustomLinkedPairSelect
                    firstInputId="lkpCsAccountID"
                    secondInputId="lkpCsAccountName"
                    options={lkpCsAccountIdOptions}
                    secondOptions={lkpCsAccountNameOptions}
                    firstValue={lkpCsAccountID}
                    secondValue={lkpCsAccountID}
                    firstHeader="Customer ID"
                    secondHeader="Customer Name"
                    // the ID box is narrower than on the report pages (160 px, not 190), 5 px between as there; the Name
                    // box takes the rest of the row, so it ends where the grid ends. Blank while empty
                    firstWidth={160}
                    nameListIdColumnWidth={190} // the Customer ID column of the Name list keeps the report width
                    fluid
                    gap={FILTER_GAP}
                    nameDividerAtBoxEnd // the Name list's ID column starts exactly where the Name box ends
                    menuZIndex={999999}
                    menuPortalTarget={document.body}
                    headerFontSize="12px"
                    onChange={(option) => selectCustomer(option?.value ?? null)}
                  />
                </div>
              </div>

              {/* Grid: header stays on top, rows scroll */}
              <div
                className="mt-3 h-[423px] overflow-auto border border-[#B7ECD0] bg-white [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <table className="w-full table-fixed border-collapse text-[12px] text-[#24364d]">
                  <colgroup>
                    <col className="w-[22px]" />
                    <col className="w-32.5" />
                    <col />
                    <col />
                  </colgroup>
                  <thead className="sticky top-0 z-10 bg-[#EEFBF4]">
                    <tr className="bg-[#EEFBF4]">
                      <th className={thClass} />
                      <th className={`${thClass} text-left`}>Division ID</th>
                      <th className={`${thClass} text-left`}>Division Name</th>
                      <th className={`${thClass} !pl-2 !pr-[2px] text-right`}>Division Name (Arabic)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {divisionRows.map((row, index) => {
                      const selected = row.key === selectedRowKey;
                      const isNewRow = isEmptyDivisionRow(row) && divisionRows.find(isEmptyDivisionRow)?.key === row.key;
                      return (
                        <tr
                          key={row.key}
                          onClick={() => setSelectedRowKey(row.key)}
                          className="bg-white"
                        >
                          <td className="h-[34px] border border-[#B7ECD0] bg-[#fafbfc] text-center text-[10px] text-[#405066]">
                            {selected ? "▶" : isNewRow ? "*" : ""}
                          </td>
                          <td
                            className={`border border-[#B7ECD0] p-0 ${cellFocusClass} ${selected ? "bg-[#e7f7ed]" : ""}`}
                          >
                            <input
                              id={`txtDivisionID-${index}`}
                              name="txtDivisionID"
                              aria-label="Division ID"
                              autoComplete="off"
                              value={row.txtDivisionID}
                              onFocus={(event) => {
                                selectOnFocus(event);
                                setSelectedRowKey(row.key);
                                // find out early whether transactions use it
                                if (row.txtOriginalDivisionID !== null) {
                                  void haveDivisionTrans(row.txtOriginalDivisionID);
                                }
                              }}
                              onBlur={() => handleCellBlur(row.key, "txtDivisionID")}
                              onChange={(event) =>
                                updateDivisionCell(row.key, "txtDivisionID", event.target.value.toUpperCase())
                              }
                              onKeyDown={(event) =>
                                handleCellKeyDown(event, index, row.key, "txtDivisionID")
                              }
                              className={cellInputClass}
                            />
                          </td>
                          <td className={`border border-[#B7ECD0] p-0 ${cellFocusClass}`}>
                            <input
                              id={`txtDivisionName-${index}`}
                              name="txtDivisionName"
                              aria-label="Division Name"
                              autoComplete="off"
                              value={row.txtDivisionName}
                              onFocus={(event) => {
                                selectOnFocus(event);
                                setSelectedRowKey(row.key);
                              }}
                              onBlur={() => handleCellBlur(row.key, "txtDivisionName")}
                              onChange={(event) =>
                                updateDivisionCell(row.key, "txtDivisionName", event.target.value)
                              }
                              onKeyDown={(event) =>
                                handleCellKeyDown(event, index, row.key, "txtDivisionName")
                              }
                              className={cellInputClass}
                            />
                          </td>
                          <td className={`relative border border-[#B7ECD0] p-0 ${cellFocusClass}`}>
                            <input
                              id={`txtDivisionName_AR-${index}`}
                              name="txtDivisionName_AR"
                              aria-label="Division Name (Arabic)"
                              dir="rtl"
                              autoComplete="off"
                              value={row.txtDivisionName_AR}
                              onFocus={(event) => {
                                selectOnFocus(event);
                                setSelectedRowKey(row.key);
                              }}
                              onChange={(event) =>
                                updateDivisionCell(row.key, "txtDivisionName_AR", event.target.value)
                              }
                              onKeyDown={(event) =>
                                handleCellKeyDown(event, index, row.key, "txtDivisionName_AR")
                              }
                              className={`${cellInputClass} !pl-2 text-right ${selected && canDeleteDivisionRow(row) ? "!pr-6" : "!pr-[2px]"}`}
                            />
                            {selected && canDeleteDivisionRow(row) && (
                              <button
                                type="button"
                                tabIndex={-1}
                                title="Delete row (Ctrl+Delete)"
                                onClick={() => void deleteDivisionRow(row.key)}
                                className="absolute inset-y-0 right-0 flex w-6 items-center justify-center text-slate-400 hover:text-red-500"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Actions */}
              <TransactionActions
                className="mt-5 flex justify-center gap-3"
                actions={[
                  {
                    id: "btnSave",
                    label: "Save",
                    underlineIndex: 0,
                    onClick: () => void handleSave(),
                    disabled: isSaving || !(perms.save || perms.modify),
                  },
                  { id: "btnClear", label: "Clear", onClick: handleCancel },
                ]}
              />
            </section>
          </main>
        </div>
      </div>

      {/* the "Do you want to delete ?" question - outside the root div: the page's Enter handling must not take the Enter of
          the Yes / No buttons */}
      {dialog}
      {messageDialog}
    </>
  );
};

export default CustomerDivisionPage;
