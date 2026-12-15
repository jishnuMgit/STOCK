import React, { useState } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import TopNav from "../TopNav/TopNav"; 
import SideNav from "../../pages/nav/SideNav";
import { useMenuTree } from "../../hooks/useMenuTree";
import { getMenuRoute } from "../../config/menuConfig";
import type { MenuNode } from "../../types/menu";
import { useMessageModal } from "../../hooks/useMessageModal";
import { WindowProvider } from "../Mdi/WindowProvider";
import { useWindowManager } from "../Mdi/WindowContext";
import MdiWorkspace from "../Mdi/MdiWorkspace";
import ProtectedRoute from "../../routes/ProtectedRoutes";

interface Section {
  parent: MenuNode; // main menu, e.g. Finance
  node: MenuNode; // clicked submenu, e.g. Transaction
}

export default function NavShell({ children }: { children: React.ReactNode }) {
  return (
    <WindowProvider>
      <Shell>{children}</Shell>
    </WindowProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const mdi = useWindowManager();
  const hasWindows = (mdi?.windows.length ?? 0) > 0;
  const showWindows = hasWindows && !mdi?.onDashboard;
  const { notify, dialog: messageDialog } = useMessageModal();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { menuTree, loading, error } = useMenuTree();

  const [section, setSection] = useState<Section | null>(null);

  // returns true if navigation actually happened
  const handleNavigate = (node: MenuNode): boolean => {
    const route = getMenuRoute(node);

    if (!route) {
      notify.info(`"${node.fmenucaption}" isn't available yet`);
      return false;
    }

    navigate(route);
    return true;
  };

  return (
    <div className="app-shell">
      {messageDialog}
      <TopNav
        menuTree={menuTree}
        loading={loading}
        error={error}
        activePath={pathname}
        activeSectionId={section?.node.fmenuid}
        onSelectSection={(parent, node) => setSection({ parent, node })}
        onNavigateLeaf={(node) => {
          // leaf picked from the top bar -> no sidebar needed
          if (handleNavigate(node)) setSection(null);
        }}
      />

      <div className="app-shell-body">
        {section && (
          <SideNav
            key={section.node.fmenuid} // remount => resets search + manual open/close
            parent={section.parent}
            root={section.node}
            activePath={pathname}
            onNavigate={handleNavigate}
            onClose={() => setSection(null)}
          />
        )}

        <main
          className="app-shell-main"
          style={showWindows ? { overflow: "hidden" } : undefined}
        >
          {/* every open page stays mounted as a window; while the dashboard
              is showing they are only hidden, so their data is kept */}
          {hasWindows && (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: showWindows ? undefined : "none",
              }}
            >
              <Routes>
                <Route element={<ProtectedRoute />}>
                  <Route path="*" element={<MdiWorkspace />} />
                </Route>
              </Routes>
            </div>
          )}
          {!showWindows && children}
        </main>
      </div>
    </div>
  );
}
