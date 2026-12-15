import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  WindowManagerContext,
  normalizePath,
  type MdiWindow,
  type WindowManagerValue,
} from "./WindowContext";

interface State {
  list: MdiWindow[]; // opening order (stable DOM order)
  counter: number;
  slots: number;
}

// "/" redirects to the dashboards, which stay outside the MDI system
const isDashboardPath = (id: string) =>
  id === "/" || id.startsWith("/dashboard");

const isPagePath = (id: string) => id !== "/login" && !isDashboardPath(id);

const topOf = (list: MdiWindow[]) =>
  list.reduce<MdiWindow | null>((t, w) => (!t || w.z > t.z ? w : t), null);

function bringToFront(state: State, id: string): State {
  const top = topOf(state.list);
  if (!top || top.id === id) return state;
  const counter = state.counter + 1;
  return {
    ...state,
    counter,
    list: state.list.map((w) => (w.id === id ? { ...w, z: counter } : w)),
  };
}

function openOrFront(state: State, path: string): State {
  const id = normalizePath(path);
  if (state.list.some((w) => w.id === id)) return bringToFront(state, id);
  const counter = state.counter + 1;
  return {
    list: [...state.list, { id, path, z: counter, slot: state.slots }],
    counter,
    slots: state.slots + 1,
  };
}

/**
 * Sits between navigation and page rendering: every page URL the app
 * navigates to opens a window, or fronts the existing one (no duplicates).
 */
export function WindowProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const [state, setState] = useState<State>({ list: [], counter: 0, slots: 0 });
  const [seenPath, setSeenPath] = useState<string | null>(null);

  // URL -> windows, during render so a page never mounts twice
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (isPagePath(normalizePath(pathname))) {
      setState((s) => openOrFront(s, pathname));
    }
  }

  const topId = topOf(state.list)?.id ?? null;
  const current = normalizePath(pathname);
  // while the dashboard is showing, no window is in front
  const onDashboard = isDashboardPath(current);
  const activeId = onDashboard ? null : topId;

  const activate = useCallback(
    (id: string) => {
      setState((s) => bringToFront(s, id));
      const target = state.list.find((w) => w.id === id);
      if (target && current !== id) navigate(target.path);
    },
    [state.list, current, navigate],
  );

  const close = useCallback(
    (id: string) => {
      const remaining = state.list.filter((w) => w.id !== id);
      setState((s) => ({ ...s, list: s.list.filter((w) => w.id !== id) }));
      if (topId !== id) return;
      const next = topOf(remaining);
      navigate(next ? next.path : "/");
    },
    [state.list, topId, navigate],
  );

  const value = useMemo<WindowManagerValue>(
    () => ({ windows: state.list, activeId, onDashboard, activate, close }),
    [state.list, activeId, onDashboard, activate, close],
  );

  return (
    <WindowManagerContext.Provider value={value}>
      {children}
    </WindowManagerContext.Provider>
  );
}
