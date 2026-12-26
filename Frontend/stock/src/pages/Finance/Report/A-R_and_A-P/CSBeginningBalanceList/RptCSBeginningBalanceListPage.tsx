import React, { useEffect, useMemo, useState } from "react";
import {
  useCSBeginningBalance,
  ApiError,
  type PartyLists,
} from "../../../../../hooks/useCSBeginningBalance";
import { useRptCSBeginningBalanceList, type ListFilter } from "../../../../../hooks/useRptCSBeginningBalanceList";
import { useMessageModal } from "../../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../../hooks/useEnterAsTab";
import { useCtrlShortcuts } from "../../../../../hooks/useCtrlShortcuts";
import { useInitialFocus } from "../../../../../hooks/useInitialFocus";
import ActionButton from "../../../../../components/common/ActionButton";
import { CustomRadio, RadioPanel, ReportCellFocusContext } from "../../../../../components/common/ReportFormParts";
import { FilterRow, PairFilter } from "../../../../../components/common/ReportFilters";
import type { PairSelectOption } from "../../../../../components/common/CustomLinkedPairSelect";
import ReportPreview from "../../../../../components/common/ReportPreview";
import {
  buildHtml,
  printCSBeginningBalanceListReport,
  type PrintReport,
} from "../../../../../components/Finance/Report/RptCSBeginningBalanceList/RptCSBeginningBalanceListRpt";
import { buildCSBeginningBalanceListPdf } from "../../../../../components/Finance/Report/RptCSBeginningBalanceList/RptCSBeginningBalanceListPdf";
import { buildFileName } from "../../../../../utils/fileName";

/* =========================================================
   C/S BEGINNING BALANCE LIST (the layout of Statement Of A/C)

   Customer / Supplier on top, then One / Range / All of them. Print lists
   ID, Name, Div. ID and the Beginning Balance (0.00 when there is none).
========================================================= */

const PAGE_TITLE = "C/S Beginning Balance List";
// the green outline of a grid cell, on the box the cursor is in. It is drawn just outside the box: drawn
// inside, as in a grid cell, the dropdown would cover it
const FOCUS_CLASS = "rounded-sm focus-within:outline-2 focus-within:outline-offset-0 focus-within:outline-green-600";
// the same outline on the From and To boxes of Range (the shared filter does not give them one)
const RANGE_FOCUS_CLASS =
  "[&_.mt-8>div]:rounded-sm [&_.mt-8>div:focus-within]:outline-2 [&_.mt-8>div:focus-within]:outline-green-600";
const getCoId = () => localStorage.getItem("PstrCoID") ?? "";

const RptCSBeginningBalanceListPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const { fetchParties } = useCSBeginningBalance();
  const { loading, fetchPrint, fetchExcelFile } = useRptCSBeginningBalanceList();
  const handleEnterAsTab = useEnterAsTab();

  const [rdgCS, setRdgCS] = useState<"C" | "S">("C"); // Customer or Supplier
  const [rdgAccount, setRdgAccount] = useState<ListFilter["rdgAccount"]>("One"); // One, a Range or All of them
  const [lkpCSAccountID, setLkpCSAccountID] = useState("");
  const [lkpFromCSAccountID, setLkpFromCSAccountID] = useState("");
  const [lkpToCSAccountID, setLkpToCSAccountID] = useState("");
  const [parties, setParties] = useState<PartyLists>({ byId: [], byName: [] });
  // the Print Preview: the report the server sent, and what it was made from
  const [preview, setPreview] = useState<{ report: PrintReport; filter: ListFilter } | null>(null);

  // the cursor starts on the Customer ID box
  useInitialFocus(true, "lkpCSAccountID");

  useEffect(() => {
    fetchParties(getCoId())
      .then(setParties)
      .catch(() => setParties({ byId: [], byName: [] }));
  }, [fetchParties]);

  const party = rdgCS === "C" ? "Customer" : "Supplier"; // the word of the radios and the boxes

  // the two lists of the boxes: by ID and by name
  const options = useMemo<PairSelectOption[]>(
    () => parties.byId.filter((p) => p.rdgCS === rdgCS).map((p) => ({ value: p.id, firstLabel: p.id, secondLabel: p.name })),
    [parties, rdgCS],
  );
  const nameOptions = useMemo<PairSelectOption[]>(
    () => parties.byName.filter((p) => p.rdgCS === rdgCS).map((p) => ({ value: p.id, firstLabel: p.id, secondLabel: p.name })),
    [parties, rdgCS],
  );

  const clearAccounts = () => {
    setLkpCSAccountID("");
    setLkpFromCSAccountID("");
    setLkpToCSAccountID("");
  };

  const changeCS = (next: "C" | "S") => {
    setRdgCS(next);
    clearAccounts();
  };

  // the shared filter names its radios "One Customer" / "Range Customer" / "All Customers" (or Supplier)
  const changeAccount = (mode: string) => {
    setRdgAccount(mode.startsWith("One") ? "One" : mode.startsWith("Range") ? "Range" : "All");
    clearAccounts();
  };

  const fail = (err: unknown, message: string) => {
    notify.error(err instanceof ApiError ? err.message : message);
  };

  // the Print Preview: one, a range or all of them
  const handlePrint = async () => {
    if (loading || preview) return;
    const filter: ListFilter = { rdgCS, rdgAccount, lkpCSAccountID, lkpFromCSAccountID, lkpToCSAccountID };
    try {
      const report = await fetchPrint(filter);
      setPreview({ report, filter });
    } catch (err) {
      fail(err, "The Beginning Balance List could not be printed.");
    }
  };

  // the file's name: the document type, then the ID, the two IDs of the range, or Customer / Supplier for all
  const fileNameOf = (filter: ListFilter) => {
    if (filter.rdgAccount === "One") return buildFileName("BG", filter.lkpCSAccountID);
    if (filter.rdgAccount === "Range") return buildFileName("BG", filter.lkpFromCSAccountID, filter.lkpToCSAccountID);
    return buildFileName("BG", filter.rdgCS === "C" ? "Customer" : "Supplier");
  };

  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;
    try {
      return await fetchExcelFile(preview.filter);
    } catch (err) {
      fail(err, "Could not create the Excel file");
      return null;
    }
  };

  useCtrlShortcuts({
    p: () => (preview ? printCSBeginningBalanceListReport(preview.report) : void handlePrint()),
  });

  return (
    <div className="min-h-full w-full min-w-fit bg-white pt-5 pb-2">
      <main
        onKeyDown={handleEnterAsTab}
        className="mx-auto w-[843px] rounded-[3px] border border-[#91a7bb] bg-white text-[12px] text-slate-800 shadow-sm"
      >
        {messageDialog}
        {/* the title bar of components/common/Header, without its close button */}
        <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
          <h1 data-message-title className="ml-2.5 text-[17px] font-semibold">
            {PAGE_TITLE}
          </h1>
        </header>

        <ReportCellFocusContext.Provider value={FOCUS_CLASS}>
          <section className={`flex flex-col items-start gap-3.5 px-3.5 py-3.5 ${RANGE_FOCUS_CLASS}`}>
            {/* Customer / Supplier */}
            <FilterRow
              panel={
                <RadioPanel id="rdgCS" className="h-17.5 w-[var(--filter-panel,9.5rem)]">
                  <CustomRadio name="rdgCS" value="C" label="Customer" checked={rdgCS === "C"} onChange={() => changeCS("C")} />
                  <CustomRadio name="rdgCS" value="S" label="Supplier" checked={rdgCS === "S"} onChange={() => changeCS("S")} />
                </RadioPanel>
              }
            />

            {/* the account: One / Range / All */}
            <PairFilter
              name={party}
              mode={rdgAccount === "All" ? `All ${party}s` : `${rdgAccount} ${party}`}
              onModeChange={changeAccount}
              options={options}
              nameOptions={nameOptions}
              value={lkpCSAccountID}
              onChange={setLkpCSAccountID}
              firstWidth={142}
              secondWidth={500}
              range={{
                from: lkpFromCSAccountID,
                to: lkpToCSAccountID,
                onFromChange: setLkpFromCSAccountID,
                onToChange: setLkpToCSAccountID,
              }}
              ids={{ radio: "rdgAccount", first: "lkpCSAccountID", second: "lkpCSAccountName" }}
            />
          </section>
        </ReportCellFocusContext.Provider>

        <footer className="flex justify-center gap-2 pb-3 mt-1">
          <ActionButton id="btnPrint" label="Print" underlineIndex={0} disabled={loading} onClick={handlePrint} />
        </footer>
      </main>

      {/* the Print Preview (after Print) */}
      {preview && (
        <ReportPreview
          showClose={false}
          html={buildHtml(preview.report)}
          fileBase={fileNameOf(preview.filter)}
          onPrint={() => printCSBeginningBalanceListReport(preview.report)}
          buildPdf={() => buildCSBeginningBalanceListPdf(preview.report)}
          fetchExcel={fetchExcel}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
};

export default RptCSBeginningBalanceListPage;
