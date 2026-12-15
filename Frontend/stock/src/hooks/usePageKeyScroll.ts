import { useEffect } from "react";
import { useWindowActiveRef } from "../components/Mdi/WindowContext";

/* =========================================================
   PAGE DOWN / PAGE UP SCROLL

   A text box ignores Page Down / Page Up (the browser scrolls the page only when
   no box has the cursor), so on a screen with a grid the page did not move while
   the cursor was in a cell. This scrolls the screen (the main area of the app,
   the one with the right scroll bar) by one screen height, wherever the cursor is.

   The key is taken BEFORE the box under the cursor sees it (capture phase): the
   date box of MUI would otherwise use Page Down / Page Up to change the day by 5,
   and nothing would scroll. (Arrow Up / Down still change the date by 1.)

   An open list (react-select, aria-expanded="true") keeps the keys: there they
   move through the options. Ctrl / Alt / Shift / Meta + Page Down are left alone.

   Usage:  usePageKeyScroll();
========================================================= */

export function usePageKeyScroll() {
  const windowActive = useWindowActiveRef();
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!windowActive.current) return; // only the front MDI window reacts
      if (event.key !== "PageDown" && event.key !== "PageUp") return;
      if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;

      // an open list uses the key itself
      const target = event.target as HTMLElement | null;
      if (target?.closest('[aria-expanded="true"]')) return;

      const main = document.querySelector<HTMLElement>(".app-shell-main");
      if (!main || main.scrollHeight <= main.clientHeight) return;

      event.preventDefault();
      event.stopPropagation();

      main.scrollBy({
        top: (event.key === "PageDown" ? 1 : -1) * Math.round(main.clientHeight * 0.9),
        behavior: "smooth",
      });
    };

    window.addEventListener("keydown", handleKeyDown, true);

    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, []);
}
