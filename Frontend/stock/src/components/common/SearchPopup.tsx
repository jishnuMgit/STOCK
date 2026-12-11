import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
  // height of one list row in px (the select's own default when not given)
  optionRowHeight?: number;
  // the width of the whole window (default 480px)
  popupWidth?: string;
  // id of an element of the page: the window starts at that element's left edge (default: centred). With `pair`, it starts further
  // left when the Name box's list would otherwise run off the screen
  leftEdgeId?: string;
  // px to the right of that edge (negative: to the left of it)
  leftEdgeShift?: number;
  // the height under the title bar, when the window is to reach further down over the open list (default: only the row of the dropdown)
  bodyHeight?: string;
  // two boxes in place of the one: an ID box and a Name box side by side, as the item boxes of the Sales Invoice. The ID box's
  // list is "ID | Name" over both boxes, the Name box's list "Name | ID". `width` is then the width of the two boxes together,
  // and columns[0] / columns[1] are the ID and the Name. The window keeps room at the right for the Name box's list (its ID column
  // hangs past the box), and on a smaller screen the boxes get narrower so that the lists stay inside the window
  // thirdWidth: a third box with no label (columns[2], shown and searched like the other two) at the right of the Name box - its width in
  // px - and a third column in the lists; `width` then holds the three boxes. The space at the right of the boxes is then as wide as the
  // one at their left (the label column), and the Name box's list (its ID column is nameListIdWidth) ends inside it
  // rightSpace (px): the empty space kept at the right of the boxes (default: the label column with a third box, else nameListIdWidth + 5)
  // thirdListWidth: columns[2] only as a third column of both lists (no third box); the lists reach that many px past the two boxes
  // (give the same room with rightSpace)
  // idListThirdWidth: a narrower third column in the ID box's list (px, default: all the room past the boxes)
  // sortNameList: the Name box's list is in the order of the names (A to Z); the ID box's list keeps the order of the rows
  pair?: { idWidth: number; nameListIdWidth: number; thirdWidth?: number; thirdListWidth?: number; idListThirdWidth?: number; sortNameList?: boolean; rightSpace?: number };
  // with `pair`: each box searches only its own column, from the start of the text (see CustomLinkedPairSelect filterOwnColumn)
  filterOwnColumn?: boolean;
  // a second row under the dropdown that narrows its list: "All" or one of the options, compared with the field `key` of the rows.
  // inline (with `pair` only): the same choice in the row of the two boxes, at their right
  filter?: { label: string; key: keyof T & string; options: { value: string; label: string }[]; inline?: boolean; width?: string };
  // the width of the label column (default 90 px)
  labelWidth?: number;
  // rows shown before the list gets a scroll bar (default 7); fewer when the screen is not high enough for them
  maxVisibleRows?: number;
  columns: SearchColumn<T>[];
  rows: T[];
  getKey: (row: T) => string;
  onSelect: (row: T) => void;
  onClose: () => void;
  loading?: boolean;
};

