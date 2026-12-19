import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import React, { useEffect, useMemo, useState } from "react";
import CustomLinkedPairSelect, { type PairSelectOption } from "../../../../components/common/CustomLinkedPairSelect";
import CommonTableSelect, { type TableSelectOption } from "../../../../components/common/CommonTableSelect";
import { CustomRadio, RadioPanel, useReportCellFocus } from "../../../../components/common/ReportFormParts";
import {
  DateFilter,
  FILTER_GAP,
  FilterRow,
  ReportForm,
  ReportPrintRow,
} from "../../../../components/common/ReportFilters";
import { useAdvanceAfterSelect } from "../../../../hooks/useAdvanceAfterSelect";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";

// Balance Confirmation - UI only for now (no API). Laid out with the common template of the report forms
// (components/common/ReportFilters.tsx). The ID / Name boxes are one CustomLinkedPairSelect: One Account uses the
// account list, One Group uses the A/R Group dropdown, All Account hides the boxes.

dayjs.extend(customParseFormat);

type Mode = "One Account" | "One Group" | "All Account";

const DATE_FORMAT = "DD-MM-YYYY";

// the pair of boxes: a small component of its own, because the green outline (useReportCellFocus) only works inside ReportForm
const PairBoxes: React.FC<{
  kind: "Account";
  options: PairSelectOption[]; // { value: id, firstLabel: id, secondLabel: name }
  nameOptions: PairSelectOption[]; // the same records in the order of the Name box
  value: string;
  onChange: (id: string) => void;
}> = ({ kind, options, nameOptions, value, onChange }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  const firstId = "lkpAccountID";
  const secondId = "lkpAccountName";

  return (
    <div
      className="mt-1.5 w-fit max-w-full"
      // Enter on a closed box moves on; from the ID box it skips the Name box
      onKeyDown={(event) =>
        advanceOnEnter(event, (event.target as HTMLElement).id === firstId ? [secondId] : undefined)
      }
    >
      <CustomLinkedPairSelect
        // a new list for Account: the boxes start empty again
        key={kind}
        firstInputId={firstId}
        secondInputId={secondId}
        options={options}
        secondOptions={nameOptions}
        firstValue={value || null}
        secondValue={value || null}
        firstHeader={`${kind} ID`}
        secondHeader={`${kind} Name`}
        firstWidth={142}
        secondWidth={500}
        gap={FILTER_GAP}
        boxClassName={cellFocus}
        optionRowHeight={28}
        maxVisibleRows={15}
        nameDividerAtBoxEnd
        menuZIndex={999999}
        menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
        headerFontSize="12px"
        onChange={(option) => {
          onChange(option?.value ?? "");
          if (option) advanceAfterPick(secondId);
        }}
      />
    </div>
  );
};

const ARGroupSelect: React.FC<{
  options: TableSelectOption[];
  value: TableSelectOption | null;
  onChange: (option: TableSelectOption | null) => void;
}> = ({ options, value, onChange }) => {
  const { advanceAfterPick, advanceOnEnter } = useAdvanceAfterSelect();
  const cellFocus = useReportCellFocus();

  return (
    <div
      className={`mt-8 w-62.5 max-w-full ${cellFocus}`}
      onKeyDown={(event) => advanceOnEnter(event)}
    >
      <CommonTableSelect
        inputId="lkpARGroup"
        options={options}
        value={value}
        onChange={(option) => {
          onChange(option);
          if (option) advanceAfterPick("lkpARGroup");
        }}
        columns={[{ key: "label", label: "A/R Group", width: "1fr" }]}
        width="250px"
        menuWidth="250px"
        placeholder="Select A/R Group"
        menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
        noOptionsMessage={() => "No A/R Group Found"}
      />
    </div>
  );
};

type RptBalConfirmationPageProps = {
  onClose?: () => void;
};

