import { ReactNode, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

interface ProtectedAdminRouteProps {
  children: ReactNode;
}

export function ProtectedAdminRoute({ children }: ProtectedAdminRouteProps) {
  const { user, isAdmin, isWarden, isSuperAdmin, loading } = useAuth();
  const navigate = useNavigate();

  const isUserSuperAdmin = isSuperAdmin || user?.role === 'super_admin' || Boolean(user?.isSuperAdmin);
  const isAllowedAdminPortalUser = (isAdmin || isWarden || user?.role === 'warden') && !isUserSuperAdmin && user?.role !== 'student';

  useEffect(() => {
    if (!loading) {
      if (!user) {
        navigate("/login?role=admin", { replace: true });
      } else if (!isAllowedAdminPortalUser) {
        if (isUserSuperAdmin) {
          navigate("/super-admin/dashboard", { replace: true });
        } else {
          navigate("/unauthorized", { replace: true });
        }
      }
    }
  }, [user, isAllowedAdminPortalUser, isUserSuperAdmin, loading, navigate]);

  if (loading) return null;

  if (!user || !isAllowedAdminPortalUser) return null;

  return <>{children}</>;
}

interface AdminOnlyRouteProps {
  children: ReactNode;
}

export function AdminOnlyRoute({ children }: AdminOnlyRouteProps) {
  const { user, isAdmin, isSuperAdmin, loading } = useAuth();
  const navigate = useNavigate();

  const isAllowedFullAdmin = (isAdmin || user?.role === 'admin') && !isSuperAdmin && user?.role !== 'warden';

  useEffect(() => {
    if (!loading && user && !isAllowedFullAdmin) {
      navigate("/admin/dashboard", { replace: true });
    }
  }, [user, isAllowedFullAdmin, loading, navigate]);

  if (loading || !user || !isAllowedFullAdmin) return null;

  return <>{children}</>;
}
