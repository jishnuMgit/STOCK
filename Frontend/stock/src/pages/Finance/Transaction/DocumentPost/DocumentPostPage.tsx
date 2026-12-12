import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import React, { useEffect, useMemo, useState } from "react";
import { useAltShortcuts } from "../../../../hooks/useAltShortcuts";
import { useCtrlShortcuts } from "../../../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../../../hooks/useButtonPermissions";
import { useMessageModal } from "../../../../hooks/useMessageModal";

import CommonTableSelect from "../../../../components/common/CommonTableSelect";
import { filterLabelOrValue } from "../../../../components/BranchSelect/branchSelectParts";

import dayjs from "dayjs";

import {
  AdapterDayjs,
} from "@mui/x-date-pickers/AdapterDayjs";

import {
  DatePicker,
} from "@mui/x-date-pickers/DatePicker";

import {
  LocalizationProvider,
} from "@mui/x-date-pickers/LocalizationProvider";
import Header from "../../../../components/common/Header";

// ============================================================
// TYPES
// ============================================================

type Option = {
  value: string;
  label: string;
};

// one row of the grid (names = the element ids and the server's keys); a row with no txtDocNo is an empty line
type TableRow = {
  id: number;
  lkpDocument: string;
  txtDocNo: string;
  txtDate: string;
  txtAccountID: string;
  txtDocAmt: string;
  chkSelect: boolean;
};

// dbo.tblmenu fmenuid of the Document Post page (mnuFinDocPost)
const MENU_ID = "110109";

// the title of the screen: the heading, and the name in its messages
const SCREEN_TITLE = "Document Post";

const api = import.meta.env.VITE_API_URL;

// the grid always shows at least this many lines
const MIN_ROWS = 12;

const DATE_FORMAT = "DD-MM-YYYY";

const formatAmount = (value: number): string =>
  value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// GetData's request: the documents that are not posted yet (no state here, so the page can set it from a .then)
type UnpostedResult = { rows: TableRow[] } | { message: string };

const fetchUnposted = async (query: URLSearchParams): Promise<UnpostedResult> => {
  const response = await fetch(`${api}/DocumentPost/list?${query.toString()}`, {
    credentials: "include",
  });
  const result = await response.json();

  if (!response.ok || !result.success) {
    return { message: result.message || "Failed to load the documents" };
  }

  return {
    rows: result.rows.map(
      (
        r: {
          lkpDocument: string;
          txtDocNo: string;
          txtDate: string;
          txtAccountID: string;
          txtDocAmt: number;
        },
        index: number,
      ) => ({
        id: index + 1,
        lkpDocument: r.lkpDocument,
        txtDocNo: r.txtDocNo,
        txtDate: dayjs(r.txtDate).format(DATE_FORMAT),
        txtAccountID: r.txtAccountID,
        txtDocAmt: formatAmount(Number(r.txtDocAmt)),
        chkSelect: true,
      }),
    ),
  };
};

// ============================================================
// HEADER DATE PICKER STYLE
// ============================================================

