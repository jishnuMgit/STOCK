import { createContext, useContext, useLayoutEffect, useRef } from "react";

/* MDI window manager: shared contexts + hooks (provider in WindowProvider.tsx) */

export interface MdiWindow {
  id: string; // normalised route path - the unique identity of a window
  path: string; // route path as first opened (used to render the page)
  z: number; // stacking order, highest = active
  slot: number; // cascade slot for the initial position
}

export interface WindowManagerValue {
  windows: MdiWindow[];
  activeId: string | null;
  onDashboard: boolean;
  activate: (id: string) => void;
  close: (id: string) => void;
}

export const WindowManagerContext = createContext<WindowManagerValue | null>(
  null,
);
export const WindowIdContext = createContext<string | null>(null);
export const WindowActiveContext = createContext<boolean>(true);

export function normalizePath(path: string): string {
  let p = path.trim().toLowerCase();
  if (!p.startsWith("/")) p = `/${p}`;
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p;
}

export function useWindowManager(): WindowManagerValue | null {
  return useContext(WindowManagerContext);
}

/** Closes the MDI window this component lives in; outside one, runs `fallback`. */
export function useCloseWindow(fallback?: () => void): () => void {
  const manager = useContext(WindowManagerContext);
  const id = useContext(WindowIdContext);
  return () => {
    if (manager && id) manager.close(id);
    else fallback?.();
  };
}

/** ref that is true while the enclosing window is the front one (true outside windows) */
export function useWindowActiveRef() {
  const active = useContext(WindowActiveContext);
  const ref = useRef(active);
  useLayoutEffect(() => {
    ref.current = active;
  }, [active]);
  return ref;
}
