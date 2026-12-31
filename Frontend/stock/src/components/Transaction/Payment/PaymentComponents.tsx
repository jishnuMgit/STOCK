import React, {
    memo,
    forwardRef,
    useCallback,
    useEffect,
    useImperativeHandle,
    useMemo,
    useRef,
    useState,
} from "react";

import { apiFetch } from "../../../utils/session";
import { GetStrDocType } from "../../../utils/PaymentHelpers";

import { Link } from "react-router-dom";
import { FaEye } from "react-icons/fa";
import { X } from "lucide-react";

import Select, {
    components,
    type SingleValue,
    type SingleValueProps,
    type DropdownIndicatorProps,
    type MenuListProps,
    type SelectInstance,
} from "react-select";

import dayjs from "dayjs";
import { getLoginYearDateLimits } from "../../../utils/loginYearDate";
import customParseFormat from "dayjs/plugin/customParseFormat";

import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";

import { DatePicker } from "@mui/x-date-pickers/DatePicker";

import {
    accountDropdownStyles,
} from "../Receipt/save/ReactSelectStyles"

import "../Receipt/save/commanReceipt.css";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
dayjs.extend(customParseFormat);

/* =========================================================
   COMMON TYPES
========================================================= */

import {
    type SelectOption,
    type ReceiptNoResponse,
    type AccountResponse,
    type CustomerDivision,
    type FinancialParameter,
    type CostCenter,
    type ReceiptRow,
    type AccountData,
    type CbAccountName,
    type AccountOption,
    type AccountOptionProps,
} from "../../../types/receiptypes";
import CommonTableSelect, {
    type TableSelectOption,
} from "../../common/CommonTableSelect";
import SingleSelect from "../../common/SingleSelect";
import Header from "../../common/Header";
import ActionButton from "../../common/ActionButton";
import { useMessageModal } from "../../../hooks/useMessageModal";
import { useWindowActiveRef } from "../../Mdi/WindowContext";

export type TableField =
    | "accountId"
    | "accountName"
    | "DivID"
    | "CCID"
    | "txtDebitCredit"
    | "match"
    | "view";

export type SortField = "accountId" | "accountName";

/* =========================================================
   RECEIPT HEADER
========================================================= */

export const PaymentHeader: React.FC = () => {
    return (
        <Header Name="Payment" />
    );
};

/* =========================================================
   RECEIPT FORM
========================================================= */

interface PaymentFormProps {
    lkpBranch: string;
    setLkpBranch: (value: string) => void;

    lkpType: string;
    setLkpType: (value: string) => void;

    cbAccountName: string;
    setCbAccountName: (value: string) => void;

    reference: string;
    setReference: (value: string) => void;

    paidTo: string;
    setPaidTo: (value: string) => void;

    documentNo: string;
    setDocumentNo: (value: string) => void;

    dtpDate: string;
    setDtpDate: (value: string) => void;

    branchRef: React.RefObject<SelectInstance<TableSelectOption, false> | null>;
    typeRef: React.RefObject<SelectInstance<TableSelectOption, false> | null>;
    documentNoRef: React.RefObject<HTMLInputElement | null>;
    cbAccountRef: React.RefObject<SelectInstance<TableSelectOption, false> | null>;
    dateRef: React.RefObject<HTMLInputElement | null>;
    paidToRef: React.RefObject<HTMLInputElement | null>;
    referenceRef: React.RefObject<HTMLInputElement | null>;

    focusFirstAccountId: () => void;

    branchOptions: SelectOption[];

    financialParameters: FinancialParameter[];

    isModifyMode?: boolean;
    onClearForTypeChange?: () => void;

    txtDocNo?: () => void;

    preserveCbAccountOnLoad?: boolean;

    documentNoEditable?: boolean;

    focusReceiptNoAfterClear?: number;
}

const filterOption = (
    option: {
        label: string;
        value: string;
        data: TableSelectOption;
    },
    inputValue: string,
) => {
    const search = inputValue.toLowerCase().trim();

    if (!search) {
        return true;
    }

    return (
        option.data.label.toLowerCase().includes(search) ||
        option.data.value.toLowerCase().includes(search)
    );
};

