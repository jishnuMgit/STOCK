import { useCallback, useRef } from "react";
import { useConfirmModal } from "./useConfirmModal";

/* What the page's copy handler reports back:
   "copied" / "failed" (it already showed its own message) or
   "exists"  = the target number is already used (nothing was changed). */
export type CopyOutcome = "copied" | "failed" | "exists";

/* Shared by the Receipt / Payment / Journal copy dialogs.
   First try without overwrite; if the number exists ask Yes / No and, on Yes,
   repeat the copy with overwrite. No leaves the copy dialog open and the data untouched. */
export const useCopyFlow = <V,>(
  onCopy: (
    values: V & { overwrite?: boolean },
  ) => Promise<CopyOutcome | void> | CopyOutcome | void,
  title: string,
) => {
  const { confirm, dialog } = useConfirmModal();
  const confirmingRef = useRef(false);

  const run = useCallback(
    async (values: V, documentNo: string) => {
      const first = await onCopy({ ...values, overwrite: false });
      if (first !== "exists") return;

      confirmingRef.current = true;
      let yes = false;
      try {
        yes = await confirm({
          title,
          message: `Document number ${documentNo} already exists. Do you want to overwrite this document?`,
          zIndex: 10010,
        });
      } finally {
        confirmingRef.current = false;
      }
      if (!yes) return;

      await onCopy({ ...values, overwrite: true });
    },
    [onCopy, confirm, title],
  );

  return { run, dialog, confirmingRef };
};
