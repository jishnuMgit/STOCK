import React, { useEffect, useRef, useState } from "react";
import Header from "../../../components/common/Header";
import Select, { type SingleValue } from "react-select";
import { X } from "lucide-react";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useGridCellFocus } from "../../../hooks/useGridCellFocus";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../hooks/useMessageModal";
import TransactionActions from "../../../components/common/TransactionActions";
import selectComponents from "../../../components/sharecomponents/selectComponents";
import ReportPreview from "../../../components/common/ReportPreview";
import { tryGetServerDate } from "../../../utils/serverDate";
import { buildHtml, printUserLoginReport, type PrintReport } from "../../../components/Security/UserLogin/RptUserLoginRpt";
import { buildUserLoginPdf } from "../../../components/Security/UserLogin/RptUserLoginPdf";

// ============================================================
// TYPES
// ============================================================

interface UserRow {
  txtOriginal_UserID: string; // "" = new user, otherwise the saved User ID
  txtUserID: string;
  txtUserName: string;
  txtPwd: string;
  txtConfirmPwd: string;
  lkpUserType: string;
  lkpUserStatus: string;
}

interface SelectOption {
  value: string;
  label: string;
}

// ============================================================
// EMPTY USER
// ============================================================

const createEmptyUser = (): UserRow => ({
  txtOriginal_UserID: "",
  txtUserID: "",
  txtUserName: "",
  txtPwd: "",
  txtConfirmPwd: "",
  lkpUserType: "",
  lkpUserStatus: "",
});

// ============================================================
// BUTTON CLASS
// ============================================================

// ============================================================
// SELECT STYLE
// ============================================================

const selectStyles = {
  // ==========================================================
  // CONTROL
  // ==========================================================

  control: (base: any) => ({
    ...base,
    minHeight: "23px",
    height: "23px",
    width: "100%",
    border: "none",
    borderRadius: "0px",
    boxShadow: "none",
    backgroundColor: "transparent",
    fontSize: "12px",
    cursor: "pointer",
  }),

  // ==========================================================
  // VALUE CONTAINER
  // ==========================================================

  valueContainer: (base: any) => ({
    ...base,
    height: "23px",
    padding: "0px",
  }),

  // ==========================================================
  // SELECTED VALUE
  // ==========================================================

  singleValue: (base: any) => ({
    ...base,
    fontSize: "12px",
    color: "#1e293b",
    margin: "0px",
  }),

  // ==========================================================
  // PLACEHOLDER
  // ==========================================================

  placeholder: (base: any) => ({
    ...base,
    fontSize: "12px",
    color: "#94a3b8",
    margin: "0px",
  }),

  // ==========================================================
  // INPUT
  // ==========================================================

  input: (base: any) => ({
    ...base,
    margin: "0px",
    padding: "0px",
    fontSize: "12px",
  }),

  // ==========================================================
  // INDICATORS CONTAINER
  // ==========================================================

  indicatorsContainer: (base: any) => ({
    ...base,
    height: "23px",
  }),

  // ==========================================================
  // DROPDOWN ARROW
  // ==========================================================

  dropdownIndicator: (base: any) => ({
    ...base,
    padding: "2px",
  }),

  // ==========================================================
  // REMOVE X ICON
  // ==========================================================

  clearIndicator: () => ({
    display: "none",
  }),

  // ==========================================================
  // REMOVE VERTICAL SEPARATOR
  // ==========================================================

  indicatorSeparator: () => ({
    display: "none",
  }),

  // ==========================================================
  // MENU
  // ==========================================================

  // the list is drawn in the page body (menuPortalTarget): the grid has overflow-hidden, which would cut it off
  menuPortal: (base: any) => ({
    ...base,
    zIndex: 999999,
  }),

  menu: (base: any) => ({
    ...base,
    zIndex: 9999,
    fontSize: "12px",
    marginTop: "1px",
  }),

  // ==========================================================
  // MENU LIST
  // ==========================================================

  menuList: (base: any) => ({
    ...base,
    padding: "2px 0px",
    maxHeight: "270px",
  }),

  // ==========================================================
  // OPTION
  // ==========================================================

  option: (base: any, state: any) => ({
    ...base,
    fontSize: "12px",
    padding: "5px 8px",
    cursor: "pointer",
    backgroundColor: state.isSelected
      ? "#dcefe5"
      : state.isFocused
        ? "#f0faf5"
        : "#ffffff",
    color: "#1e293b",
  }),
};