const RptBalConfirmationPage: React.FC<RptBalConfirmationPageProps> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal();
  const handleEnterAsTab = useEnterAsTab();

  const [mode, setMode] = useState<Mode>("One Account");

  // lookups (to be loaded from the API later): { value: id, firstLabel: id, secondLabel: name }
  const [accountOptions] = useState<PairSelectOption[]>([]);
  const [groupOptions] = useState<PairSelectOption[]>([]);

  // selections
  const [accountId, setAccountId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [arGroup, setArGroup] = useState<TableSelectOption | null>(null);
  const [asOnDate, setAsOnDate] = useState(""); // DD-MM-YYYY

  const isAccount = mode === "One Account";
  const isGroup = mode === "One Group";

  // the Name box's list: in the order of the names
  const byName = (list: PairSelectOption[]) =>
    [...list].sort((a, b) => a.secondLabel.localeCompare(b.secondLabel, undefined, { sensitivity: "base" }));
  const accountNameOptions = useMemo(() => byName(accountOptions), [accountOptions]);
  const arGroupOptions = useMemo<TableSelectOption[]>(
    () =>
      groupOptions.map((option) => ({
        value: option.value,
        label: option.secondLabel || option.firstLabel,
      })),
    [groupOptions],
  );

  // the cursor starts in the ID box on loading
  useEffect(() => {
    document.getElementById("lkpAccountID")?.focus();
  }, []);

  const changeMode = (m: Mode) => {
    setMode(m);
    setAccountId("");
    setGroupId("");
    setArGroup(null);
    // One Account: the cursor goes to the Account ID box; One Group: to the A/R Group box; All Account: to the date
    window.setTimeout(
      () =>
        document
          .getElementById(
            m === "All Account"
              ? "dtpAsOnDate"
              : m === "One Group"
                ? "lkpARGroup"
                : "lkpAccountID",
          )
          ?.focus(),
      0,
    );
  };

  const handleClose = () => onClose?.();

  const validate = (): string | null => {
    if (isAccount && !accountId) return "Please select an 'Account'";
    if (isGroup && !groupId) return "Please select a 'Group'";
    if (!asOnDate || !dayjs(asOnDate, DATE_FORMAT, true).isValid()) return "Please select 'As on Date'";
    return null;
  };

  const handlePrint = () => {
    const problem = validate();
    if (problem) {
      notify.warning(problem);
      return;
    }
    // TODO: send { mode, accountId, groupId, asOnDate } to the API and show the Print Preview
    notify.info("Balance Confirmation is not connected to the server yet");
  };

  // Alt+P prints, Escape closes. Re-attached every render so it always sees the latest state.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleClose();
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyP") {
        event.preventDefault();
        handlePrint();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="w-full min-h-full bg-white flex justify-center items-start">
      <div className="w-214">
        <ReportForm title="Balance Confirmation" onKeyDown={handleEnterAsTab} cellFocus>
          {messageDialog}

          {/* One Account / One Group / All Account, with the ID and Name boxes beside it */}
          <FilterRow
            panel={
              <RadioPanel id="rdgMode" className="h-24.5 gap-1 w-[var(--filter-panel,9.5rem)]">
                <CustomRadio name="rdgMode" value="One Account" label="One Account"
                  checked={isAccount} onChange={() => changeMode("One Account")} />
                <CustomRadio name="rdgMode" value="One Group" label="One Group"
                  checked={isGroup} onChange={() => changeMode("One Group")} />
                <CustomRadio name="rdgMode" value="All Account" label="All Account"
                  checked={mode === "All Account"} onChange={() => changeMode("All Account")} />
              </RadioPanel>
            }
          >
            {isAccount && (
              <PairBoxes kind="Account" options={accountOptions} nameOptions={accountNameOptions}
                value={accountId} onChange={setAccountId} />
            )}
            {isGroup && (
              <ARGroupSelect
                options={arGroupOptions}
                value={arGroup}
                onChange={(option) => {
                  setArGroup(option);
                  setGroupId(option?.value ?? "");
                }}
              />
            )}
          </FilterRow>

          <DateFilter label="As on Date" id="dtpAsOnDate" value={asOnDate} onChange={setAsOnDate} />

          <ReportPrintRow onPrint={handlePrint}>
            <button type="button" onClick={handleClose} className="btn-style">
              Close
            </button>
          </ReportPrintRow>
        </ReportForm>
      </div>
    </div>
  );
};

export default RptBalConfirmationPage;