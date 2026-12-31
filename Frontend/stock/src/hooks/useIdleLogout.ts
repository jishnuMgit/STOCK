import { useEffect } from "react";
import { endSession } from "../utils/tabSession";

/* what the user does. "scroll" is not here because pages also scroll by themselves:
   a user's scroll arrives as wheel, touchmove, mousedown (scroll bar) or keydown */
const ACTIVITY_EVENTS = [
  "mousedown",
  "mousemove",
  "keydown",
  "wheel",
  "touchstart",
  "touchmove",
  "popstate", // browser Back / Forward
] as const;

const LAST_ACTIVITY_KEY = "lastActivityAt"; // shared, so a busy tab keeps the other tabs logged in
const CHECK_MS = 1000;
const RETRY_MS = 5000;

/* Logs out after `idleMs` without user activity, and tells the server about activity
   (about once a minute, only while the user is active) so that it keeps the session. */
export const useIdleLogout = (idleMs?: number, expiresInMs?: number) => {
  useEffect(() => {
    if (!idleMs || expiresInMs === undefined) return;

    const reportEveryMs = idleMs / 10;

    let lastActivity = Date.now(); // logging in, opening or reloading the page is activity
    let sharedActivity = 0; // last value written for the other tabs
    let serverActivity = lastActivity - (idleMs - Math.min(expiresInMs, idleMs)); // last one the server knows
    let sending = false;
    let nextTry = 0;
    let mousePosition = "";

    const share = () => {
      sharedActivity = lastActivity;
      localStorage.setItem(LAST_ACTIVITY_KEY, String(lastActivity));
    };

    const isIdle = () => {
      const otherTabs = Number(localStorage.getItem(LAST_ACTIVITY_KEY)) || 0;
      return Date.now() - Math.max(lastActivity, otherTabs) >= idleMs;
    };

    const report = async () => {
      const now = Date.now();
      if (
        sending ||
        now < nextTry ||
        lastActivity <= serverActivity ||
        now - serverActivity < reportEveryMs
      ) {
        return;
      }

      sending = true;
      const reported = lastActivity;

      try {
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/auth/activity`,
          {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idleMs: now - reported }),
          },
        );

        if (response.ok) {
          serverActivity = reported;
        } else if (response.status === 401 || response.status === 403) {
          void endSession(); // expired, logged out or the user was made idle
        } else {
          nextTry = Date.now() + RETRY_MS;
        }
      } catch {
        nextTry = Date.now() + RETRY_MS; // no connection: not a reason to log out
      } finally {
        sending = false;
      }
    };

    const check = () => {
      if (isIdle()) {
        void endSession();
        return;
      }
      if (lastActivity > sharedActivity) share();
      void report();
    };

    const onActivity = (event?: Event) => {
      if (event instanceof MouseEvent && event.type === "mousemove") {
        // the browser also sends mousemove when the page moves under a still mouse
        const position = `${event.screenX},${event.screenY}`;
        if (position === mousePosition) return;
        mousePosition = position;
      }

      // first move after the computer slept: the time is already over
      if (isIdle()) {
        void endSession();
        return;
      }

      lastActivity = Date.now();
      if (lastActivity - sharedActivity >= CHECK_MS) share();
      void report();
    };

    // a click into a print / PDF preview is only seen as the page losing the focus to its frame
    const onBlur = () => {
      if (document.activeElement instanceof HTMLIFrameElement) onActivity();
    };

    share();
    void report();

    const timer = window.setInterval(check, CHECK_MS);
    const options = { capture: true, passive: true };
    ACTIVITY_EVENTS.forEach((name) =>
      window.addEventListener(name, onActivity, options),
    );
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", check);

    return () => {
      window.clearInterval(timer);
      ACTIVITY_EVENTS.forEach((name) =>
        window.removeEventListener(name, onActivity, options),
      );
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", check);
    };
  }, [idleMs, expiresInMs]);
};
