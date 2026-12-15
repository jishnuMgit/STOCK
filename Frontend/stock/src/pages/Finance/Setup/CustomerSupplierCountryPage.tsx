import React, { useEffect, useState } from "react";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useDeleteToast } from "../../../hooks/useDeleteToast";
import { useGridCellFocus } from "../../../hooks/useGridCellFocus";
import { useMessageModal } from "../../../hooks/useMessageModal";
import Header from "../../../components/common/Header";
import ActionButton from "../../../components/common/ActionButton";
import { useWindowActiveRef } from "../../../components/Mdi/WindowContext";

// ============================================================
// TYPES
// ============================================================

type CountryRow = {
  txtCountryID: string;
  txtCountryName: string;
  txtCountryNameA: string; // Arabic name
  txtPositionNo: string;
  // the country id it had when it was loaded (null for a row typed on the
  // page and not saved yet) - tells a changed row from a new row
  txtOriginalCountryID: string | null;
};

type Column =
  | "txtCountryID"
  | "txtCountryName"
  | "txtCountryNameA"
  | "txtPositionNo";

const blankRow = (): CountryRow => ({
  txtCountryID: "",
  txtCountryName: "",
  txtCountryNameA: "",
  txtPositionNo: "",
  txtOriginalCountryID: null,
});

const API = `${import.meta.env.VITE_API_URL}/CustomerSupplierCountry`;

// at least this many rows are always on the screen (filled ones + blanks)
// (the old form used AddGridRows(dt, 20))
const MIN_ROW_COUNT = 11;

// TODO: dbo.tblmenu fmenuid of the "Customer/Supplier Country" page
const MENU_ID = "110206";

// ============================================================
// WHO IS LOGGED IN (company / year / user sent to the API)
// ============================================================

const getAppSession = (): { coId: string; year: string; userId: string } => {
  try {
    return {
      coId: String(localStorage.getItem("PstrCoID") ?? ""),
      year: String(localStorage.getItem("PstrYear") ?? ""),
      userId: String(localStorage.getItem("PstrUserID") ?? ""),
    };
  } catch {
    return { coId: "", year: "", userId: "" };
  }
};

// ============================================================
// COMPONENT
// ============================================================

type CustomerCountryPageProps = {
  onClose?: () => void;
};

