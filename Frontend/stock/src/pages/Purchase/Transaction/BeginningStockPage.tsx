
import { Play, X } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Select, {
  components,
  type DropdownIndicatorProps,
  type MenuListProps,
  type OptionProps,
  type SingleValue,
  type StylesConfig,
} from "react-select";
import { filterPairOption } from "../../../components/PairSelect/pairSelectParts";
import { accountDropdownStyles } from "../../../components/Transaction/Receipt/save/ReactSelectStyles";
import CommonTableSelect from "../../../components/common/CommonTableSelect";
import { useScrollbarWidth } from "../../../hooks/useScrollbarWidth";
import { useAdvanceAfterSelect } from "../../../hooks/useAdvanceAfterSelect";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useGridCellFocus } from "../../../hooks/useGridCellFocus";
import { useInitialFocus } from "../../../hooks/useInitialFocus";
import ReportPreview from "../../../components/common/ReportPreview";
import { buildBeginningStockPdf } from "../../../components/Transaction/BeginningStock/BeginningStockPdf";
import {
  buildHtml,
  printBeginningStockReport,
  type PrintReport,
} from "../../../components/Transaction/BeginningStock/RptBeginningStock";
import { useMessageModal } from "../../../hooks/useMessageModal";
import TransactionActions from "../../../components/common/TransactionActions";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import { filterLabelOrValue } from "../../../components/BranchSelect/branchSelectParts";
import { SELECT_FONT_FAMILY } from "../../../components/sharecomponents/selectComponents";
import Header from "../../../components/common/Header";
import { tryGetServerDate } from "../../../utils/serverDate";
import { buildFileName } from "../../../utils/fileName";

interface SelectOption {
  value: string;
  label: string;
  // only on the Item ID / Item Name boxes: their open list shows both columns
  // and the search matches either
  id?: string;
  name?: string;
}

interface StockRow {
  id: number;
  txtSlNo: number;
  lkpItemID: SelectOption | null;
  lkpItemName: SelectOption | null;
  txtUnit: string;
  txtQty: string;
  txtUnitCost: string;
  // the Sl.# the line had when it was loaded (null for a new line)
  txtOriginalSlNo: number | null;
}

// an item of the branch, as the server gives it
interface ItemRecord {
  lkpItemID: string;
  txtItemName: string;
  txtUnit: string;
}

// dbo.tblmenu fmenuid of the Beginning Stock page
const MENU_ID = "010104";

// the title of the question windows
const SCREEN_TITLE = "Beginning Stock";

// today as yyyy-mm-dd, in the user's own time
const todayLocal = () => new Date().toLocaleDateString("en-CA");

// The lists are the Receipt screen's Account ID / Account Name lists (components/Transaction/Receipt/save): 663 px wide, a grey
// header "ID | Name", rows of 30 px with a thin line between the two columns (ID 105 px, Name 558 px). The Item ID list is "ID |
// Name", the Item Name list "Name | ID".
// the line between the two columns: the Receipt style draws it on the ID cell only, so in the Name | ID list (Item Name box) it
// is moved to the Name cell - it must sit BETWEEN the two columns, as in the Stock Transfer lists
const LIST_HEADER_DIVIDER = "1px solid #cccccc";
const LIST_ROW_DIVIDER = "1px solid #eeeeee";

// the lists show 14 rows, with a scroll bar only when there are more. The rows are 25 px (30 on the Receipt screen), so that more
// of them fit on the screen; fewer show when the screen has less room
const LIST_ROWS = 14;
const LIST_ROW_HEIGHT = 25;
const LIST_HEADER_HEIGHT = 30;
const LIST_MAX_HEIGHT = LIST_HEADER_HEIGHT + LIST_ROWS * LIST_ROW_HEIGHT;
const LIST_ROW_SIZE = {
  height: `${LIST_ROW_HEIGHT}px`,
  minHeight: `${LIST_ROW_HEIGHT}px`,
  maxHeight: `${LIST_ROW_HEIGHT}px`,
  lineHeight: `${LIST_ROW_HEIGHT}px`,
};

const ITEM_LIST_ROW_TITLE = (data: SelectOption) => `${data.id ?? data.value} - ${data.name ?? data.label}`;

const ItemDropdownOption = ({
  displayMode,
  ...props
}: OptionProps<SelectOption, false> & { displayMode: "id" | "name" }) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef(false);

  // the rows scroll in their own box (under the header), which react-select does not know about: the highlighted row is
  // brought into view here: the chosen item at the top when the list opens, then with the arrow keys. Not under the mouse: it is
  // in view already
  useEffect(() => {
    const justShown = !shownRef.current;
    shownRef.current = true;
    const row = rowRef.current;
    const box = row?.closest(".item-dropdown-options");
    if (!props.isFocused || !row || !box || row.matches(":hover")) return;
    const rowRect = row.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    if (justShown && props.isSelected) box.scrollTop += rowRect.top - boxRect.top;
    else if (rowRect.top < boxRect.top) box.scrollTop -= boxRect.top - rowRect.top;
    else if (rowRect.bottom > boxRect.bottom) box.scrollTop += rowRect.bottom - boxRect.bottom;
  }, [props.isFocused]);

  return (
    <components.Option {...props}>
      <div ref={rowRef} className="account-dropdown-row" title={ITEM_LIST_ROW_TITLE(props.data)}>
        {displayMode === "id" ? (
          <>
            <div className="account-dropdown-id">{props.data.id ?? props.data.value}</div>
            <div className="account-dropdown-name">{props.data.name ?? props.data.label}</div>
          </>
        ) : (
          <>
            <div className="account-dropdown-name" style={{ borderRight: LIST_ROW_DIVIDER }}>
              {props.data.name ?? props.data.label}
            </div>
            <div className="account-dropdown-id" style={{ borderRight: "none" }}>
              {props.data.id ?? props.data.value}
            </div>
          </>
        )}
      </div>
    </components.Option>
  );
};

const ItemDropdownMenuList = ({
  displayMode,
  ...props
}: MenuListProps<SelectOption, false> & { displayMode: "id" | "name" }) => {
  const optionsMaxHeight = Math.max(
    Math.min(LIST_ROWS * LIST_ROW_HEIGHT, (props.maxHeight ?? LIST_MAX_HEIGHT) - LIST_HEADER_HEIGHT),
    81,
  );

  return (
    <components.MenuList {...props}>
      <div className="account-dropdown-header">
        {displayMode === "id" ? (
          <>
            <div className="account-dropdown-header-id">Item ID</div>
            <div className="account-dropdown-header-name">Item Name</div>
          </>
        ) : (
          <>
            <div className="account-dropdown-header-name" style={{ borderRight: LIST_HEADER_DIVIDER }}>
              Item Name
            </div>
            <div className="account-dropdown-header-id" style={{ borderRight: "none" }}>
              Item ID
            </div>
          </>
        )}
      </div>

      <div className="item-dropdown-options" style={{ maxHeight: optionsMaxHeight }}>
        {props.children}
      </div>
    </components.MenuList>
  );
};

// The arrow of the Receipt grid: a small grey ▼, shown only on the row the cursor is on, or in the cell it is in (the cell hides it otherwise)
const ItemDropdownIndicator = (props: DropdownIndicatorProps<SelectOption, false>) => (
  <components.DropdownIndicator {...props}>
    <span className="item-list-arrow block translate-y-px text-[8px] leading-2 text-[#999999]">▼</span>
  </components.DropdownIndicator>
);

const itemIdComponents = {
  DropdownIndicator: ItemDropdownIndicator,
  Option: (props: OptionProps<SelectOption, false>) => <ItemDropdownOption {...props} displayMode="id" />,
  MenuList: (props: MenuListProps<SelectOption, false>) => <ItemDropdownMenuList {...props} displayMode="id" />,
};
const itemNameComponents = {
  DropdownIndicator: ItemDropdownIndicator,
  Option: (props: OptionProps<SelectOption, false>) => <ItemDropdownOption {...props} displayMode="name" />,
  MenuList: (props: MenuListProps<SelectOption, false>) => <ItemDropdownMenuList {...props} displayMode="name" />,
};

