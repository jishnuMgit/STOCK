import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

/* Administration pages: super admin session only (the APIs check it as well) */
const SuperAdminRoute = () => {
  const { loading, user } = useAuth();

  if (loading) return null;

  return user?.isSuperAdmin ? <Outlet /> : <Navigate to="/" replace />;
};

export default SuperAdminRoute;
