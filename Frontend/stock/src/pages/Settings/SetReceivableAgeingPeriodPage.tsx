import React, { useEffect, useRef, useState } from "react";
import Header from "../../components/common/Header";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../components/common/CommonTableSelect";
import TransactionActions from "../../components/common/TransactionActions";
import { useEnterAsTab } from "../../hooks/useEnterAsTab";
import { useGridCellFocus } from "../../hooks/useGridCellFocus";
import { useCtrlShortcuts } from "../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../hooks/useButtonPermissions";
import { useMessageModal } from "../../hooks/useMessageModal";
import { tryGetServerDate } from "../../utils/serverDate";

// Set Receivable Ageing Period (port of the old frmAgeingPeriod): the age groups the ageing reports cut their
// amounts / stock by, for a Module and an Ageing Mode. Only To is typed; From is filled from the row above
// (Month: the same number, Days: the next one). The last row ends with To = 0 ("and older").

type AgeingRow = { txtFrom: string; txtTo: string };

const API = `${import.meta.env.VITE_API_URL}/SetReceivableAgeingPeriod`;

// dbo.tblmenu fmenuid of this screen
const MENU_ID = "9104";

const GRID_ROWS = 6;
const MIN_ROWS = 5;
const MAX_VALUE = 32767; // the columns are smallint

// the two modes are fixed, as on the old form; the values are the ones saved in tblageingperiod.fageingmode
const AGEING_MODE_OPTIONS: TableSelectOption[] = [
  { value: "Month", label: "Months" },
  { value: "Days", label: "Days" },
];
const DEFAULT_MODE = "Month";

const blankRows = (count: number = GRID_ROWS): AgeingRow[] =>
  Array.from({ length: count }, () => ({ txtFrom: "", txtTo: "" }));

const isBlank = (row: AgeingRow) => row.txtFrom === "" && row.txtTo === "";

// the rows up to the last one that has something in it
const filledRows = (rows: AgeingRow[]) => {
  let count = rows.length;
  while (count > 0 && isBlank(rows[count - 1])) count -= 1;
  return rows.slice(0, count);
};

const signatureOf = (rows: AgeingRow[]) =>
  rows.map((row) => `${row.txtFrom}-${row.txtTo}`).join("|");

// From of the row below a row that ends at `to`; "" when the list ends there (no To, or 0)
const nextFrom = (to: string, mode: string) => {
  if (to === "" || Number(to) === 0) return "";
  return String(Math.min(mode === "Days" ? Number(to) + 1 : Number(to), MAX_VALUE));
};

// From of every row from `start` on, filled again from the row above
const refillFrom = (rows: AgeingRow[], start: number, mode: string) => {
  for (let i = start; i < rows.length; i += 1) {
    const from = i === 0 ? (rows[0].txtTo === "" ? "" : "0") : nextFrom(rows[i - 1].txtTo, mode);

    if (from !== "") rows[i] = { ...rows[i], txtFrom: from };
    else if (rows[i].txtTo === "") rows[i] = { ...rows[i], txtFrom: "" };
  }

  return rows;
};

const getSession = () => ({
  PstrCoID: localStorage.getItem("PstrCoID") ?? "",
  PstrUserID: localStorage.getItem("PstrUserID") ?? "",
});

const cellInputClass =
  "h-[28px] w-full min-w-0 bg-transparent pr-[2px] pl-2 text-right text-[14px] text-[#24364d] outline-none";

const headerCellClass = "h-7 border border-[#B7ECD0] font-normal";

const FieldLabel: React.FC<{ htmlFor: string; children: React.ReactNode }> = ({
  htmlFor,
  children,
}) => (
  <label
    htmlFor={htmlFor}
    className="flex h-7.5 items-center justify-end text-[14px] text-[#405066]"
  >
    {children}
  </label>
);

