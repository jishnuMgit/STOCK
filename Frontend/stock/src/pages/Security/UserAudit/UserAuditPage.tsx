import React, { useEffect, useRef, useState } from "react";
import Header from "../../../components/common/Header";

import Select, {
  components,
  type MenuProps,
  type StylesConfig,
} from "react-select";

import dayjs from "dayjs";


import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useMessageModal } from "../../../hooks/useMessageModal";
import TransactionActions from "../../../components/common/TransactionActions";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import { useGridCellFocus } from "../../../hooks/useGridCellFocus";
import { useAdvanceAfterSelect } from "../../../hooks/useAdvanceAfterSelect";
import { useInitialFocus } from "../../../hooks/useInitialFocus";
import ReportPreview from "../../../components/common/ReportPreview";
import { buildUserAuditPdf, userAuditPageStarts } from "../../../components/Security/UserAudit/RptUserAuditPdf";
import {
  buildHtml,
  printUserAuditReport,
  type PrintReport,
} from "../../../components/Security/UserAudit/RptUserAuditRpt";
import selectComponents, {
  SELECT_FONT_FAMILY,
} from "../../../components/sharecomponents/selectComponents";

// ============================================================
// TYPES
// ============================================================

type Option = {
  value: string;
  label: string;
  // the User ID list only ("All" has none)
  txtUserStatusName?: string;
};

// ============================================================
// SELECT STYLE
// The project's User ID select - the same box as on the User Permission
// pages (itself the Company page select): 30px, light border, mint when
// focused, 11px text. classNamePrefix="userIdSelect" on the User ID box gives
// its list the thick dark scrollbar defined in index.css.
// ============================================================

