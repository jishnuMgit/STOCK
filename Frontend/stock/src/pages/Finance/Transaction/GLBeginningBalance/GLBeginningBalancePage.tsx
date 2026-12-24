import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { tryGetServerDate } from "../../../../utils/serverDate";
import { getDocTypeNo } from "../../../../utils/docTypeNo";
import { buildFileName } from "../../../../utils/fileName";
import GLBeginningBalanceHeader from "../../../../components/Transaction/GLBeginningBalance/GLBeginningBalanceHeader";
import GLBeginningBalanceTable from "../../../../components/Transaction/GLBeginningBalance/GLBeginningBalanceTable";
import GLBeginningBalanceFooter from "../../../../components/Transaction/GLBeginningBalance/GLBeginningBalanceFooter";
import ReportPreview from "../../../../components/common/ReportPreview";
import { buildGLBeginningBalancePdf } from "../../../../components/Transaction/GLBeginningBalance/GLBeginningBalancePdf";
import {
  buildHtml,
  printGLBeginningBalanceReport,
  type PrintReport,
} from "../../../../components/Transaction/GLBeginningBalance/RptGLBeginningBalance";
import {
  MENU_ID,
  api,
  defaultDate,
  formatAmount,
  padRows,
  toAmount,
  useGLBeginningBalanceLookups,
  type GLBeginningBalanceRow,
  type Option,
} from "../../../../components/Transaction/GLBeginningBalance/GLBeginningBalanceShared";
import { useCtrlShortcuts } from "../../../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../../../hooks/useButtonPermissions";
import { useConfirmModal } from "../../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { deleteSuccessMessage } from "../../../../hooks/useDeleteToast";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import { usePageKeyScroll } from "../../../../hooks/usePageKeyScroll";

// ============================================================

// ============================================================

const focusField = (field?: string) => {
  if (!field) return;

  const element =
    document.getElementById(field) ??
    document.querySelector<HTMLElement>(`[name="${field}"]`);

  element?.focus();
};

const round2 = (value: number) => Math.round(value * 100) / 100;

// the title of the question windows
const SCREEN_TITLE = "GL. Beginning Balance";
// the doc type and doc no of a Beginning Balance (one per branch), for fdoctypeno
const DOC_TYPE = "BG";
const DOC_NO = "BG";

