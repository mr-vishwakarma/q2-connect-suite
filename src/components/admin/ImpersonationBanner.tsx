import { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { getAccessToken, setAuthTokens } from '@/lib/authTokenStore';
import { AuthContext } from '@/contexts/authContextInstance';

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2 || !parts[1]) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function getStoredOrgName(): string {
  try {
    const raw = sessionStorage.getItem('impersonation_org');
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { name?: string };
    return parsed?.name || '';
  } catch {
    return '';
  }
}

export function ImpersonationBanner() {
  const navigate = useNavigate();
  const auth = useContext(AuthContext);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      setIsImpersonating(false);
      return;
    }

    const payload = decodeJwtPayload(token);
    if (payload?.isImpersonating) {
      setIsImpersonating(true);
      const resolvedOrgName =
        (typeof payload.organizationName === 'string' && payload.organizationName) ||
        getStoredOrgName() ||
        'Tenant Organization';
      setOrgName(resolvedOrgName);
    } else {
      setIsImpersonating(false);
    }
  }, [auth?.user]);

  const handleExit = async () => {
    if (exiting) return;
    setExiting(true);

    const originalSuperToken = sessionStorage.getItem('superadmin_original_token');
    const originalRefresh = sessionStorage.getItem('superadmin_original_refresh');

    let restoredAccessToken: string | null = null;
    let restoredRefreshToken: string | null = originalRefresh;

    try {
      const res = await api.post('/auth/impersonation/exit');
      if (res.data?.accessToken) {
        restoredAccessToken = res.data.accessToken;
      } else if (res.data?.data?.accessToken) {
        restoredAccessToken = res.data.data.accessToken;
      } else if (res.data?.token) {
        restoredAccessToken = res.data.token;
      }
      if (res.data?.refreshToken) {
        restoredRefreshToken = res.data.refreshToken;
      }
    } catch {
      // Fallback to preserved super admin token in sessionStorage
    }

    const finalToken = restoredAccessToken || originalSuperToken;
    if (finalToken) {
      setAuthTokens(finalToken, restoredRefreshToken || null, false);
    }

    sessionStorage.removeItem('impersonation_active');
    sessionStorage.removeItem('impersonation_target');
    sessionStorage.removeItem('impersonation_org');
    sessionStorage.removeItem('superadmin_original_token');
    sessionStorage.removeItem('superadmin_original_refresh');

    setIsImpersonating(false);
    setExiting(false);

    try {
      await auth?.refreshProfile?.();
    } catch {
      // Ignore profile refresh errors on navigation
    }

    navigate('/super-admin/dashboard', { replace: true });
  };

  if (!isImpersonating) return null;

  return (
    <div className="bg-gradient-to-r from-amber-600 via-orange-600 to-amber-600 text-black px-4 py-2 text-xs font-semibold flex items-center justify-between shadow-md sticky top-0 z-50">
      <div className="flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 text-black animate-pulse" />
        <span>Super Admin Impersonation Session active for <strong>{orgName}</strong></span>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={exiting}
        onClick={handleExit}
        className="h-7 px-3 bg-black/20 hover:bg-black/40 text-black border-black/30 font-bold text-xs"
      >
        <LogOut className="w-3.5 h-3.5 mr-1" />
        Exit Impersonation
      </Button>
    </div>
  );
}
