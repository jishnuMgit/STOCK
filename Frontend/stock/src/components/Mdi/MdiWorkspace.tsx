import { memo, useEffect } from "react";
import AppRoutes from "../../routes/AppRoutes";
import DraggableWindow from "./DraggableWindow";
import { useWindowManager } from "./WindowContext";
import "./mdi.css";

/* Memoised on path: switching windows never re-renders the pages underneath. */
const WindowPage = memo(({ path }: { path: string }) => (
  <AppRoutes location={path} embedded />
));

/* Pages reuse element ids (btnSave...) and look them up with getElementById:
   prefer the match inside the active window. */
function usePreferActiveWindowIds(activeId: string | null) {
  useEffect(() => {
    const original = Document.prototype.getElementById;
    Document.prototype.getElementById = function (this: Document, id: string) {
      const found = original.call(this, id);
      if (!found || !activeId) return found;
      const win = document.querySelector(
        `[data-mdi-id="${CSS.escape(activeId)}"]`,
      );
      if (!win || win.contains(found)) return found;
      return win.querySelector(`[id="${CSS.escape(id)}"]`) ?? found;
    };
    return () => {
      Document.prototype.getElementById = original;
    };
  }, [activeId]);
}

export default function MdiWorkspace() {
  const mgr = useWindowManager();
  usePreferActiveWindowIds(mgr?.activeId ?? null);
  if (!mgr) return null;

  return (
    <div className="mdi-workspace">
      {mgr.windows.map((w) => (
        <DraggableWindow
          key={w.id}
          id={w.id}
          z={w.z}
          active={w.id === mgr.activeId}
          onActivate={mgr.activate}
        >
          <WindowPage path={w.path} />
        </DraggableWindow>
      ))}
    </div>
  );
}
