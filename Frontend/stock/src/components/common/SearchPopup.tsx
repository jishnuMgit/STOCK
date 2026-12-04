import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SelectInstance } from "react-select";
import CloseButton from "./CloseButton";
import CommonTableSelect, { type TableSelectOption } from "./CommonTableSelect";
import CustomLinkedPairSelect, { type PairSelectOption } from "./CustomLinkedPairSelect";

// ============================================================
// THE SEARCH POPUP - one window for every "Search" button
//   <SearchPopup title="Company - Search" label="Company" columns={[{ key: "id", label: "Company ID" }, ...]}
//                rows={...} getKey={(r) => r.id} onSelect={(r) => ...} onClose={() => ...} />
// The window holds ONE dropdown (the common table dropdown: one column per field with the headings on top - the ID first, then the
// name). It opens with the list closed and the cursor in its box: the text typed there opens and filters the list (any column, any
// part of the text, capitals or not). The record picked - with the mouse, or Up / Down and Enter - is given to onSelect (the page
// loads its details). Esc (with the list closed) or the X of the title bar closes the window (there is no Close button).
// ============================================================

export type SearchColumn<T> = {
  key: keyof T & string;
  label: string;
  // a CSS width ("120px", "30%"); the column without one takes the rest
  width?: string;
};

type Props<T> = {
  title: string;
  // the word before the dropdown ("Company" -> "Company :"), in the label style of the forms
  label: string;
  // the text of the empty dropdown (none by default)
  placeholder?: string;
  // the width of the dropdown box and of its open list (the list is wider by the width of the last column, so that column starts
  // where the box ends)
  width?: string;
  menuWidth?: string;
  // the width of the whole window (default 480px)
  popupWidth?: string;
  // the height under the title bar, when the window is to reach further down over the open list (default: only the row of the dropdown)
  bodyHeight?: string;
  // two boxes in place of the one: an ID box and a Name box side by side, as the item boxes of the Sales Invoice. The ID box's
  // list is "ID | Name" over both boxes, the Name box's list "Name | ID". `width` is then the width of the two boxes together,
  // and columns[0] / columns[1] are the ID and the Name. The window keeps room at the right for the Name box's list (its ID column
  // hangs past the box), and on a smaller screen the boxes get narrower so that the lists stay inside the window
  pair?: { idWidth: number; nameListIdWidth: number };
  // a second row under the dropdown that narrows its list: "All" or one of the options, compared with the field `key` of the rows
  filter?: { label: string; key: keyof T & string; options: { value: string; label: string }[] };
  // the width of the label column (default 90 px)
  labelWidth?: number;
  columns: SearchColumn<T>[];
  rows: T[];
  getKey: (row: T) => string;
  onSelect: (row: T) => void;
  onClose: () => void;
  loading?: boolean;
};