// ============================================================
// COMPONENT
// ============================================================

// dbo.tblmenu fmenuid for the User Login page.
const MENU_ID = "9301";

const UserLogin: React.FC = () => {
  const perms = useButtonPermissions(MENU_ID);
  // the cell the cursor is in is outlined (a typed-in box has its text selected), as on every grid
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [userTypeOptions, setUserTypeOptions] = useState<SelectOption[]>([]);
  const [userStatusOptions, setUserStatusOptions] = useState<SelectOption[]>([]);

  // the Print Preview (after Print): the report, or null
  const [preview, setPreview] = useState<PrintReport | null>(null);

  const handleEnterAsTab = useEnterAsTab();
  // the common themed question window and the standard delete messages
  const { confirm, dialog } = useConfirmModal();
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal("User Login");

  // ============================================================
  // WHAT EACH SAVED USER LOOKED LIKE WHEN LOADED
  // (so Save only sends new or changed rows)
  // ============================================================

  const loadedRowsRef = useRef<Record<string, string>>({});

  const rowSignature = (row: UserRow) =>
    `${row.txtUserName}|${row.lkpUserType}|${row.lkpUserStatus}`;

  // ============================================================
  // TOTAL VISIBLE ROWS
  // ============================================================

  const totalRows = 11;

  // ============================================================
  // GET DISPLAY ROWS (always at least totalRows, grows with users)
  // ============================================================

  const displayUsers = Array.from(
    { length: Math.max(totalRows, users.length) },
    (_, index) => users[index] ?? createEmptyUser()
  );

  // ============================================================
  // LOAD USER LOGINS (mode 'G')
  // ============================================================

  const loadUsers = async () => {
    try {
      const PstrCoID = localStorage.getItem("PstrCoID");
      const PstrUserID = localStorage.getItem("PstrUserID");

      if (!PstrCoID || !PstrUserID) {
        notify.error("Company ID / User ID not found. Please log in again.");
        return;
      }

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/UserLogin/getUserLoginList?PstrCoID=${encodeURIComponent(PstrCoID)}&PstrUserID=${encodeURIComponent(PstrUserID)}`,
        { method: "GET" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "User logins could not be loaded.");
        return;
      }

      const rows: UserRow[] = result.data.map(
        (row: {
          txtUserID: string;
          txtUserName: string;
          lkpUserType: string;
          lkpUserStatus: string;
        }) => ({
          txtOriginal_UserID: row.txtUserID,
          txtUserID: row.txtUserID,
          txtUserName: row.txtUserName,
          txtPwd: "",
          txtConfirmPwd: "",
          lkpUserType: row.lkpUserType,
          lkpUserStatus: row.lkpUserStatus,
        })
      );

      loadedRowsRef.current = Object.fromEntries(
        rows.map((row) => [row.txtOriginal_UserID, rowSignature(row)])
      );

      setUsers(rows);
    } catch (error) {
      console.error("getUserLoginList error:", error);
      notify.error("Cannot connect to User Login API.");
    }
  };

  // ============================================================
  // PAGE LOAD - dropdown lists (dbo.tbluserparam) + user logins
  // ============================================================

  useEffect(() => {
    const loadPage = async () => {
      const PstrCoID = localStorage.getItem("PstrCoID");

      if (!PstrCoID) {
        return;
      }

      const toTypeOptions = (
        rows: { lkpUserType: string; txtUserTypeName: string }[]
      ) =>
        rows.map((row) => ({
          value: row.lkpUserType,
          label: row.txtUserTypeName,
        }));

      const toStatusOptions = (
        rows: { lkpUserStatus: string; txtUserStatusName: string }[]
      ) =>
        rows.map((row) => ({
          value: row.lkpUserStatus,
          label: row.txtUserStatusName,
        }));

      try {
        const [typeResponse, statusResponse] = await Promise.all([
          fetch(
            `${import.meta.env.VITE_API_URL}/UserLogin/getUserTypeList?PstrCoID=${encodeURIComponent(PstrCoID)}`
          ),
          fetch(
            `${import.meta.env.VITE_API_URL}/UserLogin/getUserStatusList?PstrCoID=${encodeURIComponent(PstrCoID)}`
          ),
        ]);

        const typeResult = await typeResponse.json();
        const statusResult = await statusResponse.json();

        if (typeResult.success) {
          setUserTypeOptions(toTypeOptions(typeResult.data));
        }

        if (statusResult.success) {
          setUserStatusOptions(toStatusOptions(statusResult.data));
        }
      } catch (error) {
        console.error("user type / status list error:", error);
        notify.error("Cannot connect to User Login API.");
      }

      await loadUsers();

      // the cursor starts on the User ID of the first empty row (after the last
      // saved user), ready for a new one
      const firstEmptyRow = Object.keys(loadedRowsRef.current).length;

      window.setTimeout(() => {
        document.getElementById(`txtUserID-${firstEmptyRow}`)?.focus();
      }, 0);
    };

    loadPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ============================================================
  // UPDATE CELL
  // ============================================================

  const handleChange = (
    rowIndex: number,
    field: keyof UserRow,
    value: string
  ) => {
    setUsers((previous) => {
      const updatedUsers = [...previous];

      while (updatedUsers.length <= rowIndex) {
        updatedUsers.push(createEmptyUser());
      }

      updatedUsers[rowIndex] = {
        ...updatedUsers[rowIndex],
        [field]: value,
      };

      return updatedUsers;
    });
  };

  // ============================================================
  // NEW ROW: Enter in the User Status of the last row (with a User ID typed in it) forms a new row, and the cursor goes to its User ID.
  // menuOpenRef: Enter while a dropdown list is open picks the option - it must not form a row.
  // ============================================================

  const statusMenuOpenRef = useRef(false);

  const addNewRowAfter = (rowIndex: number) => {
    setUsers((previous) => {
      const next = [...previous];

      while (next.length < rowIndex + 2) {
        next.push(createEmptyUser());
      }

      return next;
    });

    window.setTimeout(() => document.getElementById(`txtUserID-${rowIndex + 1}`)?.focus(), 0);
  };

  // ============================================================
  // USER TYPE CHANGE
  // ============================================================

  const handleUserTypeChange = (
    rowIndex: number,
    option: SingleValue<SelectOption>
  ) => {
    handleChange(
      rowIndex,
      "lkpUserType",
      option?.value ?? ""
    );
  };

  // ============================================================
  // USER STATUS CHANGE
  // ============================================================

  const handleUserStatusChange = (
    rowIndex: number,
    option: SingleValue<SelectOption>
  ) => {
    handleChange(
      rowIndex,
      "lkpUserStatus",
      option?.value ?? ""
    );
  };

  // ============================================================
  // SAVE (mode 'S' new user / 'M' existing user)
  // ============================================================

  const handleSave = async () => {
    if (!perms.save) {
      notify.error("You do not have permission to Save.");
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrUserID = localStorage.getItem("PstrUserID");

    if (!PstrCoID || !PstrUserID) {
      notify.error("Company ID / User ID not found. Please log in again.");
      return;
    }

    const isFilled = (user: UserRow) =>
      user.txtUserID.trim() !== "" ||
      user.txtUserName.trim() !== "" ||
      user.txtPwd !== "" ||
      user.txtConfirmPwd !== "" ||
      user.lkpUserType !== "" ||
      user.lkpUserStatus !== "";

    // only new users and users that were changed
    const rows = users.filter((user) => {
      if (!isFilled(user)) {
        return false;
      }

      if (!user.txtOriginal_UserID) {
        return true;
      }

      return (
        user.txtPwd !== "" ||
        user.txtConfirmPwd !== "" ||
        loadedRowsRef.current[user.txtOriginal_UserID] !== rowSignature(user)
      );
    });

    if (rows.length === 0) {
      notify.info("There are no changes to save.");
      return;
    }

    try {
      // the time of the save: the database server's clock (the common /datetime/server-date), written on every row
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/UserLogin/saveUserLoginList`,
        {
          method: "POST",
          credentials: "include", // the server checks the session, idle and rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear: localStorage.getItem("PstrYear"), // written on the User Audit row
            PstrUserID,
            dtpServerDate,
            rows,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "User logins could not be saved.");

        // the backend names the field that failed - same name as the element id
        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      notify.success("Saved Successfully");

      await loadUsers();
    } catch (error) {
      console.error("saveUserLoginList error:", error);
      notify.error("Cannot connect to User Login API.");
    }
  };

  // ============================================================
  // DELETE ONE USER (mode 'D1')
  // ============================================================

  const handleDeleteRow = async (rowIndex: number) => {
    const row = users[rowIndex];

    if (!row) {
      return;
    }

    // never saved - just drop the row (no server call, so no
    // permission needed - there's nothing to delete yet)
    if (!row.txtOriginal_UserID) {
      setUsers((previous) => previous.filter((_, index) => index !== rowIndex));
      return;
    }

    if (!perms.delete) {
      notify.error("You do not have permission to Delete.");
      return;
    }

    const shouldDelete = await confirm({
      title: "User Login",
      message: "Do you want to Delete?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });

    if (!shouldDelete) {
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");
    const PstrUserID = localStorage.getItem("PstrUserID");

    if (!PstrCoID || !PstrYear || !PstrUserID) {
      notify.error("Company ID / Year / User ID not found. Please log in again.");
      return;
    }

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/UserLogin/deleteUserLoginRow`,
        {
          method: "DELETE",
          credentials: "include", // the server checks the session, idle and rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            PstrCoID,
            PstrYear,
            PstrUserID,
            txtUserID: row.txtOriginal_UserID,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not deleted, try again");

        if (result.field) {
          document.getElementById(result.field)?.focus();
        }

        return;
      }

      // the common message of a delete (hooks/useDeleteToast.ts, the same on every screen)
      notify.success("Deleted Successfully");

      await loadUsers();
    } catch (error) {
      console.error("deleteUserLoginRow error:", error);
      notify.error("Not deleted, try again");
    }
  };

  // ============================================================
  // CLEAR (discard unsaved edits - reload from the database)
  // ============================================================

  const handleClear = () => {
    loadUsers();
  };

  // ============================================================
  // PRINT: the saved users, in the Print Preview of the reports
  // ============================================================

  const printingRef = useRef(false);

  const postPrint = (path: string) =>
    fetch(`${import.meta.env.VITE_API_URL}/UserLogin/${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ PstrCoID: localStorage.getItem("PstrCoID") }),
    });

  const handlePrint = async () => {
    if (preview || printingRef.current) return;

    if (!perms.print) {
      notify.error("You do not have permission to Print.");
      return;
    }

    printingRef.current = true;

    try {
      const response = await postPrint("printUserLogin");
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "The user list could not be printed.");
        return;
      }

      setPreview(result.data);
    } catch (error) {
      console.error("printUserLogin error:", error);
      notify.error("Cannot connect to User Login API.");
    } finally {
      printingRef.current = false;
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    const response = await postPrint("downloadUserLoginExcel");

    if (!response.ok) {
      notify.error("Could not create the Excel file");
      return null;
    }

    return response.blob();
  };

  // ============================================================
  // KEYBOARD SHORTCUTS
  // The keys of the Payment screen: Ctrl+S Save, Ctrl+P Print.
  // ============================================================

  useCtrlShortcuts(
    preview ? { p: () => printUserLoginReport(preview) } : { s: handleSave, p: handlePrint }
  );

  // ============================================================
  // INPUT CLASS
  // ============================================================

  const inputClass = `
    h-[23px]
    w-full
    border-none
    bg-transparent
    px-0
    text-[12px]
    text-slate-800
    outline-none
  `;

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <>
    {/* the scroll bar of the page is not shown on this screen (the page still scrolls with the mouse wheel and the keys) */}
    <style>{`
      .app-shell-main { scrollbar-width: none; }
      .app-shell-main::-webkit-scrollbar { display: none; }
    `}</style>
    <div
      onKeyDown={handleEnterAsTab}
      className="flex min-h-screen w-full items-start justify-center bg-white pt-6"
    >
      {/* ============================================================
          MAIN CONTAINER
      ============================================================ */}

      {/* no overflow-hidden on the card: the dropdown lists must stay visible */}
      <div className="w-[1000px] max-w-full border border-slate-400 bg-white shadow-sm">
        <Header Name="User Login" />

        {/* ============================================================
            FORM
        ============================================================ */}

        <div className="p-3">

        {/* ============================================================
            TABLE
        ============================================================ */}

        <div
          className="
            overflow-hidden
            border
            border-[#b7e8cf]
          "
        >
          <table
            className="
              w-full
              table-fixed
              border-collapse
            "
          >
            {/* ======================================================
                HEADER
            ====================================================== */}

            <thead>
              <tr
                className="
                  h-[34px]
                  bg-[#f0faf5]
                "
              >
                <th
                  className="
                    w-[15%]
                    border-b
                    border-r
                    border-[#b7e8cf]
                    pl-[2px]
                    pr-2
                    text-left
                    text-[14px]
                    font-normal
                    whitespace-nowrap
                    text-gray-600
                  "
                >
                  User ID
                </th>

                <th
                  className="
                    w-[32.3%]
                    border-b
                    border-r
                    border-[#b7e8cf]
                    pl-[2px]
                    pr-2
                    text-left
                    text-[14px]
                    font-normal
                    whitespace-nowrap
                    text-gray-600
                  "
                >
                  User Name
                </th>

                <th
                  className="
                    w-[14%]
                    border-b
                    border-r
                    border-[#b7e8cf]
                    pl-[2px]
                    pr-2
                    text-left
                    text-[14px]
                    font-normal
                    text-gray-600
                  "
                >
                  Password
                </th>

                <th
                  className="
                    w-[15%]
                    border-b
                    border-r
                    border-[#b7e8cf]
                    pl-[2px]
                    pr-2
                    text-left
                    text-[14px]
                    font-normal
                    whitespace-nowrap
                    text-gray-600
                  "
                >
                  Confirm Password
                </th>

                <th
                  className="
                    w-[11.85%]
                    border-b
                    border-r
                    border-[#b7e8cf]
                    pl-[2px]
                    pr-2
                    text-left
                    text-[14px]
                    font-normal
                    whitespace-nowrap
                    text-gray-600
                  "
                >
                  User Type
                </th>

                <th
                  className="
                    w-[11.85%]
                    border-b
                    border-[#b7e8cf]
                    pl-[2px]
                    pr-2
                    text-left
                    text-[14px]
                    font-normal
                    whitespace-nowrap
                    text-gray-600
                  "
                >
                  User Status
                </th>
              </tr>
            </thead>

            {/* ======================================================
                BODY
            ====================================================== */}

            <tbody>
              {displayUsers.map((user, index) => (
                <tr
                  key={index}
                  className="h-[34px]"
                >
                  {/* USER ID */}

                  <td
                    className={`border-b border-r border-[#b7e8cf] pl-[2px] pr-2 ${cellFocusClass}`}
                  >
                    <div className="flex h-full items-center gap-1">
                      <input
                        id={`txtUserID-${index}`}
                        onFocus={selectOnFocus}
                        type="text"
                        value={user.txtUserID}
                        onChange={(e) =>
                          handleChange(
                            index,
                            "txtUserID",
                            // a User ID is saved in capitals (the login form types capitals)
                            e.target.value.toUpperCase()
                          )
                        }
                        maxLength={30}
                        readOnly={user.txtOriginal_UserID !== ""}
                        autoComplete="off"
                        className={inputClass}
                      />
                    </div>
                  </td>

                  {/* USER NAME */}

                  <td
                    className={`border-b border-r border-[#b7e8cf] pl-[2px] pr-2 ${cellFocusClass}`}
                  >
                    <input
                      id={`txtUserName-${index}`}
                      onFocus={selectOnFocus}
                      type="text"
                      value={user.txtUserName}
                      onChange={(e) =>
                        handleChange(
                          index,
                          "txtUserName",
                          e.target.value
                        )
                      }
                      maxLength={60}
                      className={inputClass}
                    />
                  </td>

                  {/* PASSWORD */}

                  <td
                    className={`border-b border-r border-[#b7e8cf] pl-[2px] pr-2 ${cellFocusClass}`}
                  >
                    <input
                      id={`txtPwd-${index}`}
                      onFocus={selectOnFocus}
                      type="password"
                      value={user.txtPwd}
                      onChange={(e) =>
                        handleChange(
                          index,
                          "txtPwd",
                          e.target.value
                        )
                      }
                      minLength={6}
                      maxLength={12}
                      placeholder={
                        user.txtOriginal_UserID ? "••••••" : ""
                      }
                      autoComplete="new-password"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-bwignore="true"
                      className={inputClass}
                    />
                  </td>

                  {/* CONFIRM PASSWORD */}

                  <td
                    className={`border-b border-r border-[#b7e8cf] pl-[2px] pr-2 ${cellFocusClass}`}
                  >
                    <input
                      id={`txtConfirmPwd-${index}`}
                      onFocus={selectOnFocus}
                      type="password"
                      value={user.txtConfirmPwd}
                      onChange={(e) =>
                        handleChange(
                          index,
                          "txtConfirmPwd",
                          e.target.value
                        )
                      }
                      minLength={6}
                      maxLength={12}
                      autoComplete="new-password"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-bwignore="true"
                      placeholder={
                        user.txtOriginal_UserID ? "••••••" : ""
                      }
                      className={inputClass}
                    />
                  </td>

                  {/* USER TYPE */}

                  <td
                    className={`border-b border-r border-[#b7e8cf] py-0 pl-[2px] pr-2 ${cellFocusClass}`}
                  >
                    <Select
                      components={selectComponents}
                      inputId={`lkpUserType-${index}`}
                      options={userTypeOptions}
                      value={
                        userTypeOptions.find(
                          (option) =>
                            option.value === user.lkpUserType
                        ) ?? null
                      }
                      onChange={(option) =>
                        handleUserTypeChange(index, option)
                      }
                      isClearable={false}
                      isSearchable={false}
                      placeholder=""
                      menuPortalTarget={document.body}
                      menuPosition="fixed"
                      menuPlacement="auto"
                      styles={selectStyles}
                    />
                  </td>

                  {/* USER STATUS */}

                  <td
                    className={`border-b border-[#b7e8cf] py-0 pl-[2px] pr-2 ${cellFocusClass}`}
                  >
                    <div className="flex items-center gap-1">
                      <div className="min-w-0 flex-1">
                        <Select
                          components={selectComponents}
                          inputId={`lkpUserStatus-${index}`}
                          options={userStatusOptions}
                          value={
                            userStatusOptions.find(
                              (option) =>
                                option.value === user.lkpUserStatus
                            ) ?? null
                          }
                          onChange={(option) =>
                            handleUserStatusChange(index, option)
                          }
                          isClearable={false}
                          isSearchable={false}
                          placeholder=""
                          menuPortalTarget={document.body}
                          menuPosition="fixed"
                          menuPlacement="auto"
                          onMenuOpen={() => {
                            statusMenuOpenRef.current = true;
                          }}
                          onMenuClose={() => {
                            statusMenuOpenRef.current = false;
                          }}
                          onKeyDown={(event) => {
                            // the last row, a User ID typed, the list closed: Enter forms a new row
                            if (
                              event.key === "Enter" &&
                              !statusMenuOpenRef.current &&
                              index === displayUsers.length - 1 &&
                              user.txtUserID.trim() !== ""
                            ) {
                              event.preventDefault();
                              addNewRowAfter(index);
                            }
                          }}
                          styles={selectStyles}
                        />
                      </div>

                      {/* the X of the row, at the right end */}
                      {user.txtUserID.trim() !== "" &&
                        (user.txtOriginal_UserID === "" || perms.delete) && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => handleDeleteRow(index)}
                          className="
                            inline-flex
                            h-[23px]
                            w-[20px]
                            shrink-0
                            items-center
                            justify-center
                            rounded
                            text-slate-400
                            hover:text-red-500
                          "
                          aria-label={`Delete ${user.txtUserID}`}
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

        {/* ============================================================
            ACTION BUTTONS
        ============================================================ */}

        <TransactionActions
          className="mt-[14px] flex justify-center gap-3"
          actions={[
            {
              id: "btnSave",
              label: "Save",
              underlineIndex: 0,
              onClick: handleSave,
              disabled: !perms.save,
            },
            {
              id: "btnPrint",
              label: "Print",
              underlineIndex: 0,
              onClick: handlePrint,
              disabled: !perms.print,
            },
            { id: "btnClear", label: "Clear", onClick: handleClear },
          ]}
        />

        </div>
      </div>

    </div>

    {/* the "Do you want to delete ?" question - outside the root div so the page's
        Enter handling does not take the Enter of the Yes / No buttons */}
    {dialog}
    {messageDialog}

    {/* the Print Preview (after Print) */}
    {preview && (
      <ReportPreview
        showClose={false}
        html={buildHtml(preview)}
        fileBase="UserLogin"
        onPrint={() => printUserLoginReport(preview)}
        buildPdf={() => buildUserLoginPdf(preview)}
        fetchExcel={fetchExcel}
        onClose={() => setPreview(null)}
      />
    )}
    </>
  );
};

export default UserLogin;