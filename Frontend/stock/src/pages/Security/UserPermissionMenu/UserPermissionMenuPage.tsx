import React, { useCallback, useEffect, useRef, useState } from "react";
import Header from "../../../components/common/Header";
import CommonTableSelect, { type TableSelectOption } from "../../../components/common/CommonTableSelect";
import { useEnterAsTab } from "../../../hooks/useEnterAsTab";
import { useCtrlShortcuts } from "../../../hooks/useCtrlShortcuts";
import { useButtonPermissions } from "../../../hooks/useButtonPermissions";
import { useConfirmModal } from "../../../hooks/useConfirmModal";
import { useMessageModal } from "../../../hooks/useMessageModal";
import TransactionActions from "../../../components/common/TransactionActions";
import ActionButton from "../../../components/common/ActionButton";
import UserRightCopyPage from "../../../components/Security/UserPermissionMenu/UserRightCopyPage";
import { tryGetServerDate } from "../../../utils/serverDate";
import { GRID_CELL_FOCUS_CLASS } from "../../../hooks/useGridCellFocus";
import { useInitialFocus } from "../../../hooks/useInitialFocus";

const API_URL = `${import.meta.env.VITE_API_URL}/user-permission`;

// ============================================================
// TYPES
// ============================================================

interface PermissionNode {
  lkpMenuID: string;
  txtMenuName: string | null;
  txtMenuCaption: string;
  txtMenuButtons: string | null;
  lkpUserID: string;
  txtUserButtons: string | number | null;
  lkpParentMenuID: string;
  txtRight: number | string;
  children: PermissionNode[];
}

interface PermissionInput {
  lkpMenuID: string;
  txtUserButtons: string;
}

interface ApiResponse {
  success: boolean;
  message?: string;
  data?: PermissionNode[] | PermissionNode;
}

interface MenuRowProps {
  node: PermissionNode;
  depth: number;
  expanded: Set<string>;
  onExpand: (lkpMenuID: string) => void;
  onToggleMenu: (lkpMenuID: string, checked: boolean) => void;
  onToggleButton: (
    lkpMenuID: string,
    buttonCode: string,
    checked: boolean
  ) => void;
}

// ============================================================
// BUTTON DEFINITIONS
// Order matches the original WinForms implementation.
// ============================================================

const PERMISSION_BUTTONS: Record<string, string> = {
  S: "Save",
  M: "Modify",
  F: "Find",
  D: "Delete",
  P: "Print",
  T: "Post",
  O: "One Branch",
  A: "All Branch",
  N: "Print DN",
  E: "E-Invoice",
};

// ============================================================
// HELPERS
// ============================================================

function getUserButtons(node: PermissionNode): string {
  const value = String(node.txtUserButtons ?? "").trim();

  return value === "0" ? "" : value;
}

function isMenuChecked(node: PermissionNode): boolean {
  return (
    Number(node.txtRight) > 0 ||
    getUserButtons(node).length > 0
  );
}

function isButtonChecked(
  node: PermissionNode,
  buttonCode: string
): boolean {
  return getUserButtons(node).includes(buttonCode);
}

// Only show action checkboxes supported by txtMenuButtons.
function getAvailableButtons(node: PermissionNode): string[] {
  const available = String(node.txtMenuButtons ?? "").trim();

  return Object.keys(PERMISSION_BUTTONS).filter((code) =>
    available.includes(code)
  );
}

// A menu can be expanded if it has child menus or action buttons.
function isExpandable(node: PermissionNode): boolean {
  return (
    node.children.length > 0 ||
    getAvailableButtons(node).length > 0
  );
}

