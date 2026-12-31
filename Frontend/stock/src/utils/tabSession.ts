import { clearLogin, hasStoredUser } from "./authStorage";

/* =========================================================
   TAB SESSION

   The login itself is the HTTP-only session cookie, checked by the server.
   This file only decides whether THIS TAB may use it:

   - sessionStorage keeps a mark while the tab is open (a reload keeps it, closing the tab loses it)
   - a tab without the mark may join only when another open tab is logged in
   - otherwise the old session is ended on the server and the Login page opens
========================================================= */

const TAB_KEY = "tabSession";
const JOIN_WAIT_MS = 300;

type TabMessage = "who" | "here" | "login" | "logout";

const channel =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("app-session");

const send = (message: TabMessage) => channel?.postMessage(message);
const hasTabSession = () => sessionStorage.getItem(TAB_KEY) !== null;

let ending = false; // this tab is already on its way to the Login page

export const revokeSession = () =>
  fetch(`${import.meta.env.VITE_API_URL}/auth/logout`, {
    method: "POST",
    credentials: "include",
  });

/* Chrome gives a reopened tab (Ctrl+Shift+T, "Continue where you left off") its old sessionStorage
   and cookies back. Such a load is "back_forward"; a normal reload is "reload". A tab that Chrome
   itself unloaded to save memory was never closed. */
const isReopenedTab = () => {
  const [navigation] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[];
  const wasDiscarded = (document as { wasDiscarded?: boolean }).wasDiscarded;

  return navigation?.type === "back_forward" && !wasDiscarded;
};

const askOtherTabs = () =>
  new Promise<boolean>((resolve) => {
    if (!channel) return resolve(false);

    const finish = (found: boolean) => {
      window.clearTimeout(timer);
      channel.removeEventListener("message", onMessage);
      resolve(found);
    };
    const onMessage = (event: MessageEvent<TabMessage>) => {
      if (event.data === "here") finish(true);
    };
    const timer = window.setTimeout(() => finish(false), JOIN_WAIT_MS);

    channel.addEventListener("message", onMessage);
    send("who");
  });

/* once per page load, before anything else is shown */
const prepare = async () => {
  if (isReopenedTab()) sessionStorage.removeItem(TAB_KEY);

  channel?.addEventListener("message", (event: MessageEvent<TabMessage>) => {
    if (event.data === "who" && hasTabSession()) send("here");

    // logged in from another tab: load again to use that login
    if (event.data === "login") window.location.reload();

    // logged out from another tab: that tab has already told the server
    if (event.data === "logout" && hasTabSession() && !ending) {
      ending = true;
      sessionStorage.removeItem(TAB_KEY);
      window.location.replace("/login");
    }
  });

  if (hasTabSession() || !hasStoredUser()) return;

  if (await askOtherTabs()) {
    sessionStorage.setItem(TAB_KEY, "1");
    return;
  }

  clearLogin();
  await revokeSession().catch(() => {}); // server not reachable: the idle time ends the session there
};

let prepared: Promise<void> | null = null;
export const prepareTab = () => (prepared ??= prepare());

/* after a successful login */
export const openTabSession = () => {
  sessionStorage.setItem(TAB_KEY, "1");
  send("login");
};

/* after a successful logout */
export const closeTabSession = () => {
  sessionStorage.removeItem(TAB_KEY);
  clearLogin();
  send("logout");
};

/* automatic logout: runs once, however many timers or requests ask for it */
export const endSession = async () => {
  if (ending) return;
  ending = true;

  await revokeSession().catch(() => {});
  closeTabSession();
  window.location.replace("/login");
};
