import React, { useRef, useState } from "react";
import Select, {
  components,
  type MenuListProps,
  type OptionProps,
  type SelectInstance,
  type StylesConfig,
} from "react-select";
import type { KeyboardEventHandler, Ref } from "react";
import selectComponents, { SELECT_FONT_FAMILY } from "./selectComponents";

export interface PairSelectOption {
  value: string;
  firstLabel: string;
  secondLabel: string;
  // the third column of the lists (when thirdHeader is given)
  thirdLabel?: string;
}

interface CustomLinkedPairSelectProps {
  options: PairSelectOption[];
  secondOptions?: PairSelectOption[];
  firstValue: string | null;
  secondValue: string | null;
  onChange: (option: PairSelectOption | null) => void;
  firstHeader: string;
  secondHeader: string;
  // a third box after the Name box (no label, thirdWidth px wide; it shows and finds by thirdLabel) and a third column in the lists: the
  // ID | Name | third of the ID box's and of the third box's list (both as wide as the row, the third box's list ending at its box), the
  // Name | ID | third of the Name box's list (hanging past its box)
  thirdHeader?: string;
  thirdWidth?: number;
  thirdInputId?: string;
  // a third column in the lists WITHOUT a third box (thirdHeader + this width in px). Both lists reach this far past the Name box and end
  // at the same place: the ID box's list "ID | Name (as wide as the Name box) | third", the Name box's list (under its box)
  // "Name (as wide as the box) | ID (nameListIdColumnWidth) | third (the rest)"
  thirdListWidth?: number;
  // the third column of the ID box's list when it is to be narrower than the room past the Name box (px, default thirdListWidth):
  // that list then ends sooner
  idListThirdWidth?: number;
  firstWidth?: number;
  secondWidth?: number;
  gap?: number;
  // the width of the ID column in the Name box's list, when it is not to follow the ID box (default: firstWidth)
  nameListIdColumnWidth?: number;
  firstInputId?: string;
  secondInputId?: string;
  placeholder?: string;
  headerFontSize?: string;
  optionFontSize?: string;
  // fixed height of one list row in px (default: the 38px react-select minimum); the report forms use 32
  optionRowHeight?: number;
  // rows shown before the list scrolls; the list is as high as the header plus that many rows
  maxVisibleRows?: number;
  // the Name box takes the rest of the row (the row is as wide as its container) instead of secondWidth: the form pages
  fluid?: boolean;
  isDisabled?: boolean;
  isSearchable?: boolean;
  menuPortalTarget?: HTMLElement;
  menuZIndex?: number;
  firstSelectRef?: Ref<SelectInstance<PairSelectOption, false>>;
  onKeyDown?: KeyboardEventHandler;
  onMenuOpen?: () => void;
  onMenuClose?: () => void;
  noOptionsMessage?: () => string;
  // the divider of the open list sits exactly on the edge of the box (the second column starts where the box ends) instead of
  // one gap further: the list is as wide as before, the gap is the left space of the second column
  dividerAtBoxEnd?: boolean;
  // the same for the Name box's list only (Name | ID): its divider is on the right edge of the Name box, the ID column starting where
  // the box ends; the ID box's list keeps its divider at the start of the Name box
  nameDividerAtBoxEnd?: boolean;
  // the colours of the open list: "receipt" = the Receipt screen's list (grey header, thin grey lines, mint hover row)
  listLook?: "receipt";
  // classes of the wrapper of each box (the green outline of the box the cursor is in, on the pages that ask for it)
  boxClassName?: string;
  // each box searches ONLY its own column, from the start of the text (the ID box the ID, the Name box the name, the third box the
  // third column) - "m" in the Name box finds the names that begin with M. Off (default): the text is looked for in every column,
  // anywhere in it (matchesEitherColumn)
  filterOwnColumn?: boolean;
}

