import { ReactNode, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";

function RouteAuthLoader() {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
        <div className="h-2 w-24 rounded-full bg-muted animate-pulse" />
      </div>
    </div>
  );
}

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

  if (loading) return <RouteAuthLoader />;

  if (!user || !isAllowedAdminPortalUser) return <RouteAuthLoader />;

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

  if (loading) return <RouteAuthLoader />;
  if (!user || !isAllowedFullAdmin) return null;

  return <>{children}</>;
}

interface FeatureRouteProps {
  featureKey: string;
  children: ReactNode;
}

export function FeatureRoute({ featureKey, children }: FeatureRouteProps) {
  const { user, loading, hasFeature } = useAuth();
  const navigate = useNavigate();
  const allowed = hasFeature(featureKey);

  useEffect(() => {
    if (!loading && user && !allowed) {
      navigate("/admin/dashboard", { replace: true });
    }
  }, [user, loading, allowed, navigate]);

  if (loading) return <RouteAuthLoader />;
  if (!user || !allowed) return null;

  return <>{children}</>;
}
