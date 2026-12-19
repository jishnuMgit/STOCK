import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { SelectInstance } from "react-select";

import JournalTable, {
  type TableField,
  type JournalTableRef,
  type JournalRow,
  type AccountData,
  type CostCenter,
} from "../../../../components/Transaction/Journal/JournalTable";
import JournalForm from "../../../../components/Transaction/Journal/JournalForm";
import JournalHeader from "../../../../components/Transaction/Journal/JournalHeader";
import JournalBottomForm from "../../../../components/Transaction/Journal/JournalBottomForm";
import JournalActions, {
  type JournalActionsRef,
} from "../../../../components/Transaction/Journal/JournalActions";
import JournalPrint, {
  type JournalPrintData,
} from "../../../../components/Transaction/Journal/JournalPrint";
import JournalCopyPage, {
  type CopyReceiptValues,
} from "../../../../components/Transaction/Journal/JournalCopyPage";
import { buildReceiptPdf } from "../../../../components/Transaction/Receipt/save/ReceiptPdf";

import AttachPopup from "../../../../components/common/AttachPopup";
import AuditInfo from "../../../../components/common/AuditInfo";
import { useDocAttachments } from "../../../../hooks/useDocAttachments";
import {
  useJournal,
  JOURNAL_DOC_TYPE,
  JOURNAL_ATTACH_BASE,
  type Branch,
  type JournalType,
  type JournalDivision,
} from "../../../../hooks/useJournal";

import { useConfirmModal } from "../../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import type { CopyOutcome } from "../../../../hooks/useCopyFlow";
import { apiFetch } from "../../../../utils/session";
import { getDocTypeNo } from "../../../../utils/docTypeNo";

/* =========================================================
   HELPERS
========================================================= */

const createRows = (): JournalRow[] =>
  Array.from({ length: 11 }, (_, index) => ({
    id: index + 1,
    accountId: "",
    accountName: "",
    fgcs: "",
    division: "",
    ccId: "",
    debitAmount: "",
    creditAmount: "",
    match: false,
    description: "",
  }));

const todayDDMMYYYY = (): string => {
  const today = new Date();

  const day = String(today.getDate()).padStart(2, "0");
  const month = String(today.getMonth() + 1).padStart(2, "0");

  return `${day}-${month}-${today.getFullYear()}`;
};

/* DD-MM-YYYY -> YYYY-MM-DD (what useJournal / the API expects) */
const toIsoDate = (value: string): string => {
  const [day, month, year] = value.split("-");

  return day && month && year ? `${year}-${month}-${day}` : "";
};

/* YYYY-MM-DD -> DD-MM-YYYY */
const fromIsoDate = (value: string): string => {
  const [year, month, day] = value.split("-");

  return year && month && day ? `${day}-${month}-${year}` : "";
};

const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/* =========================================================
   TABLE FIELD ORDER
========================================================= */

const tableFieldOrder: TableField[] = [
  "accountId",
  "accountName",
  "division", // only when the account has divisions
  "debitAmount",
  "creditAmount",
];

/* =========================================================
   JOURNAL PAGE
========================================================= */

