import React, { useEffect, useMemo, useState } from "react";
import {
  useCSBeginningBalance,
  ApiError,
  type PartyLists,
} from "../../../../hooks/useCSBeginningBalance";
import { useCSBeginningBalanceList } from "../../../../hooks/useCSBeginningBalanceList";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useAdvanceAfterSelect } from "../../../../hooks/useAdvanceAfterSelect";
import { useCtrlShortcuts } from "../../../../hooks/useCtrlShortcuts";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import CommonTableSelect, {
  type TableSelectOption,
} from "../../../../components/common/CommonTableSelect";
import ActionButton from "../../../../components/common/ActionButton";
import { CustomRadio } from "../../../../components/common/ReportFormParts";
import ReportPreview from "../../../../components/common/ReportPreview";
import {
  buildHtml,
  printCSBeginningBalanceListReport,
  type PrintReport,
} from "../../../../components/Transaction/CSBeginningBalanceList/RptCSBeginningBalanceList";
import { buildCSBeginningBalanceListPdf } from "../../../../components/Transaction/CSBeginningBalanceList/CSBeginningBalanceListPdf";
import { buildFileName } from "../../../../utils/fileName";

/* =========================================================
   C/S BEGINNING BALANCE LIST (the design of the C/S Beginning Balance page)

   Print lists the beginning balance of the customer / supplier chosen, or of
   EVERY customer / supplier when none is chosen (ID, Name, Div. ID, Balance;
   0.00 for one with no beginning balance).
========================================================= */

const PAGE_TITLE = "C/S Beginning Balance List";
// the green outline of a grid cell, on the box the cursor is in. It is drawn just outside the box: drawn
// inside, as in a grid cell, the dropdown would cover it
const FOCUS_CLASS = "rounded-sm focus-within:outline-2 focus-within:outline-offset-0 focus-within:outline-green-600";
const getCoId = () => localStorage.getItem("PstrCoID") ?? "";

type Option = { value: string; label: string; name: string };
type Column = { key: string; label: string; width?: string };

// the two lists of the C/S Beginning Balance page
const ID_COLUMNS: Column[] = [
  { key: "value", label: "Account ID", width: "145px" },
  { key: "name", label: "Account Name" },
];
// name list - ID starts where the name box (500px) ends
const NAME_COLUMNS: Column[] = [
  { key: "name", label: "Account Name", width: "498px" },
  { key: "value", label: "Account ID", width: "142px" },
];
// header 35px + 14 rows of 32px: no scrollbar until there are more than 14
const LIST_MAX_HEIGHT = "483px";

const lookupFilter = (option: { data: TableSelectOption }, input: string) => {
  const search = input.toLowerCase().trim();
  return [option.data.value, option.data.name ?? option.data.label].some((v) =>
    String(v ?? "").toLowerCase().includes(search),
  );
};

type DropdownProps = {
  inputId: string;
  value: string;
  options: Option[];
  columns: Column[];
  onChange: (value: string) => void;
  menuWidth: string;
};

const Dropdown: React.FC<DropdownProps> = ({ value, options, onChange, ...props }) => (
  <CommonTableSelect
    {...props}
    options={options}
    value={options.find((o) => o.value === value) ?? null}
    onChange={(o) => onChange(o?.value ?? "")}
    placeholder="All" // nothing chosen = Print lists all of them
    width="100%"
    controlHeight={30}
    menuMaxHeight={LIST_MAX_HEIGHT}
    controlFontSize="14px"
    headerFontSize="12px"
    filterOption={lookupFilter}
    noOptionsMessage={() => "No match"}
    menuPortalTarget={document.body}
    isClearable // cleared = Print lists all of them
    clearIconSize={12} // the same x as the one of a User Login row
  />
);

