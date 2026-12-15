import type { KeyboardEventHandler, Ref } from "react";
import Select, {
  components,
  type Props as SelectProps,
  type SelectInstance,
  type StylesConfig,
  type OptionProps,
  type MenuListProps,
  type ClearIndicatorProps,
} from "react-select";
import { X } from "lucide-react";
import selectComponents, { SELECT_FONT_FAMILY } from "./selectComponents";

export interface TableSelectOption {
  label: string;
  value: string;
  [key: string]: any;
}

interface Column {
  key: string;
  label: string;
  width?: string;
  align?: "left" | "center" | "right";
}

interface CommonTableSelectProps {
  options: TableSelectOption[];
  value: TableSelectOption | null;
  onChange: (value: TableSelectOption | null) => void;
  inputValue?: string;
  onInputChange?: SelectProps<TableSelectOption, false>["onInputChange"];
  backspaceRemovesValue?: boolean;
  blurInputOnSelect?: boolean;
  columns: Column[];
  placeholder?: string;
  width?: string;
  menuWidth?: string;
  isClearable?: boolean;
  isSearchable?: boolean;
  isDisabled?: boolean;
  isLoading?: boolean;
  noOptionsMessage?: () => string;
  inputId?: string;
  headerFontSize?: string;
  menuPortalTarget?: HTMLElement;
  controlHeight?: number;
  menuZIndex?: number;
  selectRef?: Ref<SelectInstance<TableSelectOption, false>>;
  onKeyDown?: KeyboardEventHandler;
  onMenuOpen?: () => void;
  onMenuClose?: () => void;
  menuPlacement?: SelectProps<TableSelectOption, false>["menuPlacement"];
  filterOption?: SelectProps<TableSelectOption, false>["filterOption"];
  controlFontSize?: string;
  borderColor?: string;
  hoverBorderColor?: string;
  menuMaxHeight?: string;
  valueKey?: string;
  showHeader?: boolean;
  // the space left and right of the chosen text in the box, CustomTableSelect only (default "0 5px")
  valuePadding?: string;
  // the size (px) of the little x that clears the box, the same x as the one that deletes a row of a grid (12): a slate grey,
  // red on hover. Without it the box keeps react-select's own, bigger x. CommonTableSelect only.
  clearIconSize?: number;
  // the colours of the open list: "receipt" = the Receipt screen's list (grey header, thin grey lines, mint hover row)
  listLook?: "receipt";
  // the space between the box and the open list (default "4px")
  menuGap?: string;
  // height of one list row in px (default 32)
  optionRowHeight?: number;
  // show the dropdown arrow only while the box is focused (default: always shown)
  arrowOnFocusOnly?: boolean;
  // shows or hides the dropdown arrow from the page's own state (e.g. the selected grid row); overrides arrowOnFocusOnly
  showArrow?: boolean;
  // shifts the open list sideways (e.g. "-1px" cancels the list's own 1px border so its columns line up with a grid behind it)
  menuMarginLeft?: string;
}

