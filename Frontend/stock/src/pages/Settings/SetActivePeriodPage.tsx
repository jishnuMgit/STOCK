import React, { useEffect, useRef, useState } from "react";
import Header from "../../components/common/Header";
import { useEnterAsTab } from "../../hooks/useEnterAsTab";
import { useCtrlShortcuts } from "../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../hooks/useButtonPermissions";
import { useGridCellFocus } from "../../hooks/useGridCellFocus";
import { tryGetServerDate } from "../../utils/serverDate";
import { useMessageModal } from "../../hooks/useMessageModal";
import TransactionActions from "../../components/common/TransactionActions";

// dbo.tblmenu fmenuid of the Set Active Period page
const MENU_ID = "9103";

// ============================================================
// TYPES
// ============================================================

// One row = one branch the logged-in user has a right to. The branch is fixed
// (the old form never let a branch be changed); only the dates are edited.
// The dates are yyyy-mm-dd, as the <input type="date"> and the server use.
type ActivePeriodRow = {
  txtBranchID: string;
  txtBranchName: string;
  dtpFromDate: string;
  dtpToDate: string;
};

// a date box inside a grid cell: no border, transparent, like the text columns
// of the other grids
const dateInputClass =
  "h-[32px] w-full min-w-0 border-0 bg-transparent pl-[2px] pr-[11px] py-0 text-left text-[13px] text-[#374151] outline-none focus:bg-[#f1f8ff]";

// ============================================================
// COMPONENT
// ============================================================

