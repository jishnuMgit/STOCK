import { Play, X } from "lucide-react";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Select, {
  components,
  type DropdownIndicatorProps,
  type MenuListProps,
  type OptionProps,
  type SingleValue,
  type StylesConfig,
} from "react-select";
import { filterPairOption } from "../../../../components/PairSelect/pairSelectParts";
import { accountDropdownStyles } from "../../../../components/Transaction/Receipt/save/ReactSelectStyles";
import CommonTableSelect from "../../../../components/common/CommonTableSelect";
import { useScrollbarWidth } from "../../../../hooks/useScrollbarWidth";
import { useAdvanceAfterSelect } from "../../../../hooks/useAdvanceAfterSelect";
import { useCtrlShortcuts } from "../../../../hooks/useCtrlShortcuts";
import { useConfirmModal } from "../../../../hooks/useConfirmModal";
import { useGridCellFocus } from "../../../../hooks/useGridCellFocus";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import ReportPreview from "../../../../components/common/ReportPreview";
import { buildStockAdjustmentPdf } from "../../../../components/Transaction/StockAdjustment/StockAdjustmentPdf";
import {
  buildHtml,
  printStockAdjustmentReport,
  type PrintReport,
} from "../../../../components/Transaction/StockAdjustment/RptStockAdjustment";
import { deleteSuccessMessage } from "../../../../hooks/useDeleteToast";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import TransactionActions from "../../../../components/common/TransactionActions";
import AuditInfoRow from "../../../../components/common/AuditInfoRow";
import { useButtonPermissions } from "../../../../hooks/useButtonPermissions";
import { filterLabelOrValue } from "../../../../components/BranchSelect/branchSelectParts";
import { SELECT_FONT_FAMILY } from "../../../../components/sharecomponents/selectComponents";
import Header from "../../../../components/common/Header";
import { tryGetServerDate } from "../../../../utils/serverDate";
import { getDocTypeNo } from "../../../../utils/docTypeNo";

// ============================================================
// STOCK ADJUSTMENT (the old frmADJ)
//
// Corrects the stock of the Branch: each line either takes stock out (Qty. Out:
// damaged, lost ...) or puts stock in (Qty. In: found, surplus ...), never both.
// The Unit Cost is the branch's current cost (not typed) and the Total Cost of a
// line is (Qty. In - Qty. Out) x Unit Cost. The Entry No. is made by the server
// from the branch's ADJ setting. Out of Stock is only a warning (as in the old
// form); Post moves the stock and writes the two finance lines.
//
// Names follow the rule: state = element id/name = payload key = response key
// (lkpBranch, txtDocNo, dtpDate, txtNote, lkpItemID, txtQtyIn, txtQtyOut ...).
// ============================================================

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
  txtQtyIn: string;
  txtQtyOut: string;
  txtUnitCost: string;
  // what the branch has of the item (for the Out of Stock warning)
  txtStock: number | null;
  // the Sl.# the line had when it was loaded (null for a new line)
  txtOriginalSlNo: number | null;
}

// an item of the branch, as the server gives it
interface ItemRecord {
  lkpItemID: string;
  txtItemName: string;
  txtUnit: string;
}

// one saved adjustment in the Search list
interface FindRecord {
  txtDocNo: string;
  dtpDate: string | null;
  txtNote: string | null;
  txtTotalCost: string;
  chkPosted: boolean;
}

// dbo.tblmenu fmenuid of the Stock Adjustment page
const MENU_ID = "020104";

// the title of the question windows
const SCREEN_TITLE = "Stock Adjustment";
// the doc type of this screen's rows, for fdoctypeno
const DOC_TYPE = "ADJ";

// today as yyyy-mm-dd, in the user's own time
const todayLocal = () => new Date().toLocaleDateString("en-CA");

// The lists are the Receipt screen's Account ID / Account Name lists (components/Transaction/Receipt/save): 663 px wide, a grey
// header "ID | Name", rows of 30 px with a thin line between the two columns (ID 105 px, Name 558 px). The Item ID list is "ID |
// Name", the Item Name list "Name | ID".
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

// the line between the two columns: the Receipt style draws it on the ID cell only, so in the Name | ID list (Item Name box) it
// is moved to the Name cell - it must sit BETWEEN the two columns, as in the Beginning Stock list
const LIST_HEADER_DIVIDER = "1px solid #cccccc";
const LIST_ROW_DIVIDER = "1px solid #eeeeee";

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
// TABLE SELECT STYLES (the boxes inside the grid)
// ============================================================

