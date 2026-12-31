import { useCallback } from "react";

/* =========================================================
   ENTER-AS-TAB

   Legacy VB-style data entry behavior: pressing Enter moves
   focus to the next field instead of doing nothing (these
   forms are plain <div>s, not <form>s, so Enter has no
   native effect otherwise).

   IMPORTANT: this must not hijack react-select's own Enter
   key handling (selecting a highlighted option while its
   menu is open). react-select calls preventDefault() on
   that keydown itself, so by checking e.defaultPrevented in
   the bubble phase (this handler sits on the outer wrapper,
   above every field), we only act when nothing already
   consumed the key.
========================================================= */

// tabindex="-1" means "not part of the keyboard flow" (e.g. a delete X or a
// read-only box) - Enter skips those, just like Tab does.
const FOCUSABLE_SELECTOR =
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

// A group of radio buttons is ONE stop, as it is for the Tab key: the chosen radio (the arrow keys
// move inside the group). A group with none chosen stops at its first radio.
const isRadioStop = (element: HTMLElement, container: HTMLElement) => {
  if (!(element instanceof HTMLInputElement) || element.type !== "radio") return true;

  if (element.checked) return true;

  const group = Array.from(
    container.querySelectorAll<HTMLInputElement>('input[type="radio"]')
  ).filter((radio) => radio.name === element.name);

  return !group.some((radio) => radio.checked) && group[0] === element;
};

// A date box (MUI DatePicker) holds more stops than the one the user types in: the box around its day / month / year, and the
// calendar button. Enter goes from the day part on to the next field, not to the calendar button (the month and year are typed
// in the same box, and are not stops: they have tabindex -1).
const isDatePickerExtra = (element: HTMLElement) =>
  element.classList.contains("MuiPickersSectionList-root") ||
  (element.tagName === "BUTTON" && !!element.closest(".MuiInputAdornment-root"));

export function useEnterAsTab() {
  return useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Enter") return;
    if (e.defaultPrevented) return;

    const target = e.target as HTMLElement;

    if (target.tagName === "TEXTAREA") return;

    // Enter on a button presses it (Print, Save ...): it must not be taken for "go on"
    if (target.tagName === "BUTTON") return;

    e.preventDefault();

    const container = e.currentTarget;

    const focusable = Array.from(
      container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ).filter(
      // :disabled is checked here too: a disabled dropdown input keeps its tabindex, so it matches the [tabindex] part of
      // the selector, and focus() on it does nothing (the cursor would stay where it is)
      (el) => !el.matches(":disabled") && el.offsetParent !== null && isRadioStop(el, container) && !isDatePickerExtra(el)
    );

    let currentIndex = focusable.indexOf(target);

    // the cursor is on a radio that is not the stop of its group (a dropdown's Enter moved to the first radio of the next group, while
    // another one is chosen): go on from the group's stop, as from the chosen one
    if (currentIndex === -1 && target instanceof HTMLInputElement && target.type === "radio") {
      currentIndex = focusable.findIndex((el) => el instanceof HTMLInputElement && el.type === "radio" && el.name === target.name);
    }

    if (currentIndex > -1 && currentIndex < focusable.length - 1) {
      focusable[currentIndex + 1].focus();
    }
  }, []);
}
