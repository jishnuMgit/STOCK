import { useMemo, type ReactNode } from "react";
import { enqueueMessage } from "./messageModalStore";

export const useMessageModal = (title?: string) => {
  const notify = useMemo(
    () => ({
      success: (message: ReactNode, onClose?: () => void) => enqueueMessage("success", message, title, onClose),
      error: (message: ReactNode, onClose?: () => void) => enqueueMessage("error", message, title, onClose),
      warning: (message: ReactNode, onClose?: () => void) => enqueueMessage("warning", message, title, onClose),
      info: (message: ReactNode, onClose?: () => void) => enqueueMessage("info", message, title, onClose),
    }),
    [title],
  );

  return { notify, dialog: null };
};