export const PaymentForm: React.FC<PaymentFormProps> = ({
    lkpBranch,
    setLkpBranch,
    lkpType,
    setLkpType,

    cbAccountName,
    setCbAccountName,

    reference,
    setReference,

    paidTo,
    setPaidTo,

    documentNo,
    setDocumentNo,

    dtpDate,
    setDtpDate,

    branchRef,
    typeRef,
    documentNoRef,
    cbAccountRef,
    dateRef,
    paidToRef,
    referenceRef,

    focusFirstAccountId,

    branchOptions,

    financialParameters,

    isModifyMode = false,
    onClearForTypeChange,

    txtDocNo,

    preserveCbAccountOnLoad = false,

    documentNoEditable = false,

    focusReceiptNoAfterClear = 0,
}) => {
    const { notify, dialog: messageDialog } = useMessageModal();
    const [openSelect, setOpenSelect] = useState<
        "branch" | "type" | "cbAccount" | null
    >(null);

    /*
     * =========================================================
     * BRANCH FOCUS CONTROL
     * =========================================================
     *
     * When keyboard navigation moves to Branch, Branch gets focus.
     *
     * If Branch value changes immediately after that, React Select
     * can lose its internal input focus because the controlled
     * `value` changes and the component re-renders.
     *
     * This ref tells us:
     *
     * "Branch was focused by keyboard navigation and should keep
     * focus when its value changes."
     *
     * It is reset when Enter moves from Branch -> Type.
     */
    const keepBranchFocus = useRef(false);

    /*
     * =========================================================
     * CASH / BANK FOCUS CONTROL
     * =========================================================
     *
     * Same problem as Branch, but worse: the Cash/Bank select is
     * also `isDisabled` while its options are loading
     * (accountsLoading === true). A disabled control cannot hold
     * DOM focus, so the moment loadAccounts() fires after the user
     * tabs/enters into this field, the browser forcibly blurs it -
     * even though we already called cbAccountRef.current?.focus().
     *
     * This ref tells us:
     *
     * "The user intentionally navigated to Cash/Bank and, once it
     * becomes enabled again (loading finished), focus should be
     * restored to it."
     *
     * It is cleared as soon as the user leaves the field (Enter/Tab)
     * or picks a value.
     */
    const keepCbAccountFocus = useRef(false);

    const [accountsLoading, setAccountsLoading] = useState(false);

    const [documentNoLoading, setDocumentNoLoading] = useState(false);

    useEffect(() => {
        if (focusReceiptNoAfterClear === 0) return;
        if (documentNoLoading) return;

        // IMPORTANT:
        // We are intentionally focusing Receipt No now.
        // Do not allow the old Cash/Bank focus request
        // to steal focus.
        keepCbAccountFocus.current = false;

        const focusReceiptNo = () => {
            const input = documentNoRef.current;

            if (!input) return;

            input.focus();

            const position = input.value.length;

            input.setSelectionRange(position, position);
        };

        const frame = requestAnimationFrame(() => {
            focusReceiptNo();

            setTimeout(() => {
                focusReceiptNo();
            }, 100);
        });

        return () => {
            cancelAnimationFrame(frame);
        };
    }, [focusReceiptNoAfterClear, documentNoLoading]);

    const [docnolen, setdocnolen] = useState<number>(0);

    const [cbAccounts, setCbAccounts] = useState<CbAccountName[]>([]);

    /*
     * =========================================================
     * TYPE OPTIONS
     * =========================================================
     */
    const typeOptions: TableSelectOption[] = useMemo(() => {
        const apiTypeOptions = financialParameters
            .filter((parameter) => parameter.fptype === "RTP")
            .sort((first, second) => first.fpositionno - second.fpositionno)
            .map((parameter) => ({
                value: parameter.fpname,
                label: parameter.fpid,
            }));

        return apiTypeOptions.length > 0
            ? apiTypeOptions
            : [
                {
                    value: "Bank",
                    label: "B",
                },
                {
                    value: "Cash",
                    label: "C",
                },
            ];
    }, [financialParameters]);

    /*
     * =========================================================
     * GET RECEIPT DOCUMENT NUMBER
     * =========================================================
     */
    const getReceiptDocNumber = async (lkpBranch: string, typeId: string) => {
        if (!lkpBranch) {
            setDocumentNo("");
            return;
        }

        const strDocType = GetStrDocType(typeId);

        try {
            setDocumentNoLoading(true);

            const response = await apiFetch(
                `${import.meta.env.VITE_API_URL}/Payment/getDocNo`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        lkpBranch,
                        strDocType,
                    }),
                },
            );

            if (!response.ok) {
                throw new Error(`HTTP Error: ${response.status}`);
            }

            const result = (await response.json()) as ReceiptNoResponse;

            if (
                result.success &&
                Array.isArray(result.data) &&
                result.data.length > 0
            ) {
                const docData = result.data[0];

                setDocumentNo(docData?.fdocno || "");

                setdocnolen(Number(docData?.fdocnolen) || 0);
            } else {
                setDocumentNo("");
            }
        } catch (error) {
            console.error("Receipt Document Number API Error:", error);

            setDocumentNo("");
        } finally {
            setDocumentNoLoading(false);
        }
    };

    /*
     * =========================================================
     * LOAD CASH / BANK ACCOUNTS
     * =========================================================
     */
    const loadAccounts = async (requestedCbType: string) => {
        const cbType =
            financialParameters.find(
                (parameter) =>
                    parameter.fpid === requestedCbType ||
                    parameter.fpname === requestedCbType,
            )?.fpid || requestedCbType;

        if (cbType !== "B" && cbType !== "C") {
            setCbAccounts([]);

            if (!preserveCbAccountOnLoad) {
                setCbAccountName("");
            }

            return;
        }

        try {
            setAccountsLoading(true);

            const response = await apiFetch(
                `${import.meta.env.VITE_API_URL}/Receipt/getReceiptType`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        lkpType: cbType,
                    }),
                },
            );

            if (!response.ok) {
                throw new Error(`HTTP Error: ${response.status}`);
            }

            const result = (await response.json()) as AccountResponse;

            if (result.success && Array.isArray(result.data)) {
                setCbAccounts(result.data);

                if (!preserveCbAccountOnLoad) {
                    setCbAccountName("");
                }
            } else {
                setCbAccounts([]);

                if (!preserveCbAccountOnLoad) {
                    setCbAccountName("");
                }
            }
        } catch (error) {
            console.error("Cash/Bank Account API Error:", error);

            setCbAccounts([]);

            if (!preserveCbAccountOnLoad) {
                setCbAccountName("");
            }
        } finally {
            setAccountsLoading(false);
        }
    };

    /*
     * =========================================================
     * INITIAL LOAD
     * =========================================================
     */
    useEffect(() => {
        const defaultType = lkpType || "B";

        if (!lkpType) {
            setLkpType("B");
        }

        if (lkpBranch && !isModifyMode) {
            getReceiptDocNumber(lkpBranch, defaultType);
        }

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    /*
     * =========================================================
     * FINANCIAL PARAMETERS
     * =========================================================
     */
    useEffect(() => {
        const defaultType =
            financialParameters.find(
                (parameter) =>
                    parameter.fptype === "RTP" &&
                    (parameter.fpid === lkpType || parameter.fpname === lkpType),
            )?.fpid ||
            financialParameters.find((parameter) => parameter.fptype === "RTP")
                ?.fpid ||
            lkpType ||
            "B";

        if (lkpType !== defaultType) {
            setLkpType(defaultType);
        }

        loadAccounts(defaultType);

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [financialParameters]);

    /*
     * =========================================================
     * lkpBranch CHANGE
     * =========================================================
     */
    useEffect(() => {
        if (!lkpBranch) {
            if (!isModifyMode) {
                setDocumentNo("");
            }

            return;
        }

        const currentType = lkpType || "B";

        if (!isModifyMode) {
            getReceiptDocNumber(lkpBranch, currentType);
        }

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lkpBranch, isModifyMode]);

    /*
     * =========================================================
     * MODIFY MODE
     * =========================================================
     */
    useEffect(() => {
        if (isModifyMode) {
            loadAccounts(lkpType);
        }

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isModifyMode, lkpType]);

    /*
     * =========================================================
     * ENTER NAVIGATION FOR SELECT
     * =========================================================
     */
    const handleSelectKeyDown = (
        event: React.KeyboardEvent,
        selectName: "branch" | "type" | "cbAccount",
        focusNext: () => void,
    ) => {
        if (event.key !== "Enter") {
            return;
        }

        /*
         * If dropdown is currently open, allow react-select
         * to handle Enter and select the highlighted option.
         */
        if (openSelect === selectName) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();


        if (selectName === "branch") {
            keepBranchFocus.current = false;
        }

        if (selectName === "cbAccount") {
            keepCbAccountFocus.current = false;
        }


        requestAnimationFrame(() => {
            focusNext();
        });
    };


    const handleInputKeyDown = (
        event: Pick<React.KeyboardEvent, "key" | "preventDefault">,
        focusNext: () => void,
    ) => {
        if (event.key !== "Enter") {
            return;
        }

        event.preventDefault();

        focusNext();
    };

    // 5px left padding for all plain text inputs
    const inputClass =
        "h-[30px] rounded border border-[#d7dee7] bg-white pl-[2px] pr-2 text-[14px] text-slate-700 outline-none focus:border-[#9fdfbc] focus:ring-1 focus:ring-[#9fdfbc]";



    /*
     * =========================================================
     * CASH / BANK OPTIONS
     * =========================================================
     */
    const cbAccountOptions: TableSelectOption[] = useMemo(
        () =>
            [...cbAccounts]
                .sort((a, b) =>
                    String(a.faccountid).localeCompare(String(b.faccountid), undefined, {
                        numeric: true,
                    }),
                )
                .map((account) => ({
                    value: account.faccountid,
                    label: account.faccountname,
                })),
        [cbAccounts],
    );

    /*
     * =========================================================
     * SELECTED VALUES
     * =========================================================
     */
    const branchTableOptions = branchOptions as TableSelectOption[];

    const selectedBranch =
        branchTableOptions.find((option) => option.value === lkpBranch) || null;

    const selectedType =
        typeOptions.find(
            (option) =>
                option.label === (lkpType || "B") || option.value === (lkpType || "B"),
        ) || null;

    const selectedCbAccount =
        cbAccountOptions.find((option) => option.value === cbAccountName) || null;

    /*
     * =========================================================
     * IMPORTANT BRANCH FOCUS FIX
     * =========================================================
     *
     * This MUST be AFTER selectedBranch is declared.
     *
     * When Branch gets focus and its value is updated,
     * React Select can temporarily lose focus.
     *
     * We restore focus only if keyboard navigation told us
     * to keep Branch focused.
     */
    useEffect(() => {
        if (!keepBranchFocus.current) {
            return;
        }

        if (!selectedBranch) {
            return;
        }

        requestAnimationFrame(() => {
            if (!keepBranchFocus.current) {
                return;
            }

            branchRef.current?.focus();
        });
    }, [selectedBranch]);

    /*
     * =========================================================
     * IMPORTANT CASH / BANK FOCUS FIX
     * =========================================================
     *
     * The Cash/Bank select is `isDisabled` while
     * `accountsLoading` is true. A disabled control can't hold
     * DOM focus, so when the user navigates here (Enter from
     * Receipt No, or Tab) and a reload of accounts kicks off
     * right after, the browser blurs the field out from under
     * them - the cursor/highlight just disappears.
     *
     * Once loading finishes (accountsLoading becomes false),
     * the control becomes focusable again. If the user had
     * intentionally navigated here (keepCbAccountFocus.current
     * is true) and hasn't since left the field, we hand focus
     * back to it.
     */
    useEffect(() => {
        if (!keepCbAccountFocus.current) {
            return;
        }

        if (accountsLoading) {
            // Still disabled - can't take focus yet, wait for it
            // to finish loading.
            return;
        }

        requestAnimationFrame(() => {
            if (!keepCbAccountFocus.current) {
                return;
            }

            cbAccountRef.current?.focus();
        });
    }, [accountsLoading]);

    return (
        <div className="px-5 mt-[12px] pb-2">
            {messageDialog}
            {/* =====================================================
          FIRST ROW
      ===================================================== */}

            <div className="mb-2 flex items-center justify-between gap-8">
                {/* ================= BRANCH ================= */}

                <div className="flex items-center gap-2 ml-4">
                    <label className="w-22.5 text-right text-[14px] whitespace-nowrap">
                        Branch :
                    </label>

                    <CommonTableSelect
                        selectRef={branchRef}
                        inputId="lkpBranch"
                        value={selectedBranch}
                        options={branchTableOptions}
                        columns={[
                            { key: "label", label: "Branch" },
                            { key: "value", label: "ID", width: "50px" },
                        ]}
                        placeholder="Select Branch"
                        width="250px"
                        menuWidth="300px"
                        controlFontSize="14px"
                        headerFontSize="12px"
                        borderColor="#d7dee7"
                        hoverBorderColor="#9fdfbc"
                        filterOption={filterOption}
                        noOptionsMessage={() => "No Branch Found"}
                        menuZIndex={99999}
                        onKeyDown={(event) =>
                            handleSelectKeyDown(event, "branch", () => typeRef.current?.focus())
                        }
                        onMenuOpen={() => setOpenSelect("branch")}
                        onMenuClose={() => setOpenSelect(null)}
                        onChange={(option) => {
                            const selectedBranch = option?.value || "";
                            if (selectedBranch === lkpBranch) return;
                            setLkpBranch(selectedBranch);
                            // loaded / entered data belongs to the old branch: clear it
                            onClearForTypeChange?.();
                            // always the newly selected branch (not the stale state value)
                            getReceiptDocNumber(selectedBranch, lkpType || "B");
                        }}
                    />
                </div>

                {/* ================= TYPE ================= */}

                <div className="flex items-center gap-2">
                    <label className="text-right text-[14px] whitespace-nowrap">
                        Type :
                    </label>

                    <CommonTableSelect
                        selectRef={typeRef}
                        inputId="lkpType"
                        value={selectedType}
                        options={typeOptions}
                        columns={[
                            { key: "label", label: "ID", width: "57px" },
                            { key: "value", label: "Name" },
                        ]}
                        placeholder="Select"
                        width="60px"
                        menuWidth="130px"
                        controlFontSize="12px"
                        headerFontSize="12px"
                        borderColor="#d7dee7"
                        hoverBorderColor="#9fdfbc"
                        filterOption={filterOption}
                        noOptionsMessage={() => "No Type Found"}
                        menuZIndex={99999}
                        onKeyDown={(event) =>
                            handleSelectKeyDown(event, "type", () => documentNoRef.current?.focus())
                        }
                        onMenuOpen={() => setOpenSelect("type")}
                        onMenuClose={() => setOpenSelect(null)}
                        onChange={(option) => {
                            const selectedType = option?.label || option?.value || "B";
                            setLkpType(selectedType);
                            loadAccounts(selectedType);
                            if (isModifyMode) {
                                // the loaded document no longer applies to the new type
                                onClearForTypeChange?.();
                            }
                            if (lkpBranch) {
                                getReceiptDocNumber(lkpBranch, selectedType);
                            }
                        }}
                    />
                </div>

                {/* ================= RECEIPT NO ================= */}

                <div className="flex items-center gap-2 -mr-2">
                    <label className="text-right text-[14px] whitespace-nowrap">
                        Payment No. :
                    </label>

                    <input
                        maxLength={docnolen}
                        id="txtReceiptNo"
                        ref={documentNoRef}
                        value={documentNoLoading ? "Loading..." : documentNo}
                        readOnly={!documentNoEditable}
                        onChange={(event) => {
                            if (documentNoEditable) {
                                setDocumentNo(event.target.value);
                            }
                        }}
                        onBlur={(e) => {
                            if (
                                documentNoEditable &&
                                docnolen > 0 &&
                                e.target.value.length !== docnolen
                            ) {
                                notify.warning(`Receipt No. width must be ${docnolen}`);

                                return;
                            }

                            if (documentNoEditable) {
                                txtDocNo?.();
                            }
                        }}
                        onKeyDown={(event) => {
                            if (documentNoEditable && event.key === "Enter") {
                                event.preventDefault();

                                txtDocNo?.();

                                /*
                                 * We are intentionally moving into Cash/Bank.
                                 * If a reload of its options happens right
                                 * after this (branch/type change effects),
                                 * the field will be temporarily disabled and
                                 * lose focus - this flag tells the effect
                                 * above to hand focus back once loading ends.
                                 */
                                keepCbAccountFocus.current = true;

                                requestAnimationFrame(() => {
                                    cbAccountRef.current?.focus();
                                });

                                return;
                            }

                            handleInputKeyDown(event, () => {
                                keepCbAccountFocus.current = true;
                                cbAccountRef.current?.focus();
                            });
                        }}
                        className={`${inputClass} w-35`}
                    />
                </div>
            </div>

            {/* =====================================================
          SECOND ROW
      ===================================================== */}

            <div className="mb-2 flex items-center justify-between gap-8">
                {/* ================= CASH / BANK ================= */}

                <div className="flex items-center gap-2 ml-4">
                    <label
                        className="w-22.5 text-right text-[14px] whitespace-nowrap"
                        id="lblCBAccountName"
                    >
                        {selectedType?.value} :
                    </label>

                    <CommonTableSelect
                        selectRef={cbAccountRef}
                        inputId="lkpCBAccountName"
                        value={selectedCbAccount}
                        options={cbAccountOptions}
                        columns={[
                            { key: "label", label: "Account Name", width: "398px" },
                            { key: "value", label: "Account ID" },
                        ]}
                        placeholder={accountsLoading ? "Loading..." : "Select"}
                        width="400px"
                        menuWidth="500px"
                        controlFontSize="12px"
                        headerFontSize="12px"
                        borderColor="#d7dee7"
                        hoverBorderColor="#9fdfbc"
                        menuMaxHeight="260px"
                        filterOption={filterOption}
                        isDisabled={accountsLoading || cbAccountOptions.length === 0}
                        noOptionsMessage={() => "No Cash/Bank Found"}
                        menuZIndex={99999}
                        onKeyDown={(event) =>
                            handleSelectKeyDown(event, "cbAccount", () => dateRef.current?.focus())
                        }
                        onMenuOpen={() => setOpenSelect("cbAccount")}
                        onMenuClose={() => setOpenSelect(null)}
                        onChange={(option) => {
                            setCbAccountName(option?.value || "");
                            keepCbAccountFocus.current = false;
                        }}
                    />
                </div>

                {/* ================= DATE ================= */}

                <div className="flex items-center gap-2 -mr-2">
                    <label className="text-right text-[14px] whitespace-nowrap">
                        Date :
                    </label>

                    <LocalizationProvider dateAdapter={AdapterDayjs}>
                        <DatePicker
                            value={dtpDate ? dayjs(dtpDate, "DD-MM-YYYY") : null}
                            minDate={dayjs(getLoginYearDateLimits().minDate)}
                            maxDate={dayjs(getLoginYearDateLimits().maxDate)}
                            onChange={(newValue) => {
                                if (newValue?.isValid()) {
                                    setDtpDate(newValue.format("DD-MM-YYYY"));
                                } else {
                                    setDtpDate("");
                                }
                            }}
                            format="DD-MM-YYYY"
                            inputRef={dateRef}
                            slotProps={{
                                textField: {
                                    id: "dtpDate",

                                    onKeyDown: (event) =>
                                        handleInputKeyDown(event, () =>
                                            paidToRef.current?.focus(),
                                        ),
                                },

                                openPickerButton: {
                                    sx: {
                                        padding: "2px",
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
                            sx={{
                                width: "140px",

                                "& .MuiPickersTextField-root": {
                                    width: "120px",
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
                                    paddingLeft: "2px !important",

                                    paddingRight: "0px !important",
                                    marginTop: "0px !important",
                                    marginLeft: "0px !important",
                                    transform: "translateY(1px)",
                                    boxSizing: "border-box",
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
                                    borderColor: "#B7C7D7 !important",
                                },

                                "& .MuiPickersInputBase-root:hover .MuiPickersOutlinedInput-notchedOutline":
                                {
                                    borderColor: "#B7C7D7 !important",
                                },

                                "& .MuiPickersInputBase-root.Mui-focused .MuiPickersOutlinedInput-notchedOutline":
                                {
                                    borderColor: "#B7C7D7 !important",

                                    borderWidth: "1px",
                                },

                                "& .MuiPickersInputBase-root.Mui-error .MuiPickersOutlinedInput-notchedOutline":
                                {
                                    borderColor: "#B7C7D7 !important",
                                },

                                "& .MuiPickersInputBase-root.Mui-error:hover .MuiPickersOutlinedInput-notchedOutline":
                                {
                                    borderColor: "#B7C7D7 !important",
                                },

                                "& .MuiPickersInputBase-root.Mui-error.Mui-focused .MuiPickersOutlinedInput-notchedOutline":
                                {
                                    borderColor: "#B7C7D7 !important",
                                },
                            }}
                        />
                    </LocalizationProvider>
                </div>
            </div>

            {/* =====================================================
          THIRD ROW
      ===================================================== */}

            <div className="flex items-center justify-between gap-8">
                {/* ================= RECEIVED FROM ================= */}

                <div className="flex items-center gap-2">
                    <label className="w-22.5 text-right ml-3 -mr-3 text-[14px] whitespace-nowrap">
                        Paid To :
                    </label>

                    <input
                        maxLength={100}
                        ref={paidToRef}
                        id="txtpaidTo"
                        value={paidTo}
                        onChange={(event) => setPaidTo(event.target.value)}
                        onKeyDown={(event) =>
                            handleInputKeyDown(event, () => referenceRef.current?.focus())
                        }
                        className={`${inputClass} ml-4 w-100`}
                    />
                </div>

                {/* ================= REFERENCE ================= */}

                <div className="flex items-center gap-2 -mr-2">
                    <label className="text-right text-[14px] whitespace-nowrap">
                        Reference :
                    </label>

                    <input
                        maxLength={40}
                        ref={referenceRef}
                        id="txtReference"
                        value={reference}
                        onChange={(event) => setReference(event.target.value)}
                        onKeyDown={(event) =>
                            handleInputKeyDown(event, focusFirstAccountId)
                        }
                        className={`${inputClass} w-50`}
                    />
                </div>
            </div>
        </div>
    );
};

/* =========================================================
   =========================================================
   RECEIPT TABLE
   =========================================================
========================================================= */

interface CustomerDivisionResponse {
    success: boolean;
    message?: string;
    data: CustomerDivision[];
}

interface PaymentTableProps {
    url: string;

    rows: ReceiptRow[];

    handleRowChange: (
        id: number,
        field: keyof ReceiptRow,
        value: string | boolean,
    ) => void;

    onFieldEnter: (rowIndex: number, field: TableField) => void;

    onTableEscape: () => void;
    onClearRow: (id: number) => void;

    onSortRows: (field: SortField, direction: "asc" | "desc") => void;

    accountOptions?: AccountData[];
    accountSortByIdOptions?: AccountData[];

    costCenters?: CostCenter[];

    /* Fired whenever a row becomes the "active" row - clicking
       any cell in the row, focusing any of its fields, opening
       any of its dropdowns, etc. The parent should use this to
       show/edit that specific row's own description (e.g. in
       PaymentBottomForm) instead of a single shared field. */
    onRowSelect?: (id: number, row: ReceiptRow) => void;
}

export interface PaymentTableRef {
    focusFirstAccountId: () => void;

    focusField: (rowIndex: number, field: TableField) => void;
}

interface CustomDropdownIndicatorProps extends DropdownIndicatorProps<
    AccountOption,
    false
> {
    showArrow: boolean;
}

const CustomDropdownIndicator = (props: CustomDropdownIndicatorProps) => {
    if (!props.showArrow) {
        return null;
    }

    return (
        <components.DropdownIndicator {...props}>
            <span className="receipt-dropdown-arrow">▼</span>
        </components.DropdownIndicator>
    );
};

export const AccountDropdownOption = ({
    displayMode,
    ...props
}: AccountOptionProps) => {
    return (
        <components.Option {...props}>
            <div
                className="account-dropdown-row"
                title={`${props.data.accountId} - ${props.data.accountName}`}
            >
                {displayMode === "id" ? (
                    <>
                        <div className="account-dropdown-id">{props.data.accountId}</div>

                        <div className="account-dropdown-name">
                            {props.data.accountName}
                        </div>
                    </>
                ) : (
                    <>
                        <div className="account-dropdown-name">
                            {props.data.accountName}
                        </div>

                        <div className="account-dropdown-id">{props.data.accountId}</div>
                    </>
                )}
            </div>
        </components.Option>
    );
};

interface AccountMenuListProps extends MenuListProps<AccountOption, false> {
    displayMode: "id" | "name";
}

export const AccountDropdownMenuList = ({
    displayMode,
    ...props
}: AccountMenuListProps) => {
    const HEADER_HEIGHT = 30;

    const optionsMaxHeight = Math.max(
        (props.maxHeight ?? MENU_MAX_HEIGHT) - HEADER_HEIGHT,
        81,
    );

    return (
        <components.MenuList {...props}>
            <div className="account-dropdown-header">
                {displayMode === "id" ? (
                    <>
                        <div className="account-dropdown-header-id">Account ID</div>
                        <div className="account-dropdown-header-name">Account Name</div>
                    </>
                ) : (
                    <>
                        <div className="account-dropdown-header-name">Account Name</div>
                        <div className="account-dropdown-header-id">Account ID</div>
                    </>
                )}
            </div>

            <div
                className="account-dropdown-options"
                style={{ maxHeight: optionsMaxHeight }}
            >
                {props.children}
            </div>
        </components.MenuList>
    );
};

interface AccountSingleValueProps extends SingleValueProps<
    AccountOption,
    false
> {
    displayMode: "id" | "name";
}

export const AccountDropdownSingleValue = ({
    displayMode,
    ...props
}: AccountSingleValueProps) => {
    const data = props.data as AccountOption;

    return (
        <components.SingleValue {...props}>
            <span title={`${data.accountId} - ${data.accountName}`}>
                {displayMode === "id" ? data.accountId : data.accountName}
            </span>
        </components.SingleValue>
    );
};

const accountFilterOption = (
    option: {
        label: string;
        value: string;
        data: AccountOption;
    },
    inputValue: string,
) => {
    const search = inputValue.toLowerCase().trim();

    if (!search) {
        return true;
    }

    return (
        String(option.data.accountId || "")
            .toLowerCase()
            .includes(search) ||
        String(option.data.accountName || "")
            .toLowerCase()
            .includes(search)
    );
};

const selectFilterOption = (
    option: {
        label: string;
        value: string;
        data: TableSelectOption;
    },
    inputValue: string,
) => {
    const search = inputValue.toLowerCase().trim();

    if (!search) {
        return true;
    }

    return (
        option.data.label.toLowerCase().includes(search) ||
        option.data.value.toLowerCase().includes(search)
    );
};

/* =========================================================
   EDITABLE-SEARCH BACKSPACE FIX (applies to every Select
   in the table row: Account ID, Account Name, Division,
   CC.ID)

   Default react-select behaviour: once a value is selected,
   the text input is empty, so the FIRST Backspace press just
   clears the whole selection instead of letting the user
   delete the label one character at a time to search for a
   different value. This helper intercepts Backspace when the
   controlled search text is empty and there is a selected
   value: it seeds the search text with the current label
   minus its last character and re-opens the menu, so every
   further Backspace keeps trimming one character at a time
   and the (now visible) input value drives normal filtering.
========================================================= */

const handleEditableSelectBackspace = (
    event: React.KeyboardEvent,
    currentLabel: string,
    searchText: string,
    setSearchText: (value: string) => void,
    setIsEditing: (value: boolean) => void,
    selectRef: React.RefObject<SelectInstance<any, any> | null>,
): boolean => {
    if (event.key !== "Backspace") {
        return false;
    }

    event.preventDefault();
    event.stopPropagation();

    // Keep the Select in editing mode even when the text becomes empty.
    // This prevents the selected option's label from reappearing.
    setIsEditing(true);

    const nextSearchText =
        searchText !== "" ? searchText.slice(0, -1) : currentLabel.slice(0, -1);

    setSearchText(nextSearchText);

    // Open the options without manually restoring focus.
    requestAnimationFrame(() => {
        selectRef.current?.openMenu("first");
    });

    return true;
};

type RowRefValue =
    | SelectInstance<AccountOption, false>
    | SelectInstance<TableSelectOption, false>
    | HTMLInputElement
    | HTMLButtonElement
    | null;

type RowRefs = Partial<Record<TableField, RowRefValue>>;

interface ReceiptRowProps {
    url: string;

    row: ReceiptRow;

    index: number;

    isSelected: boolean;

    realAccountOptions: AccountOption[];

    accountIdOptions: AccountOption[];

    ccIdOptions: TableSelectOption[];

    setSelectedRowId: (id: number) => void;

    setRowRef: (rowIndex: number, field: TableField, value: RowRefValue) => void;

    handleRowChange: (
        id: number,
        field: keyof ReceiptRow,
        value: string | boolean,
    ) => void;

    onFieldEnter: (rowIndex: number, field: TableField) => void;

    onTableEscape: () => void;

    onClearRow: (id: number) => void;
    onDeleteRow: (id: number, index: number) => void;
    onRowSelect?: (id: number, row: ReceiptRow) => void;
}

type MenuLayout = { placement: "top" | "bottom"; maxHeight: number };

// header (30px) + rows (30px each)
const MENU_ROWS = 14;
const MENU_MAX_HEIGHT = 30 + MENU_ROWS * 30;

const DEFAULT_MENU_LAYOUT: MenuLayout = {
    placement: "bottom",
    maxHeight: MENU_MAX_HEIGHT,
};

const getMenuLayout = (inputId: string): MenuLayout => {
    const element = document.getElementById(inputId);

    if (!element) return DEFAULT_MENU_LAYOUT;

    const rect = element.getBoundingClientRect();

    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;

    // enough room below: open downward
    if (below >= MENU_MAX_HEIGHT) {
        return { placement: "bottom", maxHeight: MENU_MAX_HEIGHT };
    }

    // not enough room below: open upward (bottom of the menu at the clicked row)
    return {
        placement: above > below ? "top" : "bottom",
        maxHeight: Math.max(
            Math.min(MENU_MAX_HEIGHT, Math.max(above, below)),
            120,
        ),
    };
};

/* outline the cell while the cursor (or any control inside it) is focused */
const activeCellClass =
    "focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-green-600";

const ReceiptRow = memo(
    ({
        //@ts-ignore
        url,
        row,
        index,
        isSelected,
        realAccountOptions,
        accountIdOptions,
        ccIdOptions,
        setSelectedRowId,
        setRowRef,
        handleRowChange,
        onFieldEnter,
        onTableEscape,
        onClearRow,
        onDeleteRow,
        onRowSelect,
    }: ReceiptRowProps) => {
        const accountIdMenuOpenRef = useRef(false);
        const accountNameMenuOpenRef = useRef(false);
        const divisionMenuOpenRef = useRef(false);
        const ccIdMenuOpenRef = useRef(false);

        /* Local instance refs + controlled search text per field,
           used only for the "edit selected value via Backspace"
           fix. See handleEditableSelectBackspace above. */

        const accountNameSelectRef = useRef<SelectInstance<
            AccountOption,
            false
        > | null>(null);

        const divisionSelectRef = useRef<SelectInstance<
            TableSelectOption,
            false
        > | null>(null);

        const ccIdSelectRef =
            useRef<SelectInstance<TableSelectOption, false> | null>(null);

        const [accountIdSearchText, setAccountIdSearchText] = useState("");

        const [accountNameSearchText, setAccountNameSearchText] = useState("");

        const [divisionSearchText, setDivisionSearchText] = useState("");

        const [ccIdSearchText, setCcIdSearchText] = useState("");

        // Prevent react-select from restoring the selected label while
        // the user is editing it character-by-character.
        const [isAccountIdEditing, setIsAccountIdEditing] = useState(false);

        const [isAccountNameEditing, setIsAccountNameEditing] = useState(false);

        const [isDivisionEditing, setIsDivisionEditing] = useState(false);

        const [isCcIdEditing, setIsCcIdEditing] = useState(false);

        const [DivID, setDivID] = useState<CustomerDivision[]>([]);

        const [divisionLoading, setDivisionLoading] = useState(false);

        const [accountIdMenuLayout, setAccountIdMenuLayout] =
            useState<MenuLayout>(DEFAULT_MENU_LAYOUT);

        const [accountNameMenuLayout, setAccountNameMenuLayout] =
            useState<MenuLayout>(DEFAULT_MENU_LAYOUT);

        const fetchDivisions = useCallback(
            async (accountId: string, existingDivision: string = "") => {
                if (!accountId) {
                    setDivID([]);
                    setDivisionLoading(false);

                    handleRowChange(row.id, "DivID", "");

                    handleRowChange(row.id, "haveDivision", false);

                    return;
                }

                setDivisionLoading(true);

                try {
                    const response = await apiFetch(
                        `${import.meta.env.VITE_API_URL}/Receipt/getDivID`,
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json",
                            },
                            body: JSON.stringify({
                                accountId,
                            }),
                        },
                    );

                    if (!response.ok) {
                        throw new Error(`HTTP Error: ${response.status}`);
                    }

                    const result = (await response.json()) as CustomerDivisionResponse;

                    if (result.success && Array.isArray(result.data)) {
                        setDivID(result.data);

                        handleRowChange(row.id, "haveDivision", result.data.length > 0);

                        /*
                         * IMPORTANT:
                         * When loading an existing receipt,
                         * keep its already saved division.
                         */
                        if (existingDivision) {
                            const savedDivisionExists = result.data.some(
                                (division) =>
                                    String(division.fdivid) === String(existingDivision),
                            );

                            if (savedDivisionExists) {
                                handleRowChange(row.id, "DivID", existingDivision);
                            } else if (result.data.length === 1) {
                                handleRowChange(row.id, "DivID", String(result.data[0].fdivid));
                            }

                            return;
                        }

                        /*
                         * Normal new account selection.
                         */
                        if (result.data.length === 1) {
                            handleRowChange(row.id, "DivID", String(result.data[0].fdivid));
                        } else {
                            handleRowChange(row.id, "DivID", "");
                        }
                    } else {
                        setDivID([]);

                        handleRowChange(row.id, "DivID", "");

                        handleRowChange(row.id, "haveDivision", false);
                    }
                } catch (error) {
                    console.error("Get Customer Divisions Error:", error);

                    setDivID([]);

                    handleRowChange(row.id, "DivID", "");

                    handleRowChange(row.id, "haveDivision", false);
                } finally {
                    setDivisionLoading(false);
                }
            },
            [row.id, handleRowChange],
        );

        const divisionOptions = useMemo<TableSelectOption[]>(
            () =>
                DivID.map((division) => ({
                    value: division.fdivid,
                    label: division.fdivname,
                    id: division.fdivid,
                    name: division.fdivname,
                })),
            [DivID],
        );

        const selectedAccount = useMemo(
            () =>
                realAccountOptions.find(
                    (account) => account.accountId === row.accountId,
                ) || null,
            [realAccountOptions, row.accountId],
        );

        const selectedAccountName = useMemo(() => {
            if (!selectedAccount) {
                return null;
            }

            return {
                value: selectedAccount.accountId,

                label: selectedAccount.accountName,

                accountId: selectedAccount.accountId,

                accountName: selectedAccount.accountName,

                fgcs: selectedAccount.fgcs,

                haveCc: selectedAccount.haveCc,
            };
        }, [selectedAccount]);

        const selectedDivision = useMemo(
            () =>
                divisionOptions.find(
                    (option) => String(option.value) === String(row.DivID),
                ) || null,
            [divisionOptions, row.DivID],
        );

        const selectedCcId = useMemo(
            () => ccIdOptions.find((option) => option.value === row.CCID) || null,
            [ccIdOptions, row.CCID],
        );

        const handleAccountChange = useCallback(
            async (option: AccountOption) => {
                setSelectedRowId(row.id);

                setAccountIdSearchText("");
                setAccountNameSearchText("");

                handleRowChange(row.id, "accountId", option.accountId);

                handleRowChange(row.id, "accountName", option.accountName);

                handleRowChange(row.id, "fgcs", option.fgcs);

                handleRowChange(row.id, "haveCc", option.haveCc);

                handleRowChange(row.id, "DivID", "");

                handleRowChange(row.id, "CCID", "");

                await fetchDivisions(option.accountId);
            },
            [row.id, setSelectedRowId, handleRowChange, fetchDivisions],
        );

        useEffect(() => {
            if (!row.accountId) {
                return;
            }

            void fetchDivisions(row.accountId, row.DivID || "");
        }, [row.accountId, fetchDivisions]);

        const handleSelectKeyDown = useCallback(
            (
                event: React.KeyboardEvent,
                field: TableField,
                menuOpenRef: React.MutableRefObject<boolean>,
            ) => {
                if (event.key === "Delete" && event.ctrlKey) {
                    event.preventDefault();
                    event.stopPropagation();

                    onClearRow(row.id);

                    return;
                }

                if (event.key === "Escape") {
                    if (menuOpenRef.current) {
                        return;
                    }

                    event.preventDefault();
                    event.stopPropagation();

                    onTableEscape();

                    return;
                }

                if (event.key !== "Enter" && event.key !== "Tab") {
                    return;
                }

                if (menuOpenRef.current) {
                    return;
                }

                event.preventDefault();
                event.stopPropagation();

                onFieldEnter(index, field);
            },
            [index, row.id, onFieldEnter, onTableEscape, onClearRow],
        );
        /* =========================================================
       CREDIT AMOUNT - HALALA FORMAT
    ========================================================= */

        const formatCreditAmount = (value: string): string => {
            if (value === "" || value === null || value === undefined) {
                return "";
            }

            const numberValue = Number(value);

            if (!Number.isFinite(numberValue)) {
                return "";
            }

            return numberValue.toFixed(2);
        };

        const handleControlKeyDown = useCallback(
            (event: React.KeyboardEvent, field: TableField) => {
                if (event.key === "Delete" && event.ctrlKey) {
                    event.preventDefault();
                    event.stopPropagation();

                    onClearRow(row.id);

                    return;
                }

                if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();

                    onTableEscape();

                    return;
                }

                if (event.key !== "Enter" && event.key !== "Tab") {
                    return;
                }

                event.preventDefault();
                event.stopPropagation();

                onFieldEnter(index, field);
            },
            [index, row.id, onFieldEnter, onTableEscape, onClearRow],
        );

        const handleAccountIdMenuOpen = useCallback(() => {
            accountIdMenuOpenRef.current = true;

            setSelectedRowId(row.id);
        }, [row.id, setSelectedRowId]);

        const handleAccountIdMenuClose = useCallback(() => {
            accountIdMenuOpenRef.current = false;
        }, []);

        const handleAccountNameMenuOpen = useCallback(() => {
            accountNameMenuOpenRef.current = true;

            setSelectedRowId(row.id);
        }, [row.id, setSelectedRowId]);

        const handleAccountNameMenuClose = useCallback(() => {
            accountNameMenuOpenRef.current = false;
        }, []);

        const handleDivisionMenuOpen = useCallback(() => {
            divisionMenuOpenRef.current = true;

            setSelectedRowId(row.id);
        }, [row.id, setSelectedRowId]);

        const handleDivisionMenuClose = useCallback(() => {
            divisionMenuOpenRef.current = false;
        }, []);

        const handleCcMenuOpen = useCallback(() => {
            ccIdMenuOpenRef.current = true;

            setSelectedRowId(row.id);
        }, [row.id, setSelectedRowId]);

        const handleCcMenuClose = useCallback(() => {
            ccIdMenuOpenRef.current = false;
        }, []);

        const RowAccountIdIndicator = useCallback(
            (props: DropdownIndicatorProps<AccountOption, false>) => (
                <CustomDropdownIndicator {...props} showArrow={isSelected} />
            ),
            [isSelected],
        );

        const RowAccountNameIndicator = useCallback(
            (props: DropdownIndicatorProps<AccountOption, false>) => (
                <CustomDropdownIndicator {...props} showArrow={isSelected} />
            ),
            [isSelected],
        );

        return (
            <tr
                className={isSelected ? "receipt-row-selected" : ""}
                onClick={() => {
                    setSelectedRowId(row.id);
                    onRowSelect?.(row.id, row);
                }}
            >
                <td className="receipt-cell serial-cell">{index + 1}</td>

                <td className={`receipt-cell ${activeCellClass}`}>
                    <SingleSelect
                        row={row}
                        index={index}
                        selectedAccount={selectedAccount}
                        isAccountIdEditing={isAccountIdEditing}
                        setIsAccountIdEditing={setIsAccountIdEditing}
                        accountIdSearchText={accountIdSearchText}
                        setAccountIdSearchText={setAccountIdSearchText}
                        accountIdOptions={accountIdOptions}
                        accountIdMenuLayout={accountIdMenuLayout}
                        setAccountIdMenuLayout={setAccountIdMenuLayout}
                        setRowRef={(rowIndex, field, instance) =>
                            setRowRef(rowIndex, field as TableField, instance as RowRefValue)
                        }
                        handleAccountChange={(option) =>
                            void handleAccountChange(option as unknown as AccountOption)
                        }
                        handleAccountIdMenuOpen={handleAccountIdMenuOpen}
                        handleAccountIdMenuClose={handleAccountIdMenuClose}
                        handleEditableSelectBackspace={handleEditableSelectBackspace}
                        handleSelectKeyDown={handleSelectKeyDown}
                        getMenuLayout={getMenuLayout}
                        accountFilterOption={accountFilterOption}
                        accountDropdownStyles={accountDropdownStyles}
                        accountIdMenuOpenRef={accountIdMenuOpenRef}
                        accountIdDropdownIndicator={RowAccountIdIndicator}
                    />
                </td>

                <td className={`receipt-cell ${activeCellClass}`}>
                    <Select<AccountOption, false>
                        inputId={`lkpAccountName-${row.id}`}
                        ref={(instance) => {
                            accountNameSelectRef.current = instance;

                            setRowRef(index, "accountName", instance);
                        }}
                        value={isAccountNameEditing ? null : selectedAccountName}
                        inputValue={accountNameSearchText}
                        onInputChange={(newValue, actionMeta) => {
                            if (actionMeta.action === "input-change") {
                                setAccountNameSearchText(newValue);
                                setIsAccountNameEditing(true);
                            }

                            return newValue;
                        }}
                        backspaceRemovesValue={false}
                        onKeyDown={(event) => {
                            const handled = handleEditableSelectBackspace(
                                event,
                                selectedAccountName?.label ?? "",
                                accountNameSearchText,
                                setAccountNameSearchText,
                                setIsAccountNameEditing,
                                accountNameSelectRef,
                            );

                            if (handled) {
                                return;
                            }

                            handleSelectKeyDown(event, "accountName", accountNameMenuOpenRef);
                        }}
                        onMenuOpen={() => {
                            setAccountNameMenuLayout(
                                getMenuLayout(`lkpAccountName-${row.id}`),
                            );
                            handleAccountNameMenuOpen();
                        }}
                        onMenuClose={() => {
                            handleAccountNameMenuClose();
                            setAccountNameSearchText("");
                            setIsAccountNameEditing(false);
                        }}
                        onChange={(option: SingleValue<AccountOption>) => {
                            if (!option) {
                                return;
                            }

                            setIsAccountNameEditing(false);
                            setAccountNameSearchText("");

                            void handleAccountChange(option);
                        }}
                        options={realAccountOptions}
                        placeholder=""
                        styles={accountDropdownStyles}
                        components={{
                            DropdownIndicator: RowAccountNameIndicator,

                            SingleValue: (props) => (
                                <AccountDropdownSingleValue {...props} displayMode="name" />
                            ),

                            Option: (props) => (
                                <AccountDropdownOption {...props} displayMode="name" />
                            ),

                            MenuList: (props) => (
                                <AccountDropdownMenuList {...props} displayMode="name" />
                            ),
                        }}
                        filterOption={accountFilterOption}
                        isSearchable
                        isClearable={false}
                        isDisabled={false}
                        menuPlacement={accountNameMenuLayout.placement}
                        maxMenuHeight={accountNameMenuLayout.maxHeight}
                        menuPosition="fixed"
                        menuPortalTarget={document.body}
                        menuShouldScrollIntoView={false}
                        captureMenuScroll={false}
                        menuShouldBlockScroll={false}
                        closeMenuOnSelect
                        blurInputOnSelect={false}
                        tabSelectsValue={false}
                        noOptionsMessage={() => "No Account Found"}
                    />
                </td>

                <td className={`receipt-cell ${activeCellClass}`}>
                    <CommonTableSelect
                        inputId={`lkpDivision-${row.id}`}
                        selectRef={(instance) => {
                            divisionSelectRef.current = instance;

                            setRowRef(index, "DivID", instance);
                        }}
                        value={isDivisionEditing ? null : selectedDivision}
                        inputValue={divisionSearchText}
                        onInputChange={(newValue, actionMeta) => {
                            if (actionMeta.action === "input-change") {
                                setDivisionSearchText(newValue);
                                setIsDivisionEditing(true);
                            }

                            return newValue;
                        }}
                        backspaceRemovesValue={false}
                        blurInputOnSelect={false}
                        options={divisionOptions}
                        columns={[
                            { key: "id", label: "ID", width: "72px" },
                            { key: "name", label: "Division" },
                        ]}
                        placeholder=""
                        width="100%"
                        menuWidth="170px"
                        menuMaxHeight="260px"
                        showArrow={isSelected}
                        valueKey="value"
                        isSearchable
                        isClearable={false}
                        isDisabled={
                            !row.accountId ||
                            divisionLoading ||
                            !row.haveDivision ||
                            divisionOptions.length === 0
                        }
                        menuPlacement="auto"
                        menuPortalTarget={document.body}
                        filterOption={selectFilterOption}
                        noOptionsMessage={() => "No Division Found"}
                        onMenuOpen={handleDivisionMenuOpen}
                        onMenuClose={() => {
                            handleDivisionMenuClose();
                            setDivisionSearchText("");
                            setIsDivisionEditing(false);
                        }}
                        onKeyDown={(event) => {
                            const handled = handleEditableSelectBackspace(
                                event,
                                selectedDivision?.label ?? "",
                                divisionSearchText,
                                setDivisionSearchText,
                                setIsDivisionEditing,
                                divisionSelectRef,
                            );

                            if (!handled) {
                                handleSelectKeyDown(event, "DivID", divisionMenuOpenRef);
                            }
                        }}
                        onChange={(option) => {
                            handleRowChange(row.id, "DivID", option?.value || "");

                            setDivisionSearchText("");
                            setIsDivisionEditing(false);

                            setSelectedRowId(row.id);
                        }}
                    />
                </td>

                <td className={`receipt-cell ${activeCellClass}`}>
                    <CommonTableSelect
                        inputId={`lkpCCId-${row.id}`}
                        selectRef={(instance) => {
                            ccIdSelectRef.current = instance;

                            setRowRef(index, "CCID", instance);
                        }}
                        value={isCcIdEditing ? null : selectedCcId}
                        inputValue={ccIdSearchText}
                        onInputChange={(newValue, actionMeta) => {
                            if (actionMeta.action === "input-change") {
                                setCcIdSearchText(newValue);
                                setIsCcIdEditing(true);
                            }

                            return newValue;
                        }}
                        backspaceRemovesValue={false}
                        blurInputOnSelect={false}
                        options={ccIdOptions}
                        columns={[
                            { key: "id", label: "ID", width: "72px" },
                            { key: "name", label: "Cost Center" },
                        ]}
                        placeholder=""
                        width="100%"
                        menuWidth="240px"
                        menuMaxHeight="260px"
                        showArrow={isSelected}
                        valueKey="value"
                        isSearchable
                        isClearable={false}
                        isDisabled={!row.haveCc || ccIdOptions.length === 0}
                        menuPlacement="auto"
                        menuPortalTarget={document.body}
                        filterOption={selectFilterOption}
                        noOptionsMessage={() => "No CC ID Found"}
                        onKeyDown={(event) => {
                            const handled = handleEditableSelectBackspace(
                                event,
                                selectedCcId?.label ?? "",
                                ccIdSearchText,
                                setCcIdSearchText,
                                setIsCcIdEditing,
                                ccIdSelectRef,
                            );

                            if (!handled) {
                                handleSelectKeyDown(event, "CCID", ccIdMenuOpenRef);
                            }
                        }}
                        onMenuOpen={handleCcMenuOpen}
                        onMenuClose={() => {
                            handleCcMenuClose();
                            setCcIdSearchText("");
                            setIsCcIdEditing(false);
                        }}
                        onChange={(option) => {
                            handleRowChange(row.id, "CCID", option?.value || "");

                            setCcIdSearchText("");
                            setIsCcIdEditing(false);

                            setSelectedRowId(row.id);
                        }}
                    />
                </td>

                <td className={`receipt-cell ${activeCellClass}`}>
                    <input
                        id={`txtDebitCredit-${row.id}`}
                        ref={(element) => setRowRef(index, "txtDebitCredit", element)}
                        placeholder="0.00"
                        type="text"
                        value={row.txtDebitCredit}
                        onChange={(event) => {
                            const inputValue = event.target.value;

                            /*
                             * Allowed: an optional "-" only as the FIRST character,
                             * then digits, and one "." with at most 2 decimals.
                             * Letters, "+", ",", spaces and every other symbol are rejected,
                             * including when pasted.
                             */
                            if (/^-?\d*\.?\d{0,2}$/.test(inputValue)) {
                                handleRowChange(row.id, "txtDebitCredit", inputValue);
                            }
                        }}
                        onFocus={() => setSelectedRowId(row.id)}
                        onBlur={() => {
                            if (row.txtDebitCredit) {
                                handleRowChange(
                                    row.id,
                                    "txtDebitCredit",
                                    formatCreditAmount(row.txtDebitCredit),
                                );
                            }
                        }}
                        onKeyDown={(event) => handleControlKeyDown(event, "txtDebitCredit")}
                        className="receipt-grid-input text-right"
                    />
                </td>

                <td className={`receipt-cell ${activeCellClass}`}>
                    <div className="receipt-checkbox-wrapper">
                        <input
                            id={`chkMatch-${row.id}`}
                            ref={(element) => setRowRef(index, "match", element)}
                            type="checkbox"
                            checked={row.match}
                            onChange={(event) => {
                                setSelectedRowId(row.id);

                                handleRowChange(row.id, "match", event.target.checked);
                            }}
                        />
                    </div>
                </td>

                <td className={`receipt-cell ${activeCellClass}`}>
                    <button
                        id={`btnView-${row.id}`}
                        ref={(element) => setRowRef(index, "view", element)}
                        type="button"
                        onClick={(event) => {
                            event.stopPropagation();

                            setSelectedRowId(row.id);
                        }}
                        className="receipt-view-button"
                        tabIndex={0}
                    >
                        <FaEye size={12} />
                    </button>
                </td>

                <td className="receipt-cell text-center">
                    {isSelected &&
                        Boolean(
                            row.accountId ||
                            row.accountName ||
                            row.DivID ||
                            row.CCID ||
                            row.txtDebitCredit ||
                            row.amount ||
                            row.description ||
                            row.match,
                        ) && (
                            <button
                                type="button"
                                tabIndex={-1}
                                aria-label={`Delete payment line ${index + 1}`}
                                title="Delete line"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    onDeleteRow(row.id, index);
                                }}
                                className="inline-flex h-[20px] w-[20px] cursor-pointer items-center justify-center rounded-sm text-slate-500 hover:bg-red-100 hover:text-red-600"
                            >
                                <X size={14} />
                            </button>
                        )}
                </td>
            </tr>
        );
    },
);

ReceiptRow.displayName = "ReceiptRow";

/* =========================================================
   MAIN TABLE
========================================================= */

export const PaymentTable = forwardRef<PaymentTableRef, PaymentTableProps>(
    (
        {
            rows,
            handleRowChange,
            onFieldEnter,
            onTableEscape,
            onClearRow,
            onSortRows,
            accountOptions = [],
            accountSortByIdOptions = [],
            costCenters = [],
            onRowSelect,
        },
        ref,
    ) => {
        const { confirm, dialog } = useConfirmModal();

        const [selectedRowId, setSelectedRowIdState] = useState<number | null>(
            null,
        );

        const [sortField, setSortField] = useState<SortField | null>(null);

        const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

        const handleSort = useCallback(
            (field: SortField) => {
                const nextDirection =
                    sortField === field && sortDirection === "asc" ? "desc" : "asc";

                setSortField(field);
                setSortDirection(nextDirection);

                onSortRows(field, nextDirection);
            },
            [onSortRows, sortDirection, sortField],
        );

        const rowRefs = useRef<RowRefs[]>([]);

        const setSelectedRowId = useCallback(
            (id: number) => {
                setSelectedRowIdState(id);

                const activeRow = rows.find((currentRow) => currentRow.id === id);

                if (activeRow) {
                    onRowSelect?.(id, activeRow);
                }
            },
            [rows, onRowSelect],
        );

        const setRowRef = useCallback(
            (rowIndex: number, field: TableField, value: RowRefValue) => {
                if (!rowRefs.current[rowIndex]) {
                    rowRefs.current[rowIndex] = {};
                }

                if (value) {
                    rowRefs.current[rowIndex][field] = value;
                } else {
                    delete rowRefs.current[rowIndex][field];
                }
            },
            [],
        );

        /*
         * =========================================================
         * AUTO-SELECT / RE-SYNC SELECTED ROW ON LOAD
         * =========================================================
         *
         * onRowSelect (which the parent uses to populate the
         * bottom Description/Note fields) was previously only
         * fired by a user action - clicking a row, focusing one
         * of its fields, etc. That left the description box
         * empty right after data loaded, until the user clicked
         * a row themselves.
         *
         * It's not enough to select the first row only when its
         * id is missing: a row commonly exists (e.g. id 1) from
         * the very first render, and its real description/data
         * arrives slightly later from an API call while keeping
         * the SAME id. Checking "does this id still exist" says
         * yes both times, so onRowSelect never re-fires with the
         * freshly loaded data.
         *
         * Instead, every time `rows` changes we resolve the
         * current target row (the previously selected id if it's
         * still present, otherwise the first row) and push it
         * through setSelectedRowId again. setSelectedRowId always
         * calls onRowSelect with whatever that row's latest data
         * is, so the bottom form keeps in sync as data loads -
         * including on the very first load.
         */
        useEffect(() => {
            if (rows.length === 0) {
                return;
            }

            const targetRow =
                rows.find((currentRow) => currentRow.id === selectedRowId) || rows[0];

            setSelectedRowId(targetRow.id);

            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [rows]);

        const realAccountOptions = useMemo<AccountOption[]>(() => {
            if (!Array.isArray(accountOptions)) {
                return [];
            }

            return accountOptions
                .filter((account) => Boolean(account && account.faccountid))
                .map((account) => ({
                    value: account.faccountid,

                    label: account.faccountid,

                    accountId: account.faccountid,

                    accountName: account.faccountname || "",

                    fgcs: account.fgcs || "",

                    haveCc: account.fhavecc === true,
                }));
        }, [accountOptions]);

        const accountIdOptions = useMemo<AccountOption[]>(() => {
            if (!Array.isArray(accountSortByIdOptions)) {
                return [];
            }

            return accountSortByIdOptions
                .filter((account) => Boolean(account && account.faccountid))
                .map((account) => ({
                    value: account.faccountid,
                    label: account.faccountid,

                    accountId: account.faccountid,

                    accountName: account.faccountname || "",

                    fgcs: account.fgcs || "",

                    haveCc: account.fhavecc === true,
                }));
        }, [accountSortByIdOptions]);

        const ccIdOptions = useMemo<TableSelectOption[]>(() => {
            if (!Array.isArray(costCenters)) {
                return [];
            }

            return [...costCenters]
                .sort((first, second) => first.fpositionno - second.fpositionno)
                .map((costCenter) => ({
                    value: costCenter.fccid,

                    /* Falls back to the id when the cost center
                               has no separate name field so the column
                               never renders blank. */
                    label: (costCenter as any).fccname || costCenter.fccid,
                    id: costCenter.fccid,
                    name: (costCenter as any).fccname || costCenter.fccid,
                }));
        }, [costCenters]);

        const focusField = useCallback((rowIndex: number, field: TableField) => {
            const element = rowRefs.current[rowIndex]?.[field];

            if (!element) {
                console.warn("PaymentTable field not found:", rowIndex, field);

                return;
            }

            requestAnimationFrame(() => {
                element.focus();

                if (element instanceof HTMLInputElement) {
                    if (element.type !== "checkbox") {
                        element.select();
                    }
                }
            });
        }, []);

        useImperativeHandle(
            ref,
            () => ({
                focusFirstAccountId: () => {
                    focusField(0, "accountId");
                },

                focusField,
            }),
            [focusField],
        );

        const handleDeleteRow = useCallback(
            async (id: number, index: number) => {
                const ok = await confirm({
                    title: "Payment",
                    message: `Do you want to delete Line ${index + 1} ?`,
                });
                if (!ok) return;

                const focusIndex = Math.max(0, Math.min(index, rows.length - 2));
                onClearRow(id);
                setSelectedRowIdState(focusIndex + 1);
                requestAnimationFrame(() => focusField(focusIndex, "accountId"));
            },
            [confirm, focusField, onClearRow, rows.length],
        );

        return (
            <>
                <div className="receipt-table-wrapper">
                    <table id="tblReceipt" className="receipt-table">
                        <colgroup>
                            <col style={{ width: "38px" }} />
                            <col style={{ width: "105px" }} />
                            <col style={{ width: "auto" }} />
                            <col style={{ width: "75px" }} />
                            <col style={{ width: "75px" }} />
                            <col style={{ width: "100px" }} />
                            <col style={{ width: "60px" }} />
                            <col style={{ width: "60px" }} />
                            <col style={{ width: "28px" }} />
                        </colgroup>

                        <thead>
                            <tr>
                                <th id="txtSlNo">Line</th>

                                <th id="lkpAccountID">
                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        onClick={() => handleSort("accountId")}
                                    >
                                        Account ID
                                    </button>
                                </th>

                                <th id="lkpAccountName">
                                    <button
                                        type="button"
                                        tabIndex={-1}
                                        onClick={() => handleSort("accountName")}
                                    >
                                        Account Name
                                    </button>
                                </th>

                                <th id="lkpDivID">Div. ID</th>
                                <th id="lkpCCID">CC. ID</th>
                                <th id="txtDebitCredit" className="text-right">
                                    Debit Amt.
                                </th>
                                <th id="ckhMatch" className="text-center">
                                    Match
                                </th>
                                <th id="btnView" className="text-center">
                                    View
                                </th>
                                <th id="btnDelete" aria-label="Delete line" />
                            </tr>
                        </thead>

                        <tbody>
                            {rows.map((row, index) => (
                                <ReceiptRow
                                    key={row.id}
                                    url=""
                                    row={row}
                                    index={index}
                                    isSelected={selectedRowId === row.id}
                                    realAccountOptions={realAccountOptions}
                                    accountIdOptions={accountIdOptions}
                                    ccIdOptions={ccIdOptions}
                                    setSelectedRowId={setSelectedRowId}
                                    setRowRef={setRowRef}
                                    handleRowChange={handleRowChange}
                                    onFieldEnter={onFieldEnter}
                                    onTableEscape={onTableEscape}
                                    onClearRow={onClearRow}
                                    onDeleteRow={handleDeleteRow}
                                />
                            ))}
                        </tbody>
                    </table>
                </div>
                {dialog}
            </>
        );
    },
);

PaymentTable.displayName = "PaymentTable";

/* =========================================================
   =========================================================
   RECEIPT BOTTOM FORM
   =========================================================
========================================================= */

const FOOTER_GRID_COLUMNS = "38px 105px 1fr 75px 75px 100px 148px";

interface PaymentBottomFormProps {
    description: string;
    descriptionInvalid?: boolean;

    setDescription: (value: string) => void;

    descriptionRef: React.RefObject<HTMLInputElement | null>;

    onDescriptionEnter: (event: React.KeyboardEvent<HTMLInputElement>) => void;

    onDescriptionClear?: () => void;

    note: string;

    setNote: (value: string) => void;

    noteRef: React.RefObject<HTMLTextAreaElement | null>;

    onNoteEnter: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;

    total?: React.ReactNode;

    /* Copy (left of Note) and Attach (right of the Note box), as on the Receipt page */
    onCopy?: () => void;
    onAttach?: () => void;
    isPosted?: boolean;
}

export const PaymentBottomForm: React.FC<PaymentBottomFormProps> = ({
    description,
    descriptionInvalid = false,
    setDescription,
    descriptionRef,
    onDescriptionEnter,
    onDescriptionClear = () => { },
    note,
    setNote,
    noteRef,
    onNoteEnter,
    total,
    onCopy,
    onAttach,
    isPosted = false,
}) => {
    return (
        <div
            className="mt-2 grid w-full items-start gap-y-2"
            style={{ gridTemplateColumns: FOOTER_GRID_COLUMNS }}
        >
            <label
                style={{ gridColumn: "1 / span 2" }}
                className="flex h-7.5 items-center justify-end pr-2 text-[14px]"
            >
                Description :
            </label>

            <input
                maxLength={60}
                id="txtDescription"
                ref={descriptionRef}
                type="text"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Delete" && event.ctrlKey) {
                        event.preventDefault();
                        event.stopPropagation();
                        onDescriptionClear();
                        return;
                    }

                    if (event.key === "Enter") {
                        event.preventDefault();
                        event.stopPropagation();
                    }

                    onDescriptionEnter(event);
                }}
                style={{ gridColumn: "3 / span 2" }}
                className={`h-7.5 w-full rounded border pl-[2px] pr-2 text-[14px] outline-none text-[#344054] ${descriptionInvalid ? "border-red-500 bg-red-50 focus:border-red-500 focus:ring-1 focus:ring-red-500" : "border-gray-300 focus:border-[#9fdfbc] focus:ring-1 focus:ring-[#9fdfbc]"}`}
            />

            <div
                className="flex min-w-0 items-center justify-end [&_input]:w-26"
                style={{ gridColumn: "5 / span 2" }}
            >
                {total}
            </div>

            <div
                className="mt-1 flex items-center justify-between pr-2"
                style={{ gridColumn: "1 / span 2", gridRow: 2 }}
            >
                <ActionButton
                    id="btnCopy"
                    label="Copy"
                    disabled={isPosted}
                    onClick={onCopy ?? (() => { })}
                />

                <label className="self-start pt-1 text-[14px]">Note :</label>
            </div>

            <textarea
                maxLength={800}
                id="txtNote"
                ref={noteRef}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                onKeyDown={onNoteEnter}
                style={{ gridColumn: "3 / span 4", gridRow: 2 }}
                className="h-10.75 w-full resize-y rounded border border-gray-300 pt-0 pb-2 pl-[2px] pr-2 text-[14px] outline-none focus:border-[#9fdfbc] focus:ring-1 focus:ring-[#9fdfbc] text-[#344054]"
            />

            <div
                className="flex items-center justify-end self-center pr-7"
                style={{ gridColumn: "7", gridRow: 2 }}
            >
                <ActionButton id="btnAttach" label="Attach" onClick={onAttach} />
            </div>
        </div>
    );
};