// ============================================================
// REACT SELECT STYLES
// ============================================================

const selectStyles = {
  container: (base: any) => ({
    ...base,
    fontFamily: SELECT_FONT_FAMILY,
  }),

  control: (
    base: any,
    state: any
  ) => ({
    ...base,

    minHeight: "30px",
    height: "30px",

    borderColor: "#99a1af",

    borderRadius: "4px",

    boxShadow: "none",

    fontSize: "14px",

    backgroundColor: "#ffffff",

    cursor: "text",

    "&:hover": {
      borderColor: "#20884e",
    },

    ...(state.isFocused && {
      borderColor: "#20884e",
      boxShadow: "none",
      outline: "none",
    }),
  }),

  valueContainer: (base: any) => ({
    ...base,
    height: "30px",
    padding: "0 8px",
    overflow: "hidden",
  }),

  singleValue: (base: any) => ({
    ...base,
    color: "#344054",
    fontSize: "14px",
    margin: 0,
  }),

  placeholder: (base: any) => ({
    ...base,
    color: "#8b96a3",
    fontSize: "14px",
    margin: 0,
  }),

  input: (base: any) => ({
    ...base,
    margin: 0,
    padding: 0,
    fontSize: "14px",
    color: "#344054",
  }),

  indicatorsContainer: (base: any) => ({
    ...base,
    height: "28px",
  }),

  dropdownIndicator: (base: any) => ({
    ...base,
    color: "#aeb8c2",
    padding: "4px",

    "&:hover": {
      color: "#808080",
    },
  }),

  indicatorSeparator: () => ({
    display: "none",
  }),

  clearIndicator: (base: any) => ({
    ...base,
    color: "#aeb8c2",
    padding: "4px",

    "&:hover": {
      color: "#808080",
    },
  }),

  // ==========================================================
  // MENU
  // ==========================================================

  menu: (base: any) => ({
    ...base,

    fontSize: "14px",

    zIndex: 999999,

    marginTop: "2px",

    borderRadius: "3px",

    overflow: "hidden",

    boxShadow:
      "0 4px 12px rgba(0,0,0,0.12)",
  }),

  // ==========================================================
  // MENU PORTAL
  // ==========================================================

  menuPortal: (base: any) => ({
    ...base,

    zIndex: 999999,
  }),

  menuList: (base: any) => ({
    ...base,

    padding: "3px 0",

    maxHeight: "210px",

    overflowY: "auto",
  }),

  option: (
    base: any,
    state: any
  ) => ({
    ...base,

    fontSize: "12px",

    cursor: "pointer",

    backgroundColor:
      state.isSelected
        ? "#eefbf4"
        : state.isFocused
          ? "#eefbf4"
          : "#ffffff",

    color: "#344054",

    padding: "7px 10px",

    "&:active": {
      backgroundColor: "#dff5e9",
    },
  }),
};

// ============================================================
// TABLE SELECT STYLES
// ============================================================

const tableSelectStyles: StylesConfig<SelectOption, false> = {
  ...selectStyles,
  //@ts-ignore
  control: (base, state) => ({
    ...base,
    minHeight: "26px",
    height: "26px",
    border: "none",
    borderRadius: "0",
    boxShadow: "none",
    outline: "none",
    backgroundColor: "transparent",
    fontSize: "12px",
    cursor: "pointer",

    "&:hover": {
      border: "none",
    },
  }),

  valueContainer: (base) => ({
    ...base,
    padding: "0 5px",
    height: "26px",
  }),

  singleValue: (base) => ({
    ...base,
    margin: 0,
    fontSize: "12px",
    color: "#374151",
  }),

  placeholder: (base) => ({
    ...base,
    margin: 0,
    fontSize: "12px",
    color: "#94a3b8",
  }),

  input: (base) => ({
    ...base,
    margin: 0,
    padding: 0,
    fontSize: "12px",
  }),

  indicatorsContainer: (base) => ({
    ...base,
    height: "26px",
  }),

  dropdownIndicator: (base) => ({
    ...base,
    padding: "3px",
    color: "#64748b",
  }),

  clearIndicator: (base) => ({
    ...base,
    padding: "3px",
    color: "#94a3b8",
  }),

  menu: (base) => ({
    ...base,
    zIndex: 99999,
    fontSize: "12px",
    marginTop: "1px",
  }),

  menuList: (base) => ({
    ...base,
    maxHeight: "240px",
    overflowY: "auto",
  }),

  menuPortal: (base) => ({
    ...base,
    zIndex: 99999,
  }),

  option: (base, state) => ({
    ...base,
    padding: "7px 8px",
    fontSize: "12px",
    color: "#374151",
    cursor: "pointer",
    backgroundColor: state.isSelected
      ? "#dbeafe"
      : state.isFocused
        ? "#eff6ff"
        : "#ffffff",
  }),
};

// The lists have the Receipt screen's look (colours, borders, 30 px rows, scroll bar), but their columns follow the grid: the first
// column is exactly as wide as the cell the list opens from (so the Name values of the Item ID list start where the Item Name
// column starts), and the second column is the rest.
//   Item ID list:   ID (the Item ID cell)   | Name (the rest, 663 px in all)
//   Item Name list: Name (the Item Name cell) | ID (a 150 px column that hangs out past the cell)
const ITEM_LIST_TOTAL = 663;
const ITEM_LIST_HANG_ID = 150;

// the Receipt style of a column, with the width of this screen
const withColumnWidth = (style: any, width: number) => ({
  ...style,
  flex: `0 0 ${width}px`,
  width: `${width}px`,
  minWidth: `${width}px`,
  maxWidth: `${width}px`,
});

// the browser's own scroll bar, as in the Purchase Invoice item list: the Receipt style draws a square one, taken out here. The
// rows' box is also named item-dropdown-options, not the Receipt's account-dropdown-options, which commanReceipt.css (loaded for
// the whole app) gives an 8 px bar of its own
const withBrowserScrollbar = (style: object) =>
  Object.fromEntries(Object.entries(style).filter(([key]) => !key.startsWith("&::-webkit-scrollbar")));

const makeItemListStyles = (firstWidth: number, secondWidth: number, idFirst: boolean) => {
  const total = firstWidth + secondWidth;
  const idWidth = idFirst ? firstWidth : secondWidth;
  const nameWidth = idFirst ? secondWidth : firstWidth;

  return {
    ...tableSelectStyles,
    // no space under the list: the 14 rows need all of it
    menu: (base: any) => ({ ...withColumnWidth({ ...accountDropdownStyles.menu(base), flex: undefined }, total), marginBottom: 0 }),
    menuPortal: accountDropdownStyles.menuPortal,
    menuList: (base: any) => {
      const list = accountDropdownStyles.menuList(base) as any;
      return {
        ...withColumnWidth(list, total),
        maxHeight: LIST_MAX_HEIGHT,
        "& .account-dropdown-header": withColumnWidth(list["& .account-dropdown-header"], total),
        "& .account-dropdown-header-id": withColumnWidth(list["& .account-dropdown-header-id"], idWidth),
        "& .account-dropdown-header-name": withColumnWidth(list["& .account-dropdown-header-name"], nameWidth),
        "& .item-dropdown-options": withColumnWidth(withBrowserScrollbar(list["& .account-dropdown-options"]), total),
        "& .account-dropdown-row": { ...withColumnWidth(list["& .account-dropdown-row"], total), ...LIST_ROW_SIZE },
        "& .account-dropdown-row .account-dropdown-id": {
          ...withColumnWidth(list["& .account-dropdown-row .account-dropdown-id"], idWidth),
          ...LIST_ROW_SIZE,
        },
        "& .account-dropdown-row .account-dropdown-name": {
          ...withColumnWidth(list["& .account-dropdown-row .account-dropdown-name"], nameWidth),
          ...LIST_ROW_SIZE,
        },
      };
    },
    option: (base: any, state: any) => {
      const option = accountDropdownStyles.option(base, state) as any;
      return {
        ...withColumnWidth(option, total),
        ...LIST_ROW_SIZE,
        "& .account-dropdown-row": { ...withColumnWidth(option["& .account-dropdown-row"], total), ...LIST_ROW_SIZE },
        "& .account-dropdown-id": { ...withColumnWidth(option["& .account-dropdown-id"], idWidth), ...LIST_ROW_SIZE },
        "& .account-dropdown-name": { ...withColumnWidth(option["& .account-dropdown-name"], nameWidth), ...LIST_ROW_SIZE },
      };
    },
  } as StylesConfig<SelectOption, false>;
};

