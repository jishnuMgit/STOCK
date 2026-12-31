import { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { hasStoredUser, clearStoredUser } from "../utils/authStorage";

const ProtectedRoute = () => {
  const location = useLocation();
  const { user, loading, isAuthenticated } = useAuth();
  const sessionExpiresInMs = user?.sessionExpiresInMs;
  const stored = hasStoredUser();

  // Cookie expired/invalid but localStorage still there -> clear it
  useEffect(() => {
    if (!loading && stored && !isAuthenticated) clearStoredUser();
  }, [loading, stored, isAuthenticated]);

  // Session time is up -> refresh the page: the server refuses the expired token,
  // so the stored user is cleared (above) and the Login page opens.
  // The clock is compared every second so it also works after the computer sleeps.
  useEffect(() => {
    if (sessionExpiresInMs === undefined) return;

    const expiresAt = Date.now() + sessionExpiresInMs + 500;
    const timer = window.setInterval(() => {
      if (Date.now() < expiresAt) return;

      window.clearInterval(timer);
      window.location.reload();
    }, 1000);

    return () => window.clearInterval(timer);
  }, [sessionExpiresInMs]);

  if (!stored) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-600">
        Checking authentication...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
