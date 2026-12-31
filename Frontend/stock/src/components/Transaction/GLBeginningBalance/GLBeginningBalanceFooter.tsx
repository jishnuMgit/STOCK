import React from "react";

import TransactionActions from "../../common/TransactionActions";
import AuditInfoRow from "../../common/AuditInfoRow";

// ============================================================
// INPUT STYLE
// ============================================================

// the Receipt screen's Total box: 30 px, grey border, 14 px dark text, read only
const inputClass =
  "h-7.5 rounded border border-gray-300 bg-white px-2 text-[14px] text-[#344054] outline-none";

// the columns of the table above (GLBeginningBalanceTable colgroup): the row mark | Account ID | Account Name | CC ID | Debit | Credit | the x of the row
const FOOTER_GRID_COLUMNS = "15px 105px 1fr 68px 130px 132px 22px";

// ============================================================
// PROPS: the totals and the buttons belong to the page
// ============================================================

type Props = {
  txtDebitTotal: string;
  txtCreditTotal: string;
  txtDifference: string;
  // the total debit and the total credit differ
  chkDifferent: boolean;
  // who saved / last modified the balance and when, shown as C.: / M.:
  audit: { createdBy: string; modifiedBy: string };
  // the branch has a balance: the button says Modify, not Save
  chkSaved: boolean;
  chkPosted: boolean;
  saving: boolean;
  canSaveOrModify: boolean;
  canDelete: boolean;
  canPost: boolean;
  canPrint: boolean;
  onSave: () => void;
  onDelete: () => void;
  onPost: () => void;
  onPrint: () => void;
  onClear: () => void;
};

// ============================================================
// FOOTER
// ============================================================

const GLBeginningBalanceFooter: React.FC<Props> = ({
  txtDebitTotal,
  txtCreditTotal,
  txtDifference,
  chkDifferent,
  audit,
  chkSaved,
  chkPosted,
  saving,
  canSaveOrModify,
  canDelete,
  canPost,
  canPrint,
  onSave,
  onDelete,
  onPost,
  onPrint,
  onClear,
}) => {
  const actionWord = chkSaved ? "Modify" : "Save";

  return (
    <footer id="beginning-balance-footer" className="w-full shrink-0 bg-white pb-1 pt-2">
      {/* ======================================================
          TOTALS, one row: the Difference left of "Total", then Total under the Debit and Credit columns of the table above
      ====================================================== */}

      <div className="grid w-full items-center pl-[18px] pr-[17px]" style={{ gridTemplateColumns: FOOTER_GRID_COLUMNS, boxSizing: "border-box" }}>
        {/* Total : Debit Credit */}
        <label
          htmlFor="txtDebitTotal"
          className="whitespace-nowrap pr-2 text-right text-[14px] text-[#505050]"
          style={{ gridColumn: 4, gridRow: 1 }}
        >
          Total :
        </label>

        <div className="px-[2px]" style={{ gridColumn: 5, gridRow: 1 }}>
          <input
            id="txtDebitTotal"
            name="txtDebitTotal"
            type="text"
            value={txtDebitTotal}
            readOnly
            tabIndex={-1}
            className={`${inputClass} w-full pr-[2px] text-right`}
          />
        </div>

        <div className="px-[2px]" style={{ gridColumn: 6, gridRow: 1 }}>
          <input
            id="txtCreditTotal"
            name="txtCreditTotal"
            type="text"
            value={txtCreditTotal}
            readOnly
            tabIndex={-1}
            className={`${inputClass} w-full pr-[2px] text-right`}
          />
        </div>

        {/* Diff. : (Dr.- Cr.) left of "Total" */}
        <div className="flex items-center justify-end gap-2" style={{ gridColumn: "2 / span 2", gridRow: 1 }}>
          <label htmlFor="txtDifference" className="whitespace-nowrap text-[14px] text-[#505050]">
            Diff. : (Dr.- Cr.) :
          </label>
          <input
            id="txtDifference"
            name="txtDifference"
            type="text"
            value={txtDifference}
            readOnly
            tabIndex={-1}
            className={`${inputClass} w-[126px] pr-[2px] text-right ${chkDifferent ? "text-red-600" : "text-red-600"}`}
          />
        </div>
      </div>

      {/* ======================================================
          ACTION BUTTONS (the Receipt screen's row: centred, 12 px above and below) + C.: / M.: at its left end
      ====================================================== */}

      <div className="relative py-3">
      {/* C.: / M.: at the bottom left, in the row of the buttons (the same place as on the Receipt screen) */}
      <AuditInfoRow
        createdBy={audit.createdBy}
        modifiedBy={audit.modifiedBy}
        className="absolute bottom-3 left-4"
      />

      <TransactionActions
        className="flex w-full flex-wrap items-center justify-center gap-2.75"
        actions={[
          {
            id: chkSaved ? "btnModify" : "btnSave",
            label: actionWord,
            underlineIndex: 0,
            onClick: onSave,
            disabled: !canSaveOrModify || saving || chkPosted,
          },
          {
            id: "btnDelete",
            label: "Delete",
            underlineIndex: 0,
            onClick: onDelete,
            disabled: !chkSaved || chkPosted || !canDelete || saving,
          },
          // Print works at any time: it needs a branch and a date, not a saved balance
          {
            id: "btnPrint",
            label: "Print",
            underlineIndex: 0,
            onClick: onPrint,
            disabled: !canPrint || saving,
          },
          // Post: the balance is final after it, the page is locked
          {
            id: "btnPost",
            label: "Post",
            underlineIndex: 1,
            onClick: onPost,
            disabled: !chkSaved || chkPosted || !canPost || saving,
          },
          {
            id: "btnClear",
            label: "Clear",
            onClick: onClear,
            disabled: saving,
          },
        ]}
      />
      </div>
    </footer>
  );
};

export default GLBeginningBalanceFooter;