function normalizeTree(data: unknown): PermissionNode[] {
  if (!Array.isArray(data)) return [];

  return data.map((item) => {
    const node = item as Partial<PermissionNode>;

    return {
      lkpMenuID: String(node.lkpMenuID ?? ""),
      txtMenuName: node.txtMenuName ?? null,
      txtMenuCaption: String(node.txtMenuCaption ?? ""),
      txtMenuButtons: node.txtMenuButtons ?? null,
      lkpUserID: String(node.lkpUserID ?? ""),
      txtUserButtons: node.txtUserButtons ?? "0",
      lkpParentMenuID: String(node.lkpParentMenuID ?? ""),
      txtRight: node.txtRight ?? 0,
      children: normalizeTree(node.children),
    };
  });
}

// ============================================================
// UPDATE MENU AND ALL DESCENDANT MENUS
//
// Menu checkbox selection cascades to descendant menus.
// txtUserButtons is populated using each menu's own
// txtMenuButtons definition.
// ============================================================

function setSubtreeChecked(
  node: PermissionNode,
  checked: boolean
): PermissionNode {
  const buttons = checked
    ? getAvailableButtons(node).join("")
    : "";

  return {
    ...node,
    txtUserButtons: buttons || "0",
    txtRight: checked ? 1 : 0,
    children: node.children.map((child) =>
      setSubtreeChecked(child, checked)
    ),
  };
}

function updateSubtree(
  nodes: PermissionNode[],
  lkpMenuID: string,
  checked: boolean
): PermissionNode[] {
  return nodes.map((node) => {
    if (node.lkpMenuID === lkpMenuID) {
      return setSubtreeChecked(node, checked);
    }

    return {
      ...node,
      children: updateSubtree(
        node.children,
        lkpMenuID,
        checked
      ),
    };
  });
}

// ============================================================
// UPDATE ONE ACTION CHECKBOX
//
// Example:
// txtMenuButtons = "SMDPT"
// txtUserButtons = "SMP"
//
// Unchecking Print changes SMP to SM.
// Checking Delete changes SMP to SMPD.
// ============================================================

function updateAction(
  nodes: PermissionNode[],
  lkpMenuID: string,
  buttonCode: string,
  checked: boolean
): PermissionNode[] {
  return nodes.map((node) => {
    if (node.lkpMenuID === lkpMenuID) {
      const available = getAvailableButtons(node);

      // Never add an action that the menu does not support.
      if (!available.includes(buttonCode)) {
        return node;
      }

      let buttons = getUserButtons(node);

      if (checked) {
        if (!buttons.includes(buttonCode)) {
          buttons += buttonCode;
        }
      } else {
        buttons = buttons
          .split("")
          .filter((code) => code !== buttonCode)
          .join("");
      }

      // Keep selected codes in the original WinForms order.
      buttons = available
        .filter((code) => buttons.includes(code))
        .join("");

      return {
        ...node,
        txtUserButtons: buttons || "0",
        txtRight: buttons ? 1 : 0,
      };
    }

    return {
      ...node,
      children: updateAction(
        node.children,
        lkpMenuID,
        buttonCode,
        checked
      ),
    };
  });
}

// ============================================================
// SYNC PARENT MENU CHECKBOXES
//
// Parent menu checkbox is checked when at least one of its
// child menus is checked. This does not change the individual
// action permission strings of those children.
// ============================================================

function syncParentChecks(
  nodes: PermissionNode[]
): PermissionNode[] {
  return nodes.map((node) => {
    const children = syncParentChecks(node.children);

    if (children.length === 0) {
      return { ...node, children };
    }

    const anyChildChecked = children.some(isMenuChecked);

    return {
      ...node,
      children,
      txtRight: anyChildChecked ? 1 : 0,
    };
  });
}

// ============================================================
// FLATTEN PERMISSIONS FOR SAVE API
// ============================================================

function flattenSelected(
  nodes: PermissionNode[],
  result: PermissionInput[] = []
): PermissionInput[] {
  nodes.forEach((node) => {
    const buttons = getUserButtons(node);

    if (isMenuChecked(node) || buttons.length > 0) {
      result.push({
        lkpMenuID: node.lkpMenuID,
        txtUserButtons: buttons || "0",
      });
    }

    flattenSelected(node.children, result);
  });

  return result;
}

