import React, { useEffect } from "react";
// import { handleKeyboardAction } from "../../../hooks/useMatchKeyboard";
import ActionButton from "../../common/ActionButton";
import { useWindowActiveRef } from "../../Mdi/WindowContext";

interface MatchFooterProps {
  noteRef: React.RefObject<HTMLInputElement | null>;

  focusSave: () => void;

  documentAmount: number;
  totalMatchAmount: number;
  balance: number;

  buttons: string[];

  actionRefs: React.MutableRefObject<(HTMLButtonElement | null)[]>;

  setActiveButton: React.Dispatch<React.SetStateAction<number>>;

  handleActionKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;

  executeAction: (index: number) => void;
}

const MatchFooter: React.FC<MatchFooterProps> = ({
  // noteRef,
  // focusSave,
  documentAmount,
  totalMatchAmount,
  balance,
  buttons,
  actionRefs,
  setActiveButton,
  handleActionKeyDown,
  executeAction,
}) => {
  const windowActive = useWindowActiveRef();
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      executeAction(0);
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [executeAction]);

  return (
    <>
      {/* =================================================
          NOTE + TOTAL
      ================================================= */}

      <div className="flex items-center px-6.75 pt-2.5 max-[900px]:flex-wrap max-[900px]:px-2">
        {/* NOTE */}

        {/* <div className="flex flex-1 items-center gap-3.5 min-w-0 max-[900px]:w-full max-[900px]:flex-none">
          <label>Note :</label>

          <input
            id="txtNote"
            ref={noteRef}
            className="
              h-6.5
              w-135.5
              max-w-full
              rounded-[3px]
              border
              border-[#b7c7d7]
              px-2
              text-[13px]
              outline-none
              focus:border-[#20884e]
              focus:ring-0
            "
            onKeyDown={(event) =>
              handleKeyboardAction(event, {
                onEnter: focusSave,
              })
            }
          />
        </div> */}

        {/* TOTALS */}

        <div className="flex items-center ml-auto gap-1.75">
          <div className="flex items-center gap-2">
            {/* TOTAL LABEL */}

            <div className="mr-1 flex h-6.5 w-25 items-center justify-center border border-[#c8c8c8]">
              Total
            </div>

            {/* DOCUMENT AMOUNT */}

            <div className="flex h-6.5 w-25 items-center justify-end border -ml-0.5 border-[#c8c8c8] px-2">
              {documentAmount.toFixed(2)}
            </div>

            {/* MATCH AMOUNT */}

            <div className="flex h-6.5 w-25 items-center justify-end border border-[#c8c8c8] px-2">
              {totalMatchAmount.toFixed(2)}
            </div>
          </div>

          {/* BALANCE */}

          <div className="flex ml-14.5 h-6.5 w-27.5 items-center justify-end border border-[#c8c8c8] px-2">
            {balance.toFixed(2)}
          </div>
        </div>
      </div>

      {/* =================================================
          DIFFERENCE
      ================================================= */}

      <div
        className="ml-auto -mr-4.25 flex items-center justify-end gap-2 px-10.75 pt-2
          max-[900px]:mr-0
          max-[900px]:px-2
          max-[900px]:w-full
        "
      >
        <label>Difference :</label>

        <div className="flex h-6.25 w-27.5 items-center justify-end border border-[#aebdca] px-2 text-[#ff0000]">
          {balance.toFixed(2)}
        </div>
      </div>

      {/* =================================================
          ACTION BUTTONS
      ================================================= */}

      <div className="-mt-7 flex items-center justify-center gap-3.25 pt-3 pb-3 flex-wrap px-2 max-[900px]:mt-0">
        {buttons.map((label, index) => (
          <ActionButton
            key={label}
            id={
              label === "Save"
                ? "btnSave"
                : label === "Delete"
                  ? "btnDelete"
                  : "btnClear"
            }
            ref={(element) => {
              actionRefs.current[index] = element;
            }}
            label={label}
            underlineIndex={0}
            onFocus={() => setActiveButton(index)}
            onKeyDown={handleActionKeyDown}
            onClick={() => executeAction(index)}
          />
        ))}
      </div>
    </>
  );
};

export default MatchFooter;