// The search of both boxes looks in BOTH columns: a name typed in the ID box finds the record by its name, an ID typed in
// the name box finds it by its ID. The chosen one fills both boxes. (The same as components/sharecomponents/CustomLinkedPairSelect.tsx.)
const matchesEitherColumn = (
  option: { data: PairSelectOption },
  input: string,
): boolean => {
  const text = input.trim().toLowerCase();
  if (!text) return true;

  return (
    option.data.firstLabel.toLowerCase().includes(text) ||
    option.data.secondLabel.toLowerCase().includes(text) ||
    (option.data.thirdLabel ?? "").toLowerCase().includes(text)
  );
};

// filterOwnColumn: the search of one box looks only in the column of that box, and only at the start of it
const startsWithOwnColumn =
  (column: "first" | "second" | "third") =>
  (option: { data: PairSelectOption }, input: string): boolean => {
    const text = input.trim().toLowerCase();
    if (!text) return true;

    const label =
      column === "first"
        ? option.data.firstLabel
        : column === "second"
          ? option.data.secondLabel
          : (option.data.thirdLabel ?? "");

    return label.toLowerCase().startsWith(text);
  };

const CustomLinkedPairSelect: React.FC<CustomLinkedPairSelectProps> = ({
  options,
  secondOptions,
  firstValue,
  secondValue,
  onChange,
  firstHeader,
  secondHeader,
  thirdHeader,
  thirdWidth = 0,
  thirdInputId,
  thirdListWidth = 0,
  idListThirdWidth,
  firstWidth = 140,
  secondWidth = 450,
  gap = 4,
  nameListIdColumnWidth,
  firstInputId,
  secondInputId,
  placeholder = "",
  headerFontSize = "14px",
  optionFontSize = "14px",
  optionRowHeight,
  maxVisibleRows = 7,
  fluid = false,
  isDisabled = false,
  isSearchable = true,
  menuPortalTarget,
  menuZIndex = 100000,
  firstSelectRef,
  onKeyDown,
  onMenuOpen,
  onMenuClose,
  noOptionsMessage,
  listLook,
  dividerAtBoxEnd = false,
  nameDividerAtBoxEnd = false,
  boxClassName = "",
  filterOwnColumn = false,
}) => {
  const receipt = listLook === "receipt";
  const hasThird = !!thirdHeader && thirdWidth > 0;
  const third = hasThird ? thirdWidth : 0;
  // the third column of the lists when there is no third box
  const listThird = !hasThird && !!thirdHeader && thirdListWidth > 0;
  const idThird = idListThirdWidth ?? thirdListWidth;
  const nameOptions = secondOptions ?? options;
  const menuWidth = firstWidth + gap + secondWidth + (hasThird ? gap + third : 0);
  // the Name box's list: its Name column is as wide as the box and the ID column hangs out to the right. When that is past the right
  // edge of the window, the ID column is made narrower (px; 0 = the full width) - the divider stays at the end of the box
  const [nameListIdWidth, setNameListIdWidth] = useState(0);
  const fullIdColumn = nameListIdColumnWidth ?? firstWidth;
  const idColumn = nameListIdWidth || fullIdColumn;
  // fluid + divider at the box end: the width of the Name column in px, measured when the list opens. A "1fr" Name column would be
  // narrower by the list's scroll bar, and the divider would stop short of the end of the box
  const [nameColumnWidth, setNameColumnWidth] = useState(0);

  // fluid: the width of the whole row, measured when the ID box opens its list (that list covers both boxes)
  const rowRef = useRef<HTMLDivElement>(null);
  const [rowWidth, setRowWidth] = useState(0);
  const secondRef = useRef<HTMLDivElement>(null);

  // The blank middle grid column preserves the physical gap between the inputs.
  // fluid: the Name column is whatever the Name box is
  // a third column: the ID box's list has the Name column as wide as the two boxes (px, so that the scroll bar does not make it narrower)
  // and the third one (under the third box) takes the rest; the Name box's list has the third one after its ID column
  const thirdFr = hasThird ? " minmax(0,1fr)" : "";
  const nameSpan = rowWidth && hasThird ? rowWidth - third - firstWidth - gap - 2 : 0;
  const normalColumns = fluid
    ? nameSpan
      ? `${firstWidth}px ${gap}px ${nameSpan}px${thirdFr}`
      : `${firstWidth}px ${gap}px minmax(0,1fr)${thirdFr}`
    : `${firstWidth - 5}px ${gap}px ${secondWidth}px${thirdFr}`;
  const reverseColumns = fluid ? `minmax(0,1fr) ${gap}px ${idColumn}px${thirdFr}` : `${secondWidth - 6}px ${gap}px ${idColumn}px${thirdFr}`;
  // dividerAtBoxEnd: no separate gap column - the second column takes the gap, so its divider is on the edge of the box
  const normalColumnsAtEnd = fluid
    ? nameSpan
      ? `${firstWidth}px ${nameSpan + gap}px${thirdFr}`
      : `${firstWidth }px minmax(0,1fr)${thirdFr}`
    : `${firstWidth }px ${gap + secondWidth}px${thirdFr}`;
  const reverseColumnsAtEnd = fluid
    ? nameColumnWidth
      ? hasThird
        ? `${nameColumnWidth}px ${gap + idColumn}px minmax(0,1fr)`
        : `${nameColumnWidth}px minmax(0,1fr)`
      : `minmax(0,1fr) ${gap + idColumn}px${hasThird ? ` ${third}px` : ""}`
    : `${secondWidth}px ${gap + idColumn}px${thirdFr}`;

  const selectedFirst =
    options.find((option) => option.value === firstValue) ?? null;
  const selectedSecond =
    nameOptions.find((option) => option.value === secondValue) ?? null;
  // the third box shows the record of the Name box
  const selectedThird = nameOptions.find((option) => option.value === secondValue) ?? null;

  const createComponents = (reverse: boolean) => {
    const atBoxEnd = listThird || dividerAtBoxEnd || (reverse && nameDividerAtBoxEnd);
    // a third column without a box: the Name column is as wide as the Name box, the columns after it are past the box
    const listThirdColumns = reverse
      ? nameColumnWidth
        ? `${nameColumnWidth}px ${fullIdColumn}px minmax(0,1fr)`
        : `minmax(0,1fr) ${fullIdColumn}px ${thirdListWidth - fullIdColumn}px`
      : rowWidth
        ? `${firstWidth + gap}px ${rowWidth - firstWidth - gap}px minmax(0,1fr)`
        : `${firstWidth + gap}px minmax(0,1fr) ${idThird}px`;
    const gridColumns = listThird
      ? listThirdColumns
      : atBoxEnd
      ? reverse
        ? reverseColumnsAtEnd
        : normalColumnsAtEnd
      : reverse
        ? reverseColumns
        : normalColumns;
    // the column of the second cell
    const secondColumn = atBoxEnd ? 2 : 3;
    const firstColumnLabel = reverse ? secondHeader : firstHeader;
    const secondColumnLabel = reverse ? firstHeader : secondHeader;

    return {
      Option: (props: OptionProps<PairSelectOption, false>) => (
        <components.Option {...props}>
          <div
            className="grid w-full items-stretch overflow-hidden" /* stretch: an empty cell keeps its full divider line */
            style={{ gridTemplateColumns: gridColumns }}
          >
            <span
              className="min-w-0 truncate pl-1.25 pr-1.25 py-1.75"
              style={{ gridColumn: 1, ...optionCellPad }}
            >
              {reverse ? props.data.secondLabel : props.data.firstLabel}
            </span>
            {/* Divider sits at the start of the second column (column 3) */}
            <span
              className={`min-w-0 truncate border-l pl-1.25 pr-1.25 py-1.75 ${receipt ? "border-[#EEEEEE]" : "border-[#E5E7EB]"}`}
              style={{ gridColumn: secondColumn, ...optionCellPad }}
            >
              {reverse ? props.data.firstLabel : props.data.secondLabel}
            </span>
            {(hasThird || listThird) && (
              <span
                className={`min-w-0 truncate border-l pl-1.25 pr-1.25 py-1.75 ${receipt ? "border-[#EEEEEE]" : "border-[#E5E7EB]"}`}
                style={{ gridColumn: secondColumn + 1, ...optionCellPad }}
              >
                {props.data.thirdLabel}
              </span>
            )}
          </div>
        </components.Option>
      ),
      MenuList: (props: MenuListProps<PairSelectOption, false>) => (
        <components.MenuList {...props}>
          <div
            className={`grid items-center border-b ${
              receipt
                ? "border-[#CCCCCC] bg-[#EEEEEE] font-medium text-[#222222]"
                : "border-[#CBD5E1] bg-[#F3F5F7] font-semibold text-[#344054]"
            }`}
            style={{
              gridTemplateColumns: gridColumns,
              fontSize: headerFontSize,
            }}
          >
            <span
              className="min-w-0 truncate pl-1.25 pr-1.25 py-1.75"
              style={{ gridColumn: 1 }}
            >
              {firstColumnLabel}
            </span>
            <span
              className={`min-w-0 truncate border-l pl-1.25 pr-1.25 py-1.75 ${receipt ? "border-[#CCCCCC]" : "border-[#CBD5E1]"}`}
              style={{ gridColumn: secondColumn }}
            >
              {secondColumnLabel}
            </span>
            {(hasThird || listThird) && (
              <span
                className={`min-w-0 truncate border-l pl-1.25 pr-1.25 py-1.75 ${receipt ? "border-[#CCCCCC]" : "border-[#CBD5E1]"}`}
                style={{ gridColumn: secondColumn + 1 }}
              >
                {thirdHeader}
              </span>
            )}
          </div>
          {props.children}
        </components.MenuList>
      ),
    };
  };

  // The option has react-select's 38px minimum; the header and rows use the
  // configured font sizes and vertical padding.
  const px = (size: string, fallback: number) => parseFloat(size) || fallback;
  const rowHeight =
    optionRowHeight ?? Math.max(38, Math.round(px(optionFontSize, 14) * 1.5) + 14);
  // with a fixed row height the cells are padded so that the text sits in the middle of it
  const optionCellPad: React.CSSProperties = optionRowHeight
    ? { paddingBlock: Math.max(0, (optionRowHeight - Math.round(px(optionFontSize, 14) * 1.5)) / 2) }
    : {};
  const headerHeight = Math.round(px(headerFontSize, 14) * 1.5) + 14 + 1;
  const listHeight = headerHeight + maxVisibleRows * rowHeight + 1;

  // thirdBox: the styles of the third box (its list is the ID box's list, ending at the right edge of the third box)
  const createStyles = (
    reverse: boolean,
    thirdBox = false,
  ): StylesConfig<PairSelectOption, false> => {
    // with a third box, the Name box's list is the same as the ID box's: ID | Name | third over the whole row, from the ID box
    const rowList = hasThird && reverse;
    const menuReverse = reverse && !rowList;

    return {
    // the font of the app, never the browser's
    container: (base) => ({
      ...base,
      fontFamily: SELECT_FONT_FAMILY,
    }),
    control: (base, state) => ({
      ...base,
      width: thirdBox ? `${third}px` : reverse ? (fluid ? "100%" : `${secondWidth}px`) : `${firstWidth}px`,
      minHeight: "30px",
      height: "30px",
      borderColor: "#CBD5E1",
      borderRadius: "3px",
      boxShadow: "none",
      fontSize: "14px",
      // disabled: keep react-select's grey background (same as the Purchase Invoice Misc. Sup. boxes)
      backgroundColor: state.isDisabled ? base.backgroundColor : "#FFFFFF",
      "&:hover": {
        borderColor: "#94A3B8",
      },
    }),
    valueContainer: (base) => ({
      ...base,
      minWidth: 0,
      padding: "0 5px",
      overflow: "hidden",
    }),
    indicatorsContainer: (base) => ({
      ...base,
      height: "28px",
    }),
    dropdownIndicator: (base) => ({
      ...base,
      padding: "4px",
    }),
    clearIndicator: (base) => ({
      ...base,
      padding: "4px",
    }),
    menu: (base) => ({
      ...base,
      fontFamily: SELECT_FONT_FAMILY,
      position: "absolute",
      left: thirdBox ? "auto" : rowList ? -(firstWidth + gap) : 0,
      right: thirdBox ? 0 : "auto",
      ...(listThird && fluid
        ? (() => {
            // the Name box's list ends thirdListWidth past the box, the ID box's list idThird past it
            const w = menuReverse ? `calc(100% + ${thirdListWidth}px)` : `${(rowWidth || menuWidth) + idThird}px`;
            return { width: w, minWidth: w, maxWidth: "none" };
          })()
        : fluid
        ? menuReverse
          ? // the Name box's list: its own width, and the ID column hangs out to the right
            { width: `calc(100% + ${idColumn + gap + third}px)`, minWidth: `calc(100% + ${idColumn + gap + third}px)`, maxWidth: "none" }
          : // the ID box's list: both boxes
            { width: `${rowWidth || menuWidth}px`, minWidth: `${rowWidth || menuWidth}px`, maxWidth: "none" }
        : (() => {
            // the Name box's list is as wide as its box plus the ID column (narrower when the window has no room)
            const w = menuReverse ? secondWidth + gap + idColumn + third : menuWidth;
            return { width: `${w}px`, minWidth: `${w}px`, maxWidth: `${w}px` };
          })()),
      marginTop: "2px",
      border: receipt ? "1px solid #aaaaaa" : "none",
      borderRadius: receipt ? 0 : "3px",
      ...(receipt ? { boxShadow: "2px 2px 5px rgba(0, 0, 0, 0.18)" } : {}),
      zIndex: menuZIndex,
      overflow: "hidden",
      boxSizing: "border-box",
    }),
    menuPortal: (base) => ({
      ...base,
      zIndex: menuZIndex,
      // an absolute list in the portal is placed from the box's left in the window, not in the page: add the page's horizontal scroll
      ...(menuPortalTarget && typeof window !== "undefined" ? { marginLeft: window.scrollX } : {}),
    }),
    menuList: (base) => ({
      ...base,
      padding: 0,
      // never taller than the room react-select found (above or below), nor than the 7 rows
      maxHeight: Math.min(Number(base.maxHeight) || listHeight, listHeight),
      overflowX: "hidden",
    }),
    option: (base, state) => ({
      ...base,
      padding: 0,
      fontSize: optionFontSize,
      ...(optionRowHeight ? { height: optionRowHeight, minHeight: optionRowHeight } : {}),
      color: "#344054",
      backgroundColor: receipt
        ? state.isFocused
          ? "#EEFBF4"
          : "#FFFFFF"
        : state.isSelected
          ? "#EAF7F0"
          : state.isFocused
            ? "#F0F8F4"
            : "#FFFFFF",
      cursor: "pointer",
      "&:active": {
        backgroundColor: receipt ? "#dff5e9" : "#DDF2E7",
      },
    }),
    singleValue: (base) => ({
      ...base,
      color: "#344054",
      marginLeft: 0,
    }),
    placeholder: (base) => ({
      ...base,
      color: "#94A3B8",
      marginLeft: 0,
    }),
    input: (base) => ({
      ...base,
      margin: 0,
      padding: 0,
    }),
    };
  };

  return (
    <div
      ref={rowRef}
      className={`flex items-start overflow-visible ${fluid ? "w-full" : ""}`}
      style={{ gap }}
    >
      {/* First input: ID/code. Its menu shows ID first, then Name. */}
      <div className={`relative shrink-0 ${boxClassName}`} style={{ width: firstWidth }}>
        <Select<PairSelectOption, false>
          ref={firstSelectRef}
          inputId={firstInputId}
          options={options}
          value={selectedFirst}
          onChange={onChange}
          components={{ ...selectComponents, ...createComponents(false) }}
          styles={createStyles(false)}
          getOptionValue={(option) => option.value}
          getOptionLabel={(option) => option.firstLabel}
          placeholder={placeholder}
          isDisabled={isDisabled}
          isSearchable={isSearchable}
          filterOption={filterOwnColumn ? startsWithOwnColumn("first") : matchesEitherColumn}
          isClearable={false}
          onKeyDown={onKeyDown}
          onMenuOpen={() => {
            if (fluid && rowRef.current) setRowWidth(rowRef.current.getBoundingClientRect().width);
            onMenuOpen?.();
          }}
          onMenuClose={onMenuClose}
          noOptionsMessage={noOptionsMessage}
          menuPlacement="bottom" // always opens downward
          minMenuHeight={listHeight}
          maxMenuHeight={listHeight}
          menuShouldScrollIntoView={false}
          menuPortalTarget={menuPortalTarget}
          menuPosition={undefined} // "absolute" in the portal: stays below the box (a "fixed" menu is flipped upward when the window has no room below)
          classNamePrefix="linked-pair"
        />
      </div>

      {/* Second input: Name. Its menu shows Name first, then ID. */}
      <div
        ref={secondRef}
        className={`relative ${fluid ? "min-w-0 flex-1" : "shrink-0"} ${boxClassName}`}
        style={fluid ? undefined : { width: secondWidth }}
      >
        <Select<PairSelectOption, false>
          inputId={secondInputId}
          options={nameOptions}
          value={selectedSecond}
          onChange={onChange}
          components={{ ...selectComponents, ...createComponents(!hasThird) }}
          styles={createStyles(true)}
          getOptionValue={(option) => option.value}
          getOptionLabel={(option) => option.secondLabel}
          placeholder={placeholder}
          isDisabled={isDisabled}
          isSearchable={isSearchable}
          filterOption={filterOwnColumn ? startsWithOwnColumn("second") : matchesEitherColumn}
          isClearable={false}
          onKeyDown={onKeyDown}
          onMenuOpen={() => {
            if (hasThird && fluid && rowRef.current) setRowWidth(rowRef.current.getBoundingClientRect().width);
            const box = secondRef.current?.getBoundingClientRect();
            if (box) {
              const room = Math.floor(window.innerWidth - 12 - box.left - box.width - gap); // what is left for the ID column
              setNameListIdWidth(room - third < fullIdColumn ? Math.max(60, room - third) : 0);
              // less the border lines: the box's right line, and the list's left line when it has one
              setNameColumnWidth(Math.round(box.width) - (receipt ? 2 : 1));
            }
            onMenuOpen?.();
          }}
          onMenuClose={onMenuClose}
          noOptionsMessage={noOptionsMessage}
          menuPlacement="bottom" // always opens downward
          minMenuHeight={listHeight}
          maxMenuHeight={listHeight}
          menuShouldScrollIntoView={false}
          menuPortalTarget={menuPortalTarget}
          menuPosition={undefined} // "absolute" in the portal: stays below the box (a "fixed" menu is flipped upward when the window has no room below)
          classNamePrefix="linked-pair"
        />
      </div>

      {/* Third input (no label): the Item Group ID. Its list is the ID box's list (ID | Name | third), ending at this box. */}
      {hasThird && (
        <div className="relative shrink-0" style={{ width: third }}>
          <Select<PairSelectOption, false>
            inputId={thirdInputId}
            options={options}
            value={selectedThird}
            onChange={onChange}
            components={{ ...selectComponents, ...createComponents(false) }}
            styles={createStyles(false, true)}
            getOptionValue={(option) => option.value}
            getOptionLabel={(option) => option.thirdLabel ?? ""}
            placeholder={placeholder}
            isDisabled={isDisabled}
            isSearchable={isSearchable}
            filterOption={filterOwnColumn ? startsWithOwnColumn("third") : matchesEitherColumn}
            isClearable={false}
            onKeyDown={onKeyDown}
            onMenuOpen={() => {
              if (fluid && rowRef.current) setRowWidth(rowRef.current.getBoundingClientRect().width);
              onMenuOpen?.();
            }}
            onMenuClose={onMenuClose}
            noOptionsMessage={noOptionsMessage}
            menuPlacement="bottom"
            minMenuHeight={listHeight}
            maxMenuHeight={listHeight}
            menuShouldScrollIntoView={false}
            menuPortalTarget={menuPortalTarget}
            menuPosition={undefined}
            classNamePrefix="linked-pair"
          />
        </div>
      )}
    </div>
  );
};

export default CustomLinkedPairSelect;