// ============================================================
// INITIAL ROWS
// ============================================================

const createInitialRows = (): StockRow[] =>
  Array.from({ length: 11 }, (_, index) => ({
    id: index + 1,
    txtSlNo: index + 1,
    lkpItemID: null,
    lkpItemName: null,
    txtUnit: "",
    txtQty: "",
    txtUnitCost: "",
    txtOriginalSlNo: null,
  }));

// ============================================================
// COMPONENT
// ============================================================

const BeginningStockPage: React.FC = () => {
  // The Branch box: only the branches the logged-in user has a right to
  // (dbo.userbranches), with the user's own default branch (dbo.getuserdefbranch,
  // from Set Default Branch) selected when the page opens.
  const [branchOptions, setBranchOptions] = useState<SelectOption[]>([]);
  const [lkpDefaultBranch, setLkpDefaultBranch] = useState<SelectOption | null>(null);
  const [lkpBranch, setLkpBranch] = useState<SelectOption | null>(null);

  const [dtpDate, setDtpDate] = useState(todayLocal);
  const [txtNote, setTxtNote] = useState("");
  const [rows, setRows] = useState<StockRow[]>(createInitialRows);
  const [activeRow, setActiveRow] = useState(0);//@ts-ignore
  const [message, setMessage] = useState("");

  const perms = useButtonPermissions(MENU_ID);
  // the branch list and the default branch have been loaded (the cursor can start)
  const [branchesLoaded, setBranchesLoaded] = useState(false);

  // the Print Preview (after Print): the report the server sent, and the branch it was
  // made for (the Excel file is made for the same one)
  const [preview, setPreview] = useState<{
    report: PrintReport;
    lkpBranch: string;
    fileBase: string;
  } | null>(null);
  // the common themed question window (the same as the Purchase Invoice screen)
  const { confirm, dialog: confirmDialog } = useConfirmModal();
  // the cell the cursor is in is outlined; a typed-in box has its text selected
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal(SCREEN_TITLE);

  // the items of the chosen branch (not blocked for it)
  const [items, setItems] = useState<ItemRecord[]>([]);

  // the saved Beginning Stock of the chosen branch
  //   chkSaved  = there is one (the button says Modify)
  //   chkPosted = it is posted: the page is locked, nothing can be changed
  const [chkSaved, setChkSaved] = useState(false);
  const [chkPosted, setChkPosted] = useState(false);
  const [txtUserInfo, setTxtUserInfo] = useState("");

  const [saving, setSaving] = useState(false);

  // the first column of an Item list is as wide as the cell it opens from (measured when the list opens)
  const [idCellWidth, setIdCellWidth] = useState(214);
  const [nameCellWidth, setNameCellWidth] = useState(380);
  const itemIdListStyles = useMemo(
    () => makeItemListStyles(idCellWidth, Math.max(ITEM_LIST_TOTAL - idCellWidth, 300), true),
    [idCellWidth],
  );
  const itemNameListStyles = useMemo(
    () => makeItemListStyles(nameCellWidth, ITEM_LIST_HANG_ID, false),
    [nameCellWidth],
  );
  const measureCell = (inputId: string, set: (width: number) => void) => {
    const cell = document.getElementById(inputId)?.closest("td");
    if (cell) set(Math.round(cell.getBoundingClientRect().width));
  };

  // Enter / Tab / click on a dropdown goes on to the next box of the row
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();

  // the grid's scroll bar narrows its columns; the totals row below gets the same
  // amount as padding so its boxes end where the grid's columns end
  const gridScroll = useScrollbarWidth<HTMLDivElement>();

  // bumped by Clear / after a save so the document is loaded again
  const [reloadKey, setReloadKey] = useState(0);
  // counts the documents loaded: after each one is drawn the cursor goes to the first
  // empty Item ID (see the effect below)
  const [docLoadTick, setDocLoadTick] = useState(0);

  // the two item boxes: Item ID shows the ID, Item Name shows the name; both
  // carry the item's ID as their value, so choosing one fills the other
  const itemOptions = useMemo<SelectOption[]>(() => items.map((item) => ({
    value: item.lkpItemID,
    label: item.lkpItemID,
    id: item.lkpItemID,
    name: item.txtItemName,
  })), [items]);

  // the Item Name list is in name order; the Item ID list keeps the ID order of the server
  const itemNameOptions = useMemo<SelectOption[]>(() => items.map((item) => ({
    value: item.lkpItemID,
    label: item.txtItemName,
    id: item.lkpItemID,
    name: item.txtItemName,
  })).sort((a, b) => a.name.localeCompare(b.name)), [items]);

  // a box's value must be the very object that is in its list, or the list cannot find it and opens at the top
  const itemIdByValue = useMemo(() => new Map(itemOptions.map((option) => [option.value, option])), [itemOptions]);
  const itemNameByValue = useMemo(() => new Map(itemNameOptions.map((option) => [option.value, option])), [itemNameOptions]);

  // ----------------------------------------------------------
  // LOAD THE BRANCHES AND THE DEFAULT BRANCH
  // ----------------------------------------------------------

  useEffect(() => {
    const loadBranches = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getBranchList: no PstrCoID in localStorage");
          return;
        }

        // needs the login: the branches depend on WHO is logged in
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/BeginningStock/getBranchList?PstrCoID=${PstrCoID}`,
          { credentials: "include" },
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(`getBranchList failed: ${result.message}`);
          return;
        }

        const options: SelectOption[] = (result.data || []).map(
          (row: { lkpBranch: string; txtBranchName: string }) => ({
            value: row.lkpBranch,
            label: row.txtBranchName,
          }),
        );

        const initial =
          options.find((option) => option.value === result.lkpDefaultBranch) ??
          null;

        setBranchOptions(options);
        setLkpDefaultBranch(initial);
        setLkpBranch(initial);
      } catch (error) {
        console.error("getBranchList error:", error);
        notify.error(
          `Beginning Stock load error: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        setBranchesLoaded(true);
      }
    };

    loadBranches();
  }, []);

  // where the cursor starts: the Branch box when no branch is chosen. With a branch
  // chosen (the user's default branch) the loaded document decides: see the effect after
  // the load - the first empty Item ID, or the Branch box when the document is posted.
  useInitialFocus(branchesLoaded && !lkpBranch, "lkpBranch");

  // ----------------------------------------------------------
  // THE BRANCH CHANGED (or Clear): load its items and its saved Beginning Stock
  // ----------------------------------------------------------

  useEffect(() => {
    if (!lkpBranch) {
      setItems([]);
      setRows(createInitialRows());
      setChkSaved(false);
      setChkPosted(false);
      setTxtUserInfo("");
      setTxtNote("");
      return;
    }

    let cancelled = false;

    const loadDocument = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");
        const PstrYear = localStorage.getItem("PstrYear");

        if (!PstrCoID || !PstrYear) {
          notify.error("Company ID / Year not found. Please log in again.");
          return;
        }

        const api = import.meta.env.VITE_API_URL;
        const query = `PstrCoID=${PstrCoID}&PstrYear=${PstrYear}&lkpBranch=${encodeURIComponent(lkpBranch.value)}`;

        const [itemResponse, documentResponse] = await Promise.all([
          fetch(`${api}/BeginningStock/getItemList?${query}`, { credentials: "include" }),
          fetch(`${api}/BeginningStock/getBeginningStock?${query}`, { credentials: "include" }),
        ]);

        const itemResult = await itemResponse.json();
        const documentResult = await documentResponse.json();

        if (!itemResponse.ok || !itemResult.success) {
          notify.error(`getItemList failed: ${itemResult.message}`);
          return;
        }

        if (!documentResponse.ok || !documentResult.success) {
          notify.error(`getBeginningStock failed: ${documentResult.message}`);
          return;
        }

        if (cancelled) return;

        const loadedItems: ItemRecord[] = (itemResult.data || []).map(
          (row: { lkpItemID: string; txtItemName: string | null; txtUnit: string | null }) => ({
            lkpItemID: row.lkpItemID,
            txtItemName: row.txtItemName ?? row.lkpItemID,
            txtUnit: row.txtUnit ?? "",
          }),
        );

        // the saved lines, then blank rows up to the usual 15
        const savedRows: StockRow[] = (documentResult.data || []).map(
          (
            line: {
              txtSlNo: number;
              lkpItemID: string;
              txtUnit: string | null;
              txtQty: string;
              txtUnitCost: string;
            },
            index: number,
          ) => {
            const item = loadedItems.find((entry) => entry.lkpItemID === line.lkpItemID);

            return {
              id: index + 1,
              txtSlNo: index + 1,
              lkpItemID: {
                value: line.lkpItemID,
                label: line.lkpItemID,
                id: line.lkpItemID,
                name: item?.txtItemName ?? line.lkpItemID,
              },
              lkpItemName: {
                value: line.lkpItemID,
                label: item?.txtItemName ?? line.lkpItemID,
                id: line.lkpItemID,
                name: item?.txtItemName ?? line.lkpItemID,
              },
              txtUnit: line.txtUnit ?? item?.txtUnit ?? "",
              txtQty: Number(line.txtQty).toFixed(3),
              txtUnitCost: Number(line.txtUnitCost).toFixed(4),
              txtOriginalSlNo: Number(line.txtSlNo),
            };
          },
        );

        const blankRows = createInitialRows()
          .slice(savedRows.length)
          .map((row, index) => ({
            ...row,
            id: savedRows.length + index + 1,
            txtSlNo: savedRows.length + index + 1,
          }));

        setItems(loadedItems);
        setRows([...savedRows, ...blankRows]);
        setActiveRow(0);
        setChkSaved(Boolean(documentResult.chkSaved));
        setChkPosted(Boolean(documentResult.chkPosted));
        setDtpDate(documentResult.header?.dtpDate || todayLocal());
        setTxtNote(documentResult.header?.txtNote ?? "");

        // "Created By : X date / Last Modified By : Y date", as the old form showed
        const header = documentResult.header;
        let info = "";

        if (header?.txtSavedBy) {
          info = `Created By : ${header.txtSavedBy} ${header.txtSavedOn ?? ""}`;
        }

        if (header?.txtModifiedBy) {
          info += `\nLast Modified By : ${header.txtModifiedBy} ${header.txtModifiedOn ?? ""}`;
        }

        setTxtUserInfo(info);

        // the document is loaded: once it is drawn the cursor goes to the first empty Item ID
        setDocLoadTick((tick) => tick + 1);
      } catch (error) {
        console.error("loadBeginningStock error:", error);
        notify.error(
          `Beginning Stock load error: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };

    loadDocument();

    return () => {
      cancelled = true;
    };
  }, [lkpBranch, reloadKey]);

  // after a document has been loaded and drawn: a document that is not posted gets the
  // cursor on the Item ID of its first empty row (after the saved lines, ready for the
  // next one); a posted document is locked, so the cursor goes to the Branch box
  useEffect(() => {
    if (docLoadTick === 0) return;

    if (chkPosted) {
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    const firstEmpty = rows.findIndex((row) => !row.lkpItemID);
    const target = firstEmpty === -1 ? rows.length - 1 : firstEmpty;

    document.getElementById(`lkpItemID-${target}`)?.focus();
    setActiveRow(target);
    // only when a document has just been loaded
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docLoadTick]);

  // ----------------------------------------------------------
  // UPDATE ROW
  // ----------------------------------------------------------

  const updateRow = (
    rowIndex: number,
    field: keyof StockRow,
    value: string | SelectOption | null,
  ) => {
    setRows((previous) =>
      previous.map((row, index) => {
        if (index !== rowIndex) return row;

        const updated = { ...row, [field]: value };

        // Keep Item ID and Item Name synchronized.
        if (field === "lkpItemID") {
          const selected = value as SelectOption | null;

          updated.lkpItemName = selected
            ? itemNameOptions.find(
              (option) => option.value === selected.value,
            ) ?? null
            : null;
        }

        if (field === "lkpItemName") {
          const selected = value as SelectOption | null;

          updated.lkpItemID = selected
            ? itemOptions.find(
              (option) => option.value === selected.value,
            ) ?? null
            : null;
        }

        // the unit comes from the item; clearing the item clears the whole row
        // (unit, quantity, unit cost - and so the total), as the old form's ClearRow
        if (field === "lkpItemID" || field === "lkpItemName") {
          const selected = value as SelectOption | null;

          updated.txtUnit = selected
            ? items.find((item) => item.lkpItemID === selected.value)?.txtUnit ?? ""
            : "";

          if (!selected) {
            updated.txtQty = "";
            updated.txtUnitCost = "";
          }
        }

        return updated;
      }),
    );
  };

  // ----------------------------------------------------------
  // UPDATE TEXT FIELDS
  // ----------------------------------------------------------

  const updateTextField = (
    rowIndex: number,
    field: "txtQty" | "txtUnitCost",
    value: string,
  ) => {
    updateRow(rowIndex, field, value);
  };

  // on leaving the box: Qty shows 3 decimals, Unit Cost 4 (1 -> 1.000 / 12.0000)
  const showDecimals = (
    rowIndex: number,
    field: "txtQty" | "txtUnitCost",
    value: string,
  ) => {
    if (value === "" || Number.isNaN(Number(value))) return;

    updateRow(rowIndex, field, Number(value).toFixed(field === "txtQty" ? 3 : 4));
  };

  // ----------------------------------------------------------
  // AMOUNT CALCULATIONS
  // ----------------------------------------------------------

  const getTotalCost = (row: StockRow) => {
    const qty = Number(row.txtQty) || 0;
    const cost = Number(row.txtUnitCost) || 0;

    return qty * cost;
  };

  const total = useMemo(
    () => rows.reduce((sum, row) => sum + getTotalCost(row), 0),
    [rows],
  );

  // Qty = 3 decimals, Unit Cost and Total Cost = 4 decimals (the columns)
  const totalQty = useMemo(
    () => rows.reduce((sum, row) => sum + (Number(row.txtQty) || 0), 0),
    [rows],
  );

  const formatQty = (quantity: number) =>
    quantity.toLocaleString("en-US", {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    });

  const formatAmount = (amount: number) =>
    amount.toLocaleString("en-US", {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    });

  // ----------------------------------------------------------
  // ADD ROW
  // ----------------------------------------------------------

  const addRow = () => {
    setRows((previous) => [
      ...previous,
      {
        id: previous.length
          ? Math.max(...previous.map((row) => row.id)) + 1
          : 1,
        txtSlNo: previous.length + 1,
        lkpItemID: null,
        lkpItemName: null,
        txtUnit: "",
        txtQty: "",
        txtUnitCost: "",
        txtOriginalSlNo: null,
      },
    ]);
  };

  // ----------------------------------------------------------
  // CLEAR FORM
  // ----------------------------------------------------------

  // as the old Cancel: the grid is emptied and the branch's saved Beginning Stock
  // is loaded again (a branch with none is simply left empty)
  const clearForm = () => {
    setTxtNote("");
    setMessage("");

    if (lkpBranch) {
      setReloadKey((key) => key + 1);
    } else {
      setLkpBranch(lkpDefaultBranch);
      setDtpDate(todayLocal());
      setRows(createInitialRows());
      setActiveRow(0);
    }

    // with a branch the reloaded document puts the cursor on its first empty Item ID;
    // without one it goes to the Branch box
    if (!lkpBranch && !lkpDefaultBranch) {
      window.setTimeout(() => document.getElementById("lkpBranch")?.focus(), 0);
    }
  };

  // ----------------------------------------------------------
  // KEYBOARD NAVIGATION
  // ----------------------------------------------------------

  const handleTableKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    field: "txtUnit" | "txtQty" | "txtUnitCost",
  ) => {
    if (event.key !== "Enter") return;

    event.preventDefault();

    if (field === "txtUnit") {
      document.getElementById(`txtQty-${rowIndex}`)?.focus();
    } else if (field === "txtQty") {
      document.getElementById(`txtUnitCost-${rowIndex}`)?.focus();
    } else if (rowIndex < rows.length - 1) {
      // on to the next row's Item ID (the Sl.# box is only a number, not a stop)
      setActiveRow(rowIndex + 1);
      document.getElementById(`lkpItemID-${rowIndex + 1}`)?.focus();
    } else {
      addRow();

      window.setTimeout(() => {
        document.getElementById(`lkpItemID-${rowIndex + 1}`)?.focus();
      }, 0);
    }
  };

  // ----------------------------------------------------------
  // SAVE / MODIFY
  //
  // The one button: Save while the branch has no Beginning Stock, Modify once
  // it has one. The rules are the old form's (checked here for a quick answer
  // and again by the server, which is the one that counts): a branch, a date,
  // at least one line, no item twice, and not both Qty and Unit Cost at 0.
  // A posted Beginning Stock is locked.
  // ----------------------------------------------------------

  const actionWord = chkSaved ? "Modify" : "Save";
  const canSaveOrModify = chkSaved ? perms.modify : perms.save;

  const handleSave = async () => {
    if (saving) return;

    if (chkPosted) {
      notify.warning("This Beginning Stock is already posted and cannot be modified.");
      return;
    }

    if (!canSaveOrModify) {
      notify.error(`You do not have permission to ${actionWord}.`);
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");

    if (!PstrCoID || !PstrYear) {
      notify.error("Company ID / Year not found. Please log in again.");
      return;
    }

    if (!lkpBranch) {
      notify.warning("Please select a 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    if (!dtpDate) {
      notify.warning("Please select 'Date'");
      document.getElementById("dtpDate")?.focus();
      return;
    }

    // the rows that have an item, in grid order (blank rows are skipped)
    const filledRows = rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => row.lkpItemID !== null);

    if (filledRows.length === 0) {
      notify.warning("There is no information for saving.");
      document.getElementById("lkpItemID-0")?.focus();
      return;
    }

    const seenItems = new Set<string>();

    for (const [position, { row, index }] of filledRows.entries()) {
      const itemId = (row.lkpItemID as SelectOption).value;

      if (seenItems.has(itemId.toLowerCase())) {
        notify.warning("Item already exists !");
        document.getElementById(`lkpItemID-${index}`)?.focus();
        return;
      }

      seenItems.add(itemId.toLowerCase());

      if ((Number(row.txtQty) || 0) <= 0 && (Number(row.txtUnitCost) || 0) <= 0) {
        notify.warning(
          `Line ${index + 1} - Not Both Qty and UnitCost less than or equal to 0.`,
        );
        document.getElementById(`txtQty-${index}`)?.focus();
        return;
      }
    }

    setSaving(true);

    try {
      // the time of the save: the database server's clock (the common /datetime/server-date), written on every line
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/BeginningStock/saveBeginningStock`,
        {
          method: "POST",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            lkpBranch: lkpBranch.value,
            dtpDate,
            dtpServerDate,
            txtNote,
            rows: filledRows.map(({ row, index }) => ({
              txtGridRow: index, // where the row sits in the grid (for the focus)
              lkpItemID: (row.lkpItemID as SelectOption).value,
              txtQty: row.txtQty,
              txtUnitCost: row.txtUnitCost,
              txtOriginalSlNo: row.txtOriginalSlNo,
            })),
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(
          result.message ||
          (chkSaved ? "Not Modified,Try again" : "Not Saved,Try again"),
        );

        // the backend names the box that failed - same name as the element id
        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      notify.success(chkSaved ? "Modified Successfully" : "Saved Successfully");

      // load the document again - the lines now carry their saved Sl.#
      setReloadKey((key) => key + 1);
    } catch (error) {
      console.error("saveBeginningStock error:", error);
      notify.error("Cannot connect to Beginning Stock API.");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // DELETE
  //
  // The whole Beginning Stock of the branch (the old cmdDelete): it needs the
  // Delete right, there must be one saved, a posted one is locked, and the old
  // question comes first. The server checks the same again.
  // ----------------------------------------------------------

  const handleDelete = async () => {
    if (saving) return;

    if (!chkSaved) {
      notify.warning("There is no Beginning Stock to delete.");
      return;
    }

    if (chkPosted) {
      notify.warning("This Beginning Stock is already posted and cannot be deleted.");
      return;
    }

    if (!perms.delete) {
      notify.error("You do not have permission to Delete.");
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");

    if (!PstrCoID || !PstrYear) {
      notify.error("Company ID / Year not found. Please log in again.");
      return;
    }

    if (!lkpBranch) {
      notify.warning("Please select a 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    // the question and the buttons of the Payment screen
    const shouldDelete = await confirm({
      title: SCREEN_TITLE,
      message: "Do you want to Delete?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });

    if (!shouldDelete) {
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/BeginningStock/deleteBeginningStock`,
        {
          method: "DELETE",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            lkpBranch: lkpBranch.value,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Beginning Stock could not be deleted");

        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      // the common message of a delete (hooks/useDeleteToast.ts, the same on every screen), then the branch is loaded again
      notify.success("Deleted Successfully");

      // load the branch again - the document is gone
      setReloadKey((key) => key + 1);
    } catch (error) {
      console.error("deleteBeginningStock error:", error);
      notify.error("Cannot connect to Beginning Stock API.");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // POST
  //
  // The saved Beginning Stock goes into the stock (the old cmdPost): it needs the
  // Post right, there must be one saved, and it must not be posted already. Once
  // posted the page is locked. The server checks the same again.
  // ----------------------------------------------------------

  const handlePost = async () => {
    if (saving) return;

    if (!chkSaved) {
      notify.warning("Beginning Stock not found");
      return;
    }

    if (chkPosted) {
      notify.warning("This Beginning Stock is already posted.");
      return;
    }

    if (!perms.post) {
      notify.error("You do not have permission to Post.");
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");

    if (!PstrCoID || !PstrYear) {
      notify.error("Company ID / Year not found. Please log in again.");
      return;
    }

    if (!lkpBranch) {
      notify.warning("Please select a 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    const shouldPost = await confirm({
      title: SCREEN_TITLE,
      message: "Do you want to post ?",
    });

    if (!shouldPost) {
      return;
    }

    setSaving(true);

    try {
      // the time of the post: the database server's clock (the common /datetime/server-date)
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/BeginningStock/postBeginningStock`,
        {
          method: "POST",
          credentials: "include", // the server checks the session and the rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            lkpBranch: lkpBranch.value,
            dtpServerDate,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Beginning Stock Not Posted");

        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      notify.success("Posted Successfully");

      // load the branch again - it is posted now, so the page locks
      setReloadKey((key) => key + 1);
    } catch (error) {
      console.error("postBeginningStock error:", error);
      notify.error("Cannot connect to Beginning Stock API.");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // PRINT
  //
  // The saved Beginning Stock is printed (the old cmdPrint): it needs the Print
  // right and there must be one saved. The print page asks the server for the
  // data itself and opens the browser's print window; a posted one can be
  // printed too. The server checks the right again.
  // ----------------------------------------------------------

  // the body of the Print and Excel requests: the branch
  const printBody = (branch: string) =>
    JSON.stringify({
      PstrCoID: localStorage.getItem("PstrCoID"),
      PstrYear: localStorage.getItem("PstrYear"),
      lkpBranch: branch,
    });

  const handlePrint = async () => {
    if (saving || preview) return;

    if (!chkSaved) {
      notify.warning("Beginning Stock not found");
      return;
    }

    if (!perms.print) {
      notify.error("You do not have permission to Print.");
      return;
    }

    if (!lkpBranch) {
      notify.warning("Please select a 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/BeginningStock/printBeginningStock`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: printBody(lkpBranch.value),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "The Beginning Stock could not be printed.");
        return;
      }

      setPreview({
        report: { ...result.header, rows: result.data || [] },
        lkpBranch: lkpBranch.value,
        // the document type and the branch, as the other documents ("ST JD-2600001"): "BS JD"
        fileBase: buildFileName("BS", lkpBranch.value),
      });
    } catch (error) {
      console.error("printBeginningStock error:", error);
      notify.error("Cannot connect to Beginning Stock API.");
    } finally {
      setSaving(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    const response = await fetch(
      `${import.meta.env.VITE_API_URL}/BeginningStock/downloadBeginningStockExcel`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: printBody(preview.lkpBranch),
      },
    );

    // an error comes back as JSON, the file as a blob
    if (!response.ok) {
      let message = "Could not create the Excel file";

      try {
        const result = await response.json();
        message = result.message || message;
      } catch {
        message =
          response.status === 404
            ? "Excel is not available: the downloadBeginningStockExcel route was not found (404)"
            : `Could not create the Excel file (error ${response.status})`;
      }

      notify.error(message);
      return null;
    }

    return response.blob();
  };

  // ----------------------------------------------------------
  // DELETE A ROW (the x of a row): asks first. A line that is saved goes from the
  // database at once, with "Deleted Successfully" (the last saved line
  // takes the whole Beginning Stock with it); a line that was never saved only leaves
  // the grid. The cursor goes back to the row's Item ID.
  // ----------------------------------------------------------

  const handleRemoveRow = async (index: number) => {
    if (saving || chkPosted) return;

    const row = rows[index];
    if (!row) return;

    // the line is in the database: it has the Sl.# it was loaded with
    const savedLine = chkSaved && row.txtOriginalSlNo !== null;

    const shouldRemove = await confirm({
      title: SCREEN_TITLE,
      message: `Do you want to Delete Line ${index + 1}?`,
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });

    if (!shouldRemove) return;

    if (savedLine) {
      if (!lkpBranch) return;

      setSaving(true);

      try {
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/BeginningStock/deleteBeginningStockLine`,
          {
            method: "DELETE",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              PstrCoID: localStorage.getItem("PstrCoID"),
              PstrYear: localStorage.getItem("PstrYear"),
              lkpBranch: lkpBranch.value,
              txtSlNo: row.txtOriginalSlNo,
            }),
          },
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "The line could not be deleted");
          return;
        }

        // the common message of a delete (hooks/useDeleteToast.ts, the same on every screen), then the line leaves the grid
        notify.success("Deleted Successfully");

        // the last line took the whole Beginning Stock with it: the page starts again
        if (result.chkDocumentDeleted) {
          setReloadKey((key) => key + 1);
          return;
        }
      } catch (error) {
        console.error("deleteBeginningStockLine error:", error);
        notify.error("Cannot connect to Beginning Stock API.");
        return;
      } finally {
        setSaving(false);
      }
    }

    setRows((previous) => {
      const kept = previous.filter((_, rowIndex) => rowIndex !== index);

      // the grid keeps its length, with empty rows at the end
      let nextId = previous.length ? Math.max(...previous.map((entry) => entry.id)) + 1 : 1;
      const minRows = createInitialRows().length;

      while (kept.length < minRows) {
        kept.push({
          id: nextId++,
          txtSlNo: 0,
          lkpItemID: null,
          lkpItemName: null,
          txtUnit: "",
          txtQty: "",
          txtUnitCost: "",
          txtOriginalSlNo: null,
        });
      }

      // Sl.# is the line's place in the grid
      return kept.map((entry, rowIndex) => ({ ...entry, txtSlNo: rowIndex + 1 }));
    });

    setActiveRow(index);

    // after the grid has been drawn again
    window.setTimeout(() => document.getElementById(`lkpItemID-${index}`)?.focus(), 0);
  };

  // The keys of the Payment screen: Ctrl+S Save (nothing saved yet) or Modify (saved), Ctrl+D Delete, Ctrl+P Print.
  // With the Print Preview open only Ctrl+P works: it prints the report that is shown (Save, Delete and Post are off).
  useCtrlShortcuts(
    preview
      ? { p: () => printBeginningStockReport(preview.report) }
      : { s: handleSave, d: handleDelete, p: handlePrint, o: handlePost }
  );

  // ==========================================================
  // JSX
  // ==========================================================

  return (
    // the frame: up to 1200px wide, centred on the light-gray page, 20px from the
    // top. No minimum width (like the Purchase Invoice page): with the side menu
    // open it shrinks to the space it has instead of spilling out under the menu.
    <div className="flex min-h-full w-full justify-center bg-gray-100 px-3 pb-3 pt-6">
      {/* no outer scroll bar beside the screen (the open item list reaches below the window); the mouse wheel still scrolls */}
      <style>{`
        .app-shell-main { scrollbar-width: none; }
        .app-shell-main::-webkit-scrollbar { display: none; }
      `}</style>
      <main className="flex h-fit w-full max-w-300 flex-col overflow-hidden border border-gray-400 bg-white text-[12px] text-slate-700">

        {/* TITLE BAR */}
        <Header Name="Beginning Stock" />

        {/* FORM BODY - 12px round it, but nothing extra above the Branch row (as
          the Sales Invoice page: the Branch box is ~12px under the title bar) */}
        <div className="pt-3 pb-6 px-3 flex min-h-0 flex-1 flex-col ">

          {/* HEADER FORM */}
          <section className="mb-2 flex h-[30px] bg-white shrink-0 items-center justify-between gap-8">

            {/* Branch: starts at the left edge of the grid, as the Branch of the Purchase Invoice */}
            <div className="flex min-w-0 items-center gap-2">
              <label
                htmlFor="lkpBranch"
                className="shrink-0 text-[14px] whitespace-nowrap text-gray-600"
              >
                Branch :
              </label>

              <div className="w-62.5 max-w-full" onKeyDown={(event) => advanceOnEnter(event)}>
                <CommonTableSelect
                  inputId="lkpBranch"
                  options={branchOptions}
                  value={lkpBranch}
                  // a branch chosen: its document loads, and the cursor goes to the
                  // first empty Item ID (see the effect after the load)
                  onChange={(option) => setLkpBranch(option)}
                  columns={[
                    { key: "label", label: "Branch" },
                    { key: "value", label: "ID", width: "50px" },
                  ]}
                  placeholder="Select Branch"
                  width="250px"
                  menuWidth="300px"
                  controlFontSize="14px"
                  headerFontSize="12px"
                  borderColor="#d7dee7"
                  hoverBorderColor="#9fdfbc"
                  filterOption={filterLabelOrValue}
                  noOptionsMessage={() => "No Branch Found"}
                  menuZIndex={99999}
                  menuPortalTarget={document.body}
                />
              </div>
            </div>

            {/* Date */}
            <div className="flex shrink-0 items-center gap-2">
              <label
                htmlFor="dtpDate"
                className="text-[14px] text-gray-600"
              >
                Date :
              </label>

              <input
                id="dtpDate"
                name="dtpDate"
                type="date"
                value={dtpDate}
                onChange={(event) => setDtpDate(event.target.value)}
                onKeyDown={(event) => {
                  // Enter goes on to the first Item ID (a date box does not move on by itself)
                  if (event.key === "Enter") {
                    event.preventDefault();
                    document.getElementById("lkpItemID-0")?.focus();
                  }
                }}
                disabled={chkPosted}
                className="input-style w-[142px]"
              />
            </div>
          </section>

          {/* STOCK TABLE */}
          <main className="customer-table-scroll flex min-h-0 flex-1 flex-col bg-white">
            <div
              ref={gridScroll.ref}
              // Seven rows show before the list scrolls.
              className="customer-table-scroll h-[339px] shrink-0 overflow-auto border border-[#bfe8d0]"
            >
              <table className="customer-table-scroll w-full min-w-[900px] table-fixed border-collapse border border-[#bfe8d0]">
                <colgroup>
                  <col style={{ width: "17px" }} />
                  <col style={{ width: "43px" }} />
                  <col style={{ width: "220px" }} />
                  <col style={{ width: "auto" }} />
                  <col style={{ width: "50px" }} />
                  <col style={{ width: "112px" }} />
                  <col style={{ width: "124px" }} />
                  <col style={{ width: "118px" }} />
                  <col style={{ width: "22px" }} />
                </colgroup>

                <thead className="sticky top-0 z-10 bg-[#edf9f2]">
                  <tr className="h-7 text-left text-[12px] text-[#344054]">
                    <th className="border border-[#bfe8d0] px-1 font-medium">

                    </th>
                    <th className="border border-[#bfe8d0] px-1 text-center font-medium">
                      Line
                    </th>
                    <th className="border border-[#bfe8d0] px-[2px] font-medium">
                      Item ID
                    </th>
                    <th className="border border-[#bfe8d0] px-[2px] font-medium">
                      Item Name
                    </th>
                    <th className="border border-[#bfe8d0] px-[2px] font-medium">
                      Unit
                    </th>
                    <th className="border border-[#bfe8d0] px-[2px] text-right font-medium">
                      Qty.
                    </th>
                    <th className="border border-[#bfe8d0] px-[2px] text-right font-medium">
                      Unit Cost
                    </th>
                    <th className="border border-[#bfe8d0] px-[2px] text-right font-medium">
                      Total Cost
                    </th>
                    <th className="border border-[#bfe8d0] p-0" />
                  </tr>
                </thead>

                <tbody>
                  {rows.map((row, index) => (
                    <tr
                      key={row.id}
                      onClick={() => setActiveRow(index)}
                      // the highlighted row follows the cursor (any box of the row), as on the Receipt screen
                      onFocus={() => setActiveRow(index)}
                      className={`h-7 text-[12px] ${activeRow === index
                        ? "bg-[#f9fffc]"
                        : "bg-white"
                        }`}
                    >
                      {/* ROW SELECTOR */}
                      <td className="border border-[#bfe8d0] px-1 text-center">
                        {activeRow === index && (
                          <span className="text-[10px] text-slate-700">
                            <Play size={10} />
                          </span>
                        )}
                      </td>

                      {/* SERIAL NUMBER */}
                      <td className="border border-[#bfe8d0] p-0">
                        <input
                          id={`txtSlNo-${index}`}
                          name="txtSlNo"
                          aria-label={`Serial number row ${index + 1}`}
                          value={row.txtSlNo}
                          readOnly
                          onKeyDown={(event) => {
                            // Enter on the Sl.# goes on to the Item ID of the row (Tab does too)
                            if (event.key === "Enter") {
                              event.preventDefault();
                              document.getElementById(`lkpItemID-${index}`)?.focus();
                            }
                          }}
                          className="h-[26px] w-full bg-transparent px-1 text-center outline-none"
                        />
                      </td>

                      {/* ITEM ID */}
                      <td className={`border border-[#bfe8d0] p-0 ${cellFocusClass} ${activeRow === index ? "" : "[&:not(:focus-within)_.item-list-arrow]:hidden"}`}
                        onKeyDown={(event) => advanceOnEnter(event, [`lkpItemName-${index}`])}
                      >
                        <Select<SelectOption, false>
                          inputId={`lkpItemID-${index}`}
                          name="lkpItemID"
                          options={itemOptions}
                          value={itemIdByValue.get(row.lkpItemID?.value ?? "") ?? row.lkpItemID}
                          onChange={(option: SingleValue<SelectOption>) => {
                            updateRow(index, "lkpItemID", option);
                            if (option) advanceAfterPick(`lkpItemID-${index}`, [`lkpItemName-${index}`]);
                          }}
                          styles={itemIdListStyles}
                          onMenuOpen={() => measureCell(`lkpItemID-${index}`, setIdCellWidth)}
                          components={itemIdComponents}
                          filterOption={filterPairOption}
                          noOptionsMessage={() => "No Item Found"}
                          isSearchable
                          isClearable={false}
                          isDisabled={chkPosted}
                          placeholder=""

                          // FIX: render outside the scrollable table.
                          menuPortalTarget={document.body}
                          menuPosition="fixed"
                          menuPlacement="auto"
                          maxMenuHeight={LIST_MAX_HEIGHT}
                          // the rows scroll in their own box: left on, react-select cancels the mouse wheel over the list
                          captureMenuScroll={false}
                          menuShouldScrollIntoView
                        />
                      </td>

                      {/* ITEM NAME */}
                      <td className={`border border-[#bfe8d0] p-0 ${cellFocusClass} ${activeRow === index ? "" : "[&:not(:focus-within)_.item-list-arrow]:hidden"}`}
                        onKeyDown={(event) => advanceOnEnter(event)}
                      >
                        <Select<SelectOption, false>
                          inputId={`lkpItemName-${index}`}
                          name="lkpItemName"
                          options={itemNameOptions}
                          value={itemNameByValue.get(row.lkpItemName?.value ?? "") ?? row.lkpItemName}
                          onChange={(option: SingleValue<SelectOption>) => {
                            updateRow(index, "lkpItemName", option);
                            if (option) advanceAfterPick(`lkpItemName-${index}`);
                          }}
                          styles={itemNameListStyles}
                          onMenuOpen={() => measureCell(`lkpItemName-${index}`, setNameCellWidth)}
                          components={itemNameComponents}
                          filterOption={filterPairOption}
                          noOptionsMessage={() => "No Item Found"}
                          isSearchable
                          isClearable={false}
                          isDisabled={chkPosted}
                          placeholder=""

                          // FIX: render outside the scrollable table.
                          menuPortalTarget={document.body}
                          menuPosition="fixed"
                          menuPlacement="auto"
                          maxMenuHeight={LIST_MAX_HEIGHT}
                          // the rows scroll in their own box: left on, react-select cancels the mouse wheel over the list
                          captureMenuScroll={false}
                          menuShouldScrollIntoView
                        />
                      </td>

                      {/* UNIT */}
                      <td className="border border-[#bfe8d0] p-0">
                        <input
                          id={`txtUnit-${index}`}
                          name="txtUnit"
                          value={row.txtUnit}
                          readOnly
                          onKeyDown={(event) =>
                            handleTableKeyDown(event, index, "txtUnit")
                          }
                          className="h-[26px] w-full bg-transparent px-[2px] outline-none focus:bg-[#f1f8ff]"
                        />
                      </td>

                      {/* QUANTITY */}
                      <td className={`border border-[#bfe8d0] p-0 ${cellFocusClass}`}>
                        <input
                          id={`txtQty-${index}`}
                          name="txtQty"
                          type="number"
                          min="0"
                          step="0.001"
                          value={row.txtQty}
                          readOnly={chkPosted}
                          onChange={(event) =>
                            updateTextField(index, "txtQty", event.target.value)
                          }
                          onFocus={selectOnFocus}
                          onBlur={(event) =>
                            showDecimals(index, "txtQty", event.target.value)
                          }
                          onKeyDown={(event) =>
                            handleTableKeyDown(event, index, "txtQty")
                          }
                          className="number-no-spinner h-[26px] w-full bg-transparent px-[2px] text-right outline-none focus:bg-[#f1f8ff]"
                        />
                      </td>

                      {/* UNIT COST */}
                      <td className={`border border-[#bfe8d0] p-0 ${cellFocusClass}`}>
                        <input
                          id={`txtUnitCost-${index}`}
                          name="txtUnitCost"
                          type="number"
                          min="0"
                          step="0.0001"
                          value={row.txtUnitCost}
                          readOnly={chkPosted}
                          onChange={(event) =>
                            updateTextField(
                              index,
                              "txtUnitCost",
                              event.target.value,
                            )
                          }
                          onFocus={selectOnFocus}
                          onBlur={(event) =>
                            showDecimals(index, "txtUnitCost", event.target.value)
                          }
                          onKeyDown={(event) =>
                            handleTableKeyDown(event, index, "txtUnitCost")
                          }
                          className="number-no-spinner h-[26px] w-full bg-transparent px-[2px] text-right outline-none focus:bg-[#f1f8ff]"
                        />
                      </td>

                      {/* TOTAL COST */}
                      <td className="border border-[#bfe8d0] p-0">
                        <input
                          id={`txtTotalCost-${index}`}
                          name="txtTotalCost"
                          value={
                            row.txtQty !== "" || row.txtUnitCost !== ""
                              ? formatAmount(getTotalCost(row))
                              : ""
                          }
                          readOnly
                          className="h-[26px] w-full bg-transparent px-[2px] text-right outline-none"
                        />
                      </td>

                      {/* the x of the row, in its own small column at the end */}
                      <td className="border border-[#bfe8d0] p-0">
                        <div className="flex items-center justify-center">
                          {row.lkpItemID && !chkPosted && (
                            <button
                              id={`btnRemoveRow-${index}`}
                              name="btnRemoveRow"
                              type="button"
                              tabIndex={-1}
                              title="Remove row"
                              aria-label={`Remove row ${index + 1}`}
                              onClick={() => handleRemoveRow(index)}
                              className="inline-flex h-[23px] w-[20px] shrink-0 items-center justify-center rounded text-slate-400 hover:text-red-500"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </main>

          {/* BOTTOM FORM: a one-row table with the SAME column widths as the grid
          above, so the total quantity sits exactly under the Qty. column and the
          total cost exactly under the Total Cost column */}
          <section className="shrink-0 bg-white">
            <div
              className="border border-transparent"
              style={{ paddingRight: gridScroll.width }}
            >
              <table className="w-full min-w-[900px] table-fixed border-collapse border border-transparent">
                <colgroup>
                  <col style={{ width: "17px" }} />
                  <col style={{ width: "43px" }} />
                  <col style={{ width: "220px" }} />
                  <col style={{ width: "auto" }} />
                  <col style={{ width: "50px" }} />
                  <col style={{ width: "112px" }} />
                  <col style={{ width: "124px" }} />
                  <col style={{ width: "118px" }} />
                  <col style={{ width: "22px" }} />
                </colgroup>

                <tbody>
                  <tr className="h-[42px]">
                    {/* NOTE (under the first four columns) */}
                    <td colSpan={4} className="p-0 pr-3">
                      <div className="flex items-center gap-3">
                        <label
                          htmlFor="txtNote"
                          className="w-[32px] shrink-0 text-[14px] text-gray-600"
                        >
                          Note
                        </label>

                        <input
                          id="txtNote"
                          name="txtNote"
                          value={txtNote}
                          maxLength={100}
                          readOnly={chkPosted}
                          onChange={(event) => setTxtNote(event.target.value)}
                          className="input-style w-full min-w-0"
                        />
                      </div>
                    </td>

                    {/* TOTAL LABEL (under the Unit column) */}
                    <td className="p-0 pr-[4px]">
                      <div className="flex h-7.5 w-full items-center justify-center rounded border border-gray-300 bg-white text-[14px] text-[#344054]">
                        Total
                      </div>
                    </td>

                    {/* TOTAL QUANTITY (under the Qty. column) */}
                    <td className="p-0">
                      <input
                        id="txtTotalQty"
                        name="txtTotalQty"
                        value={formatQty(totalQty)}
                        readOnly
                        className="h-7.5 w-full min-w-0 rounded border border-gray-300 bg-white px-[2px] text-right text-[14px] text-[#344054] outline-none"
                      />
                    </td>

                    {/* nothing under Unit Cost */}
                    <td className="p-0" />

                    {/* TOTAL COST (under the Total Cost column) */}
                    <td className="p-0">
                      <input
                        id="txtTotalCost"
                        name="txtTotalCost"
                        value={formatAmount(total)}
                        readOnly
                        className="h-7.5 w-full min-w-0 rounded border border-gray-300 bg-white px-[2px] text-right text-[14px] text-[#344054] outline-none"
                      />
                    </td>

                    {/* nothing under the x */}
                    <td className="p-0" />
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* the "Do you want to delete ?" question */}
          {confirmDialog}
          {messageDialog}

          {/* the Print Preview (after Print) */}
          {preview && (
            <ReportPreview
              showClose={false}
              html={buildHtml(preview.report)}
              fileBase={preview.fileBase}
              onPrint={() => printBeginningStockReport(preview.report)}
              buildPdf={() => buildBeginningStockPdf(preview.report)}
              fetchExcel={fetchExcel}
              onClose={() => setPreview(null)}
            />
          )}

          {/* SAVED BY / LAST MODIFIED BY */}
          {txtUserInfo !== "" && (
            <table className="self-end border-collapse text-left text-[12px] text-gray-500">
              <tbody>
                {/* one row per line ("Created By : ..." / "Last Modified By : ..."), in
                three columns - label, colon, text - so the colons line up */}
                {txtUserInfo.split("\n").map((line) => {
                  const [label, ...rest] = line.split(" : ");

                  return (
                    <tr key={label}>
                      <td className="whitespace-nowrap pr-[4px]">{label}</td>
                      <td className="pr-[4px]">:</td>
                      <td className="whitespace-nowrap">{rest.join(" : ")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {/* ACTION BUTTONS - the same buttons and keys as the Payment screen (Ctrl+S, Ctrl+D, Ctrl+P, Alt+T) */}
          <div className="-mb-3">
            <TransactionActions
              actions={[
                {
                  id: chkSaved ? "btnModify" : "btnSave",
                  label: actionWord,
                  underlineIndex: 0,
                  onClick: handleSave,
                  disabled: !canSaveOrModify || saving || chkPosted,
                },
                {
                  id: "btnDelete",
                  label: "Delete",
                  underlineIndex: 0,
                  onClick: handleDelete,
                  disabled: !chkSaved || chkPosted || !perms.delete || saving,
                },
                {
                  id: "btnPrint",
                  label: "Print",
                  underlineIndex: 0,
                  onClick: handlePrint,
                  disabled: !chkSaved || !perms.print || saving,
                },
                {
                  id: "btnPost",
                  label: "Post",
                  underlineIndex: 1,
                  onClick: handlePost,
                  disabled: !chkSaved || chkPosted || !perms.post || saving,
                },
                {
                  id: "btnClear",
                  label: "Clear",
                  onClick: clearForm,
                },
              ]}
            />
          </div>

        </div>
      </main>
    </div>
  );
};

export default BeginningStockPage;