import React, { useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { CustomRadio, RadioPanel } from "../../../../components/common/ReportFormParts";
import { FilterRow, PeriodFilter, PeriodFilterDateOnly, ReportForm } from "../../../../components/common/ReportFilters";
import CommonTableSelect, { type TableSelectOption } from "../../../../components/common/CommonTableSelect";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useAltShortcuts } from "../../../../hooks/useAltShortcuts";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";

type Option = TableSelectOption;
type UnPostMode = "By Document No." | "By Document Date" | "Beginning Balance";

dayjs.extend(customParseFormat);

const DATE_FORMAT = "DD-MM-YYYY";
const TODAY = dayjs().format(DATE_FORMAT);

// ---- dummy data (replace with the API later) ----
const BRANCH_OPTIONS: Option[] = [
  { value: "1", label: "Head Office" },
  { value: "2", label: "Riyadh Branch" },
  { value: "3", label: "Jeddah Branch" },
  { value: "4", label: "Dammam Branch" },
];

const DOCUMENT_OPTIONS: Option[] = [
  { value: "1", label: "Journal Voucher" },
  { value: "2", label: "Payment Voucher" },
  { value: "3", label: "Receipt Voucher" },
  { value: "4", label: "Sales Invoice" },
  { value: "5", label: "Purchase Invoice" },
];

// same look as the other form boxes of the app
const LABEL_CLS =
  "flex h-7.5 w-[var(--filter-label,13.5rem)] shrink-0 items-center justify-end rounded-sm border border-gray-300 bg-gray-100 px-2 text-[14px] text-[#172b43] select-none";
const INPUT_CLS =
  "h-7.5 w-[152px] rounded-sm border border-gray-300 bg-white px-2 text-[14px] text-[#172b43] outline-none focus:border-[#4ade80] disabled:bg-gray-100 disabled:text-gray-400";
const BTN_CLS =
  "h-9 w-28 rounded-sm border border-gray-400 bg-gray-100 text-[14px] text-[#172b43] hover:bg-gray-200 focus:border-[#4ade80] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50";