function SearchPopup<T>({ title, label, placeholder = "", width = "250px", menuWidth = "305px", popupWidth = "480px", bodyHeight, pair, filter, labelWidth = 90, columns, rows, getKey, onSelect, onClose, loading = false }: Props<T>) {
  const selectRef = useRef<SelectInstance<TableSelectOption, false>>(null);
  const menuOpenRef = useRef(false);

  // the choice of the second row ("" = All)
  const [filterValue, setFilterValue] = useState("");
  const filterKey = filter?.key;
  const shownRows = useMemo(
    () => (filterKey && filterValue ? rows.filter((row) => String(row[filterKey] ?? "").trim() === filterValue.trim()) : rows),
    [rows, filterKey, filterValue]
  );
  const filterOptions: TableSelectOption[] = [{ value: "", label: "All" }, ...(filter?.options ?? [])];

  const pairOptions = useMemo<PairSelectOption[]>(
    () =>
      pair
        ? shownRows.map((row) => ({
            value: getKey(row),
            firstLabel: String(row[columns[0].key] ?? ""),
            secondLabel: String(row[columns[1].key] ?? ""),
          }))
        : [],
    [pair, shownRows, columns, getKey]
  );

  const pick = (value?: string) => {
    const row = rows.find((r) => getKey(r) === value);
    if (row) onSelect(row);
  };

  // one option per row; the label holds every column, so the text typed matches any of them
  const options = useMemo<TableSelectOption[]>(
    () =>
      shownRows.map((row) => ({
        ...(row as Record<string, unknown>),
        value: getKey(row),
        label: columns.map((column) => String(row[column.key] ?? "")).join(" "),
      })),
    [shownRows, columns, getKey]
  );

  // the cursor is in the dropdown; the list stays closed until the user clicks the box or types in it
  useEffect(() => {
    const timer = window.setTimeout(() => selectRef.current?.focus(), 0);

    return () => window.clearTimeout(timer);
  }, [rows.length]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    // Esc closes the list first; with the list closed it closes the window
    if (event.key === "Escape" && !menuOpenRef.current) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-start justify-center bg-black/40 p-3 pt-[18vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={onKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ maxWidth: popupWidth }}
        className="w-full overflow-visible border border-slate-400 bg-white text-[12px] text-slate-800 shadow-lg"
      >
        <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
          <h1 className="ml-[10px] text-[17px] font-semibold">{title}</h1>
          <div className="ml-auto">
            <CloseButton onClose={onClose} />
          </div>
        </header>

        {/* a small window, as the old app's "Find" window: only the row of the dropdown - the open list hangs below it
            (the header and 7 rows; with more rows the list gets a scroll bar) */}
        <div className="px-3 py-6" style={{ minHeight: bodyHeight }}>
          <div className="grid items-center" style={{ gridTemplateColumns: `${labelWidth}px minmax(0,1fr)` }}>
            <label htmlFor="lkpSearchPopup" className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600">
              {label} :
            </label>

            {pair ? (
              <div className="min-w-0" style={{ maxWidth: width, marginRight: pair.nameListIdWidth + 5 }}>
                <CustomLinkedPairSelect
                  listLook="receipt"
                  firstInputId="lkpSearchPopup"
                  secondInputId="lkpSearchPopupName"
                  firstSelectRef={selectRef as unknown as React.Ref<SelectInstance<PairSelectOption, false>>}
                  options={pairOptions}
                  firstValue={null}
                  secondValue={null}
                  firstHeader={columns[0].label}
                  secondHeader={columns[1].label}
                  firstWidth={pair.idWidth}
                  nameListIdColumnWidth={pair.nameListIdWidth}
                  gap={5}
                  fluid
                  nameDividerAtBoxEnd
                  maxVisibleRows={7}
                  menuPortalTarget={document.body}
                  noOptionsMessage={() => (loading ? "Loading..." : "No record found")}
                  onChange={(option) => pick(option?.value)}
                  onMenuOpen={() => {
                    menuOpenRef.current = true;
                  }}
                  onMenuClose={() => {
                    menuOpenRef.current = false;
                  }}
                />
              </div>
            ) : (
            <CommonTableSelect
              inputId="lkpSearchPopup"
              selectRef={selectRef}
              options={options}
              value={null}
              onChange={(option) => pick(option?.value)}
              columns={columns.map((column) => ({ key: column.key, label: column.label, width: column.width }))}
              width={width}
              menuWidth={menuWidth}
              menuMaxHeight="260px"
              menuGap="2px"
              // the same look as the Branch dropdown of the Receipt screen: 14 px text in the box, 12 px headings, the light border that turns mint
              controlFontSize="14px"
              headerFontSize="12px"
              borderColor="#d7dee7"
              hoverBorderColor="#9fdfbc"
              placeholder={placeholder}
              isLoading={loading}
              noOptionsMessage={() => (loading ? "Loading..." : "No record found")}
              menuPortalTarget={document.body}
              onMenuOpen={() => {
                menuOpenRef.current = true;
              }}
              onMenuClose={() => {
                menuOpenRef.current = false;
              }}
            />
            )}
          </div>

          {filter && (
            <div className="mt-2 grid items-center" style={{ gridTemplateColumns: `${labelWidth}px minmax(0,1fr)` }}>
              <label htmlFor="lkpSearchPopupFilter" className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600">
                {filter.label} :
              </label>

              <CommonTableSelect
                listLook="receipt"
                inputId="lkpSearchPopupFilter"
                options={filterOptions}
                value={filterOptions.find((option) => option.value === filterValue) ?? null}
                onChange={(option) => {
                  setFilterValue(option?.value ?? "");
                  selectRef.current?.focus();
                }}
                columns={[{ key: "label", label: filter.label }]}
                width={`${pair?.idWidth ?? 190}px`}
                menuWidth={`${pair?.idWidth ?? 190}px`}
                isSearchable={false}
                menuPortalTarget={document.body}
                onMenuOpen={() => {
                  menuOpenRef.current = true;
                }}
                onMenuClose={() => {
                  menuOpenRef.current = false;
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default SearchPopup;