function SearchPopup<T>({ title, label, placeholder = "", width = "250px", menuWidth = "305px", optionRowHeight, popupWidth = "480px", leftEdgeId, leftEdgeShift = 0, bodyHeight, pair, filterOwnColumn = false, filter, labelWidth = 90, maxVisibleRows = 7, columns, rows, getKey, onSelect, onClose, loading = false }: Props<T>) {
  const selectRef = useRef<SelectInstance<TableSelectOption, false>>(null);
  const menuOpenRef = useRef(false);

  // where the window starts, with leftEdgeId (read again when the screen changes size)
  const [leftEdge, setLeftEdge] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!leftEdgeId) return;

    // 12 px: the padding of the dark background (p-3)
    const read = () => {
      const element = document.getElementById(leftEdgeId);
      if (!element) return setLeftEdge(null);

      // from the window's left edge to the right end of the Name box's list: the window's padding and border (13), the label,
      // the two boxes and the columns past them. 10 px are kept free at the right of the screen
      const reach = pair ? 13 + labelWidth + parseFloat(width) + (pair.thirdListWidth ?? pair.nameListIdWidth) : 0;
      const wanted = element.getBoundingClientRect().left + leftEdgeShift;
      const left = reach ? Math.min(wanted, window.innerWidth - reach - 10) : wanted;

      setLeftEdge(Math.max(0, left - 12));
    };

    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [leftEdgeId, leftEdgeShift, labelWidth, width, pair?.thirdListWidth, pair?.nameListIdWidth]);

  // the choice of the second row ("" = All)
  const [filterValue, setFilterValue] = useState("");
  const filterKey = filter?.key;
  const shownRows = useMemo(
    () => (filterKey && filterValue ? rows.filter((row) => String(row[filterKey] ?? "").trim() === filterValue.trim()) : rows),
    [rows, filterKey, filterValue]
  );
  const filterOptions: TableSelectOption[] = [{ value: "", label: "All" }, ...(filter?.options ?? [])];

  // the rows that fit under the window on this screen (the window starts 18% down; the title bar, the box, the list heading and a margin
  // take the rest; a row is 38 px) - never fewer than 7 asked for, never more than maxVisibleRows
  const visibleRows = useMemo(() => {
    const fit = Math.floor((window.innerHeight * 0.82 - 92 - 36 - 12) / 38);

    return Math.min(maxVisibleRows, Math.max(7, fit));
  }, [maxVisibleRows]);

  const pairOptions = useMemo<PairSelectOption[]>(
    () =>
      pair
        ? shownRows.map((row) => ({
            value: getKey(row),
            firstLabel: String(row[columns[0].key] ?? ""),
            secondLabel: String(row[columns[1].key] ?? ""),
            thirdLabel: (pair.thirdWidth || pair.thirdListWidth) && columns[2] ? String(row[columns[2].key] ?? "") : undefined,
          }))
        : [],
    [pair, shownRows, columns, getKey]
  );

  // the Name box's list in name order (only when asked for)
  const nameSortedOptions = useMemo(
    () => (pair?.sortNameList ? [...pairOptions].sort((a, b) => a.secondLabel.localeCompare(b.secondLabel, undefined, { sensitivity: "base", numeric: true })) : undefined),
    [pair, pairOptions]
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

  // the box of the second choice (under the dropdown, or at its right with filter.inline)
  const filterSelect = (boxWidth: string) => (
        <CommonTableSelect
          optionRowHeight={optionRowHeight}
          listLook="receipt"
          inputId="lkpSearchPopupFilter"
          options={filterOptions}
          value={filterOptions.find((option) => option.value === filterValue) ?? null}
          onChange={(option) => {
            setFilterValue(option?.value ?? "");
            selectRef.current?.focus();
          }}
          columns={[{ key: "label", label: filter?.label ?? "" }]}
          width={boxWidth}
          menuWidth={boxWidth}
          isSearchable={false}
          menuPortalTarget={document.body}
          onMenuOpen={() => {
            menuOpenRef.current = true;
          }}
          onMenuClose={() => {
            menuOpenRef.current = false;
          }}
        />
  );

  // the second choice sits in the row of the two boxes
  const inlineFilter = pair && filter?.inline ? filter : undefined;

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
        style={leftEdge === null ? { maxWidth: popupWidth } : { maxWidth: popupWidth, marginLeft: leftEdge, marginRight: "auto" }}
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
              <div className="flex min-w-0 items-center">
              {/* without a box at the right, the same room is kept empty for the Name box's list */}
              <div className="min-w-0 flex-1" style={{ maxWidth: width, marginRight: inlineFilter ? 0 : (pair.rightSpace ?? (pair.thirdWidth ? labelWidth : pair.nameListIdWidth + 5)) }}>
                <CustomLinkedPairSelect
                  optionRowHeight={optionRowHeight}
                  listLook="receipt"
                  firstInputId="lkpSearchPopup"
                  secondInputId="lkpSearchPopupName"
                  firstSelectRef={selectRef as unknown as React.Ref<SelectInstance<PairSelectOption, false>>}
                  options={pairOptions}
                  secondOptions={nameSortedOptions}
                  firstValue={null}
                  secondValue={null}
                  firstHeader={columns[0].label}
                  secondHeader={columns[1].label}
                  thirdHeader={pair.thirdWidth || pair.thirdListWidth ? columns[2]?.label : undefined}
                  thirdWidth={pair.thirdWidth}
                  thirdListWidth={pair.thirdListWidth}
                  idListThirdWidth={pair.idListThirdWidth}
                  firstWidth={pair.idWidth}
                  nameListIdColumnWidth={pair.nameListIdWidth}
                  gap={5}
                  fluid
                  nameDividerAtBoxEnd
                  filterOwnColumn={filterOwnColumn}
                  maxVisibleRows={visibleRows}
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
              {inlineFilter && (
                <>
                  <label htmlFor="lkpSearchPopupFilter" className="shrink-0 whitespace-nowrap px-3 text-[14px] text-gray-600">
                    {inlineFilter.label} :
                  </label>
                  <div className="shrink-0">{filterSelect(inlineFilter.width ?? "170px")}</div>
                </>
              )}
              </div>
            ) : (
            <CommonTableSelect
              optionRowHeight={optionRowHeight}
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

          {filter && !inlineFilter && (
            <div className="mt-2 grid items-center" style={{ gridTemplateColumns: `${labelWidth}px minmax(0,1fr)` }}>
              <label htmlFor="lkpSearchPopupFilter" className="whitespace-nowrap pr-3 text-right text-[14px] text-gray-600">
                {filter.label} :
              </label>

              {filterSelect(`${pair?.idWidth ?? 190}px`)}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default SearchPopup;
