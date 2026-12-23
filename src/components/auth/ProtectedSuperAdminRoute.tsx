import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';

export function ProtectedSuperAdminRoute({ children }: { children: ReactNode }) {
  const { user, isSuperAdmin, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login?role=super_admin" replace />;
  }

  // Strictly require verified super admin privileges without email backdoors
  const hasSuperAdminAccess = Boolean(isSuperAdmin || user.isSuperAdmin || user.role === 'super_admin');

  if (!hasSuperAdminAccess) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
}