const selectStyles: StylesConfig<Option, false> = {
  container: (base) => ({
    ...base,
    fontFamily: SELECT_FONT_FAMILY,
  }),

  control: (base, state) => ({
    ...base,
    minHeight: "30px",
    height: "30px",
    border: "1px solid #d1d5db",
    borderRadius: "4px",
    boxShadow: "none",
    backgroundColor: state.isFocused ? "#eefbf4" : "#ffffff",
    fontSize: "14px",
    cursor: "pointer",

    "&:hover": {
      borderColor: "#9fdfbc",
    },
  }),

  valueContainer: (base) => ({
    ...base,
    height: "23px",
    minHeight: "23px",
    padding: "0 6px",
  }),

  singleValue: (base) => ({
    ...base,
    margin: 0,
    color: "#374151",
    fontSize: "14px",
  }),

  placeholder: (base) => ({
    ...base,
    margin: 0,
    color: "#808080",
    fontSize: "14px",
  }),

  input: (base) => ({
    ...base,
    margin: 0,
    padding: 0,
    fontSize: "14px",
    color: "#374151",
  }),

  indicatorsContainer: (base) => ({
    ...base,
    height: "23px",
  }),

  dropdownIndicator: (base) => ({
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

  menuPortal: (base) => ({
    ...base,
    zIndex: 9999,
  }),

  menu: (base) => ({
    ...base,
    fontFamily: SELECT_FONT_FAMILY,
    fontSize: "14px",
    zIndex: 9999,
    marginTop: "2px",
    borderRadius: "4px",
    overflow: "hidden",
  }),

  menuList: (base) => ({
    ...base,
    padding: "3px 0",
    maxHeight: Math.min(Number(base.maxHeight) || 272, 272),
    overflowY: "auto",
  }),

  option: (base, state) => ({
    ...base,
    fontSize: "14px",
    cursor: "pointer",

    backgroundColor:
      state.isSelected || state.isFocused ? "#eefbf4" : "#ffffff",

    color: "#344054",
    padding: "6px 8px",

    "&:active": {
      backgroundColor: "#dff5e9",
    },
  }),
};

// ============================================================
// USER ID LIST: User ID | Status
// As on the User Permission screens, Status starts where the box ends: the first
// column is as wide as the box and the list is wider than the box. The heading sits
// above the scrolling rows, and the line stays straight beside the scroll bar.
// 100cqw = the width of the box, whatever it is (the list's holder is exactly that wide).
// ============================================================

const STATUS_WIDTH = 90;
// 1px less: the line between the columns lies on the right border of the box
const USER_COLUMNS = "calc(100cqw - 1px) minmax(0, 1fr)";

const userCells = (userID: string, status: string) => (
  <div className="grid h-[30px] w-full" style={{ gridTemplateColumns: USER_COLUMNS }}>
    <span className="flex min-w-0 items-center overflow-hidden whitespace-nowrap px-[8px]">
      {userID}
    </span>
    <span className="flex min-w-0 items-center overflow-hidden whitespace-nowrap border-l border-[#D5DDE5] px-[8px]">
      {status}
    </span>
  </div>
);

const UserMenu = (props: MenuProps<Option, false>) => (
  <components.Menu {...props}>
    <div className="border-b border-[#D5DDE5] bg-[#F3F5F7] font-semibold text-[#334155]">
      {userCells("User ID", "Status")}
    </div>
    {props.children}
  </components.Menu>
);

const userSelectStyles: StylesConfig<Option, false> = {
  ...selectStyles,
  menu: (base, props) => ({
    ...selectStyles.menu?.(base, props),
    width: `calc(100% + ${STATUS_WIDTH}px)`,
  }),
  menuPortal: (base, props) => ({
    ...selectStyles.menuPortal?.(base, props),
    containerType: "inline-size",
  }),
  menuList: (base, props) => ({
    ...selectStyles.menuList?.(base, props),
    padding: 0,
  }),
  option: (base, state) => ({
    ...selectStyles.option?.(base, state),
    padding: 0,
  }),
};

// ============================================================
// COMPONENT
// ============================================================

const SQL_DATE = "YYYY-MM-DD";

// the "All" choice at the top of the User ID and Action lists (the server reads
// it as every user / every action)
const ALL_CHOICE = "*";

// dbo.tblmenu fmenuid of the User Audit page - its one button is Print
const MENU_ID = "9304";

const UserAudit: React.FC = () => {
  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal("User Audit");

  // the box the cursor is in is outlined, and its text is selected
  const { cellFocusClass } = useGridCellFocus();
  // after a dropdown pick (or Enter on a closed one) the cursor goes on
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();

  // the User and Action lists have been asked for (found or not): the cursor can start
  const [listsLoaded, setListsLoaded] = useState(false);

  // the Print Preview (after Print): the report the server sent, and what was picked
  // (the Excel file is made for the same choice)
  const [preview, setPreview] = useState<{
    report: PrintReport;
    // where the printed pages start, for the Print Preview
    pageStarts: number[];
    filters: { lkpUserID: string; lkpAction: string; dtpFromDate: string; dtpToDate: string };
    fileBase: string;
  } | null>(null);
  const [printing, setPrinting] = useState(false);

  // ==========================================================
  // THE DIALOG: user, action, period
  // both start as "All", when the page opens and after Clear
  // ==========================================================

  const [lkpUserID, setLkpUserID] = useState<string>(ALL_CHOICE);
  const [lkpAction, setLkpAction] = useState<string>(ALL_CHOICE);

  // yyyy-mm-dd (what the server takes); the pickers show dd-mm-yyyy
  const [dtpFromDate, setDtpFromDate] = useState<string>(
    dayjs().startOf("month").format(SQL_DATE),
  );
  const [dtpToDate, setDtpToDate] = useState<string>(
    dayjs().format(SQL_DATE),
  );

  const [userOptions, setUserOptions] = useState<Option[]>([]);
  const [actionOptions, setActionOptions] = useState<Option[]>([]);

  // ==========================================================
  // REFS
  // ==========================================================

  const fromDateRef = useRef<HTMLInputElement | null>(null);
  const toDateRef = useRef<HTMLInputElement | null>(null);

  // ==========================================================
  // LOAD THE USER AND ACTION LISTS
  // The server gives an Admin User every user, anyone else only themselves.
  // ==========================================================

  useEffect(() => {
    const loadLists = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getUserList: no PstrCoID in localStorage");
          return;
        }

        const api = import.meta.env.VITE_API_URL;

        const [userResponse, actionResponse] = await Promise.all([
          fetch(`${api}/UserAudit/getUserList?PstrCoID=${PstrCoID}`, {
            credentials: "include",
          }),
          fetch(`${api}/UserAudit/getActionList`, { credentials: "include" }),
        ]);

        const userResult = await userResponse.json();
        const actionResult = await actionResponse.json();

        if (!userResponse.ok || !userResult.success) {
          notify.error(`getUserList failed: ${userResult.message}`);
          return;
        }

        if (!actionResponse.ok || !actionResult.success) {
          notify.error(`getActionList failed: ${actionResult.message}`);
          return;
        }

        setUserOptions(
          (userResult.data || []).map(
            (user: { lkpUserID: string; txtUserStatusName: string | null }) => ({
              value: user.lkpUserID,
              label: user.lkpUserID,
              txtUserStatusName: user.txtUserStatusName ?? "",
            }),
          ),
        );

        setActionOptions(
          (actionResult.data || []).map(
            (action: { lkpAction: string; txtActionName: string }) => ({
              value: action.lkpAction,
              label: action.txtActionName,
            }),
          ),
        );
      } catch (error) {
        console.error("loadUserAuditLists error:", error);
        notify.error(
          `User Audit load error: ${error instanceof Error ? error.message : String(error)}`,
        );
      } finally {
        setListsLoaded(true);
      }
    };

    loadLists();
  }, []);

  // the cursor starts on the User ID box
  useInitialFocus(listsLoaded, "lkpUserID");

  // the lists the boxes show: "All" first, then what the server gave
  const userChoices: Option[] = [
    { value: ALL_CHOICE, label: "All" },
    ...userOptions,
  ];

  const actionChoices: Option[] = [
    { value: ALL_CHOICE, label: "All" },
    ...actionOptions,
  ];

  // put the cursor in a box by its name (the server names the failing box the
  // same way as the element id)
  const focusField = (field?: string) => {
    if (field === "dtpFromDate") {
      fromDateRef.current?.focus();
    } else if (field === "dtpToDate") {
      toDateRef.current?.focus();
    } else if (field) {
      document.getElementById(field)?.focus();
    }
  };

  // ==========================================================
  // PRINT - checks the dialog, asks the server for the report (the server is the one
  // that counts: both dates, From not later than To, who may see whom, the Print right)
  // and opens the Print Preview.
  // ==========================================================

  const printBody = (filters: {
    lkpUserID: string;
    lkpAction: string;
    dtpFromDate: string;
    dtpToDate: string;
  }) =>
    JSON.stringify({ PstrCoID: localStorage.getItem("PstrCoID"), ...filters });

  const handlePrint = async () => {
    if (printing || preview) return;

    if (!perms.print) {
      notify.error("You do not have permission to Print.");
      return;
    }

    if (lkpUserID === "") {
      notify.warning("Please select 'User ID'");
      focusField("lkpUserID");
      return;
    }

    if (lkpAction === "") {
      notify.warning("Please select 'Action'");
      focusField("lkpAction");
      return;
    }

    if (dtpFromDate === "") {
      notify.warning("Please input 'From Date'");
      focusField("dtpFromDate");
      return;
    }

    if (dtpToDate === "") {
      notify.warning("Please input 'To Date'");
      focusField("dtpToDate");
      return;
    }

    // yyyy-mm-dd text compares in date order
    if (dtpFromDate > dtpToDate) {
      notify.warning("'From Date' should be less than or equal to 'To Date'");
      focusField("dtpFromDate");
      return;
    }

    const filters = { lkpUserID, lkpAction, dtpFromDate, dtpToDate };

    setPrinting(true);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/UserAudit/getUserAuditList`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: printBody(filters),
        },
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "The user audit could not be loaded.");
        focusField(result.field);
        return;
      }

      if (!result.data || result.data.length === 0) {
        notify.info("No audit rows for this selection.");
        return;
      }

      // a name that is never the name of a file that is still open
      const now = new Date();
      const pad = (value: number) => String(value).padStart(2, "0");
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

      const report: PrintReport = {
        txtCompanyName: result.txtCompanyName ?? "",
        txtReportInfo: result.txtReportInfo ?? "",
        dtpFromDate,
        dtpToDate,
        rows: result.data,
      };
      // without them (the PDF could not be made) the preview is one page
      const pageStarts = await userAuditPageStarts(report).catch(() => []);

      setPreview({
        report,
        pageStarts,
        filters,
        fileBase: `UserAudit_${stamp}`,
      });
    } catch (error) {
      console.error("getUserAuditList error:", error);
      notify.error("Cannot connect to User Audit API.");
    } finally {
      setPrinting(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    const response = await fetch(
      `${import.meta.env.VITE_API_URL}/UserAudit/downloadUserAuditExcel`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: printBody(preview.filters),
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
            ? "Excel is not available: the downloadUserAuditExcel route was not found (404)"
            : `Could not create the Excel file (error ${response.status})`;
      }

      notify.error(message);
      return null;
    }

    return response.blob();
  };

  // ==========================================================
  // CLEAR - the dialog back to its start
  // ==========================================================

  const handleClear = () => {
    setLkpUserID(ALL_CHOICE);
    setLkpAction(ALL_CHOICE);
    setDtpFromDate(dayjs().startOf("month").format(SQL_DATE));
    setDtpToDate(dayjs().format(SQL_DATE));

    window.setTimeout(() => document.getElementById("lkpUserID")?.focus(), 0);
  };

  // Ctrl+P -> Print (the old forms' Ctrl+P). With the Print Preview open it prints the report that is shown.
  useCtrlShortcuts({
    p: () => (preview ? printUserAuditReport(preview.report) : handlePrint()),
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

  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <>
    <div
      onKeyDown={handlePageKeyDown}
      className="pt-6 flex min-h-full w-full items-start justify-center"
    >
      <div className="w-[366px] border border-slate-400 bg-white shadow-sm">
        <Header Name="User Audit" />

        {/* ====================================================
            FORM
        ==================================================== */}

        <div className="p-[12px]">
          {/* USER ID  (a user, or All) */}

          <section className="mb-[8px] flex items-center gap-2">
            <label
              htmlFor="lkpUserID"
              className="w-[58px] shrink-0 text-right text-[14px] text-gray-600 whitespace-nowrap"
            >
              User ID :
            </label>

            <div
              className={`min-w-0 flex-1 ${cellFocusClass}`}
              onKeyDown={(event) => advanceOnEnter(event)}
            >
              <Select<Option, false>
                components={{ ...selectComponents, Menu: UserMenu }}
                formatOptionLabel={(option, { context }) =>
                  context === "value"
                    ? option.label
                    : userCells(option.label, option.txtUserStatusName ?? "")
                }
                inputId="lkpUserID"
                instanceId="lkpUserID"
                name="lkpUserID"
                options={userChoices}
                value={
                  userChoices.find((option) => option.value === lkpUserID) ??
                  null
                }
                onChange={(option) => {
                  setLkpUserID(option?.value ?? "");

                  // a user chosen: on to Action
                  if (option) advanceAfterPick("lkpUserID");
                }}
                styles={userSelectStyles}
                classNamePrefix="userIdSelect"
                isClearable={false}
                isSearchable
                placeholder="Select..."
                noOptionsMessage={() => "No User Found"}
                maxMenuHeight={272}
                menuPosition="fixed"
                menuPortalTarget={
                  typeof document !== "undefined" ? document.body : undefined
                }
              />
            </div>
          </section>

          {/* ACTION  (an action, or All) */}

          <section className="mb-[8px] flex items-center gap-2">
            <label
              htmlFor="lkpAction"
              className="w-[58px] shrink-0 text-right text-[14px] text-gray-600 whitespace-nowrap"
            >
              Action :
            </label>

            <div
              className={`w-[140px] ${cellFocusClass}`}
              onKeyDown={(event) => advanceOnEnter(event)}
            >
              <Select<Option, false>
                components={selectComponents}
                inputId="lkpAction"
                instanceId="lkpAction"
                name="lkpAction"
                options={actionChoices}
                value={
                  actionChoices.find((option) => option.value === lkpAction) ??
                  null
                }
                onChange={(option) => {
                  setLkpAction(option?.value ?? "");

                  // an action chosen: on to From Date
                  if (option) advanceAfterPick("lkpAction");
                }}
                styles={selectStyles}
                classNamePrefix="userIdSelect"
                isClearable={false}
                isSearchable={false}
                placeholder="Select..."
                menuPosition="fixed"
                menuPortalTarget={
                  typeof document !== "undefined" ? document.body : undefined
                }
              />
            </div>
          </section>

          {/* PERIOD */}

          <section className="mb-[8px] flex items-center gap-2">
            <label
              htmlFor="dtpFromDate"
              className="w-[58px] shrink-0 text-right text-[14px] text-gray-600 whitespace-nowrap"
            >
              Period :
            </label>

            <div className={`inline-flex ${cellFocusClass}`}>
              <input
                id="dtpFromDate"
                name="dtpFromDate"
                type="date"
                ref={fromDateRef}
                value={dtpFromDate}
                onChange={(event) => setDtpFromDate(event.target.value)}
                className="input-style w-[130px]"
              />
            </div>

            <div className={`inline-flex ${cellFocusClass}`}>
              <input
                id="dtpToDate"
                name="dtpToDate"
                type="date"
                ref={toDateRef}
                value={dtpToDate}
                onChange={(event) => setDtpToDate(event.target.value)}
                className="input-style w-[130px]"
              />
            </div>
          </section>

          {/* ====================================================
              BUTTONS
          ==================================================== */}

          <TransactionActions
            className="mt-[14px] flex justify-center gap-3"
            actions={[
              // PRINT - opens the print page (Ctrl+P, the key of the Payment screen)
              {
                id: "btnPrint",
                label: "Print",
                underlineIndex: 0,
                onClick: handlePrint,
                disabled: !perms.print || printing,
              },
              { id: "btnClear", label: "Clear", onClick: handleClear },
            ]}
          />
        </div>
      </div>
    </div>

    {messageDialog}

    {/* the Print Preview (after Print) */}
    {preview && (
      <ReportPreview
        showClose={false}
        width="1280" // the wide preview window, as the Audit Journal
        html={buildHtml(preview.report, preview.pageStarts)}
        fileBase={preview.fileBase}
        onPrint={() => printUserAuditReport(preview.report)}
        buildPdf={() => buildUserAuditPdf(preview.report)}
        fetchExcel={fetchExcel}
        onClose={() => setPreview(null)}
      />
    )}
    </>
  );
};

export default UserAudit;
