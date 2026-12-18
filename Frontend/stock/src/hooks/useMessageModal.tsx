import { useMemo, type ReactNode } from "react";
import { enqueueMessage } from "./messageModalStore";

const normalizeActionMessage = (
  type: "success" | "error",
  message: ReactNode,
): ReactNode => {
  if (typeof message !== "string") return message;

  const normalized = message
    .toLowerCase()
    .replace(/[.,:;]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (type === "success") {
    if (/\b(save|saved|saving|create|created|add|added)\b/.test(normalized)) {
      return "Saved Successfully";
    }
    if (/\b(modify|modified|modifying|update|updated|updating)\b/.test(normalized)) {
      return "Modified Successfully";
    }
    if (/\b(delete|deleted|deleting)\b/.test(normalized)) {
      return "Deleted Successfully";
    }
    if (/\bun[\s-]*post(?:ed|ing)?\b/.test(normalized)) {
      return message;
    }
    if (/\b(post|posted|posting)\b/.test(normalized)) {
      return "Posted Successfully";
    }
    return message;
  }

  if (/^(not saved|save failed|failed to save)( try again)?$/.test(normalized)) {
    return "Not Saved. Try again";
  }
  if (
    /^(not modified|modify failed|failed to modify)( try again)?$/.test(
      normalized,
    )
  ) {
    return "Not Modified. Try again";
  }
  if (
    /^(not deleted|delete failed|failed to delete)( try again)?$/.test(
      normalized,
    )
  ) {
    return "Not Deleted. Try again";
  }
  if (
    /^(.*\bnot posted|post failed|failed to post|could not be posted)( try again)?$/.test(
      normalized,
    )
  ) {
    return "Not Posted. Try again";
  }
  return message;
};

// an explicit title from useMessageModal(title) wins; the DOM heading is only the fallback
// (a popup form sits on top of its list page, whose heading is always in the DOM)
const resolvePageTitle = (fallback?: string) =>
  fallback ||
  document
    .querySelector<HTMLElement>("[data-message-title], main header h1, main h1")
    ?.textContent?.trim();

export const useMessageModal = (title?: string) => {
  const notify = useMemo(
    () => ({
      success: (message: ReactNode, onClose?: () => void, modalTitle?: string) =>
        enqueueMessage(
          "success",
          normalizeActionMessage("success", message),
          modalTitle || resolvePageTitle(title),
          onClose,
        ),
      error: (message: ReactNode, onClose?: () => void) =>
        enqueueMessage(
          "error",
          normalizeActionMessage("error", message),
          resolvePageTitle(title),
          onClose,
        ),
      warning: (message: ReactNode, onClose?: () => void) =>
        enqueueMessage("warning", message, resolvePageTitle(title), onClose),
      info: (message: ReactNode, onClose?: () => void) =>
        enqueueMessage("info", message, resolvePageTitle(title), onClose),
    }),
    [title],
  );

  return { notify, dialog: null };
};
