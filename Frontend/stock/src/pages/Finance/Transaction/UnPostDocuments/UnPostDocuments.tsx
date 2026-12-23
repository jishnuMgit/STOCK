import React, { useEffect, useState } from "react";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import { CustomRadio, RadioPanel } from "../../../../components/common/ReportFormParts";
import { dayFirstProps, FilterRow, PeriodFilterDateOnly, ReportForm } from "../../../../components/common/ReportFilters";
import CommonTableSelect, { type TableSelectOption } from "../../../../components/common/CommonTableSelect";
import { useMessageModal } from "../../../../hooks/useMessageModal";
import { useConfirmModal } from "../../../../hooks/useConfirmModal";
import { useAltShortcuts } from "../../../../hooks/useAltShortcuts";
import { useEnterAsTab } from "../../../../hooks/useEnterAsTab";
import { useInitialFocus } from "../../../../hooks/useInitialFocus";
import { getLoginYearDate } from "../../../../utils/loginYearDate";

type Option = TableSelectOption;
// rdgPost: how the documents are picked (the same values go to the server)
type PostMode = "ID" | "Date" | "BG";

dayjs.extend(customParseFormat);

// the most a Document No. can hold: the database column (tblfintrans.fdocno) is 14 characters, e.g. JD-26000001
const DOC_NO_MAX_LENGTH = 14;
const DATE_FORMAT = "DD-MM-YYYY";
const TODAY = getLoginYearDate("-");

const api = import.meta.env.VITE_API_URL;

// same look as the other form boxes of the app
const LABEL_CLS =
  "flex h-7.5 w-[var(--filter-label,13.5rem)] shrink-0 items-center justify-end rounded-sm border border-gray-300 bg-gray-100 pl-2 pr-[19px] text-[14px] text-[#172b43] select-none";
const INPUT_CLS =
  "h-7.5 w-[152px] rounded-sm border border-gray-300 bg-white px-2 text-[14px] text-[#172b43] outline-none focus:border-[#4ade80] disabled:bg-gray-100 disabled:text-gray-400";