const SetActivePeriodPage: React.FC = () => {
  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal("Set Active Period");
  // the cell the cursor is in is outlined (a typed-in box has its text selected)
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();

  const [rows, setRows] = useState<ActivePeriodRow[]>([]);
  const [selectedRow, setSelectedRow] = useState<number>(0);

  // what each branch looked like when loaded (From Date | To Date): Save sends only the rows that are different, and says so when none is
  const loadedRowsRef = useRef<Record<string, string>>({});
  const rowSignature = (row: ActivePeriodRow) => `${row.dtpFromDate}|${row.dtpToDate}`;
  const [saving, setSaving] = useState(false);

  // bumped by Clear / a save so the page loads again from the database
  const [reloadKey, setReloadKey] = useState(0);

  // The page is shown only when the first load is complete: before, the table appeared empty first and its rows filled in
  // after it - a blink on every opening (the same as on Set Document No.)
  const [firstLoadDone, setFirstLoadDone] = useState(false);

  // after a load the cursor goes to the first From Date, once its row is on the screen
  const focusFirstDateRef = useRef(false);

  // ============================================================
  // LOAD THE BRANCHES WITH THEIR ACTIVE PERIOD
  // ============================================================

  useEffect(() => {
    const loadPage = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getActivePeriodList: no PstrCoID in localStorage");
          return;
        }

        // needs the login: only the branches that user has a right to come back
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/ActivePeriod/getActivePeriodList?PstrCoID=${PstrCoID}`,
          { credentials: "include" },
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(`getActivePeriodList failed: ${result.message}`);
          return;
        }

        const loaded: ActivePeriodRow[] = (result.data || []).map(
          (row: {
            txtBranchID: string;
            txtBranchName: string | null;
            dtpFromDate: string | null;
            dtpToDate: string | null;
          }) => ({
            txtBranchID: row.txtBranchID,
            txtBranchName: row.txtBranchName ?? row.txtBranchID,
            dtpFromDate: row.dtpFromDate ?? "",
            dtpToDate: row.dtpToDate ?? "",
          }),
        );

        loadedRowsRef.current = Object.fromEntries(loaded.map((row) => [row.txtBranchID, rowSignature(row)]));
        setRows(loaded);

        // the cursor goes to the first From Date
        focusFirstDateRef.current = true;
        setSelectedRow(0);
      } catch (error) {
        console.error("loadActivePeriodPage error:", error);
        notify.error(
          `Set Active Period load error: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        setFirstLoadDone(true);
      }
    };

    loadPage();
  }, [reloadKey]);

  useEffect(() => {
    if (!firstLoadDone || !focusFirstDateRef.current) return;

    focusFirstDateRef.current = false;
    document.getElementById("dtpFromDate-0")?.focus();
  }, [firstLoadDone, rows]);

  // ============================================================
  // UPDATE ONE CELL
  // ============================================================

  const updateRow = (index: number, changes: Partial<ActivePeriodRow>) => {
    setRows((previousRows) =>
      previousRows.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...changes } : row,
      ),
    );
  };

  // ============================================================
  // SAVE
  //
  // The branches already exist, so the saving is a modify on the server (the
  // Modify right is the one checked), but the button is just "Save". The
  // rules are the old form's ValidateMe, checked here for a quick answer and
  // again by the server (which is the one that counts): every branch needs a
  // From Date and a To Date, and From may not be later than To. Checked when
  // you press Modify - so both dates can be changed in any order.
  // ============================================================

  const handleSave = async () => {
    if (saving) return;

    if (!perms.modify) {
      notify.error("You do not have permission to Save.");
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");

    if (!PstrCoID || !PstrYear) {
      notify.error("Company ID / Year not found. Please log in again.");
      return;
    }

    if (rows.length === 0) {
      notify.warning("There is no information for saving.");
      return;
    }

    for (const [index, row] of rows.entries()) {
      if (row.dtpFromDate === "") {
        notify.warning("Please input 'From Date'");
        document.getElementById(`dtpFromDate-${index}`)?.focus();
        return;
      }

      if (row.dtpToDate === "") {
        notify.warning("Please input 'To Date'");
        document.getElementById(`dtpToDate-${index}`)?.focus();
        return;
      }

      // yyyy-mm-dd text compares in date order
      if (row.dtpFromDate > row.dtpToDate) {
        notify.warning("'From Date' should be less than or equal to 'To Date'");
        document.getElementById(`dtpFromDate-${index}`)?.focus();
        return;
      }
    }

    // only the rows that were changed are saved; nothing changed = nothing to save
    const changedRows = rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => loadedRowsRef.current[row.txtBranchID] !== rowSignature(row));

    if (changedRows.length === 0) {
      notify.info("There are no changes to save.");
      return;
    }

    setSaving(true);

    try {
      // the time of the save: the database server's clock (the common /datetime/server-date), written on every row
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/ActivePeriod/saveActivePeriod`,
        {
          method: "POST",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            dtpServerDate,
            rows: changedRows.map(({ row, index }) => ({
              txtGridRow: index, // where the row sits in the grid (for the focus)
              txtBranchID: row.txtBranchID,
              dtpFromDate: row.dtpFromDate,
              dtpToDate: row.dtpToDate,
            })),
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not saved, try again.");

        // the backend names the box that failed - same name as the element id
        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      // the server found nothing different from what is saved: it says so, and that is not a "Saved Successfully"
      if (result.message === "No changes to save") {
        notify.info("There are no changes to save.");
      } else {
        notify.success("Saved Successfully");
      }

      // load the page again - the rows now carry what was saved
      setReloadKey((key) => key + 1);
    } catch (error) {
      console.error("saveActivePeriod error:", error);
      notify.error("Cannot connect to Active Period API.");
    } finally {
      setSaving(false);
    }
  };

  // ============================================================
  // CLEAR - back to what is saved
  // ============================================================

  const handleClear = () => {
    setSelectedRow(0);
    setReloadKey((key) => key + 1);
  };

  // The key of the Payment screen: Ctrl+S Save
  useCtrlShortcuts({
    s: handleSave,
  });

  // The old form's behaviour: Enter on a BUTTON presses it. Enter anywhere
  // else moves on to the next box, as on the other pages.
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

  // nothing is drawn until the first load is complete (see firstLoadDone)
  if (!firstLoadDone) {
    return (
      <>
        <div className="min-h-full w-full bg-white" />
        {messageDialog}
      </>
    );
  }

  return (
    <div
      onKeyDown={handlePageKeyDown}
      className="flex min-h-full w-full items-start justify-center bg-white pt-6"
    >
      {/* the scroll bar of the page is not shown on this screen (the page still scrolls with the mouse wheel and the keys) */}
      <style>{`
        .app-shell-main { scrollbar-width: none; }
        .app-shell-main::-webkit-scrollbar { display: none; }
      `}</style>
      {messageDialog}
      <div className="w-full max-w-160 border border-slate-400 bg-white shadow-sm">
        <Header Name="Set Active Period" />

        {/* ====================================================
            FORM
        ==================================================== */}

        <div className="p-3 ">
          {/* TABLE AREA */}

          {/* the header and 10 rows (34 px each) show without a scroll bar; with more rows the bar appears */}
          <div className="overflow-hidden border border-[#bfe8d0]">
            <div className="max-h-[374px] overflow-y-auto overflow-x-hidden">
              <table className="w-full table-fixed border-collapse text-[12px]">
                <colgroup>
                  <col className="w-9.5" />
                  <col className="w-[40%]" />
                  <col />
                  <col />
                </colgroup>

                <thead>
                  <tr>
                    <th className="sticky top-0 z-20 h-8.5 border border-[#bfe8d0] bg-[#edf9f2] p-0" />

                    <th className="sticky top-0 z-20 h-8.5 border border-l-0 border-[#bfe8d0] bg-[#edf9f2] pl-[2px] pr-2.75 py-0 text-left text-[14px] font-normal text-gray-600">
                      Branch
                    </th>

                    <th className="sticky top-0 z-20 h-8.5 border border-l-0 border-[#bfe8d0] bg-[#edf9f2] pl-[2px] pr-2.75 py-0 text-left text-[14px] font-normal text-gray-600">
                      From Date
                    </th>

                    <th className="sticky top-0 z-20 h-8.5 border border-l-0 border-[#bfe8d0] bg-[#edf9f2] pl-[2px] pr-2.75 py-0 text-left text-[14px] font-normal text-gray-600">
                      To Date
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {rows.map((row, index) => (
                    <tr
                      key={row.txtBranchID}
                      className={`h-8.5 ${selectedRow === index ? "bg-[#f8fcfa]" : "bg-white"
                        }`}
                      onClick={() => setSelectedRow(index)}
                    >
                      {/* SELECTOR COLUMN */}

                      <td className="h-8.5 w-9.5 border border-[#bfe8d0] bg-white p-0 text-center align-middle">
                        {selectedRow === index && (
                          <span className="text-[9px] text-[#222]">▶</span>
                        )}
                      </td>

                      {/* BRANCH - the branch of this row (fixed text, the name) */}

                      <td className="h-8.5 border border-l-0 border-[#bfe8d0] bg-white p-0  align-middle">
                        <input
                          id={`txtBranchName-${index}`}
                          name="txtBranchName"
                          type="text"
                          value={row.txtBranchName}
                          readOnly
                          tabIndex={-1}
                          className="h-8 w-full min-w-0 border-0 bg-transparent pl-[2px] pr-2.75 py-0 text-left text-[13px] text-[#374151] outline-none"
                        />
                      </td>

                      {/* FROM DATE */}

                      <td className={`h-8.5 border border-l-0 border-[#bfe8d0] bg-white p-0 align-middle ${cellFocusClass}`}>
                        <input
                          id={`dtpFromDate-${index}`}
                          name="dtpFromDate"
                          type="date"
                          value={row.dtpFromDate}
                          onFocus={(event) => {
                            selectOnFocus(event);
                            setSelectedRow(index);
                          }}
                          onChange={(event) =>
                            updateRow(index, { dtpFromDate: event.target.value })
                          }
                          className={dateInputClass}
                        />
                      </td>

                      {/* TO DATE */}

                      <td className={`h-8.5 border border-l-0 border-[#bfe8d0] bg-white p-0 align-middle ${cellFocusClass}`}>
                        <input
                          id={`dtpToDate-${index}`}
                          name="dtpToDate"
                          type="date"
                          value={row.dtpToDate}
                          onFocus={(event) => {
                            selectOnFocus(event);
                            setSelectedRow(index);
                          }}
                          onChange={(event) =>
                            updateRow(index, { dtpToDate: event.target.value })
                          }
                          className={dateInputClass}
                        />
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

          <TransactionActions
            className="mt-3.5 flex justify-center gap-3"
            actions={[
              {
                id: "btnSave",
                label: "Save",
                underlineIndex: 0,
                onClick: handleSave,
                disabled: !perms.modify || saving,
              },
              { id: "btnClear", label: "Clear", onClick: handleClear },
            ]}
          />
        </div>
      </div>
    </div>
  );
};

export default SetActivePeriodPage;