const StockDocumentUnPost: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal("Document Un-Post");

  const [branch, setBranch] = useState<Option | null>(null);
  const [document, setDocument] = useState<Option | null>(null);
  const [mode, setMode] = useState<UnPostMode>("By Document No.");

  const [fromNo, setFromNo] = useState("");
  const [toNo, setToNo] = useState("");
  const [fromDate, setFromDate] = useState(TODAY);
  const [toDate, setToDate] = useState(TODAY);

  const [busy, setBusy] = useState(false);

  const handleEnterAsTab = useEnterAsTab();

  // the cursor starts on the Branch box
  useInitialFocus(true, "cboBranch");

  const handleClose = () => onClose?.();

  const validate = (): boolean => {
    if (!branch) {
      notify.error("Please select 'Branch'");
      return false;
    }
    if (!document) {
      notify.error("Please select 'Document'");
      return false;
    }
    if (mode === "By Document No.") {
      if (!fromNo.trim()) {
        notify.error("Please enter 'From Document No.'");
        return false;
      }
      if (!toNo.trim()) {
        notify.error("Please enter 'To Document No.'");
        return false;
      }
      if (Number(fromNo) > Number(toNo)) {
        notify.error("'To Document No.' should be greater than or equal to 'From Document No.'");
        return false;
      }
    }
    if (mode === "By Document Date") {
      if (!fromDate) {
        notify.error("Please select 'From Date'");
        return false;
      }
      if (!toDate) {
        notify.error("Please select 'To Date'");
        return false;
      }
      if (dayjs(fromDate, DATE_FORMAT).isAfter(dayjs(toDate, DATE_FORMAT))) {
        notify.error("'To Date' should be greater than or equal to 'From Date'");
        return false;
      }
    }
    return true;
  };

  // UI only: validates, confirms, then pretends to work for a moment
  const handleUnPost = () => {
    if (busy || !validate()) return;
    if (!window.confirm("Do you want to Un-Post the selected documents?")) return;

    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      notify.error("Documents Un-Posted successfully");
    }, 600);
  };

  // Alt+U -> Un-Post, Alt+C -> Close (the underlined letters on the buttons)
  useAltShortcuts({ u: handleUnPost, c: handleClose });

  const byNo = mode === "By Document No.";
  const byDate = mode === "By Document Date";

  return (
    <div className="w-full h-full flex justify-center items-start bg-white">
      <div className="w-131.5">
        <ReportForm
          title="Stock Document Un-Post"
          labelWidth={165}
          onKeyDown={handleEnterAsTab}
          overlay={<>{messageDialog}</>}
        >
          {/* Branch */}
          <div className="flex items-center gap-2">
            <div className={LABEL_CLS}>Branch :</div>
            <div className="w-[250px] shrink-0">
              <CommonTableSelect
                inputId="cboBranch"
                options={BRANCH_OPTIONS}
                value={branch}
                onChange={setBranch}
                columns={[
                  { key: "label", label: "Branch" },
                  { key: "value", label: "ID", width: "50px" },
                ]}
                placeholder="Select Branch"
                width="250px"
                menuWidth="300px"
                isClearable
                headerFontSize="12px"
                borderColor="#d7dee7"
                hoverBorderColor="#9fdfbc"
                noOptionsMessage={() => "No Branch Found"}
                menuZIndex={99999}
              />
            </div>
          </div>

          {/* Document */}
          <div className="-mt-1 flex items-center gap-2">
            <div className={LABEL_CLS}>Document :</div>
            <div className="w-[250px] shrink-0 ">
              <CommonTableSelect
                inputId="cboDocument"
                options={DOCUMENT_OPTIONS}
                value={document}
                onChange={setDocument}
                columns={[
                  { key: "label", label: "Document" },
                  { key: "value", label: "ID", width: "50px" },
                ]}
                placeholder="Select Document"
                width="250px"
                menuWidth="300px"
                isClearable
                headerFontSize="12px"
                borderColor="#d7dee7"
                hoverBorderColor="#9fdfbc"
                noOptionsMessage={() => "No Document Found"}
                menuZIndex={99999}
              />
            </div>
          </div>

          {/* Un-Post by: the panel on the left, its boxes on the right (as in the VB form) */}
          <FilterRow
            className="w-full -mt-1"
            panel={
              <RadioPanel id="rdgUnPost" className="h-15.5 w-[var(--filter-panel,9.5rem)]">
                <CustomRadio
                  name="rdgUnPost"
                  value="By Document No."
                  label="By Document No."
                  checked={byNo}
                  onChange={() => setMode("By Document No.")}
                />
                <CustomRadio
                  name="rdgUnPost"
                  value="By Document Date"
                  label="By Document Date"
                  checked={byDate}
                  onChange={() => setMode("By Document Date")}
                />
                {/* <CustomRadio
                  name="rdgUnPost"
                  value="Beginning Balance"
                  label="Beginning Balance"
                  checked={mode === "Beginning Balance"}
                  onChange={() => setMode("Beginning Balance")}
                /> */}
              </RadioPanel>
            }
          >
            <div className="flex flex-col gap-1.5 ">
              {byNo && (
                <div className="flex gap-1.5 -ml-2">
                  <input
                    id="txtFromNo"
                    type="text"
                    inputMode="numeric"
                    placeholder="From No."
                    className={INPUT_CLS}
                    value={fromNo}
                    onChange={(e) => setFromNo(e.target.value.replace(/\D/g, ""))}
                  />
                  <input
                    id="txtToNo"
                    type="text"
                    inputMode="numeric"
                    placeholder="To No."
                    className={INPUT_CLS}
                    value={toNo}
                    onChange={(e) => setToNo(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
              )}

              {/* From / To date */}
              <div className={byDate ? " mt-8 -ml-2" : "pointer-events-none opacity-50 hidden"}>
                <PeriodFilterDateOnly
                  from={fromDate}
                  to={toDate}
                  onFromChange={setFromDate}
                  onToChange={setToDate}
                />
              </div>
            </div>
          </FilterRow>

          {/* Buttons */}
          <div className="mt-3 w-full flex justify-center items-center gap-2">
            <button id="btnUnPost" type="button" className="btn-style" onClick={handleUnPost} disabled={busy}>
              <u>U</u>n-Post
            </button>
           
          </div>
        </ReportForm>
      </div>
    </div>
  );
};

export default StockDocumentUnPost;