const UnPostDocuments: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const { notify, dialog: messageDialog } = useMessageModal("Document Un-Post");
  // the common Yes / No question window
  const { confirm, dialog: confirmDialog } = useConfirmModal();

  // the two lists come from the server (GET /UnPostDocuments/lookups)
  const [branchOptions, setBranchOptions] = useState<Option[]>([]);
  const [documentOptions, setDocumentOptions] = useState<Option[]>([]);
  const [lkpBranch, setLkpBranch] = useState<Option | null>(null);
  const [lkpDocument, setLkpDocument] = useState<Option | null>(null);
  // ticked = every document is un-posted (the Document box is not used)
  const [chkAllDocuments, setChkAllDocuments] = useState(false);
  const [rdgPost, setRdgPost] = useState<PostMode>("ID");

  const [txtFromDocNo, setTxtFromDocNo] = useState("");
  const [txtToDocNo, setTxtToDocNo] = useState("");
  // the prefix of the Document Nos. of the chosen document in the chosen branch (e.g. "JD-26"): the boxes start with it
  const [txtPrefix, setTxtPrefix] = useState("");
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
        const response = await fetch(`${api}/UnPostDocuments/lookups`, { credentials: "include" });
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
        notify.error("Cannot connect to Document Un-Post API.");
      } finally {
        setLookupsLoaded(true);
      }
    };

    void loadLookups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the old SetPrefix: once the Branch and the Document are chosen, the From / To Document No. start with the prefix
  useEffect(() => {
    if (!lkpBranch || !lkpDocument) {
      setTxtPrefix("");
      return;
    }

    let cancelled = false;

    const loadPrefix = async () => {
      try {
        const query = new URLSearchParams({
          PstrYear: localStorage.getItem("PstrYear") ?? "",
          lkpBranch: lkpBranch.value,
          lkpDocument: lkpDocument.value,
        });
        const response = await fetch(`${api}/UnPostDocuments/prefix?${query.toString()}`, { credentials: "include" });
        const result = await response.json();

        if (cancelled) return;

        const prefix: string = response.ok && result.success ? String(result.txtPrefix ?? "") : "";

        setTxtPrefix(prefix);
        setTxtFromDocNo(prefix);
        setTxtToDocNo(prefix);
      } catch {
        if (!cancelled) setTxtPrefix("");
      }
    };

    void loadPrefix();

    return () => {
      cancelled = true;
    };
  }, [lkpBranch, lkpDocument]);

  // the old rdgByIDOrDate change: the boxes are cleared (By Document No. starts again with the prefix)
  const changeMode = (next: PostMode) => {
    // all documents can only be un-posted By Document Date
    if (next === "ID" && chkAllDocuments) return;

    setRdgPost(next);
    setTxtFromDocNo(next === "ID" ? txtPrefix : "");
    setTxtToDocNo(next === "ID" ? txtPrefix : "");
    setDtpFromDate(TODAY);
    setDtpToDate(TODAY);

    // Beginning Balance has no Document
    if (next === "BG") setLkpDocument(null);

    if (next === "ID") setTimeout(() => document.getElementById("txtFromDocNo")?.focus(), 0);

    // By Document Date: the cursor goes to the From date (its day part), as it goes to the From Doc. No. above
    if (next === "Date") {
      setTimeout(() => {
        document.getElementById("dtpFromDate")?.parentElement?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus();
      }, 0);
    }
  };

  const handleClose = () => onClose?.();

  const validate = (): boolean => {
    if (!lkpBranch) {
      notify.error("Please select 'Branch'");
      return false;
    }
    if (rdgPost !== "BG" && !chkAllDocuments && !lkpDocument) {
      notify.error("Please select 'Document'");
      return false;
    }
    if (rdgPost === "ID") {
      // what is typed after the prefix
      const from = txtFromDocNo.trim();
      const typed = txtPrefix && from.startsWith(txtPrefix) ? from.slice(txtPrefix.length) : from;

      if (!typed) {
        notify.error("Please enter 'From Document No.'");
        return false;
      }
    }
    if (rdgPost === "Date") {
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

  // the Un-Post button: validates, confirms, then un-posts on the server (POST /UnPostDocuments/unpost)
  const handleUnPost = async () => {
    if (busy || !validate()) return;
    const shouldUnPost = await confirm({
      title: "Document Un-Post",
      message: "Do you want to unpost the document?",
      confirmLabel: "Yes",
      cancelLabel: "No",
    });
    if (!shouldUnPost) return;

    setBusy(true);
    try {
      const response = await fetch(`${api}/UnPostDocuments/unpost`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          PstrYear: localStorage.getItem("PstrYear") ?? "",
          lkpBranch: lkpBranch?.value ?? "",
          chkAllDocuments,
          lkpDocument: lkpDocument?.value ?? "",
          rdgPost,
          txtFromDocNo: txtFromDocNo.trim(),
          txtToDocNo: txtToDocNo.trim(),
          dtpFromDate: dayjs(dtpFromDate, DATE_FORMAT).format("YYYY-MM-DD"),
          dtpToDate: dayjs(dtpToDate, DATE_FORMAT).format("YYYY-MM-DD"),
        }),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "The documents could not be un-posted");
        if (result.field) setTimeout(() => document.getElementById(result.field)?.focus(), 0);
        return;
      }

      // the server's own words (passed as an element, so the message box does not reword them)
      notify.success(<>{result.message}</>);
    } catch {
      notify.error("Cannot connect to Document Un-Post API.");
    } finally {
      setBusy(false);
    }
  };

  // Alt+U -> Un-Post, Alt+C -> Close (the underlined letters on the buttons)
  useAltShortcuts({ u: handleUnPost, c: handleClose });

  const byNo = rdgPost === "ID";
  const byDate = rdgPost === "Date";

  return (
    <div className="w-full h-full flex justify-center items-start bg-white">
      <div className="w-135">
        <ReportForm
          title="Document Un-Post"
          labelWidth={175}
          cellFocus
          onKeyDown={handleEnterAsTab}
          overlay={<>{messageDialog}{confirmDialog}</>}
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
                  { key: "value", label: "ID", width: "50px", align: "center" },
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
                menuPortalTarget={document.body}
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
                isDisabled={chkAllDocuments || rdgPost === "BG"}
                columns={[
                  { key: "label", label: "Document" },
                  { key: "value", label: "ID", width: "50px", align: "center" },
                ]}
                placeholder="Select Document"
                menuMaxHeight="340px"
                width="250px"
                menuWidth="300px"
                isClearable={false}
                headerFontSize="12px"
                borderColor="#d7dee7"
                hoverBorderColor="#9fdfbc"
                noOptionsMessage={() => "No Document Found"}
                menuZIndex={99999}
                menuPortalTarget={document.body}
              />
            </div>
            {/* all documents */}
            <label htmlFor="chkAllDocuments" className="flex items-center gap-2 text-[14px] whitespace-nowrap text-[#172b43]">
              <input
                id="chkAllDocuments"
                name="chkAllDocuments"
                type="checkbox"
                checked={chkAllDocuments}
                disabled={rdgPost === "BG"}
                onChange={(event) => {
                  setChkAllDocuments(event.target.checked);
                  // all documents: nothing is chosen in the Document box
                  if (event.target.checked) {
                    setLkpDocument(null);
                    // all documents can only be un-posted By Document Date
                    if (rdgPost === "ID") changeMode("Date");
                  }
                }}
                className="h-4 w-4 accent-[#4ade80]"
              />
              All
            </label>
          </div>

          {/* Post by: the panel on the left, its boxes on the right (as in the VB form) */}
          <FilterRow
            className="w-full -mt-1 [--filter-label:175px] gap-x-2!"
            panel={
              <RadioPanel id="rdgPost" className="h-25.5 w-[175px]">
                <CustomRadio
                  name="rdgPost"
                  value="ID"
                  label="By Document No."
                  checked={byNo}
                  onChange={() => changeMode("ID")}
                />
                <CustomRadio
                  name="rdgPost"
                  value="Date"
                  label="By Document Date"
                  checked={byDate}
                  onChange={() => changeMode("Date")}
                />
                <CustomRadio
                  name="rdgPost"
                  value="BG"
                  label="Beginning Balance"
                  checked={rdgPost === "BG"}
                  onChange={() => changeMode("BG")}
                />
              </RadioPanel>
            }
          >
            <div className="flex flex-col gap-1.5 ">
              {byNo && (
                <div className="flex gap-1.5">
                  <input
                    id="txtFromDocNo"
                    type="text"
                    maxLength={DOC_NO_MAX_LENGTH}
                    placeholder="From Doc. No."
                    className={INPUT_CLS}
                    value={txtFromDocNo}
                    onChange={(e) => setTxtFromDocNo(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                    onBlur={() => setTxtToDocNo(txtFromDocNo)}
                  />
                  <input
                    id="txtToDocNo"
                    type="text"
                    maxLength={DOC_NO_MAX_LENGTH}
                    placeholder="To Doc. No."
                    className={INPUT_CLS}
                    value={txtToDocNo}
                    onChange={(e) => setTxtToDocNo(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
                  />
                </div>
              )}

              {/* From / To date */}
              <div className={byDate ? "mt-8" : "pointer-events-none opacity-50 hidden"} {...dayFirstProps}>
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
            <button id="btnUnPost" type="button" className="btn-style" onClick={handleUnPost} disabled={busy}>
              <u>U</u>n-Post
            </button>
          </div>
        </ReportForm>
      </div>
    </div>
  );
};

export default UnPostDocuments;