const CSBeginningBalanceListPage: React.FC = () => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const { fetchParties } = useCSBeginningBalance();
  const { loading, fetchPrint, fetchExcelFile } = useCSBeginningBalanceList();
  const handleEnterAsTab = useEnterAsTab();
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();

  const [rdgCS, setRdgCS] = useState<"C" | "S">("C"); // Customer or Supplier: whose accounts the two boxes list
  const [lkpCSAccountID, setLkpCSAccountID] = useState("");
  const [parties, setParties] = useState<PartyLists>({ byId: [], byName: [] });
  const [partiesLoaded, setPartiesLoaded] = useState(false);
  // the Print Preview: the report the server sent, and what it was made from
  const [preview, setPreview] = useState<{ report: PrintReport; rdgCS: "C" | "S"; account: string } | null>(null);

  // the cursor starts on the Customer/Supplier ID box
  useInitialFocus(partiesLoaded, "lkpCSAccountID");

  useEffect(() => {
    fetchParties(getCoId())
      .then(setParties)
      .catch(() => setParties({ byId: [], byName: [] }))
      .finally(() => setPartiesLoaded(true));
  }, [fetchParties]);

  const idOptions = useMemo(
    () => parties.byId.filter((p) => p.rdgCS === rdgCS).map((p) => ({ value: p.id, label: p.id, name: p.name })),
    [parties, rdgCS],
  );
  const nameOptions = useMemo(
    () => parties.byName.filter((p) => p.rdgCS === rdgCS).map((p) => ({ value: p.id, label: p.name, name: p.name })),
    [parties, rdgCS],
  );

  const changeCS = (next: "C" | "S") => {
    setRdgCS(next);
    setLkpCSAccountID("");
  };

  // a picked customer / supplier goes on (past the Name box, which the pick has filled)
  const pickParty = (id: string, inputId: string) => {
    setLkpCSAccountID(id);
    if (id) advanceAfterPick(inputId, ["lkpCSAccountName"]);
  };

  const fail = (err: unknown, message: string) => {
    notify.error(err instanceof ApiError ? err.message : message);
  };

  // the Print Preview: the chosen customer / supplier, or all of them
  const handlePrint = async () => {
    if (loading || preview) return;
    try {
      const report = await fetchPrint(rdgCS, lkpCSAccountID);
      setPreview({ report, rdgCS, account: lkpCSAccountID });
    } catch (err) {
      fail(err, "The Beginning Balance List could not be printed.");
    }
  };

  const fetchExcel = async (): Promise<Blob | null> => {
    if (!preview) return null;
    try {
      return await fetchExcelFile(preview.rdgCS, preview.account);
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
        className="mx-auto w-fit border border-slate-400 bg-white text-[12px] text-slate-800 shadow-sm"
      >
        {messageDialog}
        {/* the title bar of components/common/Header, without its close button */}
        <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
          <h1 data-message-title className="ml-2.5 text-[17px] font-semibold">
            {PAGE_TITLE}
          </h1>
        </header>

        {/* the box is as wide as this row: the same margin at the left and at the right */}
        <section className="grid grid-cols-[78px_142px_500px_auto] items-center gap-1 px-3 py-3">
          <label htmlFor="lkpCSAccountID" className="flex justify-between whitespace-nowrap pr-1 text-[14px] text-black">
            <span>{rdgCS === "C" ? "Customer" : "Supplier"}</span>
            <span>:</span>
          </label>
          {/* Enter on a chosen box goes on; from the ID box it skips the Name box */}
          <div
            className={`w-35.5 ${FOCUS_CLASS}`}
            onKeyDown={(e) => advanceOnEnter(e, ["lkpCSAccountName"])}
          >
            <Dropdown
              inputId="lkpCSAccountID"
              value={lkpCSAccountID}
              options={idOptions}
              columns={ID_COLUMNS}
              onChange={(id) => pickParty(id, "lkpCSAccountID")}
              menuWidth="646px"
            />
          </div>
          <div className={`w-125 ${FOCUS_CLASS}`} onKeyDown={(e) => advanceOnEnter(e)}>
            <Dropdown
              inputId="lkpCSAccountName"
              value={lkpCSAccountID}
              options={nameOptions}
              columns={NAME_COLUMNS}
              onChange={(id) => pickParty(id, "lkpCSAccountName")}
              menuWidth="642px"
            />
          </div>
          <div
            id="rdgCS"
            role="radiogroup"
            aria-label="Customer or Supplier"
            className={`ml-1 flex h-[30px] items-center justify-self-start gap-4 border border-gray-300 bg-white pl-2 pr-[13px] ${FOCUS_CLASS}`}
          >
            <CustomRadio name="rdgCS" value="C" label="Customer" checked={rdgCS === "C"} onChange={() => changeCS("C")} />
            <CustomRadio name="rdgCS" value="S" label="Supplier" checked={rdgCS === "S"} onChange={() => changeCS("S")} />
          </div>
        </section>

        <footer className="flex justify-center gap-2 pb-3 mt-1">
          <ActionButton id="btnPrint" label="Print" underlineIndex={0} disabled={loading} onClick={handlePrint} />
        </footer>
      </main>

      {/* the Print Preview (after Print) */}
      {preview && (
        <ReportPreview
          showClose={false}
          html={buildHtml(preview.report)}
          // the document type, then the customer/supplier or Customer / Supplier for all of them
          fileBase={buildFileName("BG", preview.account || (preview.rdgCS === "C" ? "Customer" : "Supplier"))}
          onPrint={() => printCSBeginningBalanceListReport(preview.report)}
          buildPdf={() => buildCSBeginningBalanceListPdf(preview.report)}
          fetchExcel={fetchExcel}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
};

export default CSBeginningBalanceListPage;