// ============================================================
// CLEAR ALL PERMISSIONS
// ============================================================

function clearTree(nodes: PermissionNode[]): PermissionNode[] {
  return nodes.map((node) => ({
    ...node,
    txtUserButtons: "0",
    txtRight: 0,
    children: clearTree(node.children),
  }));
}

// ============================================================
// MENU ROW
// ============================================================

function MenuRow({
  node,
  depth,
  expanded,
  onExpand,
  onToggleMenu,
  onToggleButton,
}: MenuRowProps) {
  const hasChildren = node.children.length > 0;
  const isExpanded = expanded.has(node.lkpMenuID);
  const availableButtons = getAvailableButtons(node);
  const expandable = isExpandable(node);

  const menuLabel =
    node.txtMenuCaption || node.txtMenuName || node.lkpMenuID;

  return (
    <>
      {/* Main menu row */}
      <div
        role="row"
        className="grid min-h-[24px] grid-cols-[23px_minmax(250px,1fr)] border-b border-[#C1F2D7] bg-[#eff7ff]"
      >
        <div
          role="gridcell"
          className="border-r border-[#C1F2D7]"
        />

        <div
          role="gridcell"
          className={`flex min-h-[23px] min-w-0 items-center gap-[14px] py-[2px] pr-2 ${GRID_CELL_FOCUS_CLASS}`}
          style={{
            paddingLeft: `${28 + depth * 36}px`,
          }}
        >
          {expandable ? (
            <button
              type="button"
              aria-label={
                isExpanded ? "Collapse menu" : "Expand menu"
              }
              aria-expanded={isExpanded}
              onClick={() => onExpand(node.lkpMenuID)}
              className="flex h-[18px] w-[13px] shrink-0 items-center justify-center bg-transparent p-0 text-[#7891a9]"
            >
              <span
                className={`inline-block text-[18px] leading-none ${
                  isExpanded ? "rotate-90" : "rotate-0"
                }`}
              >
                ›
              </span>
            </button>
          ) : (
            <span className="w-[13px] shrink-0" />
          )}

          <input
            type="checkbox"
            checked={isMenuChecked(node)}
            onChange={(event) =>
              onToggleMenu(
                node.lkpMenuID,
                event.target.checked
              )
            }
            aria-label={`Permission for ${menuLabel}`}
            className="h-[14px] w-[14px] shrink-0 cursor-pointer accent-emerald-600"
          />

          <span className="min-w-0 break-words text-[13px] leading-[18px] text-slate-700">
            {menuLabel}
          </span>
        </div>
      </div>

      {/* Action checkbox rows (Save, Modify, Delete, Print, ...) */}
      {isExpanded &&
        availableButtons.map((buttonCode) => (
          <div
            key={`${node.lkpMenuID}-${buttonCode}`}
            role="row"
            className="grid min-h-[24px] grid-cols-[23px_minmax(250px,1fr)] border-b border-[#C1F2D7] bg-[#eff7ff]"
          >
            <div
              role="gridcell"
              className="border-r border-[#C1F2D7]"
            />

            <div
              role="gridcell"
              className={`flex min-h-[23px] items-center gap-[14px] py-[2px] pr-2 ${GRID_CELL_FOCUS_CLASS}`}
              style={{
                paddingLeft: `${28 + (depth + 1) * 36}px`,
              }}
            >
              {/* Align action rows with the menu tree */}
              <span className="w-[13px] shrink-0" />

              <input
                type="checkbox"
                checked={isButtonChecked(node, buttonCode)}
                onChange={(event) =>
                  onToggleButton(
                    node.lkpMenuID,
                    buttonCode,
                    event.target.checked
                  )
                }
                aria-label={`${PERMISSION_BUTTONS[buttonCode]} permission for ${menuLabel}`}
                className="h-[14px] w-[14px] shrink-0 cursor-pointer accent-emerald-600"
              />

              <span className="min-w-0 break-words text-[13px] leading-[18px] text-slate-700">
                {PERMISSION_BUTTONS[buttonCode]}
              </span>
            </div>
          </div>
        ))}

      {/* Actual child menus */}
      {hasChildren &&
        isExpanded &&
        node.children.map((child) => (
          <MenuRow
            key={child.lkpMenuID}
            node={child}
            depth={depth + 1}
            expanded={expanded}
            onExpand={onExpand}
            onToggleMenu={onToggleMenu}
            onToggleButton={onToggleButton}
          />
        ))}
    </>
  );
}

