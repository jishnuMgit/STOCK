import React from "react";

/* =========================================================
   TYPES
========================================================= */

export interface JournalBottomFormProps {
    description: string;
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
}) => {
    return (
        <div className="mt-3 px-3">
            {/* DESCRIPTION + TOTAL + DR-CR */}
            <div className={GRID}>
                <label className="pr-2 text-right text-[14px]">Description :</label>

                {/* starts at Account Name, ends at Div.ID */}
                <input
                    maxLength={250}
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
                    className="
                            col-span-2
                            h-7.5
                            w-full
                            rounded
                            border
                            border-gray-300
                            pl-0.5
                            pr-2
                            text-[14px]
                            outline-none
                            focus:border-[#9fdfbc]
                            focus:ring-1
                            focus:ring-[#9fdfbc]
                            text-[#344054]
                          "
                />

                {/* "Total" label sits under Div.ID / CC.ID */}
                <div className=" flex justify-end px-1">
                    <input
                        value="Total"
                        readOnly
                        className="h-7 w-14 rounded border border-gray-300 px-2 text-center text-xs outline-none"
                    />
                </div>

                {/* "Total" label sits under CC.ID */}
                <div className="px-1">
                    <input
                        value="Total"
                        readOnly
                        className="h-7 w-full rounded border border-gray-300 px-2 text-center text-xs outline-none"
                    />
                </div>

                {/* under Credit Amt. */}
                <div className="px-1">
                    <input
                        value={creditTotal.toFixed(2)}
                        readOnly
                        className={readOnlyInput}
                    />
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
                    />
                </div>
            </div>

            {/* NOTE (starts at Account Name, width unchanged) */}
            <div className="mt-2 grid grid-cols-[143px_1fr] items-start">
                <label className="pr-2 pt-1 text-right text-[14px]">Note :</label>

                <textarea
                    maxLength={800}
                    id="txtNote"
                    ref={noteRef}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    onKeyDown={onNoteEnter}
                    className="
            h-10.75
            w-207
            max-w-full
            resize-y
            rounded
            border
            border-gray-300
            py-2
            pl-0.5
            pr-2
            text-[14px]
            outline-none
            focus:border-[#9fdfbc]
            focus:ring-1
            focus:ring-[#9fdfbc]
            text-[#344054]
          "
                />
            </div>
        </div>
    );
};

export default JournalBottomForm;