const JournalPage: React.FC = () => {
  const {
    fetchBranches,
    fetchDefaultBranch,
    fetchJournalTypes,
    fetchNextDocNo,
    fetchNextDocNoInfo,
    fetchLookups,
    fetchDivisions: fetchDivisionsApi,
    fetchJournal,
    saveJournal,
    postJournal,
    deleteJournal,
  } = useJournal();

  /* =======================================================
     STATE
  ======================================================= */

  const [branch, setBranch] = useState("");
  const [type, setType] = useState("");
  const [journalNo, setJournalNo] = useState("");
  const [journalDate, setJournalDate] = useState(todayDDMMYYYY);
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<JournalRow[]>(createRows);

  const [descriptionInvalid, setDescriptionInvalid] = useState(false);
  const [activeDescriptionRow, setActiveDescriptionRow] = useState<
    number | null
  >(null);

  /* description box always shows the focused row's own description */
  const description =
    activeDescriptionRow !== null
      ? (rows[activeDescriptionRow]?.description ?? "")
      : "";

  const [saving, setSaving] = useState(false);

  /* true when the typed journal no. was loaded from the database */
  const [isExisting, setIsExisting] = useState(false);

  /* true when the loaded journal is already posted */
  const [isPosted, setIsPosted] = useState(false);
  /* C.: / M.: of the loaded journal (shown only while it is loaded) */
  const [audit, setAudit] = useState({ savedBy: "", modifiedBy: "" });

  const [showAttach, setShowAttach] = useState(false);
  const [showJournalCopy, setShowJournalCopy] = useState(false);
  const [printData, setPrintData] = useState<JournalPrintData | null>(null);
  const docAttach = useDocAttachments(JOURNAL_ATTACH_BASE);

  /* journal number loading + manual refresh (after save / clear) */
  const [journalNoLoading, setJournalNoLoading] = useState(false);
  const [docNoRefresh, setDocNoRefresh] = useState(0);

  /* lookups from the API */
  const [branchList, setBranchList] = useState<Branch[]>([]);
  const [typeList, setTypeList] = useState<JournalType[]>([]);
  const [accountOptions, setAccountOptions] = useState<AccountData[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenter[]>([]);

  /* divisions per account, loaded once (the table and the checks share it) */
  const divisionCache = useRef(new Map<string, JournalDivision[]>());

  const fetchDivisions = useCallback(
    async (accountId: string): Promise<JournalDivision[]> => {
      const cached = divisionCache.current.get(accountId);
      if (cached) return cached;

      const list = await fetchDivisionsApi(accountId);
      divisionCache.current.set(accountId, list);
      return list;
    },
    [fetchDivisionsApi],
  );

  const defaultBranchRef = useRef("");
  const skipDocNoFetchRef = useRef(false);
  const defaultTypeRef = useRef("");

  const { confirm, dialog: confirmDialog } = useConfirmModal();
  const { notify, dialog: messageDialog } = useMessageModal("Journal");

  /* =======================================================
     REFS
  ======================================================= */

  const branchRef = useRef<SelectInstance<
    { value: string; label: string },
    false
  > | null>(null);

  const typeRef = useRef<SelectInstance<
    { value: string; label: string },
    false
  > | null>(null);

  const journalNoRef = useRef<HTMLInputElement | null>(null);
  const dateRef = useRef<HTMLInputElement | null>(null);
  const journalTableRef = useRef<JournalTableRef>(null);
  const noteRef = useRef<HTMLTextAreaElement | null>(null);
  const descriptionRef = useRef<HTMLInputElement | null>(null);
  const actionsRef = useRef<JournalActionsRef>(null);

  /* =======================================================
     LOAD BRANCHES / DEFAULT BRANCH / LOOKUPS
  ======================================================= */

  useEffect(() => {
    let active = true;

    const loadLookups = async () => {
      try {
        const [branches, defaultBranch, types, lookups] = await Promise.all([
          fetchBranches(),
          fetchDefaultBranch(),
          // if the types call fails, fall back to the single "Standard" type
          fetchJournalTypes().catch((): JournalType[] => []),
          fetchLookups(),
        ]);

        if (!active) {
          return;
        }

        setBranchList(branches);

        const initialBranch = branches.some((b) => b.id === defaultBranch)
          ? defaultBranch
          : (branches[0]?.id ?? "");

        defaultBranchRef.current = initialBranch;

        setBranch(initialBranch);

        const isStandard = (item: JournalType) =>
          item.value === "S" || item.label.trim().toLowerCase() === "standard";

        // "Standard" always comes first in the list (the rest keep their order)
        const journalTypes: JournalType[] = types.length
          ? [...types].sort(
              (a, b) => Number(isStandard(b)) - Number(isStandard(a)),
            )
          : [{ value: "JV", label: "Journal" }];

        // the "Standard" type is the default
        const defaultType = journalTypes.find(isStandard) ?? journalTypes[0];

        defaultTypeRef.current = defaultType.value;

        setTypeList(journalTypes);

        setType((current) =>
          journalTypes.some((item) => item.value === current)
            ? current
            : defaultType.value,
        );

        setAccountOptions(lookups.accounts);

        setCostCenters(lookups.costCenters);
      } catch (error: unknown) {
        // TODO: replace with the project's notify / message component
        notify.error(error instanceof Error ? error.message : "Failed to load data");
      }
    };

    loadLookups();

    branchRef.current?.focus();

    return () => {
      active = false;
    };
  }, [fetchBranches, fetchDefaultBranch, fetchJournalTypes, fetchLookups]);

  /* =======================================================
     NEXT JOURNAL NUMBER (branch / type change, after clear)
  ======================================================= */

  useEffect(() => {
    /* Copy sets the branch AND loads the copied journal: keep its number */
    if (skipDocNoFetchRef.current) {
      skipDocNoFetchRef.current = false;
      return;
    }

    setIsExisting(false);
    setIsPosted(false);

    if (!branch) {
      setJournalNo("");
      return;
    }

    let active = true;

    setJournalNoLoading(true);

    fetchNextDocNo(branch)
      .then((docNo) => {
        if (active) {
          setJournalNo(docNo);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setJournalNo("");

          // TODO: replace with the project's notify / message component
          notify.error(
            error instanceof Error
              ? error.message
              : "Failed to get journal number",
          );
        }
      })
      .finally(() => {
        if (active) {
          setJournalNoLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [branch, docNoRefresh, fetchNextDocNo]);

  /* =======================================================
     BRANCH / TYPE SELECT OPTIONS
  ======================================================= */

  const branchSelectOptions = useMemo(
    () => branchList.map((item) => ({ value: item.id, label: item.name })),
    [branchList],
  );

  const typeSelectOptions = useMemo(
    () => typeList.map((item) => ({ value: item.value, label: item.label })),
    [typeList],
  );

  /* =======================================================
     FOCUS TABLE FIELD
  ======================================================= */

  const focusTableField = useCallback((rowIndex: number, field: TableField) => {
    journalTableRef.current?.focusField(rowIndex, field);
  }, []);

  const focusNote = useCallback(() => {
    requestAnimationFrame(() => {
      const noteInput = noteRef.current;

      if (!noteInput) {
        return;
      }

      noteInput.focus();

      const position = noteInput.value.length;

      noteInput.setSelectionRange(position, position);
    });
  }, []);

  /* =======================================================
     JOURNAL NO. CHANGE / ENTER (load existing journal)
  ======================================================= */

  const handleJournalNoChange = useCallback((value: string) => {
    setJournalNo(value);
    setIsExisting(false);
    setIsPosted(false);
  }, []);

  /* load a saved journal into the form (explicit branch / no.: Copy calls it
     before its state updates have landed) */
  const loadJournalDocument = useCallback(async (brId: string, docNo: string) => {
    if (!brId || !docNo) {
      dateRef.current?.focus();
      return;
    }

    const result = await fetchJournal(brId, docNo);

    /* not found = new journal */
    if (!result) {
      setIsExisting(false);
      setIsPosted(false);
      dateRef.current?.focus();
      return;
    }

    const loaded: JournalRow[] = result.rows.map((line, index) => {
      const account = accountOptions.find(
        (item) => item.faccountid === line.accountId,
      );

      return {
        id: index + 1,
        accountId: line.accountId,
        accountName: account?.faccountname ?? "",
        fgcs: account?.fgcs ?? "",
        division: line.divId,
        ccId: line.ccId,
        debitAmount: Number(line.debit) ? line.debit : "",
        creditAmount: Number(line.credit) ? line.credit : "",
        match: false,
        description: line.description,
      };
    });

    setRows([...loaded, ...createRows().slice(loaded.length)]);
    if (result.header.type) setType(result.header.type);
    setJournalDate(fromIsoDate(result.header.date));
    setNote(result.header.note);
    setIsExisting(true);
    setIsPosted(result.posted);
    setAudit({ savedBy: result.savedBy, modifiedBy: result.modifiedBy });
    setActiveDescriptionRow(0);

    focusTableField(0, "accountId");
  }, [fetchJournal, accountOptions, focusTableField]);

  const handleJournalNoEnter = useCallback(
    () => loadJournalDocument(branch, journalNo.trim()),
    [loadJournalDocument, branch, journalNo],
  );

  /* =======================================================
     ROW CHANGE
  ======================================================= */

  const handleRowChange = useCallback(
    (id: number, field: keyof JournalRow, value: string | boolean) => {
      setRows((currentRows) =>
        currentRows.map((row) =>
          row.id === id ? { ...row, [field]: value } : row,
        ),
      );
    },
    [],
  );

  const handleRowDelete = useCallback((id: number) => {
    setRows((currentRows) => {
      const remainingRows = currentRows
        .filter((row) => row.id !== id)
        .map((row, index) => ({ ...row, id: index + 1 }));
      const minimumRows = createRows();

      return [...remainingRows, ...minimumRows.slice(remainingRows.length)];
    });
  }, []);

  /* =======================================================
     TABLE ESCAPE -> NOTE
  ======================================================= */

  const handleTableEscape = useCallback(() => {
    setActiveDescriptionRow(null);

    focusNote();
  }, [focusNote]);

  /* =======================================================
     TABLE ENTER
  ======================================================= */

  const handleTableEnter = useCallback(
    async (rowIndex: number, field: TableField) => {
      const row = rows[rowIndex];

      /* DIVISION is mandatory when the account has divisions */
      if (field === "division" && row?.accountId && !row.division) {
        notify.warning("Please select 'Division'");
        focusTableField(rowIndex, "division");
        return;
      }

      /* Division is only focusable when the account has divisions
         (otherwise its select is disabled and focus() is a no-op,
         which left the cursor stuck on Account Name). */
      let hasDivision = false;

      if (row?.accountId && (field === "accountId" || field === "accountName")) {
        try {
          hasDivision = (await fetchDivisions(row.accountId)).length > 0;
        } catch {
          /* no divisions available: carry on */
        }
      }

      /* CREDIT AMOUNT / VIEW -> DESCRIPTION (of this row) */
      if (field === "creditAmount" || field === "view") {
        setActiveDescriptionRow(rowIndex);

        requestAnimationFrame(() => {
          const input = descriptionRef.current;

          if (!input) {
            return;
          }

          input.focus();

          const position = input.value.length;

          input.setSelectionRange(position, position);
        });

        return;
      }

      /* NEXT FIELD */

      const availableFields = tableFieldOrder.filter(
        (item) =>
          item !== "division" ||
          field === "division" ||
          (field === "accountName" || field === "accountId"
            ? hasDivision
            : Boolean(row?.division)),
      );

      const nextField = availableFields[availableFields.indexOf(field) + 1];

      if (nextField) {
        focusTableField(rowIndex, nextField);
        return;
      }

      if (rowIndex + 1 < rows.length) {
        focusTableField(rowIndex + 1, "accountId");
      }
    },
    [focusTableField, rows, fetchDivisions],
  );

  /* =======================================================
     DESCRIPTION CHANGE (writes only to the active row)
  ======================================================= */

  const handleDescriptionChange = useCallback(
    (value: string) => {
      if (activeDescriptionRow === null) {
        return;
      }

      setRows((currentRows) =>
        currentRows.map((row, index) =>
          index === activeDescriptionRow ? { ...row, description: value } : row,
        ),
      );
    },
    [activeDescriptionRow],
  );

  /* =======================================================
     DESCRIPTION ENTER
  ======================================================= */

  const handleDescriptionEnter = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== "Enter") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      if (activeDescriptionRow === null) {
        focusTableField(0, "accountId");
        return;
      }

      /* DESCRIPTION is mandatory for a row that has an account */
      const current = rows[activeDescriptionRow];

      if (current?.accountId && !(current.description ?? "").trim()) {
        notify.warning("Please input 'Description'");
        return;
      }

      const nextRow = activeDescriptionRow + 1;

      /* keep the description: the next empty row starts with it */
      if (
        nextRow < rows.length &&
        (current?.description ?? "").trim() &&
        !(rows[nextRow].description ?? "").trim()
      ) {
        setRows((currentRows) =>
          currentRows.map((row, index) =>
            index === nextRow
              ? { ...row, description: current.description }
              : row,
          ),
        );
      }

      /* LAST ROW -> NOTE */

      if (nextRow >= rows.length) {
        setActiveDescriptionRow(null);

        focusNote();

        return;
      }

      /* NEXT ROW -> ACCOUNT ID */

      focusTableField(nextRow, "accountId");
    },
    [activeDescriptionRow, focusTableField, focusNote, rows],
  );

  const handleRowFocus = useCallback((rowIndex: number) => {
    setActiveDescriptionRow(rowIndex);
  }, []);

  /* =======================================================
     NOTE ENTER -> SAVE
  ======================================================= */

  const handleNoteEnter = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key !== "Enter" || event.shiftKey) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      requestAnimationFrame(() => {
        actionsRef.current?.focusSave();
      });
    },
    [],
  );

  /* =======================================================
     TOTALS
  ======================================================= */

  const debitTotal = useMemo(
    () => rows.reduce((sum, row) => sum + (Number(row.debitAmount) || 0), 0),
    [rows],
  );

  const creditTotal = useMemo(
    () => rows.reduce((sum, row) => sum + (Number(row.creditAmount) || 0), 0),
    [rows],
  );

  /* =======================================================
     VALIDATION (same rules as the VB form / backend)
  ======================================================= */

  const validateJournal = useCallback((): string => {
    if (!branch) {
      return "Please select a 'Branch'";
    }

    if (!journalNo.trim()) {
      return "Please input 'Journal No.'";
    }

    if (!journalDate) {
      return "Please select 'Date'";
    }

    const filledRows = rows.filter((row) => row.accountId.trim() !== "");

    if (filledRows.length === 0) {
      return "There is no information for saving.";
    }

    for (let index = 0; index < filledRows.length; index++) {
      const debit = Number(filledRows[index].debitAmount) || 0;
      const credit = Number(filledRows[index].creditAmount) || 0;

      if (debit < 0 || credit < 0) {
        return `Line : ${index + 1} - Amount cannot be negative`;
      }

      if (debit !== 0 && credit !== 0) {
        return `Line : ${index + 1} - Please input either 'Debit' or 'Credit'`;
      }

      if (!(filledRows[index].description ?? "").trim()) {
        return "Description is required for every row.";
      }
    }

    if (round2(debitTotal) !== round2(creditTotal)) {
      return "'Total Credit' must be equal to 'Total Debit'";
    }

    return "";
  }, [branch, journalNo, journalDate, rows, debitTotal, creditTotal]);

  /* =======================================================
     CLEAR FORM
  ======================================================= */

  const clearForm = useCallback(() => {
    setBranch(defaultBranchRef.current);
    setType(defaultTypeRef.current);
    setJournalNo("");
    setJournalDate(todayDDMMYYYY());
    setNote("");
    setActiveDescriptionRow(null);
    setRows(createRows());
    setIsExisting(false);
    setIsPosted(false);
    setDocNoRefresh((count) => count + 1);
  }, []);

  /* branch changed by the user: clear what belongs to the old branch.
     The next journal no. is then fetched by the [branch] effect above,
     which always runs with the newly selected branch. */
  const handleBranchChange = useCallback(
    (value: string) => {
      if (value === branch) return;
      setJournalDate(todayDDMMYYYY());
      setNote("");
      setActiveDescriptionRow(null);
      setRows(createRows());
      setIsExisting(false);
      setIsPosted(false);
      setJournalNo("");
      setBranch(value);
    },
    [branch],
  );

  const handleCopyJournal = useCallback(
    async (values: CopyReceiptValues): Promise<CopyOutcome> => {
      try {
        const response = await apiFetch(
          `${import.meta.env.VITE_API_URL}/journal/copy`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              strBrID: values.branchId,
              strDocNo: values.documentNo,
              strDocTypeNo: getDocTypeNo(JOURNAL_DOC_TYPE, values.documentNo),
              strSourceBrID: branch,
              strSourceDocNo: journalNo,
              dtpDate: values.date,
              overwrite: values.overwrite === true,
            }),
          },
        );

        const result = (await response.json().catch(() => ({}))) as {
          success?: boolean;
          exists?: boolean;
          message?: string;
        };

        if (response.status === 409 && result.exists) return "exists";

        if (!response.ok || result.success === false) {
          throw new Error(
            result.message || `Journal copy failed (error ${response.status}).`,
          );
        }
      } catch (error) {
        console.error("Journal copy API error:", error);
        notify.error(
          error instanceof Error
            ? error.message
            : "Cannot connect to the Journal Copy API.",
        );
        return "failed";
      }

      setShowJournalCopy(false);

      // the copied journal stays on screen: load it once the user clicks OK
      notify.success(`Journal copied to ${values.documentNo}`, async () => {
        if (values.branchId !== branch) {
          skipDocNoFetchRef.current = true;
          setBranch(values.branchId);
        }
        setJournalNo(values.documentNo);
        setJournalDate(values.date);
        setIsPosted(false);
        await loadJournalDocument(values.branchId, values.documentNo);
      }, "Journal Copy");
      return "copied";
    },
    [branch, journalNo, notify, loadJournalDocument],
  );

  /* =======================================================
     SAVE JOURNAL
  ======================================================= */

  /* the highlight goes away once every row has its Description (or the form is cleared) */
  useEffect(() => {
    if (
      descriptionInvalid &&
      !rows.some(
        (row) => row.accountId.trim() !== "" && !(row.description ?? "").trim(),
      )
    ) {
      setDescriptionInvalid(false);
    }
  }, [rows, descriptionInvalid]);

  const handleSave = useCallback(async () => {
    if (saving) {
      return;
    }

    const message = validateJournal();

    if (message) {
      notify.warning(message);

      /* a missing description: show that row's (empty) description, highlighted, and put the cursor there */
      if (message === "Description is required for every row.") {
        setDescriptionInvalid(true);

        const missing = rows.findIndex(
          (row) => row.accountId.trim() !== "" && !(row.description ?? "").trim(),
        );

        if (missing !== -1) {
          setActiveDescriptionRow(missing);

          requestAnimationFrame(() => descriptionRef.current?.focus());
        }
      }

      return;
    }

    /* every row whose account has divisions needs a division */
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];

      if (!row.accountId.trim() || row.division) continue;

      try {
        const divisions = await fetchDivisions(row.accountId);

        if (divisions.length > 0) {
          notify.warning(`Line : ${index + 1} - Please select 'Division'`);
          focusTableField(index, "division");
          return;
        }
      } catch {
        /* divisions could not be loaded: the server decides */
      }
    }

    try {
      setSaving(true);

      await saveJournal({
        mode: isExisting ? "M" : "S",

        header: {
          brId: branch,
          docNo: journalNo,
          type,
          date: toIsoDate(journalDate),
          note,
        },

        rows: rows.map((row) => ({
          accountId: row.accountId,
          divId: row.division,
          ccId: row.ccId,
          description: row.description || "",
          debit: row.debitAmount || "0",
          credit: row.creditAmount || "0",
        })),
      });

      notify.success(isExisting ? "Modified Successfully" : "Saved Successfully", () => {
        clearForm();
      });
    } catch {
      notify.error("Not Saved. Try again");
    } finally {
      setSaving(false);
    }
  }, [
    saving,
    isExisting,
    validateJournal,
    saveJournal,
    branch,
    journalNo,
    type,
    journalDate,
    note,
    rows,
    clearForm,
    fetchDivisions,
    focusTableField,
  ]);

  /* =======================================================
     POST JOURNAL (VB cmdPost_Click)
  ======================================================= */

  const handlePost = useCallback(async () => {
    if (saving) {
      return;
    }

    if (!branch) {
      notify.error("Please select a 'Branch'");
      return;
    }

    if (!journalNo.trim()) {
      notify.error("Please input 'Journal No.'");
      return;
    }

    if (!journalDate) {
      notify.error("Please select 'Date'");
      return;
    }

    // the Supplier Invoice confirmation; saving is set first, so repeated clicks cannot post twice
    setSaving(true);
    const confirmed = await confirm({
      title: "Journal",
      message: "Do you want to post ?",
    });
    if (!confirmed) {
      setSaving(false);
      return;
    }

    try {
      await postJournal(branch, journalNo.trim());

      notify.success("Document posted", () => {
        clearForm();
      });
    } catch (error: unknown) {
      notify.error(error instanceof Error ? error.message : "Not posted, try again");
    } finally {
      setSaving(false);
    }
  }, [saving, branch, journalNo, journalDate, postJournal, clearForm, confirm, notify]);

  /* =======================================================
     DELETE JOURNAL (VB cmdDelete_Click)
  ======================================================= */

  const handleDelete = useCallback(async () => {
    if (saving) {
      return;
    }

    if (!branch || !journalNo.trim()) {
      notify.error("Please input 'Journal No.'");
      return;
    }

    if (!isExisting) {
      notify.error("This journal is not saved");
      return;
    }

    if (isPosted) {
      notify.error("Posted document cannot be deleted");
      return;
    }

    const shouldDelete = await confirm({
      title: "Journal",
      message: "Do you want to Delete?",
      confirmLabel: "Yes",
      cancelLabel: "No",
    });

    if (!shouldDelete) {
      return;
    }

    try {
      setSaving(true);

      await deleteJournal(branch, journalNo.trim());

      notify.success("Deleted Successfully", () => {
        clearForm();
      });
    } catch {
      notify.error("Not Deleted. Try again");
    } finally {
      setSaving(false);
    }
  }, [
    saving,
    branch,
    journalNo,
    isExisting,
    isPosted,
    confirm,
    deleteJournal,
    clearForm,
  ]);

  const handleAttach = useCallback(async () => {
    if (!branch || !journalNo.trim()) {
      notify.error("Please input 'Journal No.'");
      return;
    }

    if (!isExisting) {
      notify.error("Save the journal before attaching documents.");
      return;
    }

    try {
      await docAttach.load(branch, JOURNAL_DOC_TYPE, journalNo.trim());
      setShowAttach(true);
    } catch (error: unknown) {
      notify.error(
        error instanceof Error ? error.message : "Unable to load attachments.",
      );
    }
  }, [branch, journalNo, isExisting, docAttach]);

  const handlePrint = useCallback(async () => {
    try {
      if (!branch || !journalNo.trim()) {
        notify.warning("Branch and journal number are required.");
        return;
      }

      const params = new URLSearchParams({
        lkpBranch: branch,
        txtDocNo: journalNo.trim(),
      });

      const response = await apiFetch(
        `${import.meta.env.VITE_API_URL}/journal/print?${params}`,
      );
      const result = (await response.json()) as {
        success: boolean;
        message?: string;
        data?: JournalPrintData;
      };

      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.message || "Failed to fetch journal print data.");
      }

      setPrintData(result.data);
    } catch (error: unknown) {
      console.error("Journal print data fetch error:", error);
      notify.error(
        error instanceof Error
          ? error.message
          : "Cannot connect to the Journal API.",
      );
    }
  }, [branch, journalNo, notify]);

  /* =======================================================
     RETURN
  ======================================================= */

  return (
    <div className="pt-6 min-h-full bg-slate-100 px-3 pb-2 flex flex-col justify-start items-center gap-2.5">
      <div className="relative mx-auto lg:w-275 md:w-[55%] max-w-362.5 min-w-212.5 border border-gray-400 bg-white">
        <JournalHeader />

        <JournalForm
          branch={branch}
          setBranch={handleBranchChange}
          type={type}
          setType={setType}
          journalNo={journalNo}
          setJournalNo={handleJournalNoChange}
          onJournalNoEnter={handleJournalNoEnter}
          journalDate={journalDate}
          setJournalDate={setJournalDate}
          branchRef={branchRef}
          typeRef={typeRef}
          journalNoRef={journalNoRef}
          dateRef={dateRef}
          focusFirstAccountId={() => focusTableField(0, "accountId")}
          branchOptions={branchSelectOptions}
          typeOptions={typeSelectOptions}
          journalNoLoading={journalNoLoading}
        />

        <div className="px-3">
          <JournalTable
            ref={journalTableRef}
            rows={rows}
            handleRowChange={handleRowChange}
            onRowDelete={handleRowDelete}
            onFieldEnter={handleTableEnter}
            onTableEscape={handleTableEscape}
            onRowFocus={handleRowFocus}
            accountOptions={accountOptions}
            costCenters={costCenters}
            fetchDivisions={fetchDivisions}
          />
        </div>

        {/* DESCRIPTION + TOTALS + NOTE */}
        <JournalBottomForm
          description={description}
          descriptionInvalid={descriptionInvalid}
          setDescription={handleDescriptionChange}
          descriptionRef={descriptionRef}
          onDescriptionEnter={handleDescriptionEnter}
          onDescriptionClear={() => handleDescriptionChange("")}
          note={note}
          setNote={setNote}
          noteRef={noteRef}
          onNoteEnter={handleNoteEnter}
          debitTotal={debitTotal}
          creditTotal={creditTotal}
          isPosted={isPosted}
          onCopy={() => setShowJournalCopy(true)}
          onAttach={handleAttach}
        />

        <div>
          <JournalActions
            ref={actionsRef}
            clearForm={clearForm}
            onSave={handleSave}
            onDelete={handleDelete}
            onPost={handlePost}
            onPrint={handlePrint}
            isPosted={isPosted}
            saveLabel={isExisting ? "Modify" : "Save"}
          />
        </div>

        {isExisting && (
          <AuditInfo
            createdBy={audit.savedBy}
            modifiedBy={audit.modifiedBy}
            className="absolute bottom-3 left-3"
          />
        )}
      </div>
      {showJournalCopy && (
        <JournalCopyPage
          branchOptions={branchSelectOptions}
          defaultBranchId={branch}
          defaultDocumentNo={journalNo}
          defaultDate={journalDate}
          fetchDocumentNo={fetchNextDocNoInfo}
          onClose={() => setShowJournalCopy(false)}
          onCopy={handleCopyJournal}
        />
      )}
      {printData && (
        <JournalPrint
          data={printData}
          fileBase={`Journal-${printData.branchId}-${printData.docNo}`.replace(
            /[^\w.-]+/g,
            "_",
          )}
          buildPdf={buildReceiptPdf}
          onClose={() => setPrintData(null)}
        />
      )}
      {confirmDialog}
      {showAttach && (
        <AttachPopup
          headerName="Journal Attach"
          attachments={docAttach.attachments}
          loadAttachmentFile={docAttach.loadFile(branch, JOURNAL_DOC_TYPE, journalNo.trim())}
          onSave={docAttach.save(branch, JOURNAL_DOC_TYPE, journalNo.trim())}
          onClose={() => setShowAttach(false)}
        />
      )}
      {messageDialog}
    </div>
  );
};

export default JournalPage;