// ============================================================
// MAIN COMPONENT
// ============================================================

// dbo.tblmenu fmenuid for the User Permission - Menu page.
const MENU_ID = "9302";

const UserPermission: React.FC = () => {
  const perms = useButtonPermissions(MENU_ID);
  const handleEnterAsTab = useEnterAsTab();
  // the common themed question window and the standard delete messages
  const { confirm, dialog } = useConfirmModal();
  // the messages (warnings, errors, saved ...) are the common message window, as on the Payment screen - not a toast
  const { notify, dialog: messageDialog } = useMessageModal("User Permission - Menu");

  // no user is selected when the page opens
  const [lkpUserID, setLkpUserID] = useState("");

  // the User ID lookup: User ID | User Type | Status
  const [userIdOptions, setUserIdOptions] = useState<TableSelectOption[]>([]);
  // what was typed in the User ID box and not picked yet
  const typedUserRef = useRef("");
  const [loadingUserIdOptions, setLoadingUserIdOptions] = useState(true);

  const [menuTree, setMenuTree] = useState<PermissionNode[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(
    new Set()
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  // The page is shown only when the first menu and the user list are there: before, an empty form appeared first and then
  // filled in, its window changing size - a blink on every opening (the same as on Set Document No.)
  const [firstLoadDone, setFirstLoadDone] = useState(false);

  // the User Permission Copy window (the Copy button)
  const [showCopy, setShowCopy] = useState(false);
  // true while that window asks "replace them?"
  const [askingReplace, setAskingReplace] = useState(false);

  // ==========================================================
  // LOAD PERMISSIONS
  // With a user picked: GET /api/user-permission/:lkpUserID
  // With no user yet:   GET /api/user-permission/structure
  //   (the full menu tree, everything unchecked)
  // ==========================================================

  // the menus checked when the rights were loaded (or saved): Save says "There are no changes to save." when they are the same
  const loadedRightsRef = useRef("[]");

  const loadPermissions = useCallback(async (id: string) => {
    const PstrCoID = localStorage.getItem("PstrCoID");

    if (!PstrCoID) {
      setMenuTree([]);
      setFirstLoadDone(true);
      notify.error("Company ID not found. Please log in again.");
      return;
    }

    setLoading(true);

    try {
      const url = id.trim()
        ? `${API_URL}/${encodeURIComponent(id.trim())}?PstrCoID=${encodeURIComponent(PstrCoID)}`
        : `${API_URL}/structure?PstrCoID=${encodeURIComponent(PstrCoID)}`;

      const response = await fetch(url);

      const result: ApiResponse = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to load permissions."
        );
      }

      const tree = syncParentChecks(
        normalizeTree(result.data)
      );

      setMenuTree(tree);
      loadedRightsRef.current = JSON.stringify(flattenSelected(tree));

      // Expand top-level menus by default.
      setExpanded(
        new Set(
          tree
            .filter((node) => node.children.length > 0)
            .map((node) => node.lkpMenuID)
        )
      );
    } catch (err) {
      console.error("Load permissions failed:", err);
      setMenuTree([]);

      notify.error(
        err instanceof Error
          ? err.message
          : "Failed to load permissions."
      );
    } finally {
      setLoading(false);
      setFirstLoadDone(true);
    }
  }, []);

  useEffect(() => {
    void loadPermissions(lkpUserID);
  }, [loadPermissions, lkpUserID]);

  // a user has just been picked: when his permissions are drawn, the cursor goes to the
  // first box of the menu
  const goToMenuRef = useRef(false);

  useEffect(() => {
    if (loading || !goToMenuRef.current) return;

    goToMenuRef.current = false;

    window.setTimeout(() => {
      document
        .querySelector<HTMLElement>(
          '#trlMenu input[type="checkbox"], #trlMenu button'
        )
        ?.focus();
    }, 0);
  }, [loading, menuTree]);

  // ==========================================================
  // LOAD USER ID LIST (lkpUserID dropdown)
  // GET /api/user-permission/users/list
  // ==========================================================

  useEffect(() => {
    const loadUserIdList = async () => {
      const PstrCoID = localStorage.getItem("PstrCoID");

      if (!PstrCoID) {
        setLoadingUserIdOptions(false);
        return;
      }

      try {
        const response = await fetch(
          `${API_URL}/users/list?PstrCoID=${encodeURIComponent(PstrCoID)}`
        );

        const result: {
          success: boolean;
          data?: { lkpUserID: string; txtUserTypeName?: string; txtUserStatusName?: string }[];
        } = await response.json();

        if (!response.ok || !result.success) {
          return;
        }

        setUserIdOptions(
          (result.data || []).map((row) => ({
            value: row.lkpUserID,
            label: row.lkpUserID,
            txtUserTypeName: row.txtUserTypeName ?? "",
            txtUserStatusName: row.txtUserStatusName ?? "",
          }))
        );
      } catch (err) {
        console.error("Load user ID list failed:", err);
      } finally {
        setLoadingUserIdOptions(false);
      }
    };

    loadUserIdList();
  }, []);

  // the cursor starts on the User ID box
  useInitialFocus(!loadingUserIdOptions && firstLoadDone, "lkpUserID");

  // ==========================================================
  // EXPAND / COLLAPSE
  // ==========================================================

  const handleExpand = (lkpMenuID: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);

      if (next.has(lkpMenuID)) {
        next.delete(lkpMenuID);
      } else {
        next.add(lkpMenuID);
      }

      return next;
    });
  };

  // ==========================================================
  // MENU CHECKBOX
  // ==========================================================

  const handleToggleMenu = (
    lkpMenuID: string,
    checked: boolean
  ) => {
    setMenuTree((previous) => {
      const updated = updateSubtree(
        previous,
        lkpMenuID,
        checked
      );

      return syncParentChecks(updated);
    });
  };

  // ==========================================================
  // ACTION CHECKBOX
  // ==========================================================

  const handleToggleButton = (
    lkpMenuID: string,
    buttonCode: string,
    checked: boolean
  ) => {
    setMenuTree((previous) =>
      syncParentChecks(
        updateAction(
          previous,
          lkpMenuID,
          buttonCode,
          checked
        )
      )
    );
  };

  // ==========================================================
  // SAVE
  // PUT /api/user-permission/:lkpUserID
  // ==========================================================

  const handleSave = async () => {
    if (!perms.save) {
      notify.error("You do not have permission to Save.");
      return;
    }

    if (!lkpUserID.trim()) {
      notify.warning("Please enter a user ID.");
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");
    const PstrUserID = localStorage.getItem("PstrUserID");

    if (!PstrCoID || !PstrYear || !PstrUserID) {
      notify.error("Company ID / Year / User ID not found. Please log in again.");
      return;
    }

    // nothing is different from what is saved: nothing to save
    if (JSON.stringify(flattenSelected(menuTree)) === loadedRightsRef.current) {
      notify.info("There are no changes to save.");
      return;
    }

    setSaving(true);

    try {
      const permissions = flattenSelected(menuTree);
      // the time of the save: the database server's clock (fcuserdate of the rows)
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(
        `${API_URL}/${encodeURIComponent(lkpUserID.trim())}`,
        {
          method: "PUT",
          credentials: "include", // the server checks the session, idle and rights
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ PstrCoID, PstrYear, PstrUserID, permissions, dtpServerDate }),
        }
      );

      const result: ApiResponse = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to save permissions."
        );
      }

      loadedRightsRef.current = JSON.stringify(permissions);
      notify.success("Saved Successfully");
    } catch (err) {
      console.error("Save permissions failed:", err);

      notify.error(
        err instanceof Error
          ? err.message
          : "Failed to save permissions."
      );
    } finally {
      setSaving(false);
    }
  };

  // ==========================================================
  // DELETE
  // DELETE /api/user-permission/:lkpUserID
  // ==========================================================

  const handleDelete = async () => {
    if (!perms.delete) {
      notify.error("You do not have permission to Delete.");
      return;
    }

    if (!lkpUserID.trim()) {
      notify.warning("Please enter a user ID.");
      return;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");
    const PstrUserID = localStorage.getItem("PstrUserID");

    if (!PstrCoID || !PstrYear || !PstrUserID) {
      notify.error("Company ID / Year / User ID not found. Please log in again.");
      return;
    }

    const shouldDelete = await confirm({
      title: "User Permission - Menu",
      message: "Do you want to Delete?",
      confirmLabel: "Delete",
      cancelLabel: "Cancel",
    });

    if (!shouldDelete) {
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        `${API_URL}/${encodeURIComponent(lkpUserID.trim())}`,
        {
          method: "DELETE",
          credentials: "include", // the server checks the session, idle and rights
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ PstrCoID, PstrYear, PstrUserID }),
        }
      );

      const result: ApiResponse = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Failed to delete permissions."
        );
      }

      setMenuTree((previous) => clearTree(previous));
      loadedRightsRef.current = "[]";

      // the common message of a delete (hooks/useDeleteToast.ts, the same on every screen)
      notify.success("Deleted Successfully");
    } catch (err) {
      console.error("Delete permissions failed:", err);

      notify.error(err instanceof Error && err.message ? err.message : "Not deleted, try again");
    } finally {
      setSaving(false);
    }
  };

  // ==========================================================
  // CLEAR
  // ==========================================================

  const handleClear = () => {
    setMenuTree((previous) => clearTree(previous));
  };

  // ==========================================================
  // COPY (the old frmUserRightCopy): the saved menu rights of the
  // user on the page are copied to another user
  // POST /api/user-permission/:lkpUserID/copy
  // ==========================================================

  const handleOpenCopy = () => {
    if (!perms.save) {
      notify.error("You do not have permission to Save.");
      return;
    }

    if (!lkpUserID.trim()) {
      notify.warning("Please Select 'User ID'");
      return;
    }

    // the SAVED rights are copied
    if (JSON.stringify(flattenSelected(menuTree)) !== loadedRightsRef.current) {
      notify.warning("Please Save the changes before Copy.");
      return;
    }

    if (loadedRightsRef.current === "[]") {
      notify.info("No records for copying");
      return;
    }

    setShowCopy(true);
  };

  const handleCloseCopy = useCallback(() => {
    setShowCopy(false);
    window.setTimeout(() => document.getElementById("btnCopy")?.focus(), 0);
  }, []);

  const handleCopy = async (lkpCopyToUserID: string, chkReplace = false): Promise<boolean> => {
    if (!lkpCopyToUserID) {
      notify.warning("Please Select 'User ID'");
      return false;
    }

    const PstrCoID = localStorage.getItem("PstrCoID");
    const PstrYear = localStorage.getItem("PstrYear");
    const PstrUserID = localStorage.getItem("PstrUserID");

    if (!PstrCoID || !PstrYear || !PstrUserID) {
      notify.error("Company ID / Year / User ID not found. Please log in again.");
      return false;
    }

    try {
      const dtpServerDate = await tryGetServerDate();

      const response = await fetch(`${API_URL}/${encodeURIComponent(lkpUserID.trim())}/copy`, {
        method: "POST",
        credentials: "include", // the server checks the session, idle and rights
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ PstrCoID, PstrYear, PstrUserID, lkpCopyToUserID, chkReplace, dtpServerDate }),
      });

      const result: ApiResponse & { exists?: boolean } = await response.json();

      // the user picked has rights already: ask, then send again
      if (result.exists && result.message) {
        setAskingReplace(true);
        const replace = await confirm({
          title: "User Permission Copy",
          message: result.message,
          confirmLabel: "Yes",
          cancelLabel: "No",
        });
        setAskingReplace(false);

        return replace ? handleCopy(lkpCopyToUserID, true) : false;
      }

      if (!response.ok || result.success === false) {
        notify.error(result.message || "Not Copied, try again");
        return false;
      }

      handleCloseCopy();
      notify.success("Copied Successfully");
      return true;
    } catch (err) {
      console.error("Copy permissions failed:", err);
      notify.error("Not Copied, try again");
      return false;
    }
  };

  // ==========================================================
  // KEYBOARD SHORTCUTS
  // The keys of the Payment screen: Ctrl+S Save, Ctrl+D Delete.
  // ==========================================================

  // off while the User Permission Copy window is open
  useCtrlShortcuts(showCopy ? {} : { s: handleSave, d: handleDelete });

  // The old form's behaviour: Enter on a BUTTON presses it (expand / collapse, Save,
  // Delete, Clear). Enter anywhere else moves on to the next box, as on the other pages.
  const handlePageKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;

    if (event.key === "Enter" && target.tagName === "BUTTON") {
      event.preventDefault();
      target.click();
      return;
    }

    handleEnterAsTab(event);
  };

  // ==========================================================
  // UI
  // ==========================================================

  // nothing is drawn until the first load is complete (see firstLoadDone)
  if (!firstLoadDone || loadingUserIdOptions) {
    return (
      <>
        <div className="min-h-full w-full bg-white" />
        {messageDialog}
      </>
    );
  }

  return (
    <>
    {/* the scroll bar of the page is not shown on this screen (the page still scrolls with the mouse wheel and the keys) */}
    <style>{`
      .app-shell-main { scrollbar-width: none; }
      .app-shell-main::-webkit-scrollbar { display: none; }
    `}</style>
    <div
      className="pt-6 flex min-h-full w-full items-start justify-center bg-white"
      onKeyDown={handlePageKeyDown}
    >
      <main className="flex w-[calc(100%-32px)] max-w-[1000px] flex-col border border-slate-400 bg-white text-[12px] text-gray-700 shadow-sm">
        <Header Name="User Permission - Menu" />

        {/* Form */}
        <div className="p-3">

        {/* User ID */}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void loadPermissions(lkpUserID);
          }}
          className="mb-[8px] flex shrink-0 flex-wrap items-center gap-[15px]"
        >
          <label
            htmlFor="lkpUserID"
            className="shrink-0 pr-3 text-right text-[14px] text-gray-600"
          >
            User ID :
          </label>

          <CommonTableSelect
            inputId="lkpUserID"
            options={userIdOptions}
            value={
              userIdOptions.find((option) => option.value === lkpUserID) || null
            }
            onChange={(option) => {
              setLkpUserID(option?.value || "");

              // a user chosen: on to the menu, once it is drawn
              if (option) goToMenuRef.current = true;
            }}
            columns={[
              // as wide as the box: User Type and Status start where the box ends
              { key: "label", label: "User ID", width: "275px" },
              { key: "txtUserTypeName", label: "User Type", width: "118px" },
              { key: "txtUserStatusName", label: "Status" },
            ]}
            width="275px"
            menuWidth="455px"
            // 14 rows (32 px each) and the heading (36 px) before the scroll bar
            menuMaxHeight="484px"
            // a text typed that matches no user, and the box left: no such user, so the old user and the menus checked
            // for him are cleared (the box is empty and every menu unchecked)
            onInputChange={(text, meta) => {
              if (meta.action === "input-change") {
                typedUserRef.current = text;
              } else if (meta.action === "input-blur") {
                const typed = typedUserRef.current.trim().toLowerCase();
                typedUserRef.current = "";

                if (typed && !userIdOptions.some((option) => option.label.toLowerCase().includes(typed))) {
                  setLkpUserID("");
                }
              } else {
                typedUserRef.current = "";
              }
            }}
            isLoading={loadingUserIdOptions}
            placeholder={loadingUserIdOptions ? "Loading..." : "Select"}
            noOptionsMessage={() => "No User Found"}
          />
        </form>

        {/* Menu tree */}
        <section
        id="trlMenu"
          role="grid"
          aria-label="Menu permissions"
          className="flex max-h-[65vh] min-h-[200px] w-full flex-col overflow-auto border border-[#C1F2D7]"
        >
          <div
            role="row"
            className="sticky top-0 z-10 grid h-[30px] shrink-0 grid-cols-[23px_minmax(250px,1fr)] border-b border-[#C1F2D7] bg-[#eef9f3]"
          >
            <div className="border-r border-[#C1F2D7]" />

            <div className="flex items-center px-[7px] text-[14px] text-gray-600">
              Menu
            </div>
          </div>

          {/* while another user is loaded the menu stays on the screen, so the window does not shrink and grow */}
          {loading && menuTree.length === 0 ? (
            <div className="flex min-h-[70px] items-center justify-center text-slate-500">
              Loading permissions...
            </div>
          ) : menuTree.length === 0 ? (
            <div className="flex min-h-[70px] items-center justify-center text-slate-500">
              No menu permissions found.
            </div>
          ) : (
            menuTree.map((node) => (
              <MenuRow
                key={node.lkpMenuID}
                node={node}
                depth={0}
                expanded={expanded}
                onExpand={handleExpand}
                onToggleMenu={handleToggleMenu}
                onToggleButton={handleToggleButton}
              />
            ))
          )}
        </section>

        {/* Action buttons: Copy at the left, the others in the middle */}
        <div className="relative mt-[14px]">
        <div className="absolute bottom-0 left-0">
          <ActionButton id="btnCopy" label="Copy" onClick={handleOpenCopy} disabled={saving || loading || !perms.save} />
        </div>
        <TransactionActions
          className="flex shrink-0 justify-center gap-3"
          actions={[
            {
              id: "btnSave",
              label: "Save",
              underlineIndex: 0,
              onClick: handleSave,
              disabled: saving || loading || !perms.save,
            },
            {
              id: "btnDelete",
              label: "Delete",
              underlineIndex: 0,
              onClick: handleDelete,
              disabled: saving || loading || !perms.delete,
            },
            { id: "btnClear", label: "Clear", onClick: handleClear, disabled: saving || loading },
          ]}
        />
        </div>

        </div>
      </main>
    </div>

    {/* the "Do you want to delete ?" question - outside the root div so the page's
        Enter handling does not take the Enter of the Yes / No buttons */}
    {dialog}
    {messageDialog}

    {/* the User Permission Copy window (the Copy button) */}
    {showCopy && (
      <UserRightCopyPage
        // ADMIN is not in the list already; nor is the user copied from
        userOptions={userIdOptions.filter((option) => option.value !== lkpUserID)}
        questionOpen={askingReplace}
        onClose={handleCloseCopy}
        onCopy={handleCopy}
      />
    )}
    </>
  );
};

export default UserPermission;