const datePickerSx = {
  width: "140px",

  "& .MuiPickersTextField-root": {
    width: "140px",
  },

  "& .MuiPickersInputBase-root": {
    width: "140px",
    height: "30px",
    minHeight: "30px",
    boxSizing: "border-box",
    borderRadius: "4px",
    backgroundColor: "#ffffff",
    fontSize: "12px",
    padding: 0,
    overflow: "hidden",
  },

  "& .MuiPickersInputBase-sectionsContainer": {
    paddingLeft:
      "10px !important",

    paddingRight:
      "0px !important",

    marginBottom:
      "-5px !important",

    marginLeft:
      "0px !important",

    boxSizing:
      "border-box",

    overflow: "hidden",
  },

  "& .MuiPickersInputBase-sectionContent": {
    fontSize: "12px",
    color: "#344054",
  },

  "& .MuiPickersInputBase-input": {
    minWidth: 0,
    width: "100%",
    fontSize: "12px",
    padding: 0,
    height: "30px",
    boxSizing: "border-box",
  },

  "& .MuiInputAdornment-root": {
    margin: 0,
    padding: 0,
  },

  "& .MuiIconButton-root": {
    width: "24px",
    height: "24px",
    padding: "2px",
    margin: 0,
  },

  "& .MuiSvgIcon-root": {
    fontSize: "16px",
  },

  "& .MuiPickersOutlinedInput-notchedOutline": {
    borderColor:
      "#B7C7D7 !important",
  },

  "& .MuiPickersInputBase-root:hover .MuiPickersOutlinedInput-notchedOutline":
  {
    borderColor:
      "#B7C7D7 !important",
  },

  "& .MuiPickersInputBase-root.Mui-focused .MuiPickersOutlinedInput-notchedOutline":
  {
    borderColor:
      "#B7C7D7 !important",

    borderWidth: "1px",
  },

  "& .MuiPickersInputBase-root.Mui-error .MuiPickersOutlinedInput-notchedOutline":
  {
    borderColor:
      "#B7C7D7 !important",
  },

  "& .MuiPickersInputBase-root.Mui-error:hover .MuiPickersOutlinedInput-notchedOutline":
  {
    borderColor:
      "#B7C7D7 !important",
  },

  "& .MuiPickersInputBase-root.Mui-error.Mui-focused .MuiPickersOutlinedInput-notchedOutline":
  {
    borderColor:
      "#B7C7D7 !important",
  },
};

// ============================================================
// TABLE DATE PICKER STYLE
// ============================================================

const tableDatePickerSx = {
  width: "100%",

  "& .MuiPickersTextField-root": {
    width: "100%",
  },

  "& .MuiPickersInputBase-root": {
    width: "100%",

    height: "29px",

    minHeight: "29px",

    boxSizing: "border-box",

    borderRadius: "0px",

    backgroundColor:
      "transparent",

    fontSize: "14px",

    padding: 0,

    overflow: "hidden",
  },

  // ----------------------------------------------------------
  // REMOVE DATE PICKER OUTLINE
  // The table cell itself already provides the border.
  // ----------------------------------------------------------

  "& .MuiPickersOutlinedInput-notchedOutline": {
    border: "0 !important",
  },

  "& .MuiPickersInputBase-root:hover .MuiPickersOutlinedInput-notchedOutline":
  {
    border: "0 !important",
  },

  "& .MuiPickersInputBase-root.Mui-focused .MuiPickersOutlinedInput-notchedOutline":
  {
    border: "0 !important",
  },

  "& .MuiPickersInputBase-root.Mui-error .MuiPickersOutlinedInput-notchedOutline":
  {
    border: "0 !important",
  },

  "& .MuiPickersInputBase-sectionsContainer": {
    height: "29px",

    paddingLeft:
      "8px !important",

    paddingRight:
      "0px !important",

    margin: "0 !important",

    boxSizing:
      "border-box",

    overflow:
      "hidden",

    display: "flex",

    alignItems:
      "center",
  },

  "& .MuiPickersInputBase-sectionContent": {
    fontSize: "14px",

    color: "#344054",
  },

  "& .MuiPickersInputBase-input": {
    minWidth: 0,

    width: "100%",

    fontSize: "14px",

    padding: 0,

    height: "29px",

    boxSizing:
      "border-box",
  },

  "& .MuiInputAdornment-root": {
    margin: 0,

    padding: 0,
  },

  "& .MuiIconButton-root": {
    width: "25px",

    height: "25px",

    padding: "2px",

    margin: 0,
  },

  "& .MuiSvgIcon-root": {
    fontSize: "16px",
  },
};

// ============================================================
// CHECKBOX
// ============================================================

