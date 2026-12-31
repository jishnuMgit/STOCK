import { useEffect, useState } from "react";
import { BrowserRouter, useLocation } from "react-router-dom";

import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import NavShell from "./components/NavShell/NavShell";
import AppRoutes from "./routes/AppRoutes";
import MessageModalHost from "./components/common/MessageModalHost";
import { prepareTab } from "./utils/tabSession";
import "./App.css";

/* =========================================================
   LAYOUT
========================================================= */

function AppLayout() {
  const location = useLocation();
  const isLogin = location.pathname === "/login";

  return (
    <>
      {isLogin ? (
        <AppRoutes />
      ) : (
        <NavShell>
          <AppRoutes />
        </NavShell>
      )}

      <MessageModalHost />
      <ToastContainer
        position="top-right"
        autoClose={2000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        pauseOnHover
        draggable
      />
    </>
  );
}

/* =========================================================
   APP
========================================================= */

function App() {
  // a closed tab must not come back logged in: checked before any page or menu loads
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void prepareTab().then(() => setReady(true));
  }, []);

  if (!ready) return null;

  return (
    <BrowserRouter>
      <AppLayout />
    </BrowserRouter>
  );
}

export default App;
