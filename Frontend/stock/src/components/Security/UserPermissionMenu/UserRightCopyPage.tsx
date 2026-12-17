// UserRightCopyPage.tsx
// The "User Permission Copy" window of User Permission - Menu (the old frmUserRightCopy): pick the User ID the menu rights are
// copied TO, then Copy (the X or Esc closes it). The same look as the Payment Copy window (components/Transaction/Payment/PaymentCopyPage).
// It is drawn in the page itself (not on document.body) and one layer BELOW the question window (z-50), so that
// "replace them?" is asked on top of it.
import React, { useEffect, useState } from "react";

import ActionButton from "../../common/ActionButton";
import CloseButton from "../../common/CloseButton";
import CommonTableSelect, { type TableSelectOption } from "../../common/CommonTableSelect";

interface UserRightCopyPageProps {
  // the users that can be copied TO: User ID | User Type | Status
  userOptions: TableSelectOption[];
  // true while the question "replace them?" is open: Esc then answers the question, not this window
  questionOpen: boolean;
  onClose: () => void;
  // false: not copied, the window stays open
  onCopy: (lkpCopyToUserID: string) => Promise<boolean>;
}

const UserRightCopyPage: React.FC<UserRightCopyPageProps> = ({ userOptions, questionOpen, onClose, onCopy }) => {
  const [lkpCopyToUserID, setLkpCopyToUserID] = useState("");
  const [copying, setCopying] = useState(false);

  // the cursor starts on the User ID box
  useEffect(() => {
    document.getElementById("lkpCopyToUserID")?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // defaultPrevented: the drop down list has taken this Esc to close itself
      if (event.key === "Escape" && !questionOpen && !copying && !event.defaultPrevented) onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, questionOpen, copying]);

  const handleCopy = async () => {
    setCopying(true);
    try {
      await onCopy(lkpCopyToUserID);
    } finally {
      setCopying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[49] flex items-center justify-center bg-black/10 p-4">
      <div
        id="frmUserRightCopy"
        role="dialog"
        aria-modal="true"
        aria-label="User Permission Copy"
        className="w-[510px] max-w-full border border-gray-400 bg-white shadow-xl"
      >
        <header className="flex h-9 items-center border-b border-slate-300 bg-[#78d4a4] pr-2">
          <h1 className="ml-2.5 text-[17px] font-semibold">User Permission Copy</h1>
          <div className="ml-auto">
            <CloseButton onClose={onClose} />
          </div>
        </header>

        <div className="px-3 py-4">
          {/* centred, so the space at the left and at the right is the same */}
          <div className="flex items-center justify-center gap-3">
            <label className="whitespace-nowrap text-[14px] text-gray-600" htmlFor="lkpCopyToUserID">
              Copy To User ID :
            </label>
            <CommonTableSelect
              inputId="lkpCopyToUserID"
              options={userOptions}
              columns={[
                { key: "label", label: "User ID", width: "275px" },
                { key: "txtUserTypeName", label: "User Type", width: "118px" },
                { key: "txtUserStatusName", label: "Status" },
              ]}
              value={userOptions.find((option) => option.value === lkpCopyToUserID) ?? null}
              onChange={(option) => setLkpCopyToUserID(option?.value || "")}
              isDisabled={copying}
              placeholder="Select"
              // as wide as the User ID box of the page, with the same list
              width="275px"
              menuWidth="455px"
              menuZIndex={10001}
              menuPortalTarget={document.body}
              noOptionsMessage={() => "No User Found"}
            />
          </div>

          <div className="mt-4 flex justify-center gap-3">
            <ActionButton id="btnCopyUserRight" label="Copy" disabled={copying} onClick={() => void handleCopy()} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserRightCopyPage;