type GreenCheckboxProps = {
  checked: boolean;

  onChange: (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => void;

  id?: string;
};

const GreenCheckbox: React.FC<
  GreenCheckboxProps
> = ({
  checked,
  onChange,
  id,
}) => {
    return (
      <label
        className="
        relative
        inline-flex
        h-[13px]
        w-[13px]
        cursor-pointer
        items-center
        justify-center
      "
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={onChange}
          className="
          peer
          absolute
          h-[13px]
          w-[13px]
          cursor-pointer
          appearance-none
          rounded-[3px]
          border
          border-[#65d69a]
          bg-white
          outline-none
        "
        />

        <span
          className="
          pointer-events-none
          absolute
          left-0
          top-0
          flex
          h-[13px]
          w-[13px]
          items-center
          justify-center
          rounded-[3px]
          bg-[#65d69a]
          opacity-0
          peer-checked:opacity-100
        "
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 16 16"
            className="
            h-[10px]
            w-[10px]
          "
            fill="none"
          >
            <path
              d="M3 8L6.5 11.5L13 4.5"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </label>
    );
  };

// ============================================================
// INITIAL ROWS
// ============================================================

const createEmptyRow =
  (id: number): TableRow => ({
    id,
    lkpDocument: "",
    txtDocNo: "",
    txtDate: "",
    txtAccountID: "",
    txtDocAmt: "",
    chkSelect: false,
  });

// ============================================================
// PAGE
// ============================================================

const DocumentPostPage: React.FC =
  () => {
    const perms = useButtonPermissions(MENU_ID);

    // the messages (warnings, errors, posted ...) are the common message window, as on the other screens
    const { notify, dialog: messageDialog } = useMessageModal(SCREEN_TITLE);

    // the login year: the documents of this year are listed and posted
    const PstrYear = localStorage.getItem("PstrYear") ?? "";

    // ========================================================
    // BRANCH (names = the element ids and the server's keys)
    // ========================================================

    const [branchOptions, setBranchOptions] =
      useState<Option[]>([]);

    const [lkpBranch, setLkpBranch] =
      useState<Option | null>(null);

    const [defaultBranch, setDefaultBranch] =
      useState<Option | null>(null);

    const [lookupsLoaded, setLookupsLoaded] =
      useState(false);

    // the cursor starts on the Branch box
    useInitialFocus(lookupsLoaded, "lkpBranch");

    // ========================================================
    // HEADER DATE (As On Date, DD-MM-YYYY; today when the page opens)
    // ========================================================

    const [
      dtpAsOnDate,
      setDtpAsOnDate,
    ] = useState<string>(
      dayjs().format(DATE_FORMAT),
    );

    // ========================================================
    // TABLE ROWS: the documents that are not posted yet
    // ========================================================

    const [rows, setRows] =
      useState<TableRow[]>([]);

    const [posting, setPosting] =
      useState(false);

    // the grid shows at least MIN_ROWS lines; the empty ones are blank
    const displayRows = useMemo(
      () =>
        rows.length >= MIN_ROWS
          ? rows
          : [
            ...rows,
            ...Array.from(
              {
                length:
                  MIN_ROWS -
                  rows.length,
              },
              (_, index) =>
                createEmptyRow(
                  rows.length +
                  index +
                  1,
                ),
            ),
          ],
      [rows],
    );

    const selectedRows = useMemo(
      () =>
        rows.filter(
          (row) =>
            row.chkSelect,
        ),
      [rows],
    );

    // ========================================================
    // ALL SELECTED
    // ========================================================

    const allSelected =
      rows.length > 0 &&
      selectedRows.length === rows.length;

    // the total of the ticked documents
    const txtDocumentAmt =
      selectedRows.length > 0
        ? formatAmount(
          selectedRows.reduce(
            (sum, row) =>
              sum +
              Number(
                row.txtDocAmt.replace(
                  /,/g,
                  "",
                ),
              ),
            0,
          ),
        )
        : "";

    // ========================================================
    // THE LOOKUPS (frmFinDocPost_Load / FillCombos)
    // ========================================================

    useEffect(() => {
      const loadLookups =
        async () => {
          try {
            const response =
              await fetch(
                `${api}/DocumentPost/lookups`,
                {
                  credentials:
                    "include",
                },
              );
            const result =
              await response.json();

            if (
              !response.ok ||
              !result.success
            ) {
              notify.error(
                result.message ||
                "Failed to load the lookups",
              );
              return;
            }

            const branches: Option[] =
              result.branches.map(
                (b: {
                  lkpBranch: string;
                  txtBranchName: string;
                }) => ({
                  value:
                    b.lkpBranch,
                  label:
                    b.txtBranchName,
                }),
              );

            // the user's default branch, else the first one
            const branch =
              branches.find(
                (b) =>
                  b.value ===
                  result.lkpDefaultBranch,
              ) ??
              branches[0] ??
              null;

            setBranchOptions(
              branches,
            );
            setDefaultBranch(branch);
            setLkpBranch(branch);
          } catch {
            notify.error(
              `Cannot connect to ${SCREEN_TITLE} API.`,
            );
          } finally {
            setLookupsLoaded(true);
          }
        };

      void loadLookups();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ========================================================
    // GetData: the documents that are not posted yet. It runs when the Branch or the As On Date
    // changes - and after a post (reloadKey). All the rows come back ticked.
    // ========================================================

    const [reloadKey, setReloadKey] =
      useState(0);

    useEffect(() => {
      const asOn = dayjs(
        dtpAsOnDate,
        DATE_FORMAT,
        true,
      );

      // nothing to list until the Branch is chosen and the date is a whole date
      if (!lkpBranch || !asOn.isValid()) {
        return;
      }

      let cancelled = false;

      fetchUnposted(
        new URLSearchParams({
          PstrYear,
          lkpBranch: lkpBranch.value,
          dtpAsOnDate:
            asOn.format("YYYY-MM-DD"),
        }),
      )
        .then((result) => {
          if (cancelled) return;

          if ("rows" in result) {
            setRows(result.rows);
          } else {
            setRows([]);
            notify.warning(
              result.message,
            );
          }
        })
        .catch(() => {
          if (!cancelled)
            notify.error(
              `Cannot connect to ${SCREEN_TITLE} API.`,
            );
        });

      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      lkpBranch,
      dtpAsOnDate,
      PstrYear,
      reloadKey,
    ]);

    // ========================================================
    // SELECT ALL
    // ========================================================

    const handleSelectAll = (
      checked: boolean,
    ) => {
      setRows(
        (currentRows) =>
          currentRows.map(
            (row) => ({
              ...row,

              chkSelect:
                checked,
            }),
          ),
      );
    };

    // ========================================================
    // ROW CHECKBOX
    // ========================================================

    const handleRowSelect = (
      id: number,
      checked: boolean,
    ) => {
      setRows(
        (currentRows) =>
          currentRows.map(
            (row) =>
              row.id === id
                ? {
                  ...row,

                  chkSelect:
                    checked,
                }
                : row,
          ),
      );
    };

    // ========================================================
    // POST (cmdPost_Click)
    // ========================================================

    const handlePost = async () => {
      if (posting) return;

      if (!perms.post) {
        notify.error(
          "You do not have permission to Post.",
        );
        return;
      }

      if (!lkpBranch) {
        notify.warning(
          "Please select a 'Branch'",
        );
        return;
      }

      const asOn = dayjs(
        dtpAsOnDate,
        DATE_FORMAT,
        true,
      );

      if (!asOn.isValid()) {
        notify.warning(
          "Please enter 'As On Date'",
        );
        return;
      }

      const documents =
        selectedRows.map((row) => ({
          lkpDocument:
            row.lkpDocument,
          txtDocNo: row.txtDocNo,
        }));

      if (documents.length === 0) {
        notify.warning(
          "Please select a Document to post",
        );
        return;
      }

      setPosting(true);

      try {
        const response =
          await fetch(
            `${api}/DocumentPost/post`,
            {
              method: "POST",
              credentials:
                "include", // the server checks the session and the rights
              headers: {
                "Content-Type":
                  "application/json",
              },
              body: JSON.stringify({
                PstrYear,
                lkpBranch:
                  lkpBranch.value,
                dtpAsOnDate:
                  asOn.format(
                    "YYYY-MM-DD",
                  ),
                documents,
              }),
            },
          );
        const result =
          await response.json();

        if (
          !response.ok ||
          !result.success
        ) {
          notify.error(
            result.message ||
            "The documents could not be posted",
          );
          return;
        }

        // the documents the database refused to post, and why
        if (result.txtErrorMessage) {
          notify.error(
            <div
              style={{
                whiteSpace:
                  "pre-line",
              }}
            >
              {result.txtErrorMessage}
            </div>,
          );
        }

        // green when something was posted, a warning when nothing was
        const notice = (
          <div
            style={{
              whiteSpace:
                "pre-line",
            }}
          >
            {result.message}
          </div>
        );

        if (result.txtPostedCount > 0)
          notify.success(notice);
        else notify.warning(notice);

        setReloadKey(
          (key) => key + 1,
        );
      } catch {
        notify.error(
          `Cannot connect to ${SCREEN_TITLE} API.`,
        );
      } finally {
        setPosting(false);
      }
    };

    // Post: Ctrl+O and Alt+O (the underlined letter of the button)
    useCtrlShortcuts({
      o: () => void handlePost(),
    });
    useAltShortcuts({
      o: () => void handlePost(),
    });

    // ========================================================
    // CLEAR
    // ========================================================

    const handleClear = () => {
      setLkpBranch(defaultBranch);

      setDtpAsOnDate(
        dayjs().format(DATE_FORMAT),
      );

      setRows([]);

      setReloadKey(
        (key) => key + 1,
      );
    };

    // ========================================================
    // RENDER
    // ========================================================

    return (
      <>
      {messageDialog}
      <div
        className="
          flex
          min-h-full
          w-full
          items-start
          justify-center
          bg-white
          pt-6
        "
      >
        <div
          className="
            w-full
            min-w-[900px]
            max-w-[900px]
            border
            border-gray-400
            bg-white
            pb-[12px]
          "
        >

          {/* ==================================================
              TITLE
          ================================================== */}

          <Header Name="Document Post" />

          {/* ==================================================
              HEADER
          ================================================== */}

          <div
            className="
             pt-3
             px-4.5
            "
          >
            <div
              className="
                flex
                w-full
                items-center
              "
            >

              {/* ==============================================
                  BRANCH
              ============================================== */}

              <div
                className="
                  flex
                  h-[30px]
                  items-center
                "
              >
                <label
                  className="
                    mr-[10px]
                    whitespace-nowrap
                    text-right
                    text-[14px]
                  "
                >
                  Branch :
                </label>

                <div
                  className="relative"
                >
                  <CommonTableSelect
                    inputId="lkpBranch"
                    options={
                      branchOptions
                    }
                    value={lkpBranch}
                    onChange={(
                      option,
                    ) =>
                      setLkpBranch(
                        option,
                      )
                    }
                    columns={[
                      {
                        key: "label",
                        label:
                          "Branch",
                      },
                      {
                        key: "value",
                        label: "ID",
                        width:
                          "50px",
                      },
                    ]}
                    placeholder="Select Branch"
                    width="250px"
                    menuWidth="300px"
                    controlFontSize="14px"
                    headerFontSize="12px"
                    borderColor="#d7dee7"
                    hoverBorderColor="#9fdfbc"
                    isClearable={false}
                    filterOption={
                      filterLabelOrValue
                    }
                    noOptionsMessage={() =>
                      "No Branch Found"
                    }
                    menuZIndex={99999}
                    menuPortalTarget={
                      document.body
                    }
                  />
                </div>
              </div>

              {/* ==============================================
                  AS ON DATE
              ============================================== */}

              <div
                className="
                  ml-auto
                  flex
                  items-center
                "
              >
                <label
                  className="
                    mr-[8px]
                    whitespace-nowrap
                    text-[14px]
                  "
                >
                  As On Date :
                </label>

                <div
                  className="relative"
                >
                  <LocalizationProvider
                    dateAdapter={
                      AdapterDayjs
                    }
                  >
                    <DatePicker
                      value={
                        dtpAsOnDate
                          ? dayjs(
                            dtpAsOnDate,
                            "DD-MM-YYYY",
                          )
                          : null
                      }
                      onChange={(
                        newValue,
                      ) => {
                        if (
                          newValue?.isValid()
                        ) {
                          setDtpAsOnDate(
                            newValue.format(
                              "DD-MM-YYYY",
                            ),
                          );
                        } else {
                          setDtpAsOnDate(
                            "",
                          );
                        }
                      }}
                      format="DD-MM-YYYY"
                      slotProps={{
                        textField: {
                          id: "dtpAsOnDate",
                        },

                        openPickerButton: {
                          sx: {
                            padding:
                              "2px",
                            margin: 0,
                          },
                        },

                        inputAdornment: {
                          sx: {
                            margin: 0,
                            padding: 0,
                          },
                        },
                      }}
                      sx={
                        datePickerSx
                      }
                    />
                  </LocalizationProvider>
                </div>
              </div>
            </div>
          </div>

          {/* ==================================================
              SELECT ALL
          ================================================== */}

          <div
            className="
              px-[57px]
              pt-[12px]
              pb-[9px]
            "
          >
            <GreenCheckbox
              id="chkSelect"
              checked={
                allSelected
              }
              onChange={(
                event,
              ) =>
                handleSelectAll(
                  event.target
                    .checked,
                )
              }
            />
          </div>

          {/* ==================================================
              TABLE
          ================================================== */}

          <div
            className="
              mx-[17px]
              overflow-hidden
              border
              border-[#b9efd1]
            "
          >
            <div
              className="
                max-h-[420px]
                overflow-y-auto
              "
            >
              <table
                className="
                  w-full
                  table-fixed
                  border-collapse
                  text-[14px]
                  text-[#344054]
                "
              >
                <thead>
                  <tr
                    className="
                      h-[30px]
                      bg-[#eefbf4]
                    "
                  >
                    <th
                      className="
                        w-[70px]
                        border
                        border-[#b9efd1]
                        px-1
                        font-normal
                      "
                    >
                      Select
                    </th>

                    <th
                      className="
                        w-[160px]
                        border
                        border-[#b9efd1]
                        px-2
                        text-left
                        font-normal
                      "
                    >
                      Document No.
                    </th>

                    <th
                      className="
                        w-[160px]
                        border
                        border-[#b9efd1]
                        px-2
                        text-left
                        font-normal
                      "
                    >
                      Date
                    </th>

                    <th
                      className="
                        w-[160px]
                        border
                        border-[#b9efd1]
                        px-2
                        text-left
                        font-normal
                      "
                    >
                      Customer/Supplier ID
                    </th>

                    <th
                      className="
                        w-[180px]
                        border
                        border-[#b9efd1]
                        px-2
                        text-right
                        font-normal
                      "
                    >
                      Document Amt.
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {displayRows.map(
                    (row) => (
                      <tr
                        key={
                          row.id
                        }
                        className="
                          h-[30px]
                        "
                      >

                        {/* ==================================
                            CHECKBOX
                        ================================== */}

                        <td
                          className="
                            border
                            border-[#b9efd1]
                            text-center
                          "
                        >
                          {row.txtDocNo !== "" && <GreenCheckbox
                            checked={
                              row.chkSelect
                            }
                            onChange={(
                              event,
                            ) =>
                              handleRowSelect(
                                row.id,
                                event
                                  .target
                                  .checked,
                              )
                            }
                          />}
                        </td>

                        {/* ==================================
                            DOCUMENT NO
                        ================================== */}

                        <td
                          className="
                            border
                            border-[#b9efd1]
                            p-0
                          "
                        >
                          <input
                            type="text"
                            id={`txtDocNo-${row.id}`}
                            value={row.txtDocNo}
                            readOnly
                            className="
                              h-[29px]
                              w-full
                              border-0
                              bg-transparent
                              px-2
                              text-[14px]
                              text-[#344054]
                              outline-none
                              focus:border-0
                              focus:outline-none
                            "
                          />
                        </td>

                        {/* ==================================
                            DATE PICKER
                        ================================== */}

                        <td
                          className="
                            border
                            border-[#b9efd1]
                            p-0
                          "
                        >
                          <LocalizationProvider
                            dateAdapter={
                              AdapterDayjs
                            }
                          >
                            <DatePicker
                              value={
                                row.txtDate
                                  ? dayjs(
                                    row.txtDate,
                                    "DD-MM-YYYY",
                                  )
                                  : null
                              }

                              readOnly
                              format="DD-MM-YYYY"

                              slotProps={{
                                textField: {
                                  id: `dtpDate-${row.id}`,

                                  variant:
                                    "outlined",

                                  size:
                                    "small",
                                },

                                openPickerButton: {
                                  sx: {
                                    padding:
                                      "2px",
                                    margin: 0,
                                  },
                                },

                                inputAdornment: {
                                  sx: {
                                    margin: 0,
                                    padding: 0,
                                  },
                                },
                              }}

                              sx={
                                tableDatePickerSx
                              }
                            />
                          </LocalizationProvider>
                        </td>

                        {/* ==================================
                            CUSTOMER / SUPPLIER ID
                        ================================== */}

                        <td
                          className="
                            border
                            border-[#b9efd1]
                            p-0
                          "
                        >
                          <input
                            type="text"
                            id={`txtAccountID-${row.id}`}
                            value={row.txtAccountID}
                            readOnly
                            className="
                              h-[29px]
                              w-full
                              border-0
                              bg-transparent
                              px-2
                              text-[14px]
                              text-[#344054]
                              outline-none
                              focus:border-0
                              focus:outline-none
                            "
                          />
                        </td>

                        {/* ==================================
                            DOCUMENT AMOUNT
                        ================================== */}

                        <td
                          className="
                            border
                            border-[#b9efd1]
                            p-0
                          "
                        >
                          <input
                            type="text"
                            id={`txtDocAmt-${row.id}`}
                            value={row.txtDocAmt}
                            readOnly
                            className="
                              h-[29px]
                              w-full
                              border-0
                              bg-transparent
                              px-2
                              text-right
                              text-[14px]
                              text-[#344054]
                              outline-none
                              focus:border-0
                              focus:outline-none
                            "
                          />
                        </td>

                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          </div>



          {/* ==================================================
              DOCUMENT AMOUNT INPUT
          ================================================== */}

          <div
            className="
              flex
              justify-end
              px-[18px]
              mt-[-30px]
            "
          >
            <input
              id="txtDocumentAmt"
              type="text"
              value={txtDocumentAmt}
              readOnly
              className="
                mt-10
                w-[210px]
                input-style
              "
            />
          </div>

          {/* ==================================================
              BUTTONS
          ================================================== */}

          <div
            className="
              flex
              justify-center
              gap-[15px]
              -mt-5
             
            "
          >
            <button
              type="button"
              onClick={() => void handlePost()}
              disabled={selectedRows.length === 0 || !perms.post || posting}
              className="
                btn-style
              "
            >
              P<u>o</u>st
            </button>

            <button
              type="button"
              onClick={
                handleClear
              }
              className="
                btn-style
              "
            >
              <u>C</u>lear
            </button>
          </div>

        </div>
      </div>
      </>
    );
  };

export default DocumentPostPage;