import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { CustomRadio, RadioPanel } from "../../../../components/common/ReportFormParts";
import { FilterRow, PeriodFilterDateOnly, ReportForm } from "../../../../components/common/ReportFilters";
import CommonTableSelect, { type TableSelectOption } from "../../../../components/common/CommonTableSelect";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useAltShortcuts } from "../../../../hooks/useAltShortcuts";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";

type Option = TableSelectOption;
type PostMode = "By Document No." | "By Document Date" | "Beginning Balance";

dayjs.extend(customParseFormat);

const DATE_FORMAT = "DD-MM-YYYY";
const TODAY = dayjs().format(DATE_FORMAT);

const api = import.meta.env.VITE_API_URL;

// same look as the other form boxes of the app
const LABEL_CLS =
  "flex h-7.5 w-[var(--filter-label,13.5rem)] shrink-0 items-center justify-end rounded-sm border border-gray-300 bg-gray-100 px-2 text-[14px] text-[#172b43] select-none";
const INPUT_CLS =
  "h-7.5 w-[152px] rounded-sm border border-gray-300 bg-white px-2 text-[14px] text-[#172b43] outline-none focus:border-[#4ade80] disabled:bg-gray-100 disabled:text-gray-400";

const DocumentPostPage: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal("Document Post");

  // the two lists come from the server (GET /DocumentPost/lookups)
  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [documentOptions, setDocumentOptions] = useState<Option[]>([]);
  const [lkpBranch, setLkpBranch] = useState<Option | null>(null);
  const [lkpDocument, setLkpDocument] = useState<Option | null>(null);
  // ticked = every document is posted (the Document box is not used)
  const [chkAllDocuments, setChkAllDocuments] = useState(false);
  const [mode, setMode] = useState<PostMode>("By Document No.");

  const [txtFromNo, setTxtFromNo] = useState("");
  const [txtToNo, setTxtToNo] = useState("");
  const [dtpFromDate, setDtpFromDate] = useState(TODAY);
  const [dtpToDate, setDtpToDate] = useState(TODAY);

  const [busy, setBusy] = useState(false);

  const handleEnterAsTab = useEnterAsTab();

  // the cursor starts on the Branch box (once the lists are loaded)
  const [lookupsLoaded, setLookupsLoaded] = useState(false);
  useInitialFocus(lookupsLoaded, "lkpBranch");

  // the Branch list (the branches the user has a right to) and the Document list (tbldocument: finance, To Be Post)
  useEffect(() => {
    const loadLookups = async () => {
      try {
        const response = await fetch(`${api}/DocumentPost/lookups`, { credentials: "include" });
        const result = await response.json();

        if (!response.ok || !result.success) {
          notify.error(result.message || "Failed to load the lookups");
          return;
        }

        const branches: Option[] = result.branches.map(
          (b: { lkpBranch: string; txtBranchName: string }) => ({ value: b.lkpBranch, label: b.txtBranchName }),
        );
        const documents: Option[] = result.documents.map(
          (d: { lkpDocument: string; txtDocumentName: string }) => ({ value: d.lkpDocument, label: d.txtDocumentName }),
        );

        setBranchOptions(branches);
        setDocumentOptions(documents);
        // the user's default branch (when one is set)
        setLkpBranch(branches.find((b) => b.value === result.lkpDefaultBranch) ?? null);
      } catch {
        notify.error("Cannot connect to Document Post API.");
      } finally {
        setLookupsLoaded(true);
      }
    };

    void loadLookups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClose = () => onClose?.();

  const validate = (): boolean => {
    if (!lkpBranch) {
      notify.error("Please select 'Branch'");
      return false;
    }
    if (!chkAllDocuments && !lkpDocument) {
      notify.error("Please select 'Document'");
      return false;
    }
    if (mode === "By Document No.") {
      if (!txtFromNo.trim()) {
        notify.error("Please enter 'From Document No.'");
        return false;
      }
      if (!txtToNo.trim()) {
        notify.error("Please enter 'To Document No.'");
        return false;
      }
      if (Number(txtFromNo) > Number(txtToNo)) {
        notify.error("'To Document No.' should be greater than or equal to 'From Document No.'");
        return false;
      }
    }
    if (mode === "By Document Date") {
      if (!dtpFromDate) {
        notify.error("Please select 'From Date'");
        return false;
      }
      if (!dtpToDate) {
        notify.error("Please select 'To Date'");
        return false;
      }
      if (dayjs(dtpFromDate, DATE_FORMAT).isAfter(dayjs(dtpToDate, DATE_FORMAT))) {
        notify.error("'To Date' should be greater than or equal to 'From Date'");
        return false;
      }
    }
    return true;
  };

  // UI only: validates, confirms, then pretends to work for a moment
  const handlePost = () => {
    if (busy || !validate()) return;
    if (!window.confirm("Do you want to Post the selected documents?")) return;

    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      notify.success("Documents Posted successfully");
    }, 600);
  };

  // Alt+O -> Post, Alt+C -> Close (the underlined letters on the buttons)
  useAltShortcuts({ o: handlePost, c: handleClose });

  const byNo = mode === "By Document No.";
  const byDate = mode === "By Document Date";

  return (
    <div className="w-full h-full flex justify-center items-start bg-white">
      <div className="w-131.5">
        <ReportForm
          title="Document Post"
          labelWidth={165}
          onKeyDown={handleEnterAsTab}
          overlay={<>{messageDialog}</>}
        >
          {/* Branch */}
          <div className="flex items-center gap-2">
            <div className={LABEL_CLS}>Branch :</div>
            <div className="w-[250px] shrink-0">
              <CommonTableSelect
                inputId="lkpBranch"
                options={branchOptions}
                value={lkpBranch}
                onChange={setLkpBranch}
                columns={[
                  { key: "label", label: "Branch" },
                  { key: "value", label: "ID", width: "50px" },
                ]}
                placeholder="Select Branch"
                width="250px"
                menuWidth="300px"
                isClearable={false}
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
                inputId="lkpDocument"
                options={documentOptions}
                value={lkpDocument}
                onChange={setLkpDocument}
                isDisabled={chkAllDocuments}
                columns={[
                  { key: "label", label: "Document" },
                  { key: "value", label: "ID", width: "50px" },
                ]}
                placeholder="Select Document"
                width="250px"
                menuWidth="300px"
                isClearable={false}
                headerFontSize="12px"
                borderColor="#d7dee7"
                hoverBorderColor="#9fdfbc"
                noOptionsMessage={() => "No Document Found"}
                menuZIndex={99999}
              />
            </div>
            {/* all documents */}
            <label htmlFor="chkAllDocuments" className="flex items-center gap-2 text-[14px] whitespace-nowrap text-[#172b43]">
              <input
                id="chkAllDocuments"
                name="chkAllDocuments"
                type="checkbox"
                checked={chkAllDocuments}
                onChange={(event) => {
                  setChkAllDocuments(event.target.checked);
                  // all documents: nothing is chosen in the Document box
                  if (event.target.checked) setLkpDocument(null);
                }}
                className="h-4 w-4 accent-[#4ade80]"
              />
              All
            </label>
          </div>

          {/* Post by: the panel on the left, its boxes on the right (as in the VB form) */}
          <FilterRow
            className="w-full -mt-1"
            panel={
              <RadioPanel id="rdgPost" className="h-25.5 w-[var(--filter-panel,9.5rem)]">
                <CustomRadio
                  name="rdgPost"
                  value="By Document No."
                  label="By Document No."
                  checked={byNo}
                  onChange={() => setMode("By Document No.")}
                />
                <CustomRadio
                  name="rdgPost"
                  value="By Document Date"
                  label="By Document Date"
                  checked={byDate}
                  onChange={() => setMode("By Document Date")}
                />
                <CustomRadio
                  name="rdgPost"
                  value="Beginning Balance"
                  label="Beginning Balance"
                  checked={mode === "Beginning Balance"}
                  onChange={() => setMode("Beginning Balance")}
                />
              </RadioPanel>
            }
          >
            <div className="flex flex-col gap-1.5 ">
              {byNo && (
                <div className="flex gap-1.5 -ml-2 ">
                  <input
                    id="txtFromNo"
                    type="text"
                    inputMode="numeric"
                    placeholder="From No."
                    className={INPUT_CLS}
                    value={txtFromNo}
                    onChange={(e) => setTxtFromNo(e.target.value.replace(/\D/g, ""))}
                  />
                  <input
                    id="txtToNo"
                    type="text"
                    inputMode="numeric"
                    placeholder="To No."
                    className={INPUT_CLS}
                    value={txtToNo}
                    onChange={(e) => setTxtToNo(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
              )}

              {/* From / To date */}
              <div className={byDate ? " mt-8 -ml-2" : "pointer-events-none opacity-50 hidden"}>
                <PeriodFilterDateOnly
                  from={dtpFromDate}
                  to={dtpToDate}
                  onFromChange={setDtpFromDate}
                  onToChange={setDtpToDate}
                />
              </div>
            </div>
          </FilterRow>

          {/* Buttons */}
          <div className="mt-3 w-full flex justify-center items-center gap-2">
            <button id="btnPost" type="button" className="btn-style" onClick={handlePost} disabled={busy}>
              P<u>o</u>st
            </button>
          </div>
        </ReportForm>
      </div>
    </div>
  );
};

export default DocumentPostPage;