const SetReceivableAgeingPeriod: React.FC = () => {
  const { PstrCoID, PstrUserID } = getSession();

  const perms = useButtonPermissions(MENU_ID);
  const handleEnterAsTab = useEnterAsTab();
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();
  const { notify, dialog: messageDialog } = useMessageModal("Set Receivable Ageing Period");

  const [moduleOptions, setModuleOptions] = useState<TableSelectOption[]>([]);
  const [lkpModule, setLkpModule] = useState("");
  const [lkpAgeingMode, setLkpAgeingMode] = useState(DEFAULT_MODE);
  const [rows, setRows] = useState<AgeingRow[]>(() => blankRows());
  const [activeRow, setActiveRow] = useState(0);
  const [saving, setSaving] = useState(false);

  // what is saved for the Module + Ageing Mode on the screen ("key" tells which ones were loaded)
  const [saved, setSaved] = useState({ key: "", count: 0, signature: "", numbered: true });

  // nothing is drawn before the first load, so the page does not blink from empty to filled
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  // bumped by Save / Clear so the rows are read again
  const [reloadKey, setReloadKey] = useState(0);

  // the value already warned about, so a message shows once
  const warned = useRef("");

  const currentKey = `${lkpModule}|${lkpAgeingMode}`;
  const loaded = lkpModule !== "" && saved.key === currentKey;
  const canSave = loaded && (saved.count > 0 ? perms.modify : perms.save);

  // ============================================================
  // LOAD
  // ============================================================

  useEffect(() => {
    let cancelled = false;

    const loadModules = async () => {
      try {
        const response = await fetch(`${API}/getModuleList?PstrCoID=${encodeURIComponent(PstrCoID)}`);
        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load module list");
        }
        if (cancelled) return;

        const options = (result.data as { lkpModule: string; txtModuleName: string }[]).map((m) => ({
          value: m.lkpModule,
          label: m.txtModuleName,
        }));

        setModuleOptions(options);

        if (options.length > 0) setLkpModule(options[0].value);
        else setFirstLoadDone(true);
      } catch (error: unknown) {
        if (cancelled) return;
        notify.error(error instanceof Error ? error.message : "Failed to load module list");
        setFirstLoadDone(true);
      }
    };

    loadModules();
    return () => {
      cancelled = true;
    };
  }, [PstrCoID, notify]);

  useEffect(() => {
    if (lkpModule === "") return;

    let cancelled = false;

    const loadRows = async () => {
      warned.current = "";
      setActiveRow(0);

      try {
        const params = new URLSearchParams({ PstrCoID, lkpModule, lkpAgeingMode });
        const response = await fetch(`${API}/getAgeingPeriodList?${params}`);
        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || "Failed to load ageing periods");
        }
        if (cancelled) return;

        const list = result.data as {
          txtRptColumnID: number;
          txtFrom: number | null;
          txtTo: number | null;
        }[];

        const next = blankRows(Math.max(GRID_ROWS, list.length));
        list.forEach((row, index) => {
          next[index] = {
            txtFrom: row.txtFrom == null ? "" : String(row.txtFrom),
            txtTo: row.txtTo == null ? "" : String(row.txtTo),
          };
        });

        // the row below the last saved one starts where that one ends (nothing after a To of 0)
        if (list.length > 0 && list.length < next.length) {
          next[list.length].txtFrom = nextFrom(next[list.length - 1].txtTo, lkpAgeingMode);
        }

        setRows(next);
        setSaved({
          key: `${lkpModule}|${lkpAgeingMode}`,
          count: list.length,
          signature: signatureOf(next.slice(0, list.length)),
          numbered: list.every((row, index) => Number(row.txtRptColumnID) === index + 1),
        });
      } catch (error: unknown) {
        if (cancelled) return;
        setRows(blankRows());
        setSaved({ key: "", count: 0, signature: "", numbered: true });
        notify.error(error instanceof Error ? error.message : "Failed to load ageing periods");
      } finally {
        if (!cancelled) setFirstLoadDone(true);
      }
    };

    loadRows();
    return () => {
      cancelled = true;
    };
  }, [PstrCoID, lkpModule, lkpAgeingMode, reloadKey, notify]);

  // the cursor starts in Module
  useEffect(() => {
    if (firstLoadDone) document.getElementById("lkpModule")?.focus();
  }, [firstLoadDone]);

  // ============================================================
  // THE GRID
  // ============================================================

  const focusTo = (index: number) => {
    if (index < 0 || index >= rows.length) return;

    requestAnimationFrame(() => {
      document.getElementById(`txtTo-${index}`)?.focus();
      setActiveRow(index);
    });
  };

  const focusSaveButton = () => document.getElementById("btnSave")?.focus();

  // a row can be typed in once the row above gives it a From
  const canType = (index: number) =>
    index === 0 || !isBlank(rows[index]) || nextFrom(rows[index - 1].txtTo, lkpAgeingMode) !== "";

  const updateTo = (index: number, value: string) => {
    if (!/^\d{0,5}$/.test(value) || Number(value) > MAX_VALUE) return;

    warned.current = "";

    setRows((previous) => {
      const next = [...previous];
      next[index] = { ...next[index], txtTo: value };

      // this row's own From (row 1 starts at 0), then the From of the row below
      if (index === 0) {
        next[0] = { ...next[0], txtFrom: value === "" ? "" : "0" };
      } else if (next[index].txtFrom === "") {
        next[index] = { ...next[index], txtFrom: nextFrom(next[index - 1].txtTo, lkpAgeingMode) };
      }

      if (index + 1 < next.length) {
        const from = nextFrom(value, lkpAgeingMode);

        if (from !== "") next[index + 1] = { ...next[index + 1], txtFrom: from };
        else if (next[index + 1].txtTo === "") next[index + 1] = { ...next[index + 1], txtFrom: "" };
      }

      return next;
    });
  };

  const greaterThanMessage = (from: string) =>
    Number(from) === 0
      ? `${lkpAgeingMode} must be greater than  0`
      : `'${lkpAgeingMode}' must be greater than  ${from}`;

  // leaving a To box (the old grdvAgeingPeriod_ValidatingEditor): what was typed stays, Save refuses it
  const handleBlurTo = (index: number) => {
    const row = rows[index];
    if (row.txtTo === "") return;

    const to = Number(row.txtTo);

    // 0 ends the list, from the 5th row on
    if (to === 0 && index >= MIN_ROWS - 1) return;
    if (to > Number(row.txtFrom || 0)) return;

    const key = `${index}|${row.txtTo}`;
    if (warned.current === key) return;

    warned.current = key;
    notify.warning(greaterThanMessage(row.txtFrom || "0"));
    focusTo(index);
  };

  // the old Delete key: the row goes and the rows below move up (saved when Save is pressed)
  const removeRow = (index: number) => {
    if (!loaded || isBlank(rows[index])) return;

    if (index < saved.count && !perms.delete) {
      notify.warning("You don't have the permission to delete");
      return;
    }

    warned.current = "";

    setRows((previous) => {
      const next = [...previous.slice(0, index), ...previous.slice(index + 1), ...blankRows(1)];
      return refillFrom(next, index, lkpAgeingMode);
    });
    focusTo(index);
  };

  const handleCellKeyDown = (event: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if ((event.key === "Enter" && event.currentTarget.value === "") || event.key === "Escape") {
      event.preventDefault();
      focusSaveButton();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      focusTo(index + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusTo(index - 1);
    } else if (event.key === "Delete" && event.ctrlKey) {
      event.preventDefault();
      removeRow(index);
    }
  };

  // ============================================================
  // SAVE / CLEAR
  // ============================================================

  const handleSave = async () => {
    if (!canSave || saving) return;

    const list = filledRows(rows);

    const refuse = (message: string, index: number) => {
      warned.current = `${index}|${rows[index]?.txtTo}`;
      notify.warning(message);
      focusTo(index);
    };

    // the rules of the old ValidateMe
    if (list.length < MIN_ROWS) {
      refuse("Please input minimum 5 rows", Math.max(list.length - 1, 0));
      return;
    }

    if (list[list.length - 1].txtTo !== "0") {
      refuse("Last row (Ageing Period) must end with '0'", list.length - 1);
      return;
    }

    const wrong = list.findIndex(
      (row, index) =>
        index < list.length - 1 &&
        (row.txtFrom === "" || row.txtTo === "" || Number(row.txtTo) <= Number(row.txtFrom)),
    );

    if (wrong >= 0) {
      refuse(greaterThanMessage(list[wrong].txtFrom || "0"), wrong);
      return;
    }

    if (saved.numbered && signatureOf(list) === saved.signature) {
      notify.info("There are no changes to save.");
      return;
    }

    setSaving(true);

    try {
      // the time of the save: the database server's clock, written on every row
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(`${API}/saveAgeingPeriodList`, {
        method: "POST",
        credentials: "include", // the server checks the session and the rights
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          PstrCoID,
          PstrYear: localStorage.getItem("PstrYear"), // for the user audit
          lkpModule,
          lkpAgeingMode,
          PstrUserID,
          dtpServerDate,
          rows: list.map((row, index) => ({
            txtRptColumnID: index + 1,
            txtFrom: Number(row.txtFrom || 0),
            txtTo: Number(row.txtTo),
          })),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not saved, try again");
        return;
      }

      notify.success(result.message);
      setReloadKey((key) => key + 1);
      document.getElementById("lkpAgeingMode")?.focus();
    } catch {
      notify.error("Not saved, try again");
    } finally {
      setSaving(false);
    }
  };

  const handleClear = () => {
    warned.current = "";
    setLkpModule(moduleOptions[0]?.value ?? "");
    setLkpAgeingMode(DEFAULT_MODE);
    setReloadKey((key) => key + 1);
    document.getElementById("lkpModule")?.focus();
  };

  // Ctrl+S -> Save, Ctrl+D -> delete the selected row
  useCtrlShortcuts({
    s: () => void handleSave(),
    d: () => removeRow(activeRow),
  });

  // Enter on a button presses it; anywhere else it moves to the next box
  const handlePageKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;

    if (event.key === "Enter" && target.tagName === "BUTTON") {
      event.preventDefault();
      target.click();
      return;
    }

    handleEnterAsTab(event);
  };

  if (!firstLoadDone) {
    return (
      <>
        <div className="min-h-full w-full bg-white" />
        {messageDialog}
      </>
    );
  }

  const optionOf = (options: TableSelectOption[], value: string) =>
    options.find((option) => option.value === value) ?? null;

  return (
    <>
      <div
        onKeyDown={handlePageKeyDown}
        className="flex min-h-full w-full items-start justify-center bg-white px-4 pb-4 pt-6"
      >
        <div className="w-120 min-w-120 max-w-full border border-gray-400 bg-white">
          <Header Name="Set Receivable Ageing Period" />

          <div className="px-3.5 pb-3 pt-3">
            {/* Filters */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-x-4 gap-y-3">
              <FieldLabel htmlFor="lkpModule">Module :</FieldLabel>
              <CommonTableSelect
                inputId="lkpModule"
                options={moduleOptions}
                value={optionOf(moduleOptions, lkpModule)}
                onChange={(option) => setLkpModule(option?.value ?? "")}
                columns={[{ key: "label", label: "Module", width: "1fr" }]}
                width="250px"
                menuWidth="250px"
                isSearchable={false}
                controlHeight={30}
                menuPortalTarget={document.body}
                showHeader={false}
                noOptionsMessage={() => "No Module Found"}
              />

              <FieldLabel htmlFor="lkpAgeingMode">Ageing By :</FieldLabel>
              <CommonTableSelect
                inputId="lkpAgeingMode"
                options={AGEING_MODE_OPTIONS}
                value={optionOf(AGEING_MODE_OPTIONS, lkpAgeingMode)}
                onChange={(option) => setLkpAgeingMode(option?.value ?? DEFAULT_MODE)}
                columns={[{ key: "label", label: "Ageing By", width: "1fr" }]}
                width="140px"
                menuWidth="140px"
                isSearchable={false}
                controlHeight={30}
                menuPortalTarget={document.body}
                showHeader={false}
              />
            </div>

            {/* Grid */}
            <div className="mt-3 border border-[#B7ECD0] bg-white">
              <table className="w-full table-fixed border-collapse text-[14px] text-[#24364d]">
                <colgroup>
                  <col style={{ width: "44px" }} />
                  <col />
                  <col />
                </colgroup>
                <thead>
                  <tr className="bg-[#EEFBF4] text-[#405066]">
                    <th className={`${headerCellClass} pr-[2px] pl-2 text-left`}>Line</th>
                    <th className={`${headerCellClass} pr-[2px] pl-2 text-right`}>From {lkpAgeingMode}</th>
                    <th className={`${headerCellClass} pr-[2px] pl-2 text-right`}>To {lkpAgeingMode}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const active = index === activeRow;

                    return (
                      <tr
                        key={index}
                        onClick={() => setActiveRow(index)}
                        className={active ? "bg-[#f2faf5]" : "bg-white"}
                      >
                        <td className="h-[28px]  border border-[#B7ECD0] bg-[#fafbfc] text-center text-[8px] text-[#405066]" >
                          {active ? <span className="text-[8px]"></span> : null}
                          {row.txtFrom !== "" || row.txtTo !== "" ? (
                            <span className="text-[12px]">{index + 1}</span>
                          ) : null}
                        </td>

                        {/* From is never typed */}
                        <td className="border border-[#B7ECD0] p-0">
                          <input
                            id={`txtFrom-${index}`}
                            name="txtFrom"
                            aria-label={`From ${lkpAgeingMode}, row ${index + 1}`}
                            value={row.txtFrom}
                            readOnly
                            tabIndex={-1}
                            className={cellInputClass}
                          />
                        </td>

                        <td className={`border border-[#B7ECD0] p-0 ${cellFocusClass}`}>
                          <input
                            id={`txtTo-${index}`}
                            name="txtTo"
                            aria-label={`To ${lkpAgeingMode}, row ${index + 1}`}
                            inputMode="numeric"
                            autoComplete="off"
                            value={row.txtTo}
                            readOnly={!loaded || !canType(index)}
                            onFocus={(event) => {
                              selectOnFocus(event);
                              setActiveRow(index);
                            }}
                            onBlur={() => handleBlurTo(index)}
                            onChange={(event) => updateTo(index, event.target.value)}
                            onKeyDown={(event) => handleCellKeyDown(event, index)}
                            className={cellInputClass}
                          />
                        </td>

                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <TransactionActions
              className="mt-4 flex justify-center gap-3"
              actions={[
                {
                  id: "btnSave",
                  label: "Save",
                  underlineIndex: 0,
                  onClick: handleSave,
                  disabled: !canSave || saving,
                },
                { id: "btnClear", label: "Clear", onClick: handleClear },
              ]}
            />
          </div>
        </div>
      </div>

      {messageDialog}
    </>
  );
};

export default SetReceivableAgeingPeriod;
