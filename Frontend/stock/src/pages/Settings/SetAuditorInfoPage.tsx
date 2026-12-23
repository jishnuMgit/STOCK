import { useEffect, useState } from "react";
import Header from "../../components/common/Header";
import { useEnterAsTab } from "../../hooks/useEnterAsTab";
import { useCtrlShortcuts } from "../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../hooks/useButtonPermissions";
import { useGridCellFocus } from "../../hooks/useGridCellFocus";
import { useMessageModal } from "../../hooks/useMessageModal";
import TransactionActions from "../../components/common/TransactionActions";
import { useInitialFocus } from "../../hooks/useInitialFocus";
import { apiFetch } from "../../utils/session";

interface AuditorFormData {
  txtAuditorName: string;
  txtAuditorEmail: string;
}

const emptyFormData: AuditorFormData = {
  txtAuditorName: "",
  txtAuditorEmail: "",
};

const AUDITOR_NAME_MAX = 100;
const AUDITOR_EMAIL_MAX = 50;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// dbo.tblmenu fmenuid for the Set Auditor Info page (mnuSetAuditorInfo).
const MENU_ID = "9117";

const API = import.meta.env.VITE_API_URL;

const SetAuditorInfo = () => {
  const handleEnterAsTab = useEnterAsTab();
  const perms = useButtonPermissions(MENU_ID);
  const { notify, dialog: messageDialog } = useMessageModal("Set Auditor Info");
  const { cellFocusClass, selectOnFocus } = useGridCellFocus();

  // the auditor details have been asked for (found or not): the cursor can start
  const [loaded, setLoaded] = useState(false);
  // forces the auditor details to be loaded again (used by Clear)
  const [reloadKey, setReloadKey] = useState(0);
  const [formData, setFormData] = useState<AuditorFormData>(emptyFormData);

  const handleFieldChange = (field: keyof AuditorFormData, value: string) => {
    setFormData((current) => ({ ...current, [field]: value }));
  };

  /* =======================================================
     LOAD THE LOGGED-IN COMPANY'S AUDITOR INFO
     (the company comes from the session: apiFetch sends the
     login's PstrCoID; no auditor saved yet = empty boxes)
  ======================================================= */

  useEffect(() => {
    let cancelled = false;

    const loadAuditorInfo = async () => {
      try {
        const response = await apiFetch(`${API}/AuditorInfo/getAuditorInfo`, {
          method: "POST",
        });

        const result = await response.json();
        if (cancelled) return;

        if (!response.ok || !result.success || !result.data) {
          console.error("getAuditorInfo failed:", result.message);
          setFormData(emptyFormData);
          return;
        }

        setFormData({
          txtAuditorName: result.data.auditorName || "",
          txtAuditorEmail: result.data.auditorEmail || "",
        });
      } catch (error) {
        console.error("getAuditorInfo error:", error);
        if (!cancelled) setFormData(emptyFormData);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };

    loadAuditorInfo();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  /* =======================================================
     SAVE
  ======================================================= */

  // Runs before every Save: shows the message, moves the cursor to the field
  // and returns false as soon as ONE rule fails.
  const validateMe = (): boolean => {
    const fail = (message: string, fieldId: string): boolean => {
      notify.warning(message);
      document.getElementById(fieldId)?.focus();
      return false;
    };

    const email = formData.txtAuditorEmail.trim();
    if (email && !EMAIL_RE.test(email)) {
      return fail("Please enter a valid 'Auditor Email'", "txtAuditorEmail");
    }

    return true;
  };

  // works with the MODIFY right (letter M of the menu's buttons)
  const handleSave = async () => {
    if (!perms.modify) {
      notify.error("You do not have permission to Save.");
      return;
    }

    if (!validateMe()) return;

    try {
      const response = await apiFetch(`${API}/AuditorInfo/saveAuditorInfo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          txtAuditorName: formData.txtAuditorName.trim(),
          txtAuditorEmail: formData.txtAuditorEmail.trim(),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        notify.error(result.message || "Not saved, try again");
        if (result.field) document.getElementById(result.field)?.focus();
        return;
      }

      notify.success("Saved Successfully");
    } catch (error) {
      console.error("saveAuditorInfo error:", error);
      notify.error("Cannot connect to Auditor Info API.");
    }
  };

  /* =======================================================
     CLEAR FORM
  ======================================================= */

  const handleClear = () => {
    // back to the page-open state: the logged-in company, reloaded
    setFormData(emptyFormData);
    setReloadKey((previous) => previous + 1);
  };

  // the cursor starts on the Auditor Name box
  useInitialFocus(loaded, "txtAuditorName");

  useCtrlShortcuts({
    s: handleSave,
  });

  return (
    <div
      onKeyDown={handleEnterAsTab}
      className="pt-6 flex min-h-screen w-full items-start justify-center bg-white"
    >
      {messageDialog}
      <div className="w-[870px] overflow-hidden border border-slate-400 bg-white shadow-sm">

        <Header Name="Set Auditor Info." />

        {/* Form */}
        <div className="p-3">

          <div className="grid grid-cols-[195px_1fr] items-center mb-[8px]">
            <label
              htmlFor="txtAuditorName"
              className="relative pr-3 text-right text-[14px] text-gray-600"
            >
              Auditor Name :
            </label>

            <div className="relative">
              <div className={`w-full ${cellFocusClass}`}>
                <input
                  id="txtAuditorName"
                  maxLength={AUDITOR_NAME_MAX}
                  name="txtAuditorName"
                  type="text"
                  autoComplete="off"
                  value={formData.txtAuditorName}
                  onFocus={selectOnFocus}
                  onChange={(event) =>
                    handleFieldChange("txtAuditorName", event.target.value)
                  }
                  className="w-full input-style"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-[195px_1fr] items-center mb-[8px]">
            <label
              htmlFor="txtAuditorEmail"
              className="relative pr-3 text-right text-[14px] text-gray-600"
            >
              Auditor Email :
            </label>

            <div className="relative">
              <div className={`w-[50%] ${cellFocusClass}`}>
                <input
                  id="txtAuditorEmail"
                  maxLength={AUDITOR_EMAIL_MAX}
                  name="txtAuditorEmail"
                  type="email"
                  autoComplete="off"
                  value={formData.txtAuditorEmail}
                  onFocus={selectOnFocus}
                  onChange={(event) =>
                    handleFieldChange("txtAuditorEmail", event.target.value)
                  }
                  className="w-full input-style"
                />
              </div>
            </div>
          </div>

          {/* ================= BUTTONS ================= */}
          <TransactionActions
            className="mt-[14px] flex justify-center gap-3"
            actions={[
              {
                id: "btnSave",
                label: "Save",
                underlineIndex: 0,
                onClick: handleSave,
                disabled: !perms.modify,
              },
              { id: "btnClear", label: "Clear", onClick: handleClear },
            ]}
          />

        </div>
      </div>
    </div>
  );
};

export default SetAuditorInfo;
