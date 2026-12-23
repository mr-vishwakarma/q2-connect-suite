import { useEffect, useState, useCallback } from 'react';
import {
  ShieldAlert,
  Lock,
  Unlock,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  Globe,
  Key,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StatCardsSkeleton } from '@/components/ui/dashboard-skeleton';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { superAdminService } from '@/services/api/superAdmin.service';
import { SecurityOverview } from '@/types';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';

function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { name?: string; code?: string };
  return err.name === 'CanceledError' || err.name === 'AbortError' || err.code === 'ERR_CANCELED';
}

export default function SecurityCenter() {
  const [data, setData] = useState<SecurityOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchSecurityOverview = useCallback(async (signal?: AbortSignal) => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const res = await api.get<{ success: boolean; data: SecurityOverview }>(
        '/super-admin/security/overview',
        { signal }
      );
      if (signal?.aborted) return;
      if (res.data?.success && res.data.data) {
        setData(res.data.data);
      } else {
        setLoadError('Unable to load security overview right now.');
      }
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) return;
      console.error('Failed to load security overview:', error);
      const message = getErrorMessage(error, 'Failed to load security data');
      setLoadError(message);
      toast.error(message);
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchSecurityOverview(controller.signal);
    return () => controller.abort();
  }, [fetchSecurityOverview]);

  const handleUnlockUser = async (userId: string, userName: string) => {
    try {
      const res = await superAdminService.unlockSecurityUser(userId);
      if (res.success) {
        toast.success(`Account unlocked for "${userName}"`);
        fetchSecurityOverview();
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to unlock user'));
    }
  };

  const metrics = data?.metrics;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground">Security Command Center</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">Monitor platform security anomalies, brute-force lockouts, and administrative audit trails.</p>
        </div>
        <Button onClick={() => fetchSecurityOverview()} disabled={isLoading} variant="outline" size="sm" className="w-full sm:w-auto min-h-[42px] sm:min-h-0 shrink-0">
          <RefreshCw className={`w-4 h-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
          Scan &amp; Refresh
        </Button>
      </div>

      {loadError && data && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchSecurityOverview()} className="self-start sm:self-auto h-8 text-xs">
            Retry
          </Button>
        </div>
      )}

      {isLoading && !data ? (
        <div className="space-y-6">
          <StatCardsSkeleton count={4} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="bg-card border-border">
              <CardHeader>
                <Skeleton className="h-5 w-56" />
              </CardHeader>
              <CardContent className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 rounded-lg" />
                ))}
              </CardContent>
            </Card>
            <Card className="bg-card border-border">
              <CardHeader>
                <Skeleton className="h-5 w-56" />
              </CardHeader>
              <CardContent className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 rounded-lg" />
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : loadError && !data ? (
        <Card className="bg-card border-destructive/30">
          <CardContent className="p-8 sm:p-10 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
            <h2 className="text-base font-semibold text-foreground">Unable to load security overview</h2>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">{loadError}</p>
            <Button onClick={() => fetchSecurityOverview()} size="sm" variant="outline">
              <RefreshCw className="w-4 h-4 mr-2" />
              Retry Scan
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
      {/* Security KPIs */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="bg-card/50 border-border/60">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Locked Accounts</p>
              <h3 className="text-2xl font-bold text-foreground mt-1">
                {metrics?.lockedAccountsCount ?? 0}
              </h3>
              <p className="text-xs text-amber-500 font-medium mt-1">Brute-force protection</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
              <Lock className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border/60">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">High Risk Users</p>
              <h3 className="text-2xl font-bold text-foreground mt-1">
                {metrics?.highRiskUsersCount ?? 0}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">Multiple failed attempts</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border/60">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Super Admin Users</p>
              <h3 className="text-2xl font-bold text-foreground mt-1">
                {metrics?.activeSuperAdminsCount ?? 0}
              </h3>
              <p className="text-xs text-emerald-500 font-medium mt-1">Authoritative Root</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-500">
              <Key className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border/60">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Recent Privileged Actions</p>
              <h3 className="text-2xl font-bold text-foreground mt-1">
                {metrics?.recentCriticalEventsCount ?? 0}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">Last 24 hours</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-500">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Currently Locked Accounts */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-500" />
              Locked User Accounts (Action Required)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data?.lockedUsers?.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-60" />
                No accounts currently locked. Platform authentication is running cleanly.
              </div>
            ) : (
              <div className="space-y-3">
                {data?.lockedUsers?.map((u) => (
                  <div
                    key={u._id}
                    className="p-3.5 rounded-lg bg-secondary/30 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-foreground text-sm break-words">{u.name}</div>
                      <div className="text-xs text-muted-foreground break-all">{u.email}</div>
                      <div className="text-xs text-amber-400 mt-1">
                        Locked until: {new Date(u.lockUntil).toLocaleTimeString()} ({u.failedLoginAttempts} failed attempts)
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full sm:w-auto min-h-[40px] sm:min-h-0 shrink-0 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
                      onClick={() => handleUnlockUser(u._id, u.name)}
                    >
                      <Unlock className="w-3.5 h-3.5 mr-1" />
                      Unlock
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Critical Security Events */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-primary" />
              Recent Privileged & Security Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data?.securityEvents?.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                No recent security incidents logged.
              </div>
            ) : (
              <div className="space-y-3">
                {data?.securityEvents?.map((ev) => (
                  <div
                    key={ev._id}
                    className="p-3 rounded-lg bg-secondary/20 border border-border/50 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-semibold text-foreground break-words">
                        {ev.description || ev.action?.replace(/_/g, ' ')}
                      </span>
                      <span className="text-muted-foreground font-mono shrink-0">
                        {new Date(ev.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="text-muted-foreground flex items-center gap-2 flex-wrap">
                      <span>Actor: {ev.actorName || 'System / Admin'} {ev.actorRole ? `(${ev.actorRole})` : ''}</span>
                      <span>&bull;</span>
                      <span>Target: {ev.entityType}</span>
                      {ev.result && (
                        <Badge
                          variant="outline"
                          className={`text-[10px] px-1.5 py-0 h-4 ${
                            ev.result === 'SUCCESS'
                              ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                              : 'text-rose-400 border-rose-500/30 bg-rose-500/10'
                          }`}
                        >
                          {ev.result}
                        </Badge>
                      )}
                    </div>
                    {ev.ipAddress && (
                      <div className="text-muted-foreground font-mono text-[11px] flex items-center gap-1">
                        <Globe className="w-3 h-3 text-muted-foreground" />
                        IP: {ev.ipAddress}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
        </>
      )}
    </div>
  );
}
