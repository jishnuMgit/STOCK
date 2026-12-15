import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import { useGridCellFocus } from "../../../hooks/useGridCellFocus";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../hooks/useMessageModal";
import TransactionActions from "../../../components/common/TransactionActions";
import Header from "../../../components/common/Header";
import { useWindowActiveRef } from "../../../components/Mdi/WindowContext";

// ============================================================
// TYPES
// ============================================================

type CostCenterRow = {
  txtCCID: string;
  txtCCName: string;
  txtPositionNo: string;
  // the cost center id it had when it was loaded (null for a row typed on the
  // page and not saved yet) - tells a changed row from a new row
  txtOriginalCCID: string | null;
};

type Column = "txtCCID" | "txtCCName" | "txtPositionNo";

const blankRow = (): CostCenterRow => ({
  txtCCID: "",
  txtCCName: "",
  txtPositionNo: "",
  txtOriginalCCID: null,
});

const API = `${import.meta.env.VITE_API_URL}/CostCenter`;

// at least this many rows are always on the screen (filled ones + blanks)
const MIN_ROW_COUNT = 11;

// TODO: dbo.tblmenu fmenuid of the "Cost Center" page
const MENU_ID = "110204";

// ============================================================
// WHO IS LOGGED IN (company / year / user sent to the API)
// TODO: replace the body with your real source (context, store, etc.)
// ============================================================

const getAppSession = (): { coId: string; year: string; userId: string } => {
  try {
    const PstrCoID = localStorage.getItem("PstrCoID") ?? "{}";
    const PstrYear = localStorage.getItem("PstrYear") ?? "{}";
    const PstrUserID = localStorage.getItem("PstrUserID") ?? "{}";
    return {
      coId: String(PstrCoID),
      year: String(PstrYear),
      userId: String(PstrUserID),
    };
  } catch {
    return { coId: "", year: "", userId: "" };
  }
};

// ============================================================
// COMPONENT
// ============================================================

