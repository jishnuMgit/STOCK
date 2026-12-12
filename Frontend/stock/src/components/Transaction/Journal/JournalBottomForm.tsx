import React from "react";

import ActionButton from "../../common/ActionButton";

/* =========================================================
   TYPES
========================================================= */

export interface JournalBottomFormProps {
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

    debitTotal?: number;
    creditTotal?: number;

    /* Copy (left of Note) and Attach (right of the Note box), as on the Receipt page */
    onCopy?: () => void;
    onAttach?: () => void;
    isPosted?: boolean;
}

/* =========================================================
   GRID (mirrors the table columns)
   Sl+AccountID | AccountName (flex) | Div | CC | Debit | Credit | Match | View+
========================================================= */

const GRID =
    "grid grid-cols-[143px_1fr_75px_75px_100px_100px_60px_88px] items-center";

const readOnlyInput =
    "h-7 w-full rounded border border-gray-300 px-2 text-right text-xs outline-none";

/* =========================================================
   JOURNAL BOTTOM FORM
========================================================= */

const JournalBottomForm: React.FC<JournalBottomFormProps> = ({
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
    debitTotal = 0,
    creditTotal = 0,
    onCopy,
    onAttach,
    isPosted = false,
}) => {
    return (
        <div className="mt-3 px-3">
            {/* DESCRIPTION + TOTAL + DR-CR */}
            <div className={GRID}>
                <label className="pr-2 text-right text-[14px]">Description :</label>

                {/* starts at Account Name, ends at Div.ID */}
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
                    className={`col-span-2 h-7.5 w-full rounded border pl-0.5 pr-2 text-[14px] outline-none text-[#344054] ${descriptionInvalid ? "border-red-500 bg-red-50 focus:border-red-500 focus:ring-1 focus:ring-red-500" : "border-gray-300 focus:border-[#9fdfbc] focus:ring-1 focus:ring-[#9fdfbc]"}`}
                />

                {/* Total label under CC.ID */}
                <div className="px-1">
                    <input
                        value="Total"
                        readOnly
                        className="h-7 w-full rounded border border-gray-300 px-2 text-center text-xs outline-none"
                    />
                </div>

                {/* under Debit Amt. */}
                <div className="px-1">
                    <input value={debitTotal.toFixed(2)} readOnly className={readOnlyInput} />
                </div>

                {/* under Credit Amt. */}
                <div className="px-1">
                    <input value={creditTotal.toFixed(2)} readOnly className={readOnlyInput} />
                </div>

                {/* under Match / View */}
                <label className="whitespace-nowrap pr-1 text-right text-xs text-slate-600">
                    Dr- Cr:
                </label>

                <div className="pl-1">
                    <input
                        value={(debitTotal - creditTotal).toFixed(2)}
                        readOnly
                        className={readOnlyInput}
                        style={
                            Number((debitTotal - creditTotal).toFixed(2)) !== 0
                                ? { color: "red" }
                                : undefined
                        }
                    />
                </div>
            </div>

            {/* NOTE (starts at Account Name, width unchanged) */}
            <div className="mt-2 grid grid-cols-[143px_1fr_148px] items-start">
                <div className="mt-1 flex items-center justify-between pr-2">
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
                    className="
             h-10.75
          w-full
          resize-y
          rounded
          border
          border-gray-300
          pt-0
          pb-2
          pl-[2px]
          pr-2
          text-[14px]
          outline-none
          focus:border-[#9fdfbc]
          focus:ring-1
          focus:ring-[#9fdfbc]
          text-[#344054]
        "
                />

                <div className="flex items-center justify-end self-center pr-7">
                    <ActionButton id="btnAttach" label="Attach" onClick={onAttach} />
                </div>
            </div>
        </div>
    );
};

export default JournalBottomForm;