import { useCallback } from "react";
import { useEnterAsTab } from "./useEnterAsTab";

/* =========================================================
   Enter key for Supplier Invoice / Supplier Credit Note,
   in the order of Receipt and Payment:

     line fields -> Amount -> Description -> next line's Account ID
     last line's Description -> Note -> Save / Modify

   Escape in a line goes to Note. Every other field moves on
   as useEnterAsTab does.
========================================================= */

const focusAtEnd = (id: string) => {
  const el = document.getElementById(id) as HTMLInputElement | null;
  el?.focus();
  el?.setSelectionRange(el.value.length, el.value.length);
};

export function useSupplierLineEnter(
  rows: { accountId: string; amountExclVat: string }[],
  warn: (message: string) => void,
  /* the line whose description the Description box shows */
  activeRow: number,
) {
  const enterAsTab = useEnterAsTab();

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      // already used, e.g. a lookup picking the highlighted option
      if (e.defaultPrevented) return;

      const target = e.target as HTMLElement;
      const line = /^(lkpAccountID|lkpAccountName|lkpCcID|lkpVatSlab|txtAmount)-(\d+)$/.exec(target.id);

      if (e.key === "Escape") {
        // an open list only closes
        if (!line || target.getAttribute("aria-expanded") === "true") return;
        e.preventDefault();
        focusAtEnd("txtNote");
        return;
      }

      if (e.key !== "Enter") return;

      if (line) {
        const [, field, index] = line;
        const i = Number(index);

        if (field === "lkpAccountID" && !rows[i]?.accountId.trim()) {
          e.preventDefault();
          warn("Account ID is required.");
          return;
        }

        if (field === "txtAmount") {
          e.preventDefault();
          if (!(Number(rows[i]?.amountExclVat) > 0)) {
            warn("Amt. Ex. VAT is required.");
            return;
          }
          focusAtEnd("txtDescription");
          return;
        }
      }

      if (target.id === "txtDescription") {
        e.preventDefault();
        const next = activeRow + 1;
        if (next < rows.length) document.getElementById(`lkpAccountID-${next}`)?.focus();
        else focusAtEnd("txtNote");
        return;
      }

      if (target.id === "txtNote") {
        e.preventDefault();
        (document.getElementById("btnSave") ?? document.getElementById("btnModify"))?.focus();
        return;
      }

      enterAsTab(e);
    },
    [rows, warn, activeRow, enterAsTab],
  );

  return { onKeyDown };
}
