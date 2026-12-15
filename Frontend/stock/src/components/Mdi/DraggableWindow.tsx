import {
  memo,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { WindowActiveContext, WindowIdContext } from "./WindowContext";

const KEEP_VISIBLE = 120; // px of the page header that must stay in the workspace

interface Props {
  id: string;
  z: number;
  active: boolean;
  onActivate: (id: string) => void;
  children: ReactNode;
}

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, v));

/* The page's own green header (not a modal's) is the window's title bar. */
function findTitleBar(root: HTMLElement): HTMLElement | null {
  for (const h of root.querySelectorAll<HTMLElement>("header")) {
    if (h.closest(".fixed")) continue;
    if (/bg-\[#[0-9a-f]{6}\]/i.test(h.className)) return h;
  }
  return null;
}

/*
 * The window is the same size as the workspace, so a page lays out exactly
 * as it always did (its own container decides its look). It is transparent
 * and lets clicks through (see mdi.css): the shared workspace owns the slate
 * background, and only the page's own card is the visible, draggable window.
 * This element adds no border, padding or fixed width; it only positions the
 * page (drag) and stacks it (z-index).
 */
function DraggableWindowBase({ id, z, active, onActivate, children }: Props) {
  const winRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const barEl = useRef<HTMLElement | null>(null);

  // the page header is the drag handle (pages are lazy-loaded -> observe)
  useEffect(() => {
    const root = winRef.current;
    if (!root) return;
    const run = () => {
      const bar = findTitleBar(root);
      if (!bar) return;
      if (!bar.dataset.mdiBar) {
        bar.dataset.mdiBar = "1";
        bar.style.cursor = "move";
        bar.style.userSelect = "none";
        bar.style.touchAction = "none";
      }
      barEl.current = bar;
    };
    run();
    const mo = new MutationObserver(run);
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  // x/y limits for the drag, so the page's title bar always stays reachable
  const drag = useRef<{
    px: number;
    py: number;
    x: number;
    y: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null>(null);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (e.button !== 0 || !t.closest("[data-mdi-bar]")) return;
    if (t.closest("button, input, select, a")) return;
    const ws = winRef.current?.parentElement;
    const bar = barEl.current;
    if (!ws || !bar) return;
    const w = ws.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    const baseLeft = b.left - w.left - pos.x; // bar position when not moved
    const baseTop = b.top - w.top - pos.y;
    drag.current = {
      px: e.clientX,
      py: e.clientY,
      x: pos.x,
      y: pos.y,
      minX: KEEP_VISIBLE - (baseLeft + b.width),
      maxX: ws.clientWidth - KEEP_VISIBLE - baseLeft,
      minY: -baseTop,
      maxY: ws.clientHeight - b.height - baseTop,
    };
    winRef.current?.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    setPos({
      x: clamp(d.x + e.clientX - d.px, d.minX, d.maxX),
      y: clamp(d.y + e.clientY - d.py, d.minY, d.maxY),
    });
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    winRef.current?.releasePointerCapture(e.pointerId);
  };

  return (
    <div
      ref={winRef}
      className={`mdi-window${active ? " mdi-active" : ""}`}
      data-mdi-id={id}
      style={{ left: pos.x, top: pos.y, zIndex: z }}
      onPointerDownCapture={() => {
        if (!active) onActivate(id);
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <WindowIdContext.Provider value={id}>
        <WindowActiveContext.Provider value={active}>
          {children}
        </WindowActiveContext.Provider>
      </WindowIdContext.Provider>
    </div>
  );
}

export default memo(DraggableWindowBase);