const GLBeginningBalance: React.FC = () => {
  const PstrYear = localStorage.getItem("PstrYear") ?? "";

  const perms = useButtonPermissions(MENU_ID);
  // the common themed question window (the same as the Purchase Invoice screen)
  const { confirm, dialog: confirmDialog } = useConfirmModal();
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal(SCREEN_TITLE);

  // the head accounts and the cost centers of the grid's boxes
  const { accountsByID, accountsByName, costCenters } =
    useGLBeginningBalanceLookups(notify);

  const [lkpBranch, setLkpBranch] = useState<Option | null>(null);
  // the branch list and the user's default branch have been loaded (the cursor can start)
  const [branchesLoaded, setBranchesLoaded] = useState(false);
  const handleBranchesLoaded = useCallback(() => setBranchesLoaded(true), []);
  // yyyy-mm-dd
  const [dtpDate, setDtpDate] = useState(() => defaultDate(PstrYear));
  const [rows, setRows] = useState<GLBeginningBalanceRow[]>(() => padRows([]));
  // the branch has a balance: the button says Modify, not Save
  const [chkSaved, setChkSaved] = useState(false);
  // posted: the page is locked
  const [chkPosted, setChkPosted] = useState(false);
  // who saved / last modified the document and when ("ADMIN 12 Dec 2026 09:16:40"), shown as C.: / M.: (common/AuditInfoRow)
  const [audit, setAudit] = useState({ createdBy: "", modifiedBy: "" });
  const [saving, setSaving] = useState(false);
  // the Print Preview (after Print): the report the server sent, and the branch and
  // date it was made for (the Excel file is made for the same ones)
  const [preview, setPreview] = useState<{
    report: PrintReport;
    lkpBranch: string;
    dtpDate: string;
    fileBase: string;
  } | null>(null);

  // bumped after a Save / Modify / Delete / Clear so the branch's balance is loaded again
  const [reloadKey, setReloadKey] = useState(0);

  // only the answer of the latest request may fill the grid
  const loadRequest = useRef(0);

  const branchID = lkpBranch?.value ?? "";

  // where the cursor starts: Date when a branch is already chosen (the user's default
  // branch), else the Branch box
  useInitialFocus(branchesLoaded, lkpBranch ? "dtpDate" : "lkpBranch");

  // ----------------------------------------------------------
  // LOAD (the old SetupDocument): the balance of the branch - the lines, the date
  // and who saved / modified it. A branch with no balance gives an empty grid.
  // ----------------------------------------------------------

  useEffect(() => {
    const requestNo = ++loadRequest.current;

    const showNew = () => {
      setRows(padRows([]));
      setChkSaved(false);
      setChkPosted(false);
      setAudit({ createdBy: "", modifiedBy: "" });
    };

    if (branchID === "") {
      showNew();
      return;
    }

    const loadBalance = async () => {
      try {
        const PstrCoID = localStorage.getItem("PstrCoID");

        if (!PstrCoID) {
          notify.error("getGLBeginningBalance: no PstrCoID in localStorage");
          return;
        }

        const params = new URLSearchParams({
          PstrCoID,
          PstrYear,
          lkpBranch: branchID,
        });

        const response = await fetch(
          `${api}/GLBeginningBalance/getGLBeginningBalance?${params.toString()}`,
          { credentials: "include" },
        );

        const result = await response.json();

        if (requestNo !== loadRequest.current) return;

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load the Beginning Balance");
          showNew();
          return;
        }

        const lines: GLBeginningBalanceRow[] = (result.data || []).map(
          (row: {
            lkpAccountID: string;
            lkpCCID: string | null;
            txtDebit: string | number | null;
            txtCredit: string | number | null;
          }) => ({
            lkpAccountID: row.lkpAccountID,
            lkpCCID: row.lkpCCID ?? "",
            // a saved line has an amount: the other one shows 0.00
            txtDebit: toAmount(String(row.txtDebit ?? "")) === 0 ? "0.00" : String(row.txtDebit),
            txtCredit: toAmount(String(row.txtCredit ?? "")) === 0 ? "0.00" : String(row.txtCredit),
          }),
        );

        setRows(padRows(lines));
        setChkSaved(Boolean(result.chkSaved));
        setChkPosted(Boolean(result.chkPosted));

        // the date of the saved balance
        if (result.header?.dtpDate) {
          setDtpDate(result.header.dtpDate);
        }

        // "C.: X date / M.: Y date" (the old form's Created By / Last Modified By)
        const header = result.header;

        setAudit({
          createdBy: header?.txtSavedBy ? `${header.txtSavedBy} ${header.txtSavedOn ?? ""}`.trim() : "",
          modifiedBy: header?.txtModifiedBy ? `${header.txtModifiedBy} ${header.txtModifiedOn ?? ""}`.trim() : "",
        });
      } catch (error: unknown) {
        if (requestNo !== loadRequest.current) return;

        console.error("getGLBeginningBalance error:", error);
        notify.error("Failed to load the Beginning Balance");
      }
    };

    loadBalance();
  }, [branchID, reloadKey, PstrYear]);

  // ----------------------------------------------------------
  // TOTALS (the old UpdateTotalSummary)
  // ----------------------------------------------------------

  const totalDebit = rows.reduce((sum, row) => sum + toAmount(row.txtDebit), 0);
  const totalCredit = rows.reduce((sum, row) => sum + toAmount(row.txtCredit), 0);
  const difference = round2(totalDebit - totalCredit);

  const accountByCode = useMemo(
    () => new Map(accountsByID.map((option) => [option.value, option])),
    [accountsByID],
  );

  const canSaveOrModify = chkSaved ? perms.modify : perms.save;

  // ----------------------------------------------------------
  // SAVE / MODIFY (the old cmdSave_Click): the server checks everything again,
  // and the button rights
  // ----------------------------------------------------------

  const handleSave = async () => {
    if (saving || chkPosted) return;

    if (!canSaveOrModify) {
      notify.error(
        `You do not have permission to ${chkSaved ? "Modify" : "Save"}.`,
      );
      return;
    }

    // the old ValidateMe
    if (!lkpBranch) {
      notify.info("Please select a 'Branch'");
      focusField("lkpBranch");
      return;
    }

    if (!dtpDate) {
      notify.info("Please select 'Date'");
      focusField("dtpDate");
      return;
    }

    // the old DeleteEmptyRow: a row with no account is not saved
    const filled = rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => row.lkpAccountID !== "");

    if (filled.length === 0) {
      notify.info("There is no information for saving.");
      focusField("lkpAccountID-0");
      return;
    }

    // the old ValidateGrid / ValidateRow
    const seen = new Set<string>();

    for (const { row, index } of filled) {
      const account = accountByCode.get(row.lkpAccountID);

      if (account?.chkHaveCC && !row.lkpCCID) {
        notify.info(`Account ID : ${row.lkpAccountID} - 'Cost Center' is required`);
        focusField(`lkpCCID-${index}`);
        return;
      }

      const debit = toAmount(row.txtDebit);
      const credit = toAmount(row.txtCredit);

      if (debit !== 0 && credit !== 0) {
        notify.info(`Account ID : ${row.lkpAccountID} - Please input either 'Debit' or 'Credit'`);
        focusField(`txtDebit-${index}`);
        return;
      }

      if (debit === 0 && credit === 0) {
        notify.info(`Account ID : ${row.lkpAccountID} - Please input 'Debit' or 'Credit'`);
        focusField(`txtDebit-${index}`);
        return;
      }

      const key = `${row.lkpAccountID}|${account?.chkHaveCC ? row.lkpCCID : ""}`;

      if (seen.has(key)) {
        notify.info("Account already exists");
        focusField(`lkpAccountID-${index}`);
        return;
      }

      seen.add(key);
    }

    // the old form only warns about this and saves anyway
    if (difference !== 0) {
      notify.info("'Total Credit' must be equal to 'Total Debit'");
    }

    setSaving(true);

    try {
      // the time of the save: the database server's clock (the common /datetime/server-date), written on every line
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(`${api}/GLBeginningBalance/saveGLBeginningBalance`, {
        method: "POST",
        credentials: "include", // the server checks the session, the user and the rights
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          PstrCoID: localStorage.getItem("PstrCoID"),
          PstrYear,
          lkpBranch: lkpBranch.value,
          dtpDate,
          dtpServerDate,
          // stored as fdoctypeno, as on Receipt
          txtDocTypeNo: getDocTypeNo(DOC_TYPE, DOC_NO),
          rows: filled.map(({ row, index }) => ({
            txtGridRow: index,
            lkpAccountID: row.lkpAccountID,
            lkpCCID: row.lkpCCID,
            txtDebit: row.txtDebit,
            txtCredit: row.txtCredit,
          })),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(
          result.message ||
            (chkSaved ? "Not modified, try again" : "Not saved, try again"),
        );
        focusField(result.field);
        return;
      }

      // the old form cleared and loaded the branch again - after OK
      notify.success(result.message, () => {
        setReloadKey((previous) => previous + 1);
      });
    } catch (error: unknown) {
      console.error("saveGLBeginningBalance error:", error);
      notify.error(chkSaved ? "Not modified, try again" : "Not saved, try again");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // DELETE (the old cmdDelete_Click): the whole balance of the branch, after
  // "Do you want to delete?"
  // ----------------------------------------------------------

  const handleDelete = async () => {
    if (saving || !chkSaved || chkPosted || !lkpBranch) return;

    if (!perms.delete) {
      notify.error("You do not have permission to Delete.");
      return;
    }

    // the question and the buttons of the Payment screen
    const shouldDelete = await confirm({
      title: SCREEN_TITLE,
      message: "Do you want to Delete?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });

    if (!shouldDelete) return;

    setSaving(true);

    try {
      const response = await fetch(`${api}/GLBeginningBalance/deleteGLBeginningBalance`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          PstrCoID: localStorage.getItem("PstrCoID"),
          PstrYear,
          lkpBranch: lkpBranch.value,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not deleted, try again");
        return;
      }

      // the common message of a delete (hooks/useDeleteToast.ts, the same on every screen), then the branch is loaded again
      notify.success(deleteSuccessMessage(SCREEN_TITLE), () => {
        setReloadKey((previous) => previous + 1);
      });
    } catch (error: unknown) {
      console.error("deleteGLBeginningBalance error:", error);
      notify.error("Not deleted, try again");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------
  // POST (the old cmdPost_Click): marks the branch's saved balance posted, and the
  // page is locked after it. As in the old form it does not ask first, and posting
  // does not need debit to equal credit.
  // ----------------------------------------------------------

  const handlePost = async () => {
    if (saving || !chkSaved || chkPosted) return;

    if (!perms.post) {
      notify.error("You do not have permission to Post.");
      return;
    }

    // the old ValidateMe("T")
    if (!lkpBranch) {
      notify.info("Please select a 'Branch'");
      focusField("lkpBranch");
      return;
    }

    if (!dtpDate) {
      notify.info("Please select 'Date'");
      focusField("dtpDate");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(`${api}/GLBeginningBalance/postGLBeginningBalance`, {
        method: "POST",
        credentials: "include", // the server checks the session, the user and the rights
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          PstrCoID: localStorage.getItem("PstrCoID"),
          PstrYear,
          lkpBranch: lkpBranch.value,
          dtpDate,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not posted, try again");
        focusField(result.field);
        return;
      }

      // the old form loaded the branch again: it is posted now, so it is locked - after OK
      notify.success(result.message, () => {
        setReloadKey((previous) => previous + 1);
      });
    } catch (error: unknown) {
      console.error("postGLBeginningBalance error:", error);
      notify.error("Not posted, try again");
    } finally {
      setSaving(false);
    }
  };

  // ----------------------------------------------------------

  // ----------------------------------------------------------

  // the body of the Print and Excel requests: the branch and the date
  const printBody = (branch: string, date: string) =>
    JSON.stringify({
      PstrCoID: localStorage.getItem("PstrCoID"),
      PstrYear: localStorage.getItem("PstrYear"),
      lkpBranch: branch,
      dtpDate: date,
    });

  const handlePrint = async () => {
    if (saving || preview) return;

    if (!perms.print) {
      notify.error("You do not have permission to Print.");
      return;
    }

    // the old ValidateMe("P")
    if (!lkpBranch) {
      notify.info("Please select a 'Branch'");
      focusField("lkpBranch");
      return;
    }

    if (!dtpDate) {
      notify.info("Please select 'Date'");
      focusField("dtpDate");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(`${api}/GLBeginningBalance/printGLBeginningBalance`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: printBody(lkpBranch.value, dtpDate),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "The Beginning Balance could not be printed.");
        focusField(result.field);
        return;
      }

      setPreview({
        report: { ...result.header, rows: result.data || [] },
        lkpBranch: lkpBranch.value,
        dtpDate,
        // the document type and the branch, as the other documents ("ST JD-2600001"): "BG JD"
        fileBase: buildFileName("BG", lkpBranch.value),
      });
    } catch (error: unknown) {
      console.error("printGLBeginningBalance error:", error);
      notify.error("Cannot connect to Beginning Balance API.");
    } finally {
      setSaving(false);
    }
  };

  // the Excel file of the Print Preview, made by the server (null after an error)
  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;

    const response = await fetch(`${api}/GLBeginningBalance/downloadGLBeginningBalanceExcel`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: printBody(preview.lkpBranch, preview.dtpDate),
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
            ? "Excel is not available: the downloadGLBeginningBalanceExcel route was not found (404)"
            : `Could not create the Excel file (error ${response.status})`;
      }

      notify.error(message);
      return null;
    }

    return response.blob();
  };

  // ----------------------------------------------------------
  // CLEAR (the old Cancel): back to what is saved - the changes are dropped and the
  // branch's balance is loaded again
  // ----------------------------------------------------------

  const handleClear = () => {
    if (saving) return;

    setReloadKey((previous) => previous + 1);
  };

  // the x of a row: asks first, then the line leaves the grid (it is gone from the
  // database when the balance is saved) and the cursor goes back to its Account ID
  const handleRemoveRow = async (index: number) => {
    if (saving) return;

    const shouldRemove = await confirm({
      title: SCREEN_TITLE,
      message: "Do you want to Delete?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });

    if (!shouldRemove) return;

    setRows((previous) => padRows(previous.filter((_, rowIndex) => rowIndex !== index)));

    // the common message of a delete; after its OK the cursor goes back into the grid
    notify.success(deleteSuccessMessage(SCREEN_TITLE), () => {
      // after the grid has been drawn again
      setTimeout(() => document.getElementById(`lkpAccountID-${index}`)?.focus(), 0);
    });
  };

  // The keys of the Payment screen: Ctrl+S Save (nothing saved yet) or Modify (saved), Ctrl+D Delete, Ctrl+P Print.
  // With the Print Preview open only Ctrl+P works: it prints the report that is shown (Save, Delete and Post are off).
  // Page Down / Page Up scroll the screen even while the cursor is in a grid cell
  usePageKeyScroll();

  useCtrlShortcuts(
    preview
      ? { p: () => printGLBeginningBalanceReport(preview.report) }
      : { s: handleSave, d: handleDelete, p: handlePrint, o: handlePost }
  );

  return (
    <div className="pt-6 min-h-fit bg-slate-100 px-5 pb-2 flex flex-col justify-start items-center gap-2.5">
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
      <main className="relative mx-auto h-fit lg:w-275 md:w-[55%] max-w-362.5 min-w-[950px] overflow-hidden bg-white border border-gray-400 text-[#202020]">
        <div className="flex h-full w-full flex-col">
          <GLBeginningBalanceHeader
            lkpBranch={lkpBranch}
            onBranchChange={setLkpBranch}
            dtpDate={dtpDate}
            onDateChange={setDtpDate}
            disabled={chkPosted}
            onBranchesLoaded={handleBranchesLoaded}
          />

          <GLBeginningBalanceTable
            rows={rows}
            setRows={setRows}
            accountsByID={accountsByID}
            accountsByName={accountsByName}
            costCenters={costCenters}
            disabled={chkPosted}
            onRemoveRow={handleRemoveRow}
          />

          <GLBeginningBalanceFooter
            txtDebitTotal={formatAmount(totalDebit)}
            txtCreditTotal={formatAmount(totalCredit)}
            txtDifference={formatAmount(difference)}
            chkDifferent={difference !== 0}
            audit={audit}
            chkSaved={chkSaved}
            chkPosted={chkPosted}
            saving={saving}
            canSaveOrModify={canSaveOrModify}
            canDelete={perms.delete}
            canPost={perms.post}
            canPrint={perms.print}
            onSave={handleSave}
            onDelete={handleDelete}
            onPost={handlePost}
            onPrint={handlePrint}
            onClear={handleClear}
          />
        </div>
      </main>

      {/* the "Do you want to delete?" question */}
      {confirmDialog}
      {messageDialog}

      {/* the Print Preview (after Print) */}
      {preview && (
        <ReportPreview
          showClose={false}
          // the preview only: the C.C. ID column is 6% wide, as the C.C ID of the General Ledger preview (the Name column
          // takes the rest). Print and the PDF keep their own widths
          html={buildHtml(preview.report).replace(
            '<col style="width:51%" /><col style="width:10%" />',
            '<col style="width:55%" /><col style="width:6%" />',
          )}
          fileBase={preview.fileBase}
          onPrint={() => printGLBeginningBalanceReport(preview.report)}
          buildPdf={() => buildGLBeginningBalancePdf(preview.report)}
          fetchExcel={fetchExcel}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
};

export default GLBeginningBalance;
