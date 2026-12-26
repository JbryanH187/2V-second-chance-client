import { Navigate, Outlet, useLocation } from "react-router";
import { useUser } from "../auth/session";

/** Private routes. The real authorization is in the API; this only avoids showing screens that would 401. */
export function RequireAuth() {
  const user = useUser();
  const location = useLocation();
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/entrar?next=${next}`} replace />;
  }
  return <Outlet />;
}