const CommonTableSelect = ({
  options,
  value,
  onChange,
  inputValue,
  onInputChange,
  backspaceRemovesValue,
  blurInputOnSelect,
  columns,
  placeholder = "Select...",
  width = "250px",
  menuWidth = "305px",
  isClearable = false,
  isSearchable = true,
  isDisabled = false,
  isLoading = false,
  noOptionsMessage,
  inputId,
  headerFontSize = "14px",
  menuPortalTarget,
  controlHeight = 31,
  menuZIndex = 100000,
  selectRef,
  onKeyDown,
  onMenuOpen,
  onMenuClose,
  menuPlacement = "bottom", // always opens downward (a page can pass "auto" - a grid cell near the bottom of the window - to open upward when there is not room below)
  filterOption,
  borderColor = "#CBD5E1",
  hoverBorderColor = "#94A3B8",
  menuMaxHeight,
  valueKey,
  showHeader = true,
  listLook,
  clearIconSize,
  menuGap = "4px",
  optionRowHeight = 32,
  arrowOnFocusOnly = false,
  showArrow,
  menuMarginLeft,
}:CommonTableSelectProps) => {
  const receipt = listLook === "receipt";
  const effectiveMenuMaxHeight =
    menuMaxHeight ?? (showHeader ? "260px" : "224px");

  // Same column structure for header and option rows
  const gridTemplate = columns.map((col) => col.width || "1fr").join(" ");

  const getAlignment = (align?: string) => {
    if (align === "right") return "text-right";
    if (align === "center") return "text-center";
    return "text-left";
  };

  const customComponents = {
    // the little x that clears the box (only when the page asks for a size)
    ...(clearIconSize
      ? {
          ClearIndicator: (props: ClearIndicatorProps<TableSelectOption, false>) => (
            <components.ClearIndicator {...props}>
              <X size={clearIconSize} />
            </components.ClearIndicator>
          ),
        }
      : {}),

    // OPTION ROW
    Option: (props: OptionProps<TableSelectOption, false>) => (
      <components.Option {...props}>
        <div
          className="grid w-full items-stretch"
          style={{
            gridTemplateColumns: gridTemplate,
            height: `${optionRowHeight}px`,
            boxSizing: "border-box",
            padding: 0, // padding is applied per column below
            fontSize: headerFontSize,
          }}
        >
          {columns.map((col, index) => (
            <div
              key={col.key}
              className={`
                flex min-w-0 h-full items-center
                truncate pl-0.5 pr-1.25
                ${getAlignment(col.align)}
                ${index > 0 ? (receipt ? "border-l border-[#EEEEEE]" : "border-l border-[#D5DDE5]") : ""}
              `}
              style={{
                boxSizing: "border-box",
                overflow: "hidden",
              }}
            >
              {props.data[col.key] ?? "-"}
            </div>
          ))}
        </div>
      </components.Option>
    ),

    // HEADER ROW
    MenuList: (props: MenuListProps<TableSelectOption, false>) => (
      <components.MenuList {...props}>
        {showHeader && (
          <div
            className={`
              grid w-full items-stretch
              ${
                receipt
                  ? "border-b border-[#CCCCCC] bg-[#EEEEEE] font-medium text-[#222222]"
                  : "border-b border-[#D5DDE5] bg-[#F3F5F7] font-semibold text-[#334155]"
              }
            `}
            style={{
              gridTemplateColumns: gridTemplate,
              height: "35px",
              boxSizing: "border-box",
              padding: 0, // padding is applied per column below
              fontSize: headerFontSize,
            }}
          >
            {columns.map((col, index) => (
              <div
                key={col.key}
                className={`
                  flex min-w-0 h-full items-center
                  truncate pl-0.5 pr-1.25
                  ${getAlignment(col.align)}
                  ${index > 0 ? (receipt ? "border-l border-[#CCCCCC]" : "border-l border-[#D5DDE5]") : ""}
                `}
                style={{ boxSizing: "border-box", overflow: "hidden" }}
              >
                {col.label}
              </div>
            ))}
          </div>
        )}

        {props.children}
      </components.MenuList>
    ),
  };

  const styles: StylesConfig<TableSelectOption, false> = {

    // the font of the app, never the browser\'s
    container: (base) => ({
      ...base,
      fontFamily: SELECT_FONT_FAMILY,
    }),

    // CONTROL
    control: (base) => ({
      ...base,
      minHeight: `${controlHeight}px`,
      height: `${controlHeight}px`,
      width: width,
      borderColor: borderColor,
      borderRadius: "4px",
      boxShadow: "none",
      fontSize: "14px",
      "&:hover": {
        borderColor: hoverBorderColor,
      },
    }),

    valueContainer: (base) => ({
      ...base,
      padding: "0 2px",
    }),

    indicatorsContainer: (base) => ({
      ...base,
      height: `${controlHeight - 1}px`,
    }),

    ...(arrowOnFocusOnly || showArrow !== undefined
      ? {
          dropdownIndicator: (base, state) => ({
            ...base,
            display: (showArrow ?? state.isFocused) ? base.display : "none",
          }),
          indicatorSeparator: (base, state) => ({
            ...base,
            display: (showArrow ?? state.isFocused) ? base.display : "none",
          }),
        }
      : {}),

    menu: (base) => ({
      ...base,
      fontFamily: SELECT_FONT_FAMILY,
      width: menuWidth === "100%" ? "100%" : `max(100%, ${menuWidth})`,
      minWidth: "100%",
      maxWidth: "calc(100vw - 16px)",
      marginTop: menuGap,
      ...(menuMarginLeft ? { marginLeft: menuMarginLeft } : {}),
      borderRadius: receipt ? 0 : "4px",
      border: receipt ? "1px solid #aaaaaa" : "1px solid #E5E7EB",
      boxShadow: receipt ? "2px 2px 5px rgba(0, 0, 0, 0.18)" : "0 4px 10px rgba(0,0,0,0.12)",
      zIndex: menuZIndex,
      overflow: "hidden",
    }),

    menuPortal: (base) => ({
      ...base,
      zIndex: menuZIndex,
      // an absolute list in the portal is placed from the box's left in the window, not in the page: add the page's horizontal scroll
      ...(menuPortalTarget && menuPlacement === "bottom" && typeof window !== "undefined" ? { marginLeft: window.scrollX } : {}),
    }),

    menuList: (base) => ({
      ...base,
      padding: 0,
      // never taller than the room react-select found (above or below), nor than menuMaxHeight
      maxHeight: Math.min(Number(base.maxHeight) || parseFloat(effectiveMenuMaxHeight), parseFloat(effectiveMenuMaxHeight)),
      overflowX: "hidden",
    }),

    // OPTION
    option: (base, state) => ({
      ...base,

      // Important: remove React Select default padding.
      // Padding is controlled inside the grid columns.
      padding: 0,

      height: `${optionRowHeight}px`,
      minHeight: `${optionRowHeight}px`,
      boxSizing: "border-box",

      fontSize: "14px",
      color: "#334155",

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

    ...(clearIconSize
      ? {
          clearIndicator: (base) => ({
            ...base,
            padding: "0 4px",
            color: "#94A3B8",
            cursor: "pointer",
            "&:hover": { color: "#EF4444" },
          }),
        }
      : {}),

    singleValue: (base) => ({
      ...base,
      color: "#334155",
      marginLeft: 0,
    }),

    placeholder: (base) => ({
      ...base,
      marginLeft: 0,
    }),

    input: (base) => ({
      ...base,
      margin: 0,
      padding: 0,
    }),
  };

  return (
    <Select<TableSelectOption, false>
      ref={selectRef}
      inputId={inputId}
      options={options}
      value={value}
      onChange={onChange}
      inputValue={inputValue}
      onInputChange={onInputChange}
      backspaceRemovesValue={backspaceRemovesValue}
      blurInputOnSelect={blurInputOnSelect}
      onKeyDown={onKeyDown}
      onMenuOpen={onMenuOpen}
      onMenuClose={onMenuClose}
      menuPlacement={menuPlacement}
      filterOption={filterOption}
      placeholder={placeholder}
      components={{
        ...selectComponents,
        ...customComponents,
      }}
      styles={styles}
      isClearable={isClearable}
      isSearchable={isSearchable}
      isDisabled={isDisabled}
      isLoading={isLoading}
      noOptionsMessage={noOptionsMessage}
      menuPortalTarget={menuPortalTarget}
      // a "fixed" menu is flipped upward by react-select whenever the window has no room below; an "absolute" one (in the
      // portal) stays below the box and the page scrolls to it
      menuPosition={menuPortalTarget && menuPlacement !== "bottom" ? "fixed" : undefined}
      minMenuHeight={parseFloat(effectiveMenuMaxHeight)} // with "auto": opens upward unless the whole list fits below
      maxMenuHeight={parseFloat(effectiveMenuMaxHeight)} // react-select's own cap is 300 px: a list taller than that needs this
      menuShouldScrollIntoView={false}
      getOptionLabel={(option) =>
        String(valueKey ? (option[valueKey] ?? option.label) : option.label)
      }
      getOptionValue={(option) => option.value}
    />
  );
};

export default CommonTableSelect;

export const CustomTableSelect = ({
  options,
  value,
  onChange,
  columns,
  placeholder = "Select...",
  width = "250px",
  menuWidth = "305px",
  isClearable = false,
  isSearchable = true,
  isDisabled = false,
  inputId,
  headerFontSize = "14px",
  menuPortalTarget,
  controlHeight = 31,
  menuZIndex = 100000,
  valuePadding = "0 5px",
  menuMaxHeight = "260px",
  optionRowHeight = 32,
}: CommonTableSelectProps) => {
  // Same column structure for header and option rows
  const gridTemplate = columns.map((col) => col.width || "1fr").join(" ");

  const getAlignment = (align?: string) => {
    if (align === "right") return "text-right";
    if (align === "center") return "text-center";
    return "text-left";
  };

  const customComponents = {
    // OPTION ROW
    Option: (props: OptionProps<TableSelectOption, false>) => (
      <components.Option {...props}>
        <div
          className="grid w-full items-stretch"
          style={{
            gridTemplateColumns: gridTemplate,
            height: `${optionRowHeight}px`,
            boxSizing: "border-box",
            padding: 0, // padding is applied per column below
            fontSize: headerFontSize,
          }}
        >
          {columns.map((col, index) => (
            <div
              key={col.key}
              className={`
                flex min-w-0 h-full items-center
                truncate pl-1.25 pr-1.25
                ${getAlignment(col.align)}
                ${index > 0 ? "border-l border-[#D5DDE5]" : ""}
              `}
              style={{
                boxSizing: "border-box",
                overflow: "hidden",
              }}
            >
              {props.data[col.key] ?? "-"}
            </div>
          ))}
        </div>
      </components.Option>
    ),

    // HEADER ROW
    MenuList: (props: MenuListProps<TableSelectOption, false>) => (
      <components.MenuList {...props}>
        <div
          className="
            grid w-full items-stretch
            bg-[#F3F5F7]
            border-b border-[#D5DDE5]
            font-semibold text-[#334155]
          "
          style={{
            gridTemplateColumns: gridTemplate,
            height: "35px",
            boxSizing: "border-box",
            padding: 0, // padding is applied per column below
            fontSize: headerFontSize,
          }}
        >
          {columns.map((col, index) => (
            <div
              key={col.key}
              className={`
                flex min-w-0 h-full items-center
                truncate pl-1.25 pr-1.25
                ${getAlignment(col.align)}
                ${index > 0 ? "border-l border-[#D5DDE5]" : ""}
              `}
              style={{
                boxSizing: "border-box",
                overflow: "hidden",
              }}
            >
              {col.label}
            </div>
          ))}
        </div>

        {props.children}
      </components.MenuList>
    ),
  };

  const styles: StylesConfig<TableSelectOption, false> = {

    // the font of the app, never the browser\'s
    container: (base) => ({
      ...base,
      fontFamily: SELECT_FONT_FAMILY,
    }),

    // CONTROL - TRANSPARENT BORDER
    control: (base, state) => ({
      ...base,
      minHeight: `${controlHeight}px`,
      height: `${controlHeight}px`,
      width: width,
      borderColor: "transparent",
      borderRadius: "4px",
      boxShadow: "none",
      fontSize: "14px",
      "&:hover": {
        borderColor: "transparent",
      },
      ...(state.isFocused && {
        borderColor: "transparent",
        boxShadow: "none",
      }),
    }),

    valueContainer: (base) => ({
      ...base,
      padding: valuePadding,
    }),

    indicatorsContainer: (base) => ({
      ...base,
      height: `${controlHeight - 1}px`,
    }),

    // MENU - TRANSPARENT BORDER
    menu: (base) => ({
      ...base,
      fontFamily: SELECT_FONT_FAMILY,
      width: menuWidth,
      minWidth: menuWidth,
      marginTop: "4px",
      borderRadius: "4px",
      border: "1px solid transparent",
      boxShadow: "0 4px 10px rgba(0,0,0,0.12)",
      zIndex: menuZIndex,
      overflow: "hidden",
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
      maxHeight: Math.min(Number(base.maxHeight) || parseFloat(menuMaxHeight), parseFloat(menuMaxHeight)),
      overflowX: "hidden",
    }),

    // OPTION
    option: (base, state) => ({
      ...base,
      padding: 0,
      height: `${optionRowHeight}px`,
      minHeight: `${optionRowHeight}px`,
      boxSizing: "border-box",
      fontSize: "14px",
      color: "#334155",

      backgroundColor: state.isSelected
        ? "#EAF7F0"
        : state.isFocused
          ? "#F0F8F4"
          : "#FFFFFF",

      cursor: "pointer",

      "&:active": {
        backgroundColor: "#DDF2E7",
      },
    }),

    singleValue: (base) => ({
      ...base,
      color: "#334155",
      marginLeft: 0,
    }),

    placeholder: (base) => ({
      ...base,
      marginLeft: 0,
    }),

    input: (base) => ({
      ...base,
      margin: 0,
      padding: 0,
    }),
  };

  return (
    <Select<TableSelectOption, false>
      inputId={inputId}
      options={options}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      components={{
        ...selectComponents,
        ...customComponents,
      }}
      styles={styles}
      isClearable={isClearable}
      isSearchable={isSearchable}
      isDisabled={isDisabled}
      menuPortalTarget={menuPortalTarget}
      menuPosition={undefined} // "absolute": stays below the box (a "fixed" menu is flipped upward when the window has no room below)
      // always opens downward, like the pair select
      menuPlacement="bottom"
      minMenuHeight={Math.min(220, parseFloat(menuMaxHeight))}
      maxMenuHeight={parseFloat(menuMaxHeight)}
      menuShouldScrollIntoView={false}
      getOptionLabel={(option) => option.label}
      getOptionValue={(option) => option.value}
    />
  );
};