const CustomerCountryPage: React.FC<CustomerCountryPageProps> = ({ onClose }) => {
  console.log(onClose)
  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  // the common themed question window (the same as on the other screens)
  const { confirm, dialog } = useConfirmModal();
  const { notify, dialog: messageDialog } = useMessageModal("Customer/Supplier Country");
  // the standard message of a delete that failed
  const { notDeleted } = useDeleteToast(
    "Customer/Supplier Country",
    notify,
  );
  // the cell the cursor is in is outlined (a typed-in box has its text selected)
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();

  const { coId, year, userId } = getAppSession();

  const [rows, setRows] = useState<CountryRow[]>([]);
  const [selectedRow, setSelectedRow] = useState<number>(0);
  const [saving, setSaving] = useState(false);

  // ids removed from the grid (applied when Save / Modify is pressed)
  const [deletedIds, setDeletedIds] = useState<string[]>([]);

  // the saved values by country id (to see which rows were changed)
  const [loaded, setLoaded] = useState<
    Record<string, { name: string; nameA: string; position: number }>
  >({});

  // saved countries that transactions already use (true) or not (false)
  const [usedIds, setUsedIds] = useState<Record<string, boolean>>({});

  // bumped after a save / cancel so the grid loads again from the database
  const [reloadKey, setReloadKey] = useState(0);

  // Find box
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState("");

  // ============================================================
  // LOAD COUNTRIES (the company's, by position then id)
  // ============================================================

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`${API}?coId=${encodeURIComponent(coId)}`);
        const data = await res.json();

        if (!res.ok || !data.success) {
          notify.error(data.message || "Failed to load countries");
          return;
        }
        if (cancelled) return;

        const list = data.countries as {
          fCountryID: string;
          fCountryName: string | null;
          fCountryName_A: string | null;
          fPositionNo: number | null;
        }[];

        const loadedMap: Record<
          string,
          { name: string; nameA: string; position: number }
        > = {};

        setRows(
          list.map((c) => {
            loadedMap[c.fCountryID] = {
              name: c.fCountryName ?? "",
              nameA: c.fCountryName_A ?? "",
              position: c.fPositionNo ?? 0,
            };
            return {
              txtCountryID: c.fCountryID,
              txtCountryName: c.fCountryName ?? "",
              txtCountryNameA: c.fCountryName_A ?? "",
              txtPositionNo: c.fPositionNo == null ? "" : String(c.fPositionNo),
              txtOriginalCountryID: c.fCountryID,
            };
          }),
        );
        setLoaded(loadedMap);
        setDeletedIds([]);
        setUsedIds({});

        // the cursor goes to the first empty row (after the last saved country), ready
        // for a new one
        const firstEmptyRow = list.length;

        window.setTimeout(() => {
          document.getElementById(`txtCountryID-${firstEmptyRow}`)?.focus();
          setSelectedRow(firstEmptyRow);
        }, 0);
      } catch {
        if (!cancelled) notify.error("Failed to load countries");
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey, coId]);

  // ============================================================
  // ROWS ON THE SCREEN
  // The loaded rows, then blank rows to type new countries into
  // (always at least MIN_ROW_COUNT rows, and 1 blank one at the end).
  // ============================================================

  const displayRows: CountryRow[] = Array.from(
    { length: Math.max(MIN_ROW_COUNT, rows.length + 1) },
    (_, index) => rows[index] ?? blankRow(),
  );

  // ============================================================
  // UPDATE ONE CELL
  // ============================================================

  const updateRow = (index: number, changes: Partial<CountryRow>) => {
    setRows((previousRows) => {
      const updatedRows = [...previousRows];

      while (updatedRows.length <= index) {
        updatedRows.push(blankRow());
      }

      updatedRows[index] = { ...updatedRows[index], ...changes };
      return updatedRows;
    });
  };

  // ============================================================
  // FOCUS A BOX (id of the column + row, e.g. txtCountryID-3)
  // ============================================================

  const focusCell = (column: Column, index: number) => {
    if (index < 0) return;

    requestAnimationFrame(() => {
      const input = document.getElementById(
        `${column}-${index}`,
      ) as HTMLInputElement | null;

      if (input) {
        input.focus();
        const length = input.value.length;
        input.setSelectionRange(length, length);
        setSelectedRow(index);
      }
    });
  };

  // ============================================================
  // ARE TRANSACTIONS USING THIS SAVED COUNTRY? (the old HaveTrans)
  // ============================================================

  const isUsed = async (id: string): Promise<boolean> => {
    if (usedIds[id] !== undefined) {
      return usedIds[id];
    }

    try {
      const res = await fetch(
        `${API}/used/${encodeURIComponent(id)}?coId=${encodeURIComponent(coId)}`,
      );
      const data = await res.json();

      if (!res.ok || !data.success) {
        notify.error(data.message || "Could not check the transactions");
        return true; // when in doubt, do not allow the change
      }

      setUsedIds((previous) => ({ ...previous, [id]: !!data.used }));
      return !!data.used;
    } catch {
      notify.error("Could not check the transactions.");
      return true;
    }
  };

  // ============================================================
  // MAY THIS SAVED COUNTRY BE EDITED? (the old txtCountryID_KeyDown /
  // txtCountryName_KeyDown and txtCountryID_EditValueChanging)
  //  - any change needs the Modify right
  //  - the ID itself is refused when transactions already use it
  // A row typed on the page and not saved yet can always be edited.
  // ============================================================

  const isEditBlocked = (index: number, column: Column): boolean => {
    const row = displayRows[index];

    if (row.txtOriginalCountryID === null) {
      return false;
    }

    if (!perms.modify) {
      notify.warning("You don't have the permission to modify");
      return true;
    }

    if (column === "txtCountryID" && usedIds[row.txtOriginalCountryID] === true) {
      notify.warning(
        "You can't Modify. Transactions already entered with this 'Country'",
      );
      return true;
    }

    return false;
  };

  // ============================================================
  // LEAVING THE ID BOX (the old grdvCustCountry_ValidateRow)
  //  - an emptied box of a saved country goes back to what it was
  //  - an id already in the grid: "Country ID already exists" and the
  //    box goes back to what it was
  // ============================================================

  const handleIdBlur = (index: number) => {
    const row = displayRows[index];
    const value = row.txtCountryID.trim();
    const original = row.txtOriginalCountryID ?? "";

    if (value === "") {
      if (row.txtOriginalCountryID !== null) {
        updateRow(index, { txtCountryID: original });
      }
      return;
    }

    const alreadyThere = displayRows.some(
      (other, otherIndex) =>
        otherIndex !== index &&
        other.txtCountryID.trim().toLowerCase() === value.toLowerCase(),
    );

    if (alreadyThere) {
      notify.warning("Country ID already exists");
      updateRow(index, { txtCountryID: original });
      focusCell("txtCountryID", index);
    }
  };

  // ============================================================
  // DELETE A ROW (the old Delete key on the grid)
  // Here: Ctrl+Delete, or the x button on the selected row.
  // A row typed and not saved just leaves the grid. A saved country goes from the
  // database at once, after the Delete right, the "used by transactions?" check and
  // the question; the message is "Deleted Successfully".
  // ============================================================

  const deleteRow = async (index: number) => {
    const row = rows[index];

    if (!row) return; // a blank row on the screen

    const original = row.txtOriginalCountryID;

    if (original !== null) {
      if (!perms.delete) {
        notify.warning("You don't have the permission to delete");
        return;
      }

      if (await isUsed(original)) {
        notify.warning(
          "You can't delete. Some transactions already entered with this 'Country'",
        );
        return;
      }

      const shouldDelete = await confirm({
        title: "Customer/Supplier Country",
        message: "Do you want to delete ?",
      });

      if (!shouldDelete) return;

      // the country goes from the database at once (a save that only deletes it)
      try {
        const res = await fetch(API, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            coId,
            year,
            userId,
            inserted: [],
            updated: [],
            deleted: [original],
          }),
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          notDeleted(data.message);
          return;
        }

        notify.success("Deleted Successfully");
      } catch {
        notDeleted();
        return;
      }
    }

    setRows((previousRows) => previousRows.filter((_, i) => i !== index));
    focusCell("txtCountryID", index);
  };

  // ============================================================
  // KEYBOARD (the old grdvCustCountry_KeyDown)
  //  Enter on an EMPTY id goes to Save, Escape goes to Save
  //  Up / Down arrow   the same column, previous / next row
  //  Ctrl+Delete       deletes the row
  //  Enter otherwise   the next box (Enter-as-Tab)
  // ============================================================

  const hasSaved =
    rows.some((row) => row.txtOriginalCountryID !== null) ||
    deletedIds.length > 0;

  const focusSaveButton = () => {
    document.getElementById("btnSave")?.focus();
  };

  const handleCellKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    index: number,
    column: Column,
  ) => {
    if (
      event.key === "Enter" &&
      column === "txtCountryID" &&
      event.currentTarget.value.trim() === ""
    ) {
      event.preventDefault();
      focusSaveButton();
      return;
    }

    if (event.key === "Escape") {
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
      deleteRow(index);
      return;
    }

    // a key that would type into / erase from a saved country
    const changesText =
      (event.key.length === 1 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey) ||
      event.key === "Backspace" ||
      event.key === "Delete";

    if (changesText && isEditBlocked(index, column)) {
      event.preventDefault();
    }
  };

  // ============================================================
  // SAVE / MODIFY
  //
  // The one button, always "Save" (the old form switched it to "Modify" once there
  // were saved countries; here it stays Save). It used to be: Save the first time,
  // Modify once there are saved
  // countries (the old form switched its button text between the two).
  // Sends only what changed: new rows, changed rows and removed rows.
  // ============================================================

  const actionWord = "Save";
  const canSaveOrModify = hasSaved ? perms.modify : perms.save;

  const handleClear = () => {
    setSelectedRow(0);
    setReloadKey((key) => key + 1);
    focusCell("txtCountryID", 0);
  };


  const handleSave = async () => {
    const inserted: {
      countryID: string;
      countryName: string;
      countryNameA: string;
      positionNo: number;
    }[] = [];
    const updated: {
      originalCountryID: string;
      countryID: string;
      countryName: string;
      countryNameA: string;
      positionNo: number;
    }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const id = row.txtCountryID.trim();
      const name = row.txtCountryName.trim();
      const nameA = row.txtCountryNameA.trim();

      if (id === "" && name === "" && nameA === "" && row.txtPositionNo === "") {
        continue; // an empty row
      }

      // the Arabic name is optional (as in the old form)
      if (id === "" || name === "") {
        notify.warning("Country ID and Country name are both required");
        focusCell(id === "" ? "txtCountryID" : "txtCountryName", i);
        return;
      }

      const positionNo = row.txtPositionNo === "" ? 0 : Number(row.txtPositionNo);

      if (row.txtOriginalCountryID === null) {
        inserted.push({ countryID: id, countryName: name, countryNameA: nameA, positionNo });
        continue;
      }

      const before = loaded[row.txtOriginalCountryID];
      const changed =
        id !== row.txtOriginalCountryID ||
        name !== (before?.name ?? "") ||
        nameA !== (before?.nameA ?? "") ||
        positionNo !== (before?.position ?? 0);

      if (changed) {
        updated.push({
          originalCountryID: row.txtOriginalCountryID,
          countryID: id,
          countryName: name,
          countryNameA: nameA,
          positionNo,
        });
      }
    }

    if (
      inserted.length === 0 &&
      updated.length === 0 &&
      deletedIds.length === 0
    ) {
      notify.info("There are no changes to save.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coId,
          year,
          userId,
          inserted,
          updated,
          deleted: deletedIds,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        notify.error(data.message || "Not saved, try again");
        return;
      }

      // new countries among the rows: Saved; only changes to saved ones: Modified
      notify.success(inserted.length === 0 && updated.length > 0 ? "Modified Successfully" : "Saved Successfully", () => {
        handleClear();
      });
    } catch {
      notify.error("Not saved, try again");
    } finally {
      setSaving(false);
    }
  };

  // ============================================================
  // FIND (the old Find button: pick a country, go to its row)
  // ============================================================

  const findMatches = rows
    .map((row, index) => ({ row, index }))
    .filter(
      ({ row }) =>
        (row.txtCountryID.trim() !== "" || row.txtCountryName.trim() !== "") &&
        `${row.txtCountryID} ${row.txtCountryName} ${row.txtCountryNameA}`
          .toLowerCase()
          .includes(findText.trim().toLowerCase()),
    );

  const openFind = () => {
    setFindText("");
    setFindOpen(true);
  };

  const closeFind = () => {
    setFindOpen(false);
    setFindText("");
    focusCell("txtCountryID", selectedRow);
  };

  const pickFound = (index: number) => {
    setFindOpen(false);
    setFindText("");
    focusCell("txtCountryID", index);
  };

  // ============================================================
  // KEYBOARD SHORTCUTS (page wide)
  //  Ctrl+S / Alt+S  Save / Modify
  //  Alt+F  Find
  //  Alt+C  Clear
  //  Ctrl+Delete  delete the selected row (also when focus is not in a box)
  // No dependency array on purpose: the listener is re-attached after every
  // render, so it always sees the latest rows / permissions / handlers.
  // ============================================================

  const windowActive = useWindowActiveRef();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (
        event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        event.code === "KeyS"
      ) {
        event.preventDefault();

        if (!canSaveOrModify || saving) return;

        handleSave();
        return;
      }

      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (event.code === "KeyS") {
          event.preventDefault();

          if (!canSaveOrModify || saving) return;

          handleSave();
          return;
        }

        if (event.code === "KeyF") {
          event.preventDefault();
          openFind();
          return;
        }

        if (event.code === "KeyC") {
          event.preventDefault();
          handleClear();
          return;
        }


      }

      if (
        event.ctrlKey &&
        event.key === "Delete" &&
        !(event.target instanceof HTMLInputElement)
      ) {
        event.preventDefault();
        deleteRow(selectedRow);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Enter on a BUTTON presses it. Enter anywhere else moves on to the next
  // box, as on the other pages.
  const handlePageKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;

    if (event.key === "Enter" && target.tagName === "BUTTON") {
      event.preventDefault();
      target.click();
      return;
    }

    handleEnterAsTab(event);
  };

  // ============================================================
  // RENDER
  // ============================================================

  const cellInputClass =
    "h-[34px] w-full min-w-0 border-0 bg-transparent pl-[2px] pr-2 py-0 text-left text-[13px] text-[#374151] outline-none focus:bg-[#f1f8ff]";

  const headerCellClass =
    "sticky top-0 z-20 h-[34px] border border-l-0 border-[#bfe8d0] bg-[#edf9f2] py-0 text-[14px] font-normal text-gray-600";

  const dataCellClass =
    "h-[34px] border border-l-0 border-[#bfe8d0] bg-white p-0 align-middle";

  // a data cell is outlined while the cursor is in it
  const outlinedCellClass = `${dataCellClass} ${cellFocusClass}`;

  return (
    <>
      {messageDialog}
      {/* the page scrolls with the wheel, without showing its scroll bar */}
      <style>{`
        html, body, .app-shell-main { scrollbar-width: none; }
        html::-webkit-scrollbar, body::-webkit-scrollbar, .app-shell-main::-webkit-scrollbar { display: none; }
      `}</style>
      <div
        onKeyDown={handlePageKeyDown}
        className="pt-6 flex min-h-full w-full items-start justify-center bg-white px-4 pb-4"
      >
        <div className="w-full max-w-[824px] border border-slate-400 bg-white shadow-sm">
          {/* TITLE */}
          <Header Name="Customer/Supplier Country" />

          {/* FORM */}
          <div className="p-3">
            <div className="h-[423px] overflow-hidden border border-[#bfe8d0]">
              <div className="h-full overflow-y-auto overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <table className="w-full table-fixed border-collapse text-[12px]">
                  <colgroup>
                    <col className="w-[22px]" />
                    <col className="w-20" />
                    <col className="w-[292px]" />
                    <col className="w-[292px]" />
                    <col className="w-[110px]" />
                  </colgroup>

                  <thead>
                    <tr>
                      <th className="sticky top-0 z-20 h-8.5 border border-[#bfe8d0] bg-[#edf9f2] p-0" />
                      <th className={`${headerCellClass} pl-[2px] pr-2 text-left`}>ID</th>
                      <th className={`${headerCellClass} pl-[2px] pr-2 text-left`}>Country</th>
                      <th className={`${headerCellClass} pl-2 pr-[2px] text-right`}>
                        Country(Arabic)
                      </th>
                      <th className={`${headerCellClass} px-2 text-center`}>
                        Position No.
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {displayRows.map((row, index) => (
                      <tr
                        key={index}
                        className={`h-8.5 ${selectedRow === index ? "bg-[#f8fcfa]" : "bg-white"
                          }`}
                        onClick={() => setSelectedRow(index)}
                      >
                        {/* SELECTOR COLUMN: the arrow of the selected row */}
                        <td className="h-8.5 border border-[#bfe8d0] bg-white p-0 text-center align-middle">
                          {selectedRow === index && (
                            <span className="text-[9px] text-[#222]">▶</span>
                          )}
                        </td>

                        {/* COUNTRY ID (max 4) */}
                        <td className={outlinedCellClass}>
                          <input
                            id={`txtCountryID-${index}`}
                            name="txtCountryID"
                            type="text"
                            value={row.txtCountryID}
                            maxLength={4}
                            autoComplete="off"
                            onFocus={(event) => {
                              selectOnFocus(event);
                              setSelectedRow(index);

                              // find out early whether transactions use it
                              if (row.txtOriginalCountryID !== null) {
                                isUsed(row.txtOriginalCountryID);
                              }
                            }}
                            onBlur={() => handleIdBlur(index)}
                            onChange={(event) =>
                              updateRow(index, { txtCountryID: event.target.value })
                            }
                            onPaste={(event) => {
                              if (isEditBlocked(index, "txtCountryID")) {
                                event.preventDefault();
                              }
                            }}
                            onKeyDown={(event) =>
                              handleCellKeyDown(event, index, "txtCountryID")
                            }
                            className={cellInputClass}
                          />
                        </td>

                        {/* COUNTRY NAME (max 50) */}
                        <td className={outlinedCellClass}>
                          <input
                            id={`txtCountryName-${index}`}
                            name="txtCountryName"
                            type="text"
                            value={row.txtCountryName}
                            maxLength={50}
                            autoComplete="off"
                            onFocus={(event) => {
                              selectOnFocus(event);
                              setSelectedRow(index);
                            }}
                            onChange={(event) =>
                              updateRow(index, { txtCountryName: event.target.value })
                            }
                            onPaste={(event) => {
                              if (isEditBlocked(index, "txtCountryName")) {
                                event.preventDefault();
                              }
                            }}
                            onKeyDown={(event) =>
                              handleCellKeyDown(event, index, "txtCountryName")
                            }
                            className={cellInputClass}
                          />
                        </td>

                        {/* COUNTRY NAME (ARABIC) (max 50, right to left) */}
                        <td className={outlinedCellClass}>
                          <input
                            id={`txtCountryNameA-${index}`}
                            name="txtCountryNameA"
                            type="text"
                            dir="rtl"
                            value={row.txtCountryNameA}
                            maxLength={50}
                            autoComplete="off"
                            onFocus={(event) => {
                              selectOnFocus(event);
                              setSelectedRow(index);
                            }}
                            onChange={(event) =>
                              updateRow(index, { txtCountryNameA: event.target.value })
                            }
                            onPaste={(event) => {
                              if (isEditBlocked(index, "txtCountryNameA")) {
                                event.preventDefault();
                              }
                            }}
                            onKeyDown={(event) =>
                              handleCellKeyDown(event, index, "txtCountryNameA")
                            }
                            className={`${cellInputClass} !pl-2 !pr-[2px] text-right`}
                          />
                        </td>

                        {/* POSITION # (whole numbers, smallint) and the X of the row */}
                        <td className={outlinedCellClass}>
                          <div className="relative flex h-[34px] items-center">
                            <input
                              id={`txtPositionNo-${index}`}
                              name="txtPositionNo"
                              type="text"
                              inputMode="numeric"
                              value={row.txtPositionNo}
                              maxLength={5}
                              autoComplete="off"
                              onFocus={(event) => {
                                selectOnFocus(event);
                                setSelectedRow(index);
                              }}
                              onChange={(event) => {
                                const digits = event.target.value
                                  .replace(/\D/g, "")
                                  .slice(0, 5);

                                updateRow(index, {
                                  txtPositionNo:
                                    digits !== "" && Number(digits) > 32767
                                      ? "32767"
                                      : digits,
                                });
                              }}
                              onPaste={(event) => {
                                if (isEditBlocked(index, "txtPositionNo")) {
                                  event.preventDefault();
                                }
                              }}
                              onKeyDown={(event) =>
                                handleCellKeyDown(event, index, "txtPositionNo")
                              }
                              className={`${cellInputClass} !px-2 !text-center`}
                            />

                            {/* the X of the row, at the right end of the cell */}
                            <span className="pointer-events-none absolute inset-y-0 right-0 flex w-6 items-center justify-center">
                              {selectedRow === index && rows[index] && (
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  title="Delete row (Ctrl+Delete)"
                                  onClick={() => deleteRow(index)}
                                  className="pointer-events-auto text-[12px] leading-none text-gray-400 hover:text-red-600"
                                >
                                  ✕
                                </button>
                              )}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* BUTTONS */}
            <div className="mt-5 flex justify-center gap-3">
              <ActionButton
                id="btnSave"
                label={actionWord}
                underlineIndex={0}
                onClick={handleSave}
                disabled={!canSaveOrModify || saving}
                title="Ctrl+S / Alt+S"
              />

              <ActionButton
                id="btnSearch"
                label="Search"
                underlineIndex={1}
                // onClick={openFind}
                title="Alt+F"
              />

              <ActionButton
                id="btnClear"
                label="Clear"
                underlineIndex={0}
                onClick={handleClear}
                title="Alt+C"
              />
            </div>
          </div>
        </div>

        {/* FIND BOX */}
        {findOpen && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/20 pt-30"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeFind();
            }}
            onKeyDown={(event) => {
              // keep Enter / Escape inside the box (not the page's Enter-as-Tab)
              event.stopPropagation();
              if (event.key === "Escape") {
                event.preventDefault();
                closeFind();
              }
            }}
          >
            <div className="w-115 border border-slate-400 bg-white shadow-lg">
              <div className="flex h-7 items-center bg-[#a7dfc0] px-2 text-[15px] font-semibold text-[#374151]">
                Find Country
              </div>

              <div className="p-2.5">
                <input
                  autoFocus
                  type="text"
                  value={findText}
                  placeholder="Type an ID or a name"
                  autoComplete="off"
                  onChange={(event) => setFindText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      if (findMatches[0]) pickFound(findMatches[0].index);
                    }
                  }}
                  className="input-style w-full"
                />

                <div className="mt-2 max-h-65 overflow-y-auto border border-[#bfe8d0]">
                  {findMatches.length === 0 ? (
                    <div className="px-2.5 py-2 text-[12px] text-gray-500">
                      No matching country
                    </div>
                  ) : (
                    findMatches.map(({ row, index }) => (
                      <button
                        key={index}
                        type="button"
                        onClick={() => pickFound(index)}
                        className="grid w-full grid-cols-[60px_1fr_1fr] gap-2 px-2.5 py-1.5 text-left text-[12px] text-[#374151] hover:bg-[#eefbf4]"
                      >
                        <span>{row.txtCountryID}</span>
                        <span>{row.txtCountryName}</span>
                        <span dir="rtl" className="text-right">
                          {row.txtCountryNameA}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* the "Do you want to delete ?" question - outside the root div: the page's
        Enter handling must not take the Enter of the Yes / No buttons */}
      {dialog}
    </>
  );
};

export default CustomerCountryPage;