const tableSelectStyles: StylesConfig<SelectOption, false> = {
  container: (base) => ({
    ...base,
    fontFamily: SELECT_FONT_FAMILY,
  }),

  control: (base) => ({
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

  indicatorSeparator: () => ({
    display: "none",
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
//   Item Name list: Name (the Item Name cell) | ID (a 185 px column that hangs out past the cell: long Item IDs show in full)
const ITEM_LIST_TOTAL = 663;
const ITEM_LIST_HANG_ID = 185;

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
  Array.from({ length: 12 }, (_, index) => ({
    id: index + 1,
    txtSlNo: index + 1,
    lkpItemID: null,
    lkpItemName: null,
    txtUnit: "",
    txtQtyIn: "",
    txtQtyOut: "",
    txtUnitCost: "",
    txtStock: null,
    txtOriginalSlNo: null,
  }));

// ============================================================
// COMPONENT
// ============================================================

const StockAdjustmentPage: React.FC = () => {
  // the Branch box: only the branches the user has a right to, with the user's
  // default branch selected when the page opens
  const [branchOptions, setBranchOptions] = useState<SelectOption[]>([]);
  const [lkpDefaultBranch, setLkpDefaultBranch] = useState<SelectOption | null>(null);
  const [lkpBranch, setLkpBranch] = useState<SelectOption | null>(null);

  // the Entry No. and its settings (from the branch's ADJ setting)
  const [txtDocNo, setTxtDocNo] = useState("");
  const [txtNextDocNo, setTxtNextDocNo] = useState("");
  // the Entry No. whose document was last loaded (or made by the page): leaving
  // the Entry No. box WITHOUT changing it must not load again - that would empty
  // the page
  const loadedDocNoRef = useRef("");

  // the page scroll before Clear: put back as soon as the empty form is drawn, so the grid stays where it was
  const scrollBeforeClearRef = useRef<{ el: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const saved = scrollBeforeClearRef.current;
    if (saved) {
      saved.el.scrollTop = saved.top;
      scrollBeforeClearRef.current = null;
    }
  });
  const [chkStrictSerial, setChkStrictSerial] = useState(false);

  const [dtpDate, setDtpDate] = useState(todayLocal);
  const [txtNote, setTxtNote] = useState("");
  const [rows, setRows] = useState<StockRow[]>(createInitialRows);
  const [activeRow, setActiveRow] = useState(0);

  const perms = useButtonPermissions(MENU_ID);
  // the common themed question window (the same as the Purchase Invoice screen)
  const { confirm, dialog: confirmDialog } = useConfirmModal();
  // the cell the cursor is in is outlined; a typed-in box has its text selected
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal(SCREEN_TITLE);

  // the branch list and the default branch have been loaded (the cursor can start)
  const [branchesLoaded, setBranchesLoaded] = useState(false);

  // the Print Preview (after Print): the report the server sent, and the branch and
  // Entry No. it was made for (the Excel file is made for the same ones)
  const [preview, setPreview] = useState<{
    report: PrintReport;
    lkpBranch: string;
    txtDocNo: string;
    fileBase: string;
  } | null>(null);

  // the items of the chosen branch (not blocked for it)
  const [items, setItems] = useState<ItemRecord[]>([]);

  // the saved document of the Entry No.
  //   chkSaved  = there is one (the button says Modify)
  //   chkPosted = it is posted: the page is locked, nothing can be changed
  const [chkSaved, setChkSaved] = useState(false);
  const [chkPosted, setChkPosted] = useState(false);
  // who saved / last modified the document and when ("ADMIN 12 Dec 2026 09:16:40"), shown as C.: / M.: (common/AuditInfoRow)
  const [audit, setAudit] = useState({ createdBy: "", modifiedBy: "" });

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

  // the Search list (the old Find): the saved adjustments of the branch
  const [chkFindOpen, setChkFindOpen] = useState(false);
  const [findRows, setFindRows] = useState<FindRecord[]>([]);
  const [txtFindFilter, setTxtFindFilter] = useState("");

  const api = import.meta.env.VITE_API_URL;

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
  })).sort((a, b) => a.label.localeCompare(b.label)), [items]);

  // a box's value must be the very object that is in its list, or the list cannot find it and opens at the top
  const itemIdByValue = useMemo(() => new Map(itemOptions.map((option) => [option.value, option])), [itemOptions]);
  const itemNameByValue = useMemo(() => new Map(itemNameOptions.map((option) => [option.value, option])), [itemNameOptions]);

  // ----------------------------------------------------------
  // LOAD THE BRANCHES once
  // ----------------------------------------------------------

  useEffect(() => {
    const loadBranches = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getBranchList: no PstrCoID in localStorage");
          return;
        }

        const response = await fetch(
          `${api}/StockAdjustment/getBranchList?PstrCoID=${PstrCoID}`,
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
          options.find((option) => option.value === result.lkpDefaultBranch) ?? null;

        setBranchOptions(options);
        setLkpDefaultBranch(initial);
        setLkpBranch(initial);
      } catch (error) {
        console.error("loadBranches (stock adjustment) error:", error);
        notify.error(
          `Stock Adjustment load error: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        setBranchesLoaded(true);
      }
    };

    loadBranches();
  }, []);

  // where the cursor starts: Entry No. when a branch is already chosen (the user's
  // default branch), else the Branch box
  useInitialFocus(branchesLoaded, lkpBranch ? "txtDocNo" : "lkpBranch");

  // ----------------------------------------------------------
  // THE DOCUMENT STATE, emptied (the old ClearMe): the grid, the note and the
  // saved-by line; the button says Save again
  // ----------------------------------------------------------

  const resetDocument = () => {
    setRows(createInitialRows());
    setActiveRow(0);
    setTxtNote("");
    setAudit({ createdBy: "", modifiedBy: "" });
    setChkSaved(false);
    setChkPosted(false);
  };

  // ----------------------------------------------------------
  // THE NEXT ENTRY NO. of the branch (the old GetNextDocNo)
  // ----------------------------------------------------------

  const loadNextDocNo = async (branchValue: string) => {
    try {
      const PstrCoID = localStorage.getItem("PstrCoID");
      const PstrYear = localStorage.getItem("PstrYear");

      if (!PstrCoID || !PstrYear) return;

      const response = await fetch(
        `${api}/StockAdjustment/getNextDocNo?PstrCoID=${PstrCoID}&PstrYear=${PstrYear}&lkpBranch=${encodeURIComponent(branchValue)}`,
        { credentials: "include" },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        setTxtDocNo("");
        setTxtNextDocNo("");
        notify.error(result.message || "The next Entry No. could not be made");
        return;
      }

      setTxtDocNo(result.txtDocNo);
      setTxtNextDocNo(result.txtDocNo);
      loadedDocNoRef.current = result.txtDocNo;
      setChkStrictSerial(Boolean(result.chkStrictSerial));
    } catch (error) {
      console.error("getNextDocNo error:", error);
      notify.error("Cannot connect to Stock Adjustment API.");
    }
  };

  // ----------------------------------------------------------
  // THE SAVED DOCUMENT of an Entry No. (the old txtDocNo_Leave): a saved one
  // fills the page and the button says Modify; none leaves the page ready to Save
  // ----------------------------------------------------------

  const loadDocument = async (
    branchValue: string,
    docNo: string,
    loadedItems: ItemRecord[] = items,
  ) => {
    try {
      const PstrCoID = localStorage.getItem("PstrCoID");
      const PstrYear = localStorage.getItem("PstrYear");

      if (!PstrCoID || !PstrYear || docNo.trim() === "") return;

      loadedDocNoRef.current = docNo.trim();

      const response = await fetch(
        `${api}/StockAdjustment/getStockAdjustment?PstrCoID=${PstrCoID}&PstrYear=${PstrYear}&lkpBranch=${encodeURIComponent(branchValue)}&txtDocNo=${encodeURIComponent(docNo.trim())}`,
        { credentials: "include" },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Failed to load the Stock Adjustment");
        return;
      }

      if (!result.chkSaved) {
        // a number with no document: ready to Save (the old "Strictly Serial" warning)
        resetDocument();

        if (chkStrictSerial && docNo.trim() !== txtNextDocNo) {
          notify.warning("Entry No. should be Strictly Serial.");
        }

        return;
      }

      // both quantities are shown with 3 decimals, the one that is not used as 0.000 (as on the print)
      const showQty = (value: string) => Number(value || 0).toFixed(3);

      const savedRows: StockRow[] = (result.data || []).map(
        (
          line: {
            txtSlNo: number;
            lkpItemID: string;
            txtUnit: string | null;
            txtQtyIn: string;
            txtQtyOut: string;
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
            txtQtyIn: showQty(line.txtQtyIn),
            txtQtyOut: showQty(line.txtQtyOut),
            txtUnitCost: Number(line.txtUnitCost).toFixed(4),
            txtStock: null,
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

      setRows([...savedRows, ...blankRows]);
      setActiveRow(0);
      setChkSaved(true);
      setChkPosted(Boolean(result.chkPosted));
      setDtpDate(result.header?.dtpDate || todayLocal());
      setTxtNote(result.header?.txtNote ?? "");

      // "C.: X date / M.: Y date" (the old form's Created By / Last Modified By)
      const header = result.header;

      setAudit({
        createdBy: header?.txtSavedBy ? `${header.txtSavedBy} ${header.txtSavedOn ?? ""}`.trim() : "",
        modifiedBy: header?.txtModifiedBy ? `${header.txtModifiedBy} ${header.txtModifiedOn ?? ""}`.trim() : "",
      });
    } catch (error) {
      console.error("getStockAdjustment error:", error);
      notify.error(
        `Stock Adjustment load error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  // ----------------------------------------------------------
  // THE BRANCH CHANGED: its items, its next Entry No., an empty document (or,
  // coming back from the print page, the adjustment that was printed)
  // ----------------------------------------------------------

  useEffect(() => {
    if (!lkpBranch) {
      setItems([]);
      resetDocument();
      setTxtDocNo("");
      setTxtNextDocNo("");
      return;
    }

    let cancelled = false;

    const loadBranch = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) return;

        const response = await fetch(
          `${api}/StockAdjustment/getItemList?PstrCoID=${PstrCoID}&lkpBranch=${encodeURIComponent(lkpBranch.value)}`,
          { credentials: "include" },
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(`getItemList failed: ${result.message}`);
          return;
        }

        if (cancelled) return;

        const loadedItems: ItemRecord[] = (result.data || []).map(
          (row: {
            lkpItemID: string;
            txtItemName: string | null;
            txtUnit: string | null;
          }) => ({
            lkpItemID: row.lkpItemID,
            txtItemName: row.txtItemName ?? row.lkpItemID,
            txtUnit: row.txtUnit ?? "",
          }),
        );

        setItems(loadedItems);
        resetDocument();
        await loadNextDocNo(lkpBranch.value);
      } catch (error) {
        console.error("loadBranch (stock adjustment) error:", error);
        notify.error(
          `Stock Adjustment load error: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };

    loadBranch();

    return () => {
      cancelled = true;
    };
  }, [lkpBranch]);

  // ----------------------------------------------------------
  // THE STOCK AND COST OF AN ITEM (the old GetItemStock / GetUnitCost): the
  // Unit Cost of the row is filled from it. An item with no stock is accepted
  // (it may be adjusted IN); only a Qty. Out above the stock is warned about.
  // ----------------------------------------------------------

  const lookUpItem = async (itemId: string): Promise<{ stock: number; unitCost: number } | null> => {
    try {
      const PstrCoID = localStorage.getItem("PstrCoID");
      const PstrYear = localStorage.getItem("PstrYear");

      if (!PstrCoID || !PstrYear || !lkpBranch) return null;

      const response = await fetch(
        `${api}/StockAdjustment/getItemStock?PstrCoID=${PstrCoID}&PstrYear=${PstrYear}&lkpBranch=${encodeURIComponent(lkpBranch.value)}&lkpItemID=${encodeURIComponent(itemId)}&txtDocNo=${encodeURIComponent(txtDocNo.trim())}`,
        { credentials: "include" },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Failed to load the stock of the item");
        return null;
      }

      return { stock: Number(result.txtStock), unitCost: Number(result.txtUnitCost) };
    } catch (error) {
      console.error("getItemStock error:", error);
      notify.error("Cannot connect to Stock Adjustment API.");
      return null;
    }
  };

  const fetchItemStock = async (rowId: number, itemId: string) => {
    const found = await lookUpItem(itemId);

    if (!found) return;

    setRows((previous) =>
      previous.map((row) =>
        row.id === rowId
          ? { ...row, txtStock: found.stock, txtUnitCost: found.unitCost.toFixed(4) }
          : row,
      ),
    );
  };

  // ----------------------------------------------------------
  // UPDATE ROW
  // ----------------------------------------------------------

  const updateRow = (
    rowIndex: number,
    field: keyof StockRow,
    value: string | number | SelectOption | null,
  ) => {
    setRows((previous) =>
      previous.map((row, index) => {
        if (index !== rowIndex) return row;

        const updated = { ...row, [field]: value } as StockRow;

        // Keep Item ID and Item Name synchronized.
        if (field === "lkpItemID") {
          const selected = value as SelectOption | null;

          updated.lkpItemName = selected
            ? itemNameOptions.find((option) => option.value === selected.value) ??
            null
            : null;
        }

        if (field === "lkpItemName") {
          const selected = value as SelectOption | null;

          updated.lkpItemID = selected
            ? itemOptions.find((option) => option.value === selected.value) ?? null
            : null;
        }

        // the unit comes from the item; clearing the item clears the whole row,
        // as the old form's ClearRow
        if (field === "lkpItemID" || field === "lkpItemName") {
          const selected = value as SelectOption | null;
          const item = selected
            ? items.find((entry) => entry.lkpItemID === selected.value)
            : undefined;

          updated.txtUnit = item?.txtUnit ?? "";
          updated.txtStock = null;

          if (!selected) {
            updated.txtQtyIn = "";
            updated.txtQtyOut = "";
            updated.txtUnitCost = "";
          }
        }

        return updated;
      }),
    );
  };

  // an item was chosen in a row: the stock and the cost of it are looked up
  const pickItem = (
    rowIndex: number,
    field: "lkpItemID" | "lkpItemName",
    option: SelectOption | null,
  ) => {
    const duplicate =
      option !== null &&
      rows.some(
        (row, index) => index !== rowIndex && row.lkpItemID?.value === option.value,
      );

    // the old "Item already exists !": the row is cleared
    if (duplicate) {
      notify.warning("Item already exists !");
      updateRow(rowIndex, "lkpItemID", null);
      return;
    }

    updateRow(rowIndex, field, option);

    if (option) {
      fetchItemStock(rows[rowIndex].id, option.value);

      // Enter / Tab / click picked it: on to Qty. In
      advanceAfterPick(`lkpItemID-${rowIndex}`, [`lkpItemName-${rowIndex}`]);
    }
  };

  // ----------------------------------------------------------
  // QUANTITIES
  // ----------------------------------------------------------

  const updateQty = (
    rowIndex: number,
    field: "txtQtyIn" | "txtQtyOut",
    value: string,
  ) => {
    updateRow(rowIndex, field, value);
  };

  // on leaving Qty. In: 3 decimals
  const showQtyIn = (rowIndex: number, value: string) => {
    if (value === "" || Number.isNaN(Number(value))) return;

    updateRow(rowIndex, "txtQtyIn", Number(value).toFixed(3));

    // a line has Qty. In OR Qty. Out: the one that is not used shows 0.000
    if (Number(value) !== 0 && rows[rowIndex].txtQtyOut === "") updateRow(rowIndex, "txtQtyOut", "0.000");
  };

  // on leaving Qty. Out: 3 decimals, and the old "Out Of Stock" warning (only a
  // warning - the server checks again at Post)
  const showQtyOut = async (rowIndex: number, value: string) => {
    if (value === "" || Number.isNaN(Number(value))) return;

    const qty = Number(value);
    const row = rows[rowIndex];

    updateRow(rowIndex, "txtQtyOut", qty.toFixed(3));

    // a line has Qty. In OR Qty. Out: the one that is not used shows 0.000
    if (qty !== 0 && row.txtQtyIn === "") updateRow(rowIndex, "txtQtyIn", "0.000");

    if (qty <= 0 || !row.lkpItemID) return;

    let stock = row.txtStock;

    // a saved row has not been looked up yet
    if (stock === null) {
      const found = await lookUpItem(row.lkpItemID.value);

      stock = found ? found.stock : null;

      if (found) {
        setRows((previous) =>
          previous.map((entry) =>
            entry.id === row.id ? { ...entry, txtStock: found.stock } : entry,
          ),
        );
      }
    }

    if (stock !== null && qty > stock) {
      notify.warning("Out Of Stock");
    }
  };

  // ----------------------------------------------------------
  // AMOUNT CALCULATIONS: (Qty. In - Qty. Out) x Unit Cost, so a line that takes
  // stock out is negative
  // ----------------------------------------------------------

  const getTotalCost = (row: StockRow) => {
    const qtyIn = Number(row.txtQtyIn) || 0;
    const qtyOut = Number(row.txtQtyOut) || 0;
    const cost = Number(row.txtUnitCost) || 0;

    return (qtyIn - qtyOut) * cost;
  };

  const total = useMemo(
    () => rows.reduce((sum, row) => sum + getTotalCost(row), 0),
    [rows],
  );

  const totalQtyIn = useMemo(
    () => rows.reduce((sum, row) => sum + (Number(row.txtQtyIn) || 0), 0),
    [rows],
  );

  const totalQtyOut = useMemo(
    () => rows.reduce((sum, row) => sum + (Number(row.txtQtyOut) || 0), 0),
    [rows],
  );

  // Qty = 3 decimals, Unit Cost and Total Cost = 4 decimals (the columns)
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
        id: previous.length ? Math.max(...previous.map((row) => row.id)) + 1 : 1,
        txtSlNo: previous.length + 1,
        lkpItemID: null,
        lkpItemName: null,
        txtUnit: "",
        txtQtyIn: "",
        txtQtyOut: "",
        txtUnitCost: "",
        txtStock: null,
        txtOriginalSlNo: null,
      },
    ]);
  };

  // ----------------------------------------------------------
  // CLEAR (the old cmdCancel): the page is emptied and the next Entry No. shown
  // ----------------------------------------------------------

  const clearForm = () => {
    const shell = document.querySelector<HTMLElement>(".app-shell-main");
    scrollBeforeClearRef.current = shell ? { el: shell, top: shell.scrollTop } : null;

    resetDocument();
    setDtpDate(todayLocal());

    if (lkpBranch) {
      loadNextDocNo(lkpBranch.value);
    } else {
      setLkpBranch(lkpDefaultBranch);
    }

    // the cursor goes where it started: Entry No. when a branch is chosen, else Branch
    window.setTimeout(
      () =>
        document
          .getElementById(lkpBranch || lkpDefaultBranch ? "txtDocNo" : "lkpBranch")
          ?.focus({ preventScroll: true }), // the page does not scroll to it
      0,
    );
  };

  // ----------------------------------------------------------
  // KEYBOARD NAVIGATION: Enter in Qty. In or in Qty. Out goes to the next row's Item ID (a new
  // row after the last one). Qty. Out is reached with Tab or the mouse.
  // ----------------------------------------------------------

  const goToNextRow = (rowIndex: number) => {
    if (rowIndex < rows.length - 1) {
      setActiveRow(rowIndex + 1);
      document.getElementById(`lkpItemID-${rowIndex + 1}`)?.focus();
    } else {
      addRow();

      window.setTimeout(() => {
        document.getElementById(`lkpItemID-${rowIndex + 1}`)?.focus();
      }, 0);
    }
  };

  const handleQtyKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
  ) => {
    if (event.key !== "Enter") return;

    event.preventDefault();
    goToNextRow(rowIndex);
  };

  // ----------------------------------------------------------
  // SAVE / MODIFY
  //
  // The one button: Save for a new Entry No., Modify once it has a document. The
  // rules are the old form's (checked here for a quick answer and again by the
  // server, which is the one that counts).
  // ----------------------------------------------------------

  const actionWord = chkSaved ? "Modify" : "Save";
  const canSaveOrModify = chkSaved ? perms.modify : perms.save;

  const handleSave = async () => {
    if (saving) return;

    if (chkPosted) {
      notify.warning("This Stock Adjustment is already posted and cannot be modified.");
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
      notify.warning("Please select 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    if (txtDocNo.trim() === "") {
      notify.warning("Please enter 'Entry No'");
      document.getElementById("txtDocNo")?.focus();
      return;
    }

    if (!dtpDate) {
      notify.warning("Please enter 'Date'");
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

    for (const { row, index } of filledRows) {
      const qtyIn = Number(row.txtQtyIn) || 0;
      const qtyOut = Number(row.txtQtyOut) || 0;

      // the old ValidateGrid: either Qty. Out or Qty. In
      if (qtyIn !== 0 && qtyOut !== 0) {
        notify.warning(
          `Line ${index + 1} - Please input either 'Qty. In' or 'Qty. Out'`,
        );
        document.getElementById(`txtQtyOut-${index}`)?.focus();
        return;
      }

      if (qtyIn === 0 && qtyOut === 0) {
        notify.warning(`Line ${index + 1} - Please enter 'Qty. In' or 'Qty. Out'`);
        document.getElementById(`txtQtyIn-${index}`)?.focus();
        return;
      }
    }

    setSaving(true);

    try {
      // the time of the save: the database server's clock (the common /datetime/server-date), written on every row
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(`${api}/StockAdjustment/saveStockAdjustment`, {
        method: "POST",
        credentials: "include", // the server checks the session and the rights
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          PstrCoID,
          PstrYear,
          lkpBranch: lkpBranch.value,
          txtDocNo: txtDocNo.trim(),
          dtpDate,
          dtpServerDate,
          // stored as fdoctypeno, as on Receipt
          txtDocTypeNo: getDocTypeNo(DOC_TYPE, txtDocNo),
          txtNote,
          chkSaved,
          rows: filledRows.map(({ row, index }) => ({
            txtGridRow: index, // where the row sits in the grid (for the focus)
            lkpItemID: (row.lkpItemID as SelectOption).value,
            txtQtyIn: row.txtQtyIn,
            txtQtyOut: row.txtQtyOut,
            txtUnitCost: row.txtUnitCost,
            txtOriginalSlNo: row.txtOriginalSlNo,
          })),
        }),
      });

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

      notify.success(result.message || (chkSaved ? "Modified" : "Saved"), async () => {
        // as the old form: the page is emptied and the next Entry No. shown - after OK
        resetDocument();
        setDtpDate(todayLocal());
        await loadNextDocNo(lkpBranch.value);
      });

    } catch (error) {
      console.error("saveStockAdjustment error:", error);
      notify.error("Cannot connect to Stock Adjustment API.");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // DELETE
  //
  // The whole adjustment (the old cmdDelete): it needs the Delete right, there
  // must be a saved adjustment, a posted one is locked, and the old question
  // comes first. The server checks the same again.
  // ----------------------------------------------------------

  const handleDelete = async () => {
    if (saving) return;

    if (!chkSaved) {
      notify.warning("There is no Stock Adjustment to delete.");
      return;
    }

    if (chkPosted) {
      notify.warning("This Stock Adjustment is already posted and cannot be deleted.");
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
      notify.warning("Please select 'Branch'");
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
      const response = await fetch(`${api}/StockAdjustment/deleteStockAdjustment`, {
        method: "DELETE",
        credentials: "include", // the server checks the session and the rights
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          PstrCoID,
          PstrYear,
          lkpBranch: lkpBranch.value,
          txtDocNo: txtDocNo.trim(),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Stock Adjustment could not be deleted");

        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      // the common message of a delete (hooks/useDeleteToast.ts, the same on every screen), then the page is emptied
      notify.success(deleteSuccessMessage(SCREEN_TITLE), async () => {
        // as the old form: the page is emptied and the next Entry No. shown - after OK
        resetDocument();
        setDtpDate(todayLocal());
        await loadNextDocNo(lkpBranch.value);
      });

    } catch (error) {
      console.error("deleteStockAdjustment error:", error);
      notify.error("Cannot connect to Stock Adjustment API.");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // DELETE A ROW (the x of a row): asks first. A line that is saved goes from the
  // database at once, with "Stock Adjustment deleted successfully" (the last saved line
  // takes the whole adjustment with it); a line that was never saved only leaves the
  // grid. The cursor goes back to the row's Item ID.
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
        const response = await fetch(`${api}/StockAdjustment/deleteStockAdjustmentLine`, {
          method: "DELETE",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID: localStorage.getItem("PstrCoID"),
            PstrYear: localStorage.getItem("PstrYear"),
            lkpBranch: lkpBranch.value,
            txtDocNo: txtDocNo.trim(),
            txtSlNo: row.txtOriginalSlNo,
          }),
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "The line could not be deleted");
          return;
        }

        // the common message of a delete (hooks/useDeleteToast.ts, the same on every screen), then the line leaves the grid
        // the last line took the whole adjustment with it: the page starts again (after OK)
        notify.success(deleteSuccessMessage(SCREEN_TITLE), () => {
          if (result.chkDocumentDeleted) clearForm();
        });
        if (result.chkDocumentDeleted) {
          return;
        }
      } catch (error) {
        console.error("deleteStockAdjustmentLine error:", error);
        notify.error("Cannot connect to Stock Adjustment API.");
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
          txtQtyIn: "",
          txtQtyOut: "",
          txtUnitCost: "",
          txtStock: null,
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

  // ----------------------------------------------------------
  // POST
  //
  // The saved Stock Adjustment goes into the stock (the old cmdPost): the stock
  // moves, the two finance lines are written and the page locks. It needs the
  // Post right, a saved adjustment that is not posted yet, and the old question
  // first. The server checks the same again, and also that the branch has its
  // posting accounts, enough POSTED stock for a line taking stock out, and a
  // unit cost for every line.
  // ----------------------------------------------------------

  const handlePost = async () => {
    if (saving) return;

    if (!lkpBranch) {
      notify.warning("Please select 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    if (txtDocNo.trim() === "") {
      notify.warning("Please enter 'Entry No'");
      document.getElementById("txtDocNo")?.focus();
      return;
    }

    if (!chkSaved) {
      notify.warning("Stock Adjustment not found");
      return;
    }

    if (chkPosted) {
      notify.warning("This Stock Adjustment is already posted.");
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

      const response = await fetch(`${api}/StockAdjustment/postStockAdjustment`, {
        method: "POST",
        credentials: "include", // the server checks the session and the rights
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          PstrCoID,
          PstrYear,
          lkpBranch: lkpBranch.value,
          txtDocNo: txtDocNo.trim(),
          dtpServerDate,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Stock Adjustment Not Posted");

        // the backend names the box that failed - same name as the element id
        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      notify.success(result.message || "Stock Adjustment Posted", async () => {
        // as the old form: the page is emptied and the next Entry No. shown - after OK
        resetDocument();
        setDtpDate(todayLocal());
        await loadNextDocNo(lkpBranch.value);
      });

    } catch (error) {
      console.error("postStockAdjustment error:", error);
      notify.error("Cannot connect to Stock Adjustment API.");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // PRINT
  //
  // The saved Stock Adjustment is printed (the old cmdPrint): it needs the Print
  // right and there must be a saved adjustment. The server sends the report and the
  // Print Preview opens (Print = the browser's print window, Download = Excel / PDF).
  // ----------------------------------------------------------

  // the body of the Print and Excel requests: the branch and the Entry No.
  const printBody = (branch: string, docNo: string) =>
    JSON.stringify({
      PstrCoID: localStorage.getItem("PstrCoID"),
      PstrYear: localStorage.getItem("PstrYear"),
      lkpBranch: branch,
      txtDocNo: docNo,
    });

  const handlePrint = async () => {
    if (saving || preview) return;

    if (!lkpBranch) {
      notify.warning("Please select 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    if (txtDocNo.trim() === "") {
      notify.warning("Please enter 'Entry No'");
      document.getElementById("txtDocNo")?.focus();
      return;
    }

    if (!chkSaved) {
      notify.warning("Stock Adjustment not found");
      return;
    }

    if (!perms.print) {
      notify.error("You do not have permission to Print.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(`${api}/StockAdjustment/printStockAdjustment`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: printBody(lkpBranch.value, txtDocNo.trim()),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "The Stock Adjustment could not be printed.");
        return;
      }

      setPreview({
        report: { ...result.header, rows: result.data || [] },
        lkpBranch: lkpBranch.value,
        txtDocNo: txtDocNo.trim(),
        // the downloaded file is "ADJ <Entry No.>" (only characters a file name cannot hold are
        // replaced)
        fileBase: `ADJ ${txtDocNo.trim().replace(/[\\/:*?"<>|]/g, "_")}`,
      });
    } catch (error) {
      console.error("printStockAdjustment error:", error);
      notify.error("Cannot connect to Stock Adjustment API.");
    } finally {
      setSaving(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    const response = await fetch(`${api}/StockAdjustment/downloadStockAdjustmentExcel`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: printBody(preview.lkpBranch, preview.txtDocNo),
    });

    // an error comes back as JSON, the file as a blob
    if (!response.ok) {
      let message = "Could not create the Excel file";

      try {
        const result = await response.json();
        message = result.message || message;
      } catch {
        message =
          response.status === 404
            ? "Excel is not available: the downloadStockAdjustmentExcel route was not found (404)"
            : `Could not create the Excel file (error ${response.status})`;
      }

      notify.error(message);
      return null;
    }

    return response.blob();
  };

  // ----------------------------------------------------------
  // SEARCH (the old Find button): the saved adjustments of the branch in the
  // login year, newest first; picking one loads it as if its Entry No. had been
  // typed
  // ----------------------------------------------------------

  const handleSearch = async () => {
    if (saving) return;

    if (!lkpBranch) {
      notify.warning("Please select 'Branch'");
      document.getElementById("lkpBranch")?.focus();
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");

    if (!PstrCoID || !PstrYear) {
      notify.error("Company ID / Year not found. Please log in again.");
      return;
    }

    try {
      const response = await fetch(
        `${api}/StockAdjustment/getFindList?PstrCoID=${PstrCoID}&PstrYear=${PstrYear}&lkpBranch=${encodeURIComponent(lkpBranch.value)}`,
        { credentials: "include" },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Failed to load the Stock Adjustment list");
        return;
      }

      setFindRows(result.data || []);
      setTxtFindFilter("");
      setChkFindOpen(true);
    } catch (error) {
      console.error("getFindList error:", error);
      notify.error("Cannot connect to Stock Adjustment API.");
    }
  };

  const pickFound = (found: FindRecord) => {
    setChkFindOpen(false);

    if (!lkpBranch) return;

    setTxtDocNo(found.txtDocNo);
    loadDocument(lkpBranch.value, found.txtDocNo);
    document.getElementById("dtpDate")?.focus();
  };

  const visibleFindRows = findRows.filter((found) => {
    const filter = txtFindFilter.trim().toLowerCase();

    if (filter === "") return true;

    return (
      found.txtDocNo.toLowerCase().includes(filter) ||
      (found.txtNote ?? "").toLowerCase().includes(filter) ||
      (found.dtpDate ?? "").includes(filter)
    );
  });

  // Esc closes the Search list
  const windowActive = useWindowActiveRef();
  useEffect(() => {
    if (!chkFindOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (event.key === "Escape") setChkFindOpen(false);
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [chkFindOpen]);

  // The keys of the Payment screen: Ctrl+S Save (new) or Modify (saved), Ctrl+F Find, Ctrl+D Delete, Ctrl+P Print.
  // With the Print Preview open only Ctrl+P works: it prints the report that is shown (Save, Find and Delete are off).
  useCtrlShortcuts(
    preview
      ? { p: () => printStockAdjustmentReport(preview.report) }
      : { s: handleSave, f: handleSearch, d: handleDelete, p: handlePrint, o: handlePost }
  );

  // ==========================================================
  // JSX
  // ==========================================================

  return (
    <div className="pt-6 flex min-h-full w-full justify-center px-3 pb-5">
      {/* the right (up / down) scroll bar stays; the bottom one is hidden, Shift + wheel and the touch pad still scroll sideways */}
      <style>{`
        /* the right bar: the grey rounded bar with the arrows (height 0 = no bottom bar) */
        .app-shell-main::-webkit-scrollbar { width: 15px; height: 0; }
        .app-shell-main::-webkit-scrollbar-track { background: #f5f5f5; }
        .app-shell-main::-webkit-scrollbar-thumb { background: #858585; border: 4px solid transparent; border-radius: 999px; background-clip: content-box; }
        .app-shell-main::-webkit-scrollbar-thumb:hover { background: #5f5f5f; background-clip: content-box; }
        .app-shell-main::-webkit-scrollbar-button:vertical:single-button { height: 15px; background-color: #f5f5f5; background-repeat: no-repeat; background-position: center; }
        .app-shell-main::-webkit-scrollbar-button:vertical:start:decrement { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='15' height='15'%3E%3Cpath d='M4 9.5 7.5 6 11 9.5' fill='none' stroke='%23505050' stroke-width='1.6'/%3E%3C/svg%3E"); }
        .app-shell-main::-webkit-scrollbar-button:vertical:end:increment { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='15' height='15'%3E%3Cpath d='M4 6 7.5 9.5 11 6' fill='none' stroke='%23505050' stroke-width='1.6'/%3E%3C/svg%3E"); }
      `}</style>
      <main className="flex h-fit w-full max-w-300 flex-col overflow-hidden border border-gray-400 bg-white text-[12px] text-slate-700">

        {/* TITLE BAR */}
        <Header Name="Stock Adjustment" />

      {/* FORM BODY */}
      <div className="mb-[12px] flex min-h-0 flex-1 flex-col px-[12px] pb-[12px] pt-3">

          {/* HEADER FORM: Branch, Entry No., Date */}
          <section className="mb-2 flex h-[30px] bg-white shrink-0 items-center justify-between gap-8">

            {/* Branch: starts at the left edge of the grid */}
            <div className="flex min-w-0 items-center gap-2">
              <label htmlFor="lkpBranch" className="shrink-0 text-[14px] whitespace-nowrap text-gray-600">
                Branch :
              </label>

              <div className="w-62.5 max-w-full" onKeyDown={(event) => advanceOnEnter(event)}>
                <CommonTableSelect
                  inputId="lkpBranch"
                  options={branchOptions}
                  value={lkpBranch}
                  onChange={(option) => {
                    setLkpBranch(option);

                    // a branch chosen: on to Entry No.
                    if (option) {
                      window.setTimeout(
                        () => document.getElementById("txtDocNo")?.focus(),
                        0,
                      );
                    }
                  }}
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

            {/* Entry No. */}
            <div className="flex shrink-0 items-center gap-2">
              <label htmlFor="txtDocNo" className="text-[14px] text-gray-600">
                Entry No. :
              </label>

              <input
                id="txtDocNo"
                name="txtDocNo"
                value={txtDocNo}
                maxLength={14}
                onChange={(event) => setTxtDocNo(event.target.value)}
                onBlur={() => {
                  if (
                    lkpBranch &&
                    txtDocNo.trim() !== "" &&
                    txtDocNo.trim() !== loadedDocNoRef.current
                  ) {
                    loadDocument(lkpBranch.value, txtDocNo);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    (event.target as HTMLInputElement).blur();
                    document.getElementById("dtpDate")?.focus();
                  }
                }}
                className="input-style w-[150px]"
              />
            </div>

            {/* Date */}
            <div className="flex shrink-0 items-center gap-2">
              <label htmlFor="dtpDate" className="text-[14px] text-gray-600">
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
              className="customer-table-scroll h-[367px] shrink-0 overflow-auto border border-[#bfe8d0]"
            >
              <table className="customer-table-scroll w-full min-w-[900px] table-fixed border-collapse border border-[#bfe8d0]">
                <colgroup>
                  <col style={{ width: "17px" }} />
                  <col style={{ width: "43px" }} />
                  <col style={{ width: "170px" }} />
                  <col style={{ width: "auto" }} />
                  <col style={{ width: "45px" }} />
                  <col style={{ width: "80px" }} />
                  <col style={{ width: "80px" }} />
                  <col style={{ width: "95px" }} />
                  <col style={{ width: "113px" }} />
                  <col style={{ width: "22px" }} />
                </colgroup>

                <thead className="sticky top-0 z-10 bg-[#edf9f2]">
                  <tr className="h-7 text-left text-[12px] text-[#344054]">
                    <th className="border border-[#bfe8d0] px-1 font-medium"></th>
                    <th className="border border-[#bfe8d0] px-1 text-center font-medium">Line</th>
                    <th className="border border-[#bfe8d0] px-2 font-medium">Item ID</th>
                    <th className="border border-[#bfe8d0] px-2 font-medium">Item Name</th>
                    <th className="border border-[#bfe8d0] px-2 font-medium">Unit</th>
                    <th className="border border-[#bfe8d0] pr-[2px] pl-2 text-right font-medium">Qty. In</th>
                    <th className="border border-[#bfe8d0] pr-[2px] pl-2 text-right font-medium">Qty. Out</th>
                    <th className="border border-[#bfe8d0] pr-[2px] pl-2 text-right font-medium">Unit Cost</th>
                    <th className="border border-[#bfe8d0] pr-[2px] pl-2 text-right font-medium">Total Cost</th>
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
                      className={`h-7 text-[12px] ${activeRow === index ? "bg-[#f9fffc]" : "bg-white"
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
                          onChange={(option: SingleValue<SelectOption>) =>
                            pickItem(index, "lkpItemID", option)
                          }
                          styles={itemIdListStyles}
                          onMenuOpen={() => measureCell(`lkpItemID-${index}`, setIdCellWidth)}
                          components={itemIdComponents}
                          filterOption={filterPairOption}
                          noOptionsMessage={() => "No Item Found"}
                          isSearchable
                          isClearable={false}
                          isDisabled={chkPosted}
                          placeholder=""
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
                          onChange={(option: SingleValue<SelectOption>) =>
                            pickItem(index, "lkpItemName", option)
                          }
                          styles={itemNameListStyles}
                          onMenuOpen={() => measureCell(`lkpItemName-${index}`, setNameCellWidth)}
                          components={itemNameComponents}
                          filterOption={filterPairOption}
                          noOptionsMessage={() => "No Item Found"}
                          isSearchable
                          isClearable={false}
                          isDisabled={chkPosted}
                          placeholder=""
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
                          className="h-[26px] w-full bg-transparent px-2 outline-none"
                        />
                      </td>

                      {/* QTY. IN */}
                      <td className={`border border-[#bfe8d0] p-0 ${cellFocusClass}`}>
                        <input
                          id={`txtQtyIn-${index}`}
                          name="txtQtyIn"
                          type="number"
                          min="0"
                          step="0.001"
                          value={row.txtQtyIn}
                          readOnly={chkPosted}
                          onChange={(event) => updateQty(index, "txtQtyIn", event.target.value)}
                          onFocus={selectOnFocus}
                          onBlur={(event) => showQtyIn(index, event.target.value)}
                          onKeyDown={(event) => handleQtyKeyDown(event, index)}
                          className="number-no-spinner h-[26px] w-full bg-transparent pr-[2px] pl-2 text-right outline-none focus:bg-[#f1f8ff]"
                        />
                      </td>

                      {/* QTY. OUT */}
                      <td className={`border border-[#bfe8d0] p-0 ${cellFocusClass}`}>
                        <input
                          id={`txtQtyOut-${index}`}
                          name="txtQtyOut"
                          type="number"
                          min="0"
                          step="0.001"
                          value={row.txtQtyOut}
                          readOnly={chkPosted}
                          onChange={(event) => updateQty(index, "txtQtyOut", event.target.value)}
                          onFocus={selectOnFocus}
                          onBlur={(event) => showQtyOut(index, event.target.value)}
                          onKeyDown={(event) => handleQtyKeyDown(event, index)}
                          className="number-no-spinner h-[26px] w-full bg-transparent pr-[2px] pl-2 text-right outline-none focus:bg-[#f1f8ff]"
                        />
                      </td>

                      {/* UNIT COST (the branch's cost - not typed) */}
                      <td className="border border-[#bfe8d0] p-0">
                        <input
                          id={`txtUnitCost-${index}`}
                          name="txtUnitCost"
                          value={row.txtUnitCost}
                          readOnly
                          className="h-[26px] w-full bg-transparent pr-[2px] pl-2 text-right outline-none"
                        />
                      </td>

                      {/* TOTAL COST: (Qty. In - Qty. Out) x Unit Cost */}
                      <td className="border border-[#bfe8d0] p-0">
                        <input
                          id={`txtTotalCost-${index}`}
                          name="txtTotalCost"
                          value={
                            row.txtQtyIn !== "" || row.txtQtyOut !== "" || row.txtUnitCost !== ""
                              ? formatAmount(getTotalCost(row))
                              : ""
                          }
                          readOnly
                          className="h-[26px] w-full bg-transparent pr-[2px] pl-2 text-right outline-none"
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
          above, so the totals sit exactly under their columns */}
          <section className="shrink-0 bg-white">
            <div
              className="border border-transparent"
              style={{ paddingRight: gridScroll.width }}
            >
              <table className="w-full min-w-[900px] table-fixed border-collapse border border-transparent">
                <colgroup>
                  <col style={{ width: "17px" }} />
                  <col style={{ width: "43px" }} />
                  <col style={{ width: "170px" }} />
                  <col style={{ width: "auto" }} />
                  <col style={{ width: "45px" }} />
                  <col style={{ width: "80px" }} />
                  <col style={{ width: "80px" }} />
                  <col style={{ width: "95px" }} />
                  <col style={{ width: "113px" }} />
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

                    {/* TOTAL QTY. IN (under the Qty. In column) */}
                    <td className="p-0">
                      <input
                        id="txtTotalQtyIn"
                        name="txtTotalQtyIn"
                        value={formatQty(totalQtyIn)}
                        readOnly
                        className="h-7.5 w-full min-w-0 rounded border border-gray-300 bg-white pr-[2px] pl-2 text-right text-[14px] text-[#344054] outline-none"
                      />
                    </td>

                    {/* TOTAL QTY. OUT (under the Qty. Out column) */}
                    <td className="p-0">
                      <input
                        id="txtTotalQtyOut"
                        name="txtTotalQtyOut"
                        value={formatQty(totalQtyOut)}
                        readOnly
                        className="h-7.5 w-full min-w-0 rounded border border-gray-300 bg-white pr-[2px] pl-2 text-right text-[14px] text-[#344054] outline-none"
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
                        className="h-7.5 w-full min-w-0 rounded border border-gray-300 bg-white pr-[2px] pl-2 text-right text-[14px] text-[#344054] outline-none"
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
              onPrint={() => printStockAdjustmentReport(preview.report)}
              buildPdf={() => buildStockAdjustmentPdf(preview.report)}
              fetchExcel={fetchExcel}
              onClose={() => setPreview(null)}
            />
          )}

          {/* ACTION BUTTONS - the same buttons and keys as the Payment screen (Ctrl+S, Ctrl+F, Ctrl+D, Ctrl+P) */}
          <div className="relative -mt-2.5 -mb-3">
            {/* SAVED BY / LAST MODIFIED BY: C.: / M.: at the bottom left, in the row of the buttons (the same place as on the Receipt screen) */}
            <AuditInfoRow createdBy={audit.createdBy} modifiedBy={audit.modifiedBy} className="absolute bottom-0 left-0" />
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
                  id: "btnSearch",
                  label: "Search",
                  underlineIndex: 0,
                  onClick: handleSearch,
                  disabled: !lkpBranch || saving,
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

        {/* THE SEARCH LIST (the old Find): click a row, or press Enter on it */}
        {chkFindOpen && (
          <div
            className="fixed inset-0 z-[100000] flex items-start justify-center bg-black/30 pt-[80px]"
            onClick={() => setChkFindOpen(false)}
          >
            <div
              role="dialog"
              aria-label="Search Stock Adjustment"
              className="w-[640px] max-w-[95vw] border border-gray-400 bg-white shadow-lg"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex h-[28px] items-center justify-between bg-[#a7dfc0] pl-[8px] pr-[6px]">
                <h2 className="text-[15px] font-semibold text-[#374151]">
                  Stock Adjustment - Search
                </h2>

                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setChkFindOpen(false)}
                  className="px-[6px] text-[16px] leading-none text-[#374151]"
                >
                  ×
                </button>
              </div>

              <div className="p-[10px]">
                <input
                  id="txtFindFilter"
                  name="txtFindFilter"
                  autoFocus
                  value={txtFindFilter}
                  onChange={(event) => setTxtFindFilter(event.target.value)}
                  placeholder="Type to filter by Entry No., Date or Note"
                  className="input-style mb-[8px] w-full"
                />

                <div className="max-h-[360px] overflow-auto border border-[#bfe8d0]">
                  <table className="w-full table-fixed border-collapse text-[13px]">
                    <colgroup>
                      <col style={{ width: "26%" }} />
                      <col style={{ width: "17%" }} />
                      <col />
                      <col style={{ width: "17%" }} />
                      <col style={{ width: "12%" }} />
                    </colgroup>

                    <thead className="sticky top-0 bg-[#edf9f2] text-gray-600">
                      <tr className="h-[28px]">
                        <th className="border border-[#bfe8d0] px-2 text-left font-normal">Entry No.</th>
                        <th className="border border-[#bfe8d0] px-2 text-left font-normal">Date</th>
                        <th className="border border-[#bfe8d0] px-2 text-left font-normal">Note</th>
                        <th className="border border-[#bfe8d0] px-2 text-right font-normal">Total Cost</th>
                        <th className="border border-[#bfe8d0] px-2 text-center font-normal">Posted</th>
                      </tr>
                    </thead>

                    <tbody>
                      {visibleFindRows.map((found) => (
                        <tr
                          key={found.txtDocNo}
                          tabIndex={0}
                          onClick={() => pickFound(found)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") pickFound(found);
                          }}
                          className="h-[28px] cursor-pointer hover:bg-[#eefbf4] focus:bg-[#eefbf4] focus:outline-none"
                        >
                          <td className="border border-[#bfe8d0] px-2">{found.txtDocNo}</td>
                          <td className="border border-[#bfe8d0] px-2">
                            {found.dtpDate ? found.dtpDate.split("-").reverse().join("/") : ""}
                          </td>
                          <td className="truncate border border-[#bfe8d0] px-2">{found.txtNote ?? ""}</td>
                          <td className="border border-[#bfe8d0] px-2 text-right">
                            {formatAmount(Number(found.txtTotalCost))}
                          </td>
                          <td className="border border-[#bfe8d0] px-2 text-center">
                            {found.chkPosted ? "Yes" : ""}
                          </td>
                        </tr>
                      ))}

                      {visibleFindRows.length === 0 && (
                        <tr className="h-[40px]">
                          <td
                            colSpan={5}
                            className="border border-[#bfe8d0] px-2 text-center text-gray-500"
                          >
                            No Stock Adjustment found
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default StockAdjustmentPage;