export interface PaymentActionsRef {
    focusSave: () => void;
}

interface PaymentActionsProps {
    clearForm: () => void;
    onSave: () => void;
    onSearch?: () => void;
    onDelete?: () => void;
    onPrint?: () => void;
    printDisabled?: boolean;
    onPost?: () => void;
    saveLabel?: string;
    isPosted?: boolean;
    preventSearchNavigation?: boolean;
}

export const PaymentActions = forwardRef<
    PaymentActionsRef,
    PaymentActionsProps
>(
    (
        {
            clearForm,
            onSave,
            onSearch,
            onDelete,
            onPrint,
            printDisabled = false,
            onPost,
            saveLabel = "Save",
            isPosted = false,
            preventSearchNavigation = false,
        },
        ref,
    ) => {
        const saveRef = useRef<HTMLButtonElement | null>(null);
        const searchRef = useRef<HTMLButtonElement | null>(null);
        const deleteRef = useRef<HTMLButtonElement | null>(null);
        const printRef = useRef<HTMLButtonElement | null>(null);
        const postRef = useRef<HTMLButtonElement | null>(null);
        const clearRef = useRef<HTMLButtonElement | null>(null);
        const [activeIndex, setActiveIndex] = useState(0);

        const buttonRefs = [
            saveRef,
            searchRef,
            deleteRef,
            printRef,
            postRef,
            clearRef,
        ];

        const focusButton = useCallback((index: number) => {
            const button = buttonRefs[index]?.current;

            if (!button) {
                return;
            }

            setActiveIndex(index);

            requestAnimationFrame(() => {
                button.focus();
            });
        }, []);

        useImperativeHandle(
            ref,
            () => ({
                focusSave: () => {
                    focusButton(0);
                },
            }),
            [focusButton],
        );

        const handleKeyDown = useCallback(
            (event: React.KeyboardEvent<HTMLButtonElement>) => {
                switch (event.key) {
                    case "ArrowRight":
                    case "ArrowDown": {
                        event.preventDefault();
                        event.stopPropagation();

                        const nextIndex =
                            activeIndex < buttonRefs.length - 1 ? activeIndex + 1 : 0;

                        focusButton(nextIndex);

                        break;
                    }

                    case "ArrowLeft":
                    case "ArrowUp": {
                        event.preventDefault();
                        event.stopPropagation();

                        const previousIndex =
                            activeIndex > 0 ? activeIndex - 1 : buttonRefs.length - 1;

                        focusButton(previousIndex);

                        break;
                    }

                    case "Enter": {
                        event.preventDefault();
                        event.stopPropagation();

                        event.currentTarget.click();

                        break;
                    }

                    default:
                        break;
                }
            },
            [activeIndex, focusButton],
        );

        const handleFocus = (index: number) => {
            setActiveIndex(index);
        };

        const windowActive = useWindowActiveRef();
        useEffect(() => {
            const handleGlobalKeyDown = (event: KeyboardEvent) => {
                if (!windowActive.current) return; // only the front MDI window reacts
                if (!(event.ctrlKey || event.metaKey)) return;

                switch (event.key.toLowerCase()) {
                    case "s":
                        event.preventDefault();
                        event.stopPropagation();
                        if (isPosted && saveLabel === "Modify") return;
                        onSave();
                        break;

                    case "f":
                        event.preventDefault();
                        event.stopPropagation();
                        searchRef.current?.click();
                        break;

                    case "d":
                        event.preventDefault();
                        event.stopPropagation();
                        if (isPosted) return;
                        onDelete?.();
                        break;

                    case "p":
                        event.preventDefault();
                        event.stopPropagation();
                        if (!printDisabled) onPrint?.();
                        break;

                    case "o":
                        event.preventDefault();
                        event.stopPropagation();
                        if (isPosted) return;
                        onPost?.();
                        break;
                }
            };

            window.addEventListener("keydown", handleGlobalKeyDown);
            return () => window.removeEventListener("keydown", handleGlobalKeyDown);
        }, [onSave, onDelete, onPrint, onPost, isPosted, saveLabel, printDisabled]);

        return (
            <div className="my-3 flex w-full flex-wrap items-center justify-center gap-2.75">
                <ActionButton
                    ref={saveRef}
                    id={saveLabel === "Modify" ? "btnModify" : "btnSave"}
                    label={saveLabel}
                    underlineIndex={0}
                    disabled={isPosted && saveLabel === "Modify"}
                    onFocus={() => handleFocus(0)}
                    onKeyDown={handleKeyDown}
                    onClick={onSave}
                />

                <Link to="/Transaction/receipt/modify">
                    <ActionButton
                        ref={searchRef}
                        id="btnSearch"
                        label="Search"
                        underlineIndex={0}
                        onFocus={() => handleFocus(1)}
                        onKeyDown={handleKeyDown}
                        onClick={(event) => {
                            if (preventSearchNavigation) {
                                event.preventDefault();
                            }
                            onSearch?.();
                        }}
                    />
                </Link>

                <ActionButton
                    ref={deleteRef}
                    id="btnDelete"
                    label="Delete"
                    underlineIndex={0}
                    disabled={isPosted}
                    onFocus={() => handleFocus(2)}
                    onKeyDown={handleKeyDown}
                    onClick={onDelete}
                />

                <ActionButton
                    ref={printRef}
                    id="btnPrint"
                    label="Print"
                    underlineIndex={0}
                    disabled={printDisabled}
                    onFocus={() => handleFocus(3)}
                    onKeyDown={handleKeyDown}
                    onClick={onPrint}
                />

                <ActionButton
                    ref={postRef}
                    id="btnPost"
                    label="Post"
                    underlineIndex={1}
                    disabled={isPosted}
                    onFocus={() => handleFocus(4)}
                    onKeyDown={handleKeyDown}
                    onClick={onPost}
                />
                <ActionButton
                    ref={clearRef}
                    id="btnClear"
                    label="Clear"
                    underlineIndex={0}
                    onFocus={() => handleFocus(5)}
                    onKeyDown={handleKeyDown}
                    onClick={clearForm}
                />
            </div>
        );
    },
);

PaymentActions.displayName = "PaymentActions";