const CostCenterPage: React.FC = () => {
  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  // the cell the cursor is in is outlined (a typed-in box has its text selected)
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();
  // the common themed question window (the same as on the other screens)
  const { confirm, dialog } = useConfirmModal();
  // the standard messages of a delete: "Cost Center deleted successfully"
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal("Cost Center");

  const { coId, year, userId } = getAppSession();

  const [rows, setRows] = useState<CostCenterRow[]>([]);
  const [selectedRow, setSelectedRow] = useState<number>(0);
  const [saving, setSaving] = useState(false);

  // ids removed from the grid (applied when Save is pressed)
  const [deletedIds, setDeletedIds] = useState<string[]>([]);

  // the saved values by cost center id (to see which rows were changed)
  const [loaded, setLoaded] = useState<
    Record<string, { name: string; position: number }>
  >({});

  // saved cost centers that transactions already use (true) or not (false)
  const [usedIds, setUsedIds] = useState<Record<string, boolean>>({});

  // the box and value already warned about as "already exists"
  const warnedDuplicate = useRef("");

  // bumped after a save / clear so the grid loads again from the database
  const [reloadKey, setReloadKey] = useState(0);

  // Find box
  // const [findOpen, setFindOpen] = useState(false);
  // const [findText, setFindText] = useState("");

  // ============================================================
  // LOAD COST CENTERS (the company's, by position then id)
  // ============================================================

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`${API}?coId=${encodeURIComponent(coId)}`);
        const data = await res.json();

        if (!res.ok || !data.success) {
          notify.error(data.message || "Failed to load cost centers");
          return;
        }
        if (cancelled) return;

        const list = data.costCenters as {
          fCCID: string;
          fCCName: string;
          fPositionNo: number | null;
        }[];

        const loadedMap: Record<string, { name: string; position: number }> = {};

        setRows(
          list.map((c) => {
            loadedMap[c.fCCID] = {
              name: c.fCCName ?? "",
              position: c.fPositionNo ?? 0,
            };
            return {
              txtCCID: c.fCCID,
              txtCCName: c.fCCName ?? "",
              txtPositionNo: c.fPositionNo == null ? "" : String(c.fPositionNo),
              txtOriginalCCID: c.fCCID,
            };
          }),
        );
        setLoaded(loadedMap);
        setDeletedIds([]);
        setUsedIds({});

        // the cursor goes to the first empty row (after the last saved cost center),
        // ready for a new one
        const firstEmptyRow = list.length;

        window.setTimeout(() => {
          document.getElementById(`txtCCID-${firstEmptyRow}`)?.focus();
          setSelectedRow(firstEmptyRow);
        }, 0);
      } catch {
        if (!cancelled) notify.error("Failed to load cost centers");
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey, coId]);

  // ============================================================
  // ROWS ON THE SCREEN
  // The loaded rows, then blank rows to type new cost centers into
  // (always at least MIN_ROW_COUNT rows, and 1 blank one at the end).
  // ============================================================

  const displayRows: CostCenterRow[] = Array.from(
    { length: Math.max(MIN_ROW_COUNT, rows.length + 1) },
    (_, index) => rows[index] ?? blankRow(),
  );

  // ============================================================
  // UPDATE ONE CELL
  // ============================================================

  const updateRow = (index: number, changes: Partial<CostCenterRow>) => {
    // the box changed: an already used ID / name is warned about again
    warnedDuplicate.current = "";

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
  // FOCUS A BOX (id of the column + row, e.g. txtCCID-3)
  // ============================================================

  const focusCell = (column: Column, index: number) => {
    if (index < 0) {
      return;
    }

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
  // ARE TRANSACTIONS USING THIS SAVED COST CENTER? (the old HaveTrans)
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
  // MAY THIS SAVED COST CENTER BE EDITED? (the old txtCCID_KeyDown /
  // txtCCName_KeyDown and txtCCID_EditValueChanging)
  //  - any change needs the Modify right
  //  - the ID itself is refused when transactions already use it
  // A row typed on the page and not saved yet can always be edited.
  // ============================================================

  const isEditBlocked = (index: number, column: Column): boolean => {
    const row = displayRows[index];

    if (row.txtOriginalCCID === null) {
      return false;
    }

    if (!perms.modify) {
      notify.warning("You don't have the permission to modify");
      return true;
    }

    if (column === "txtCCID" && usedIds[row.txtOriginalCCID] === true) {
      notify.warning(
        "You can't Modify. Some transactions already entered with this 'Cost Center'",
      );
      return true;
    }

    return false;
  };

  // ============================================================
  // LEAVING A BOX (the old grdvCostCenter_ValidateRow)
  //  - an emptied box of a saved cost center goes back to what it was
  //  - an id or a name already in the grid: a message that names it; what was
  //    typed stays in the box and Save refuses it until it is changed
  // ============================================================

  // is the ID / name of this row also in another row (capitals do not matter)
  const isDuplicate = (index: number, column: "txtCCID" | "txtCCName") => {
    const value = displayRows[index][column].trim().toLowerCase();
    return value !== "" && displayRows.some((other, i) => i !== index && other[column].trim().toLowerCase() === value);
  };

  const duplicateMessage = (column: "txtCCID" | "txtCCName", value: string) =>
    `${column === "txtCCID" ? "Cost Center ID" : "Cost Center Name"} '${value}' already exists`;

  const handleBlur = (index: number, column: "txtCCID" | "txtCCName") => {
    const row = displayRows[index];
    const value = row[column].trim();

    // what the box held when the row was loaded (nothing for a new row)
    const original =
      row.txtOriginalCCID === null
        ? ""
        : column === "txtCCID"
          ? row.txtOriginalCCID
          : (loaded[row.txtOriginalCCID]?.name ?? "");

    if (value === "") {
      if (original !== "" && row.txtOriginalCCID !== null) {
        updateRow(index, { [column]: original });
      }
      return;
    }

    const warned = `${index}|${column}|${value}`;

    // the message shows once, so the user can still click Clear or another box
    if (isDuplicate(index, column) && warnedDuplicate.current !== warned) {
      warnedDuplicate.current = warned;
      notify.warning(duplicateMessage(column, value));
      focusCell(column, index);
    }
  };

  // ============================================================
  // DELETE A ROW (the old Delete key on the grid)
  // Here: Ctrl+Delete, or the x button on the selected row.
  // A row typed and not saved just leaves the grid. A saved cost center goes from the
  // database at once, after the Delete right, the "used by transactions?" check and
  // the question; the message is "Cost Center deleted successfully".
  // ============================================================

  const deleteRow = async (index: number) => {
    const row = rows[index];

    if (!row) {
      return; // a blank row on the screen
    }

    const original = row.txtOriginalCCID;

    if (original !== null) {
      if (!perms.delete) {
        notify.warning("You don't have the permission to delete");
        return;
      }

      if (await isUsed(original)) {
        notify.warning(
          "You can't delete. Some transactions already entered with this 'Cost Center'",
        );
        return;
      }

      const shouldDelete = await confirm({
        title: "Cost Center",
        message: "Do you want to Delete?",
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
      });

      if (!shouldDelete) return;

      // the cost center goes from the database at once (a save that only deletes it)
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
          notify.error(data.message || "Not deleted, try again");
          return;
        }

        // the common message of a delete
        notify.success("Deleted Successfully");
      } catch {
        notify.error("Not deleted, try again");
        return;
      }
    }

    setRows((previousRows) => previousRows.filter((_, i) => i !== index));
    focusCell("txtCCID", index);
  };

  // ============================================================
  // KEYBOARD (the old grdvCostCenter_KeyDown)
  //  Enter on an EMPTY id goes to Save, Escape goes to Save
  //  Up / Down arrow   the same column, previous / next row
  //  Ctrl+Delete       deletes the row
  //  Enter otherwise   the next box (Enter-as-Tab)
  //  anything that would change a saved cost center: see isEditBlocked
  // ============================================================

  const hasSaved =
    rows.some((row) => row.txtOriginalCCID !== null) || deletedIds.length > 0;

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
      column === "txtCCID" &&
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

    // a key that would type into / erase from a saved cost center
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
  // SAVE
  //
  // The one button, always "Save" (the old form switched it to "Modify" once there
  // were saved cost centers; here it stays Save).
  // Sends only what changed: new rows, changed rows and removed rows.
  // ============================================================

  const actionWord = "Save";
  const canSaveOrModify = hasSaved ? perms.modify : perms.save;

  const handleClear = () => {
    warnedDuplicate.current = "";
    setSelectedRow(0);
    setReloadKey((key) => key + 1);
    focusCell("txtCCID", 0);
  };

  const handleSave = async () => {
    const inserted: { ccID: string; ccName: string; positionNo: number }[] = [];
    const updated: {
      originalCCID: string;
      ccID: string;
      ccName: string;
      positionNo: number;
    }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const id = row.txtCCID.trim();
      const name = row.txtCCName.trim();

      if (id === "" && name === "") {
        continue; // an empty row
      }

      if (id === "" || name === "") {
        notify.warning("Cost Center ID and Cost Center Name are both required");
        focusCell(id === "" ? "txtCCID" : "txtCCName", i);
        return;
      }

      // a new or changed ID / name that another row also has
      const saved = row.txtOriginalCCID === null ? undefined : loaded[row.txtOriginalCCID];
      const repeated = (["txtCCID", "txtCCName"] as const).find((column) => {
        const typed = column === "txtCCID" ? id : name;
        const before = column === "txtCCID" ? row.txtOriginalCCID : saved?.name;
        return typed !== before && isDuplicate(i, column);
      });
      if (repeated) {
        notify.warning(duplicateMessage(repeated, row[repeated].trim()));
        focusCell(repeated, i);
        return;
      }

      const positionNo = row.txtPositionNo === "" ? 0 : Number(row.txtPositionNo);

      if (row.txtOriginalCCID === null) {
        inserted.push({ ccID: id, ccName: name, positionNo });
        continue;
      }

      const before = loaded[row.txtOriginalCCID];
      const changed =
        id !== row.txtOriginalCCID ||
        name !== (before?.name ?? "") ||
        positionNo !== (before?.position ?? 0);

      if (changed) {
        updated.push({
          originalCCID: row.txtOriginalCCID,
          ccID: id,
          ccName: name,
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

      // new cost centers among the rows: Saved; only changes to saved ones: Modified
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
  // FIND (the old Find button: pick a cost center, go to its row)
  // ============================================================

  // const findMatches = rows
  //   .map((row, index) => ({ row, index }))
  //   .filter(
  //     ({ row }) =>
  //       (row.txtCCID.trim() !== "" || row.txtCCName.trim() !== "") &&
  //       `${row.txtCCID} ${row.txtCCName}`
  //         .toLowerCase()
  //         .includes(findText.trim().toLowerCase()),
  //   );

  // const openFind = () => {
  //   setFindText("");
  //   setFindOpen(true);
  // };

  // const closeFind = () => {
  //   setFindOpen(false);
  //   setFindText("");
  //   focusCell("txtCCName", selectedRow);
  // };

  // const pickFound = (index: number) => {
  //   setFindOpen(false);
  //   setFindText("");
  //   focusCell("txtCCName", index);
  // };

  // ============================================================
  // KEYBOARD SHORTCUTS (page wide)
  //  Ctrl+S  Save / Modify
  //  Ctrl+D  delete the selected row (also Ctrl+Delete; also works when focus is not in a box)
  // The listener is added once; the ref always holds the latest handlers,
  // so it never uses old rows / permissions.
  // ============================================================

  // No dependency array on purpose: the listener is re-attached after every
  // render, so it always sees the latest rows / permissions / handlers
  // (and no ref is read or written during render).
  const windowActive = useWindowActiveRef();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      // Ctrl + Delete when focus is NOT in a box (inside a box the cell
      // handler already does it, so skip it here to avoid deleting twice)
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

  // Ctrl+S -> Save / Modify, Ctrl+D -> Delete the selected row
  useCtrlShortcuts({
    s: () => {
      if (!canSaveOrModify || saving) return;
      handleSave();
    },
    d: () => deleteRow(selectedRow),
  });

  // Enter on a BUTTON presses it (the old form's behaviour: Enter on an empty
  // id goes to Save, and Enter there saves). Enter anywhere else moves on to
  // the next box, as on the other pages.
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
    "sticky top-0 z-20 h-[34px] border border-l-0 border-[#bfe8d0] bg-[#edf9f2] pl-[2px] pr-2 py-0 text-[14px] font-normal text-gray-600";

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
        <div className="w-full max-w-[640px] border border-slate-400 bg-white shadow-sm">
          {/* ====================================================
            TITLE
        ==================================================== */}

          <Header Name="Cost Center" />

          {/* ====================================================
            FORM
        ==================================================== */}

          <div className="p-3">
            {/* TABLE AREA */}

            <div className="h-[423px] overflow-hidden border border-[#bfe8d0]">
              <div className="h-full overflow-y-auto overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <table className="w-full table-fixed border-collapse text-[12px]">
                  <colgroup>
                    <col className="w-[22px]" />
                    <col className="w-[100px]" />
                    <col />
                    <col className="w-[110px]" />
                  </colgroup>

                  <thead>
                    <tr>
                      <th className="sticky top-0 z-20 h-[34px] border border-[#bfe8d0] bg-[#edf9f2] p-0" />

                      <th className={`${headerCellClass} text-left`}>ID</th>
                      <th className={`${headerCellClass} text-left`}>
                        Cost Center
                      </th>
                      <th className={`${headerCellClass} !px-2 text-center`}>
                        Position No.
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {displayRows.map((row, index) => (
                      <tr
                        key={index}
                        className={`h-[34px] ${selectedRow === index ? "bg-[#f8fcfa]" : "bg-white"
                          }`}
                        onClick={() => setSelectedRow(index)}
                      >
                        {/* SELECTOR COLUMN: the arrow of the selected row */}

                        <td className="h-[34px] border border-[#bfe8d0] bg-white p-0 text-center align-middle">
                          {selectedRow === index && (
                            <span className="text-[9px] text-[#222]">▶</span>
                          )}
                        </td>

                        {/* COST CENTER ID */}

                        <td className={`h-[34px] border border-l-0 border-[#bfe8d0] bg-white p-0 align-middle ${cellFocusClass}`}>
                          <input
                            id={`txtCCID-${index}`}
                            name="txtCCID"
                            type="text"
                            value={row.txtCCID}
                            maxLength={8}
                            autoComplete="off"
                            onFocus={(event) => {
                              selectOnFocus(event);
                              setSelectedRow(index);

                              // find out early whether transactions use it
                              if (row.txtOriginalCCID !== null) {
                                isUsed(row.txtOriginalCCID);
                              }
                            }}
                            onBlur={() => handleBlur(index, "txtCCID")}
                            onChange={(event) =>
                              updateRow(index, { txtCCID: event.target.value })
                            }
                            onPaste={(event) => {
                              if (isEditBlocked(index, "txtCCID")) {
                                event.preventDefault();
                              }
                            }}
                            onKeyDown={(event) =>
                              handleCellKeyDown(event, index, "txtCCID")
                            }
                            className={cellInputClass}
                          />
                        </td>

                        {/* COST CENTER NAME */}

                        <td className={`h-[34px] border border-l-0 border-[#bfe8d0] bg-white p-0 align-middle ${cellFocusClass}`}>
                          <input
                            id={`txtCCName-${index}`}
                            name="txtCCName"
                            type="text"
                            value={row.txtCCName}
                            maxLength={20}
                            autoComplete="off"
                            onFocus={(event) => {
                              selectOnFocus(event);
                              setSelectedRow(index);
                            }}
                            onBlur={() => handleBlur(index, "txtCCName")}
                            onChange={(event) =>
                              updateRow(index, { txtCCName: event.target.value })
                            }
                            onPaste={(event) => {
                              if (isEditBlocked(index, "txtCCName")) {
                                event.preventDefault();
                              }
                            }}
                            onKeyDown={(event) =>
                              handleCellKeyDown(event, index, "txtCCName")
                            }
                            className={cellInputClass}
                          />
                        </td>

                        {/* POSITION NO. (whole numbers, smallint) */}

                        <td className={`h-[34px] border border-l-0 border-[#bfe8d0] bg-white p-0 align-middle ${cellFocusClass}`}>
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

                            {/* the X of the row, at the right end (the slot is always there so the
                              box does not change size) */}
                            <span className="pointer-events-none absolute inset-y-0 right-0 flex w-6 items-center justify-center">
                              {selectedRow === index && rows[index] && (
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  title="Delete row (Ctrl+Delete)"
                                  onClick={() => deleteRow(index)}
                                  className="pointer-events-auto inline-flex items-center justify-center text-slate-400 hover:text-red-500"
                                >
                                  <X size={12} />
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

            {/* ====================================================
              BUTTONS
          ==================================================== */}

            <div>
              <TransactionActions
                className="mt-5 flex justify-center gap-3"
                actions={[
                  {
                    id: "btnSave",
                    label: actionWord,
                    underlineIndex: 0,
                    onClick: handleSave,
                    disabled: !canSaveOrModify || saving,
                  },
                  // Search is not switched on on this page yet (as before): the button does nothing
                  { id: "btnSearch", label: "Search", underlineIndex: 0, onClick: () => { } },
                  { id: "btnClear", label: "Clear", onClick: handleClear },
                ]}
              />
            </div>
          </div>
        </div>

        {/* ====================================================
          FIND BOX
      ==================================================== */}
        {/* 
      {findOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/20 pt-[120px]"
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
          <div className="w-[420px] border border-slate-400 bg-white shadow-lg">
            <div className="flex h-[28px] items-center bg-[#a7dfc0] px-[8px] text-[15px] font-semibold text-[#374151]">
              Find Cost Center
            </div>

            <div className="p-[10px]">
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

              <div className="mt-[8px] max-h-[220px] overflow-y-auto border border-[#bfe8d0]">
                {findMatches.length === 0 ? (
                  <div className="px-[10px] py-[8px] text-[12px] text-gray-500">
                    No matching cost center
                  </div>
                ) : (
                  findMatches.map(({ row, index }) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => pickFound(index)}
                      className="grid w-full grid-cols-[90px_1fr] px-[10px] py-[6px] text-left text-[12px] text-[#374151] hover:bg-[#eefbf4]"
                    >
                      <span>{row.txtCCID}</span>
                      <span>{row.txtCCName}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )} */}
      </div>

      {/* the "Do you want to delete ?" question - outside the root div: the page's
        Enter handling must not take the Enter of the Yes / No buttons */}
      {dialog}
      {messageDialog}
    </>
  );
};

export default CostCenterPage;
