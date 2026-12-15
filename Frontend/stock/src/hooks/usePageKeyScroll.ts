import { useEffect } from "react";

/* =========================================================
   PAGE DOWN / PAGE UP SCROLL

   A text box ignores Page Down / Page Up (the browser scrolls the page only when
   no box has the cursor), so on a screen with a grid the page did not move while
   the cursor was in a cell. This scrolls the screen (the main area of the app,
   the one with the right scroll bar) by one screen height, wherever the cursor is.

   An open list (react-select, aria-expanded="true") keeps the keys: there they
   move through the options. Ctrl / Alt / Shift / Meta + Page Down are left alone.

   Usage:  usePageKeyScroll();
========================================================= */

export function usePageKeyScroll() {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "PageDown" && event.key !== "PageUp") return;
      if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      if (event.defaultPrevented) return;

      // an open list uses the key itself
      const target = event.target as HTMLElement | null;
      if (target?.closest('[aria-expanded="true"]')) return;

      const main = document.querySelector<HTMLElement>(".app-shell-main");
      if (!main || main.scrollHeight <= main.clientHeight) return;

      event.preventDefault();

      main.scrollBy({
        top: (event.key === "PageDown" ? 1 : -1) * Math.round(main.clientHeight * 0.9),
        behavior: "smooth",
      });
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
