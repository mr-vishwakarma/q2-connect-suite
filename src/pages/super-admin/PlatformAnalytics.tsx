import { useEffect, useState, useCallback } from 'react';
import {
  TrendingUp,
  Building2,
  DollarSign,
  PieChart,
  Bed,
  RefreshCw,
  BarChart3,
  ArrowUpRight,
  AlertTriangle,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StatCardsSkeleton } from '@/components/ui/dashboard-skeleton';
import { Skeleton } from '@/components/ui/skeleton';
import FeatureUsageDashboard from '@/components/analytics/FeatureUsageDashboard';
import { api } from '@/lib/api';
import { DetailedAnalytics } from '@/types';
import { getErrorMessage } from '@/utils/errorHandling';
import { toast } from 'react-toastify';

function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { name?: string; code?: string };
  return err.name === 'CanceledError' || err.name === 'AbortError' || err.code === 'ERR_CANCELED';
}

export default function PlatformAnalytics() {
  const [data, setData] = useState<DetailedAnalytics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async (signal?: AbortSignal) => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const res = await api.get<{ success: boolean; data: DetailedAnalytics }>(
        '/super-admin/analytics/detailed',
        { signal }
      );
      if (signal?.aborted) return;
      if (res.data?.success && res.data.data) {
        setData(res.data.data);
      } else {
        setLoadError('Unable to load platform analytics right now.');
      }
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) return;
      console.error('Failed to load platform analytics:', error);
      const message = getErrorMessage(error, 'Failed to load platform analytics');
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
    void fetchAnalytics(controller.signal);
    return () => controller.abort();
  }, [fetchAnalytics]);

  const overview = data?.overview;
  const maxTrendMrr = Math.max(
    ...(data?.monthlyTrends?.map((item) => item.mrr) || [0]),
    overview?.mrr || 0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground">Platform Analytics &amp; Metrics</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">High-density SaaS business metrics, growth indicators, revenue ARR/MRR and capacity.</p>
        </div>
        <Button onClick={() => fetchAnalytics()} disabled={isLoading} variant="outline" size="sm" className="w-full sm:w-auto min-h-[42px] sm:min-h-0 shrink-0">
          <RefreshCw className={`w-4 h-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh Metrics
        </Button>
      </div>

      <Tabs defaultValue="revenue" className="space-y-6">
        <TabsList>
          <TabsTrigger value="revenue">Revenue &amp; Growth</TabsTrigger>
          <TabsTrigger value="feature-usage">Feature Usage</TabsTrigger>
        </TabsList>

        <TabsContent value="revenue" className="space-y-6">
      {loadError && data && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchAnalytics()} className="self-start sm:self-auto h-8 text-xs">
            Retry
          </Button>
        </div>
      )}

      {isLoading && !data ? (
        <div className="space-y-6">
          <StatCardsSkeleton count={4} />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="bg-card border-border lg:col-span-2">
              <CardHeader>
                <Skeleton className="h-5 w-60" />
              </CardHeader>
              <CardContent className="space-y-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-3 w-full rounded-full" />
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card className="bg-card border-border">
              <CardHeader>
                <Skeleton className="h-5 w-44" />
              </CardHeader>
              <CardContent className="space-y-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-2 w-full rounded-full" />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : loadError && !data ? (
        <Card className="bg-card border-destructive/30">
          <CardContent className="p-8 sm:p-10 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
            <h2 className="text-base font-semibold text-foreground">Unable to load platform analytics</h2>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">{loadError}</p>
            <Button onClick={() => fetchAnalytics()} size="sm" variant="outline">
              <RefreshCw className="w-4 h-4 mr-2" />
              Retry Metrics
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
      {/* Financial & Scale KPIs */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="bg-card/50 border-border/60">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Monthly Recurring (MRR)</p>
              <h3 className="text-2xl font-bold text-foreground mt-1">
                ₹{(overview?.mrr || 0).toLocaleString()}
              </h3>
              <p className="text-xs text-purple-400 font-medium mt-1 flex items-center">
                <ArrowUpRight className="w-3.5 h-3.5 mr-0.5" />
                ARR: ₹{((overview?.arr || 0) / 100000).toFixed(1)} Lakhs
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-500">
              <DollarSign className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border/60">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Average Revenue Per Tenant</p>
              <h3 className="text-2xl font-bold text-foreground mt-1">
                ₹{(overview?.arpu || 0).toLocaleString()}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">ARPU across active tenants</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500">
              <TrendingUp className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border/60">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Active Tenants</p>
              <h3 className="text-2xl font-bold text-foreground mt-1">{overview?.activeOrgs ?? '--'}</h3>
              <p className="text-xs text-amber-500 font-medium mt-1">
                {overview?.trialOrgs ?? 0} in trial / {overview?.totalOrgs ?? 0} total
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500">
              <Building2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border/60">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Global Occupancy Rate</p>
              <h3 className="text-2xl font-bold text-foreground mt-1">
                {overview ? `${overview.occupancyRate}%` : '--'}
              </h3>
              <p className="text-xs text-blue-400 font-medium mt-1">
                {overview?.totalOccupied ?? 0} / {overview?.totalCapacity ?? 0} Beds Occupied
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-500">
              <Bed className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Growth Trend */}
        <Card className="bg-card border-border lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-primary" />
              6-Month Platform Revenue & Growth Trend
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {data?.monthlyTrends?.map((item) => (
                <div key={item.month} className="space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-2 text-xs">
                    <span className="font-semibold text-foreground">{item.month}</span>
                    <span className="text-muted-foreground break-words">
                      {item.organizations} Orgs &bull; {item.students} Students &bull; ₹{item.mrr.toLocaleString()} MRR
                    </span>
                  </div>
                  <div className="w-full bg-secondary h-3 rounded-full overflow-hidden flex">
                    <div
                      className="bg-primary h-full transition-all duration-500"
                      style={{
                        width: `${maxTrendMrr > 0 ? Math.min(100, Math.max(0, (item.mrr / maxTrendMrr) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Plan Distribution */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <PieChart className="w-4 h-4 text-amber-500" />
              SaaS Plan Distribution
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {data?.planDistribution?.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">No plan data available</p>
            ) : (
              data?.planDistribution?.map((plan) => {
                const total = overview?.totalOrgs || 0;
                const percent = total > 0 ? Math.round((plan.count / total) * 100) : 0;
                return (
                  <div key={plan.name} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-foreground">{plan.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {plan.count} ({percent}%)
                      </span>
                    </div>
                    <div className="w-full bg-secondary h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-amber-500 h-full rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}

            <div className="pt-4 border-t border-border/60 text-xs text-muted-foreground space-y-1">
              <div className="flex justify-between">
                <span>Active Subscriptions:</span>
                <span className="font-semibold text-foreground">{overview?.activeSubCount ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span>Trial Subscriptions:</span>
                <span className="font-semibold text-foreground">{overview?.trialSubCount ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span>Past Due Subscriptions:</span>
                <span className="font-semibold text-red-400">{overview?.pastDueSubCount ?? 0}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
        </>
      )}
        </TabsContent>

        <TabsContent value="feature-usage" className="space-y-6">
          <FeatureUsageDashboard mode="super-admin" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
