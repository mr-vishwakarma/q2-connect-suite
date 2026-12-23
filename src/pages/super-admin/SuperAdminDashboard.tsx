import { useEffect, useState, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Building2,
  Users,
  DollarSign,
  TrendingUp,
  Activity,
  GitFork,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StatCardsSkeleton } from '@/components/ui/dashboard-skeleton';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api';
import { SuperAdminDashboardStats } from '@/types';
import { getErrorMessage } from '@/utils/errorHandling';
import { Link } from 'react-router-dom';

function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { name?: string; code?: string };
  return err.name === 'CanceledError' || err.name === 'AbortError' || err.code === 'ERR_CANCELED';
}

export default function SuperAdminDashboard() {
  const [stats, setStats] = useState<SuperAdminDashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchStats = useCallback(async (signal?: AbortSignal) => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const res = await api.get<{ success: boolean; data: SuperAdminDashboardStats }>(
        '/super-admin/analytics/dashboard',
        { signal }
      );
      if (signal?.aborted) return;
      if (res.data?.success && res.data.data) {
        setStats(res.data.data);
      } else {
        setLoadError('Unable to load platform metrics right now.');
      }
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) return;
      console.error('Failed to load dashboard stats:', error);
      setLoadError(getErrorMessage(error, 'Failed to load platform metrics.'));
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchStats(controller.signal);
    return () => controller.abort();
  }, [fetchStats]);

  const kpis = useMemo(() => [
    {
      title: 'Active Organizations',
      value: stats?.activeOrganizations ?? '--',
      subtitle: `${stats?.totalOrganizations || 0} Total Tenants`,
      icon: Building2,
      color: 'text-amber-500',
      bg: 'bg-amber-500/10 border-amber-500/20',
    },
    {
      title: 'Total Hostel Branches',
      value: stats?.totalHostels ?? '--',
      subtitle: 'Across all organizations',
      icon: GitFork,
      color: 'text-blue-500',
      bg: 'bg-blue-500/10 border-blue-500/20',
    },
    {
      title: 'Platform Students',
      value: stats?.totalStudents ?? '--',
      subtitle: `${stats?.totalRooms || 0} Total Rooms`,
      icon: Users,
      color: 'text-emerald-500',
      bg: 'bg-emerald-500/10 border-emerald-500/20',
    },
    {
      title: 'Monthly Recurring Revenue (MRR)',
      value: stats ? `₹${(stats.monthlyRecurringRevenue || 0).toLocaleString()}` : '--',
      subtitle: `ARR: ₹${((stats?.annualRecurringRevenue || 0) / 100000).toFixed(1)} Lakhs`,
      icon: DollarSign,
      color: 'text-purple-500',
      bg: 'bg-purple-500/10 border-purple-500/20',
    },
  ], [stats]);

  return (
    <div className="space-y-6">
      {/* Header with Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-foreground">SaaS Control Center</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">Real-time health, tenant growth, and platform revenue metrics.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Button variant="outline" size="sm" onClick={() => fetchStats()} disabled={isLoading} className="min-h-[40px] sm:min-h-0">
            <RefreshCw className={`w-4 h-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button asChild className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] bg-amber-500 hover:bg-amber-600 text-black font-semibold">
            <Link to="/super-admin/organizations">
              <Building2 className="w-4 h-4 mr-2" />
              Onboard Organization
            </Link>
          </Button>
        </div>
      </div>

      {loadError && stats && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchStats()} className="self-start sm:self-auto h-8 text-xs">
            Retry
          </Button>
        </div>
      )}

      {isLoading && !stats ? (
        <div className="space-y-6">
          <StatCardsSkeleton count={4} />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2 border-border/60">
              <CardHeader>
                <Skeleton className="h-5 w-48" />
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                  <Skeleton className="h-20 rounded-xl" />
                  <Skeleton className="h-20 rounded-xl" />
                  <Skeleton className="h-20 rounded-xl" />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                  <Skeleton className="h-9" />
                  <Skeleton className="h-9" />
                  <Skeleton className="h-9" />
                  <Skeleton className="h-9" />
                </div>
              </CardContent>
            </Card>
            <Card className="border-border/60">
              <CardHeader>
                <Skeleton className="h-5 w-36" />
              </CardHeader>
              <CardContent className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 rounded-lg" />
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : loadError && !stats ? (
        <Card className="border-destructive/30 bg-card">
          <CardContent className="p-8 sm:p-10 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
            <h2 className="text-base font-semibold text-foreground">Unable to load dashboard metrics</h2>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">{loadError}</p>
            <Button onClick={() => fetchStats()} size="sm" variant="outline">
              <RefreshCw className="w-4 h-4 mr-2" />
              Retry Metrics
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
      {/* KPI Cards Grid (1-col <380px, 2-col 380px–1023px, 4-col >=1024px) */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((kpi, index) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.title}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
              className="min-w-0"
            >
              <Card className="h-full border border-border/60 bg-card hover:border-amber-500/40 transition-colors shadow-sm">
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2 p-4 sm:p-6 sm:pb-2">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider leading-tight break-words min-w-0">
                    {kpi.title}
                  </span>
                  <div className={`p-2 rounded-xl border shrink-0 ${kpi.bg}`}>
                    <Icon className={`w-4 h-4 ${kpi.color}`} />
                  </div>
                </CardHeader>
                <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
                  <div className="text-xl sm:text-2xl font-bold text-foreground break-words">{kpi.value}</div>
                  <p className="text-xs text-muted-foreground mt-1 break-words">{kpi.subtitle}</p>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* Main Grid: Growth & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Platform Overview */}
        <Card className="lg:col-span-2 border-border/60">
          <CardHeader>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-500" />
              Platform Scale & Adoption
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
              <div className="p-3.5 sm:p-4 rounded-xl bg-secondary/50 border border-border/50">
                <span className="text-xs text-muted-foreground block">Trial Organizations</span>
                <span className="text-xl font-bold text-amber-400">{stats?.trialOrganizations ?? '--'}</span>
              </div>
              <div className="p-3.5 sm:p-4 rounded-xl bg-secondary/50 border border-border/50">
                <span className="text-xs text-muted-foreground block">Suspended Organizations</span>
                <span className="text-xl font-bold text-rose-400">{stats?.suspendedOrganizations ?? '--'}</span>
              </div>
              <div className="p-3.5 sm:p-4 rounded-xl bg-secondary/50 border border-border/50 min-[380px]:col-span-2 sm:col-span-1">
                <span className="text-xs text-muted-foreground block">Active Tenant Rate</span>
                <span className="text-xl font-bold text-emerald-400">
                  {stats && stats.totalOrganizations > 0
                    ? `${Math.round((stats.activeOrganizations / stats.totalOrganizations) * 100)}%`
                    : '--'}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-border/50">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase mb-3">Quick Navigation</h4>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-2">
                <Button variant="outline" size="sm" asChild className="justify-start min-h-[42px] sm:min-h-0">
                  <Link to="/super-admin/organizations">Organizations</Link>
                </Button>
                <Button variant="outline" size="sm" asChild className="justify-start min-h-[42px] sm:min-h-0">
                  <Link to="/super-admin/plans">Subscription Plans</Link>
                </Button>
                <Button variant="outline" size="sm" asChild className="justify-start min-h-[42px] sm:min-h-0">
                  <Link to="/super-admin/features">Feature Catalog</Link>
                </Button>
                <Button variant="outline" size="sm" asChild className="justify-start min-h-[42px] sm:min-h-0">
                  <Link to="/super-admin/audit-logs">Audit Logs</Link>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Live Audit / Activity Feed */}
        <Card className="border-border/60">
          <CardHeader>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <Activity className="w-4 h-4 text-purple-500" />
              Platform Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {stats?.recentActivity && stats.recentActivity.length > 0 ? (
                stats.recentActivity.slice(0, 6).map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="p-3 rounded-lg bg-secondary/30 border border-border/40 text-xs flex flex-col gap-1.5 min-w-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-semibold text-foreground break-words">{item.action}</span>
                      <Badge variant="outline" className="text-[11px] py-0 shrink-0">
                        {item.timestamp && !Number.isNaN(Date.parse(item.timestamp))
                          ? new Date(item.timestamp).toLocaleDateString()
                          : 'Recent'}
                      </Badge>
                    </div>
                    <span className="text-muted-foreground text-xs leading-relaxed break-words">{item.description}</span>
                  </div>
                ))
              ) : (
                <div className="text-center py-6 text-xs text-muted-foreground">No recent platform events recorded</div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
        </>
      )}
    </div>
  );
}
