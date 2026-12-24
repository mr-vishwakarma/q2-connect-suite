import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  GitFork,
  Layers,
  MousePointerClick,
  RefreshCw,
  Users,
  Zap,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import { StatCardsSkeleton } from '@/components/ui/dashboard-skeleton';
import { WidgetErrorBoundary } from '@/components/common/WidgetErrorBoundary';
import { useFeatureUsageSummary } from '@/hooks/useFeatureUsage';
import {
  featureUsageService,
  FeatureUsageByFeatureItem,
  FeatureUsageGranularity,
  FeatureUsagePreset,
} from '@/services/api/featureUsage.service';

export interface FeatureUsageDashboardProps {
  mode: 'tenant' | 'super-admin';
}

const PRESET_OPTIONS: { value: FeatureUsagePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'this_week', label: 'This Week' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'custom', label: 'Custom' },
];

const GRANULARITY_OPTIONS: { value: FeatureUsageGranularity; label: string }[] = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
];

const CHART_CONFIG: ChartConfig = {
  opens: {
    label: 'Opens',
    color: 'hsl(217 91% 60%)',
  },
  clicks: {
    label: 'Clicks',
    color: 'hsl(160 84% 39%)',
  },
  actions: {
    label: 'Actions',
    color: 'hsl(38 92% 50%)',
  },
};

type StatusFilter = 'all' | 'active' | 'unused' | 'disabled';

function formatShortDate(isoDateKey: string): string {
  if (!isoDateKey) return '';
  if (isoDateKey.length === 7) return isoDateKey; // YYYY-MM
  const parts = isoDateKey.split('-');
  if (parts.length !== 3) return isoDateKey;
  return `${parts[2]}/${parts[1]}`;
}

function StatusBadge({ status }: { status: FeatureUsageByFeatureItem['status'] }) {
  if (status === 'active') {
    return (
      <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-[11px]">
        Active
      </Badge>
    );
  }
  if (status === 'unused') {
    return (
      <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-500 text-[11px]">
        Enabled · Unused
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-border bg-secondary/60 text-muted-foreground text-[11px]">
      Disabled
    </Badge>
  );
}

export default function FeatureUsageDashboard({ mode }: FeatureUsageDashboardProps) {
  const [preset, setPreset] = useState<FeatureUsagePreset>('last_7_days');
  const [granularity, setGranularity] = useState<FeatureUsageGranularity>('day');
  const [customFrom, setCustomFrom] = useState<string>(() => {
    const d = new Date(Date.now() - 6 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [page, setPage] = useState<number>(1);
  const [isExporting, setIsExporting] = useState(false);

  const query = useMemo(
    () => ({
      preset,
      granularity,
      from: preset === 'custom' ? customFrom : undefined,
      to: preset === 'custom' ? customTo : undefined,
      page,
      limit: 10,
    }),
    [preset, granularity, customFrom, customTo, page]
  );

  const { data, isLoading, isError, error, refetch, isFetching } = useFeatureUsageSummary(query, {
    mode,
  });

  const categories = useMemo(() => {
    const set = new Set<string>();
    data?.byFeature.forEach((f) => set.add(f.category));
    return Array.from(set).sort();
  }, [data?.byFeature]);

  const filteredFeatures = useMemo(() => {
    if (!data?.byFeature) return [];
    return data.byFeature.filter((f) => {
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      return true;
    });
  }, [data?.byFeature, statusFilter, categoryFilter]);

  const handlePresetChange = (next: FeatureUsagePreset) => {
    setPreset(next);
    setPage(1);
    if (next === 'this_month' || next === 'last_30_days') {
      setGranularity('day');
    } else if (next === 'this_week' || next === 'last_7_days') {
      setGranularity('day');
    }
  };

  const handleExportCsv = async () => {
    if (mode !== 'super-admin') return;
    try {
      setIsExporting(true);
      const blob = await featureUsageService.downloadFeatureUsageCsv(query);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hosteliq_feature_usage_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success('Feature usage CSV exported.');
    } catch {
      toast.error('Failed to export feature usage CSV.');
    } finally {
      setIsExporting(false);
    }
  };

  const overview = data?.overview;
  const hostelRows = data?.byHostel?.items ?? [];
  const hostelPagination = data?.byHostel?.pagination;
  const orgRows = data?.byOrganization?.items ?? [];
  const orgPagination = data?.byOrganization?.pagination;

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <Card className="bg-card border-border">
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Date range presets">
              {PRESET_OPTIONS.map((opt) => (
                <Button
                  key={opt.value}
                  type="button"
                  size="sm"
                  variant={preset === opt.value ? 'default' : 'outline'}
                  className="h-8 text-xs"
                  onClick={() => handlePresetChange(opt.value)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-border bg-secondary/30 p-0.5" role="group" aria-label="Granularity">
                {GRANULARITY_OPTIONS.map((opt) => (
                  <Button
                    key={opt.value}
                    type="button"
                    size="sm"
                    variant={granularity === opt.value ? 'default' : 'ghost'}
                    className="h-7 px-3 text-xs"
                    onClick={() => setGranularity(opt.value)}
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() => void refetch()}
                disabled={isFetching}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
                Refresh
              </Button>

              {mode === 'super-admin' && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  onClick={() => void handleExportCsv()}
                  disabled={isExporting}
                >
                  <Download className="w-3.5 h-3.5" />
                  {isExporting ? 'Exporting...' : 'Export CSV'}
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border/60">
            {preset === 'custom' ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs text-muted-foreground flex items-center gap-1.5">
                  From
                  <Input
                    type="date"
                    value={customFrom}
                    max={customTo}
                    onChange={(e) => {
                      setCustomFrom(e.target.value);
                      setPage(1);
                    }}
                    className="h-8 w-auto text-xs"
                  />
                </label>
                <label className="text-xs text-muted-foreground flex items-center gap-1.5">
                  To
                  <Input
                    type="date"
                    value={customTo}
                    min={customFrom}
                    onChange={(e) => {
                      setCustomTo(e.target.value);
                      setPage(1);
                    }}
                    className="h-8 w-auto text-xs"
                  />
                </label>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <CalendarDays className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>
                  {overview?.range
                    ? `${overview.range.startDateKey} to ${overview.range.endDateKey}`
                    : 'Resolving calendar range...'}
                </span>
                {preset === 'this_week' && (
                  <Badge variant="outline" className="text-[10px] border-border">
                    Mon–Sun
                  </Badge>
                )}
              </div>
            )}

            <Badge variant="outline" className="self-start sm:self-auto text-[11px] font-mono border-border text-muted-foreground">
              TZ: {overview?.timezone || 'Asia/Kolkata'}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {isLoading && !data ? (
        <StatCardsSkeleton count={6} />
      ) : isError && !data ? (
        <Card className="bg-card border-destructive/30">
          <CardContent className="p-8 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
            <p className="text-sm font-medium text-foreground">Unable to load feature usage analytics</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {(error as Error)?.message || 'Please try again in a moment.'}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void refetch()} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            <Card className="bg-card border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-1.5 space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">Total Opens</CardTitle>
                <Eye className="w-4 h-4 text-blue-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums text-foreground">
                  {(overview?.totalOpens ?? 0).toLocaleString()}
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-1.5 space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">Total Clicks</CardTitle>
                <MousePointerClick className="w-4 h-4 text-emerald-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums text-foreground">
                  {(overview?.totalClicks ?? 0).toLocaleString()}
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-1.5 space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">Total Actions</CardTitle>
                <Zap className="w-4 h-4 text-amber-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums text-foreground">
                  {(overview?.totalActions ?? 0).toLocaleString()}
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-1.5 space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">Unique Users</CardTitle>
                <Users className="w-4 h-4 text-purple-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums text-foreground">
                  {(overview?.uniqueUsers ?? 0).toLocaleString()}
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-1.5 space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">Unique Sessions</CardTitle>
                <Activity className="w-4 h-4 text-cyan-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums text-foreground">
                  {(overview?.uniqueSessions ?? 0).toLocaleString()}
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardHeader className="flex flex-row items-center justify-between pb-1.5 space-y-0">
                <CardTitle className="text-xs font-medium text-muted-foreground">Unused Enabled</CardTitle>
                <Layers className="w-4 h-4 text-rose-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums text-foreground">
                  {(overview?.unusedEnabledFeatures ?? 0).toLocaleString()}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Trend Chart & Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <WidgetErrorBoundary title="Usage Trend">
              <Card className="bg-card border-border lg:col-span-2">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">
                    Feature Usage Trend ({granularity === 'week' ? 'Weekly' : granularity === 'month' ? 'Monthly' : 'Daily'})
                  </CardTitle>
                </CardHeader>
                <CardContent className="min-w-0">
                  {data?.trend && data.trend.length > 0 ? (
                    <ChartContainer config={CHART_CONFIG} className="h-[280px] w-full">
                      <BarChart data={data.trend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                        <CartesianGrid vertical={false} strokeDasharray="3 3" />
                        <XAxis
                          dataKey="label"
                          tickLine={false}
                          axisLine={false}
                          tickMargin={8}
                          tickFormatter={formatShortDate}
                        />
                        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36} />
                        <ChartTooltip content={<ChartTooltipContent />} />
                        <ChartLegend content={<ChartLegendContent />} />
                        <Bar dataKey="opens" stackId="usage" fill="var(--color-opens)" radius={[0, 0, 0, 0]} />
                        <Bar dataKey="clicks" stackId="usage" fill="var(--color-clicks)" radius={[0, 0, 0, 0]} />
                        <Bar dataKey="actions" stackId="usage" fill="var(--color-actions)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ChartContainer>
                  ) : (
                    <div className="h-[240px] flex items-center justify-center text-sm text-muted-foreground">
                      No usage events recorded in this period yet.
                    </div>
                  )}
                </CardContent>
              </Card>
            </WidgetErrorBoundary>

            <Card className="bg-card border-border">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Most vs Least Used</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-emerald-500 flex items-center gap-1 uppercase tracking-wider">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    Most Used
                  </p>
                  {data?.comparison.mostUsed.length ? (
                    data.comparison.mostUsed.map((item) => (
                      <div key={item.key} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-foreground truncate">{item.name}</span>
                        <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                          {item.totalEvents.toLocaleString()} ({item.sharePct}%)
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground">No active modules yet.</p>
                  )}
                </div>

                <div className="pt-3 border-t border-border/60 space-y-2">
                  <p className="text-xs font-medium text-amber-500 flex items-center gap-1 uppercase tracking-wider">
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    Least Used (Enabled)
                  </p>
                  {data?.comparison.leastUsed.length ? (
                    data.comparison.leastUsed.map((item) => (
                      <div key={item.key} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-foreground truncate">{item.name}</span>
                        <span className="font-mono tabular-nums text-muted-foreground shrink-0">
                          {item.totalEvents.toLocaleString()}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground">No enabled modules found.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Per-Feature Breakdown Table + Mobile Cards */}
          <Card className="bg-card border-border">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Feature Utilization Breakdown</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Distinguishes active modules, enabled-but-unused modules, and disabled modules.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'active', 'unused', 'disabled'] as StatusFilter[]).map((st) => (
                  <Button
                    key={st}
                    type="button"
                    size="sm"
                    variant={statusFilter === st ? 'default' : 'outline'}
                    className="h-7 px-2.5 text-[11px] capitalize"
                    onClick={() => setStatusFilter(st)}
                  >
                    {st}
                  </Button>
                ))}
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="h-7 rounded-md border border-border bg-background px-2 text-[11px] text-foreground"
                >
                  <option value="all">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>
            <CardContent>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-muted-foreground uppercase bg-secondary/40">
                    <tr>
                      <th className="px-4 py-3 rounded-l-lg">Module</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Opens</th>
                      <th className="px-4 py-3 text-right">Clicks</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right rounded-r-lg">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFeatures.map((feat) => (
                      <tr key={feat.key} className="border-b border-border/60 last:border-0 hover:bg-secondary/20 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">{feat.name}</div>
                          <div className="text-[11px] font-mono text-muted-foreground">{feat.key}</div>
                        </td>
                        <td className="px-4 py-3 capitalize text-xs text-muted-foreground">{feat.category}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={feat.status} />
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground">{feat.opens.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground">{feat.clicks.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground">{feat.actions.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">{feat.totalEvents.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-16 bg-secondary rounded-full h-1.5 overflow-hidden">
                              <div
                                className="bg-primary h-full rounded-full"
                                style={{ width: `${Math.min(100, feat.sharePct)}%` }}
                              />
                            </div>
                            <span className="text-xs font-mono tabular-nums text-muted-foreground w-10 text-right">
                              {feat.sharePct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredFeatures.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                          No modules match the selected filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {filteredFeatures.map((feat) => (
                  <div key={feat.key} className="rounded-xl border border-border p-3.5 space-y-2.5 bg-background/50">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-foreground break-words">{feat.name}</div>
                        <div className="text-[11px] font-mono text-muted-foreground break-all">{feat.key}</div>
                      </div>
                      <StatusBadge status={feat.status} />
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center pt-2 border-t border-border/50">
                      <div>
                        <p className="text-[10px] text-muted-foreground">Opens</p>
                        <p className="text-xs font-semibold tabular-nums">{feat.opens.toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Clicks</p>
                        <p className="text-xs font-semibold tabular-nums">{feat.clicks.toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Actions</p>
                        <p className="text-xs font-semibold tabular-nums">{feat.actions.toLocaleString()}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Share</p>
                        <p className="text-xs font-semibold tabular-nums">{feat.sharePct}%</p>
                      </div>
                    </div>
                  </div>
                ))}
                {filteredFeatures.length === 0 && (
                  <p className="text-center text-xs text-muted-foreground py-6">
                    No modules match the selected filters.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Super Admin Organization & Hostel Breakdown */}
          {mode === 'super-admin' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <Card className="bg-card border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-amber-500" />
                    Organization-wise Usage
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-muted-foreground uppercase bg-secondary/40">
                        <tr>
                          <th className="px-3 py-2 rounded-l-lg">Organization</th>
                          <th className="px-3 py-2 text-right">Modules</th>
                          <th className="px-3 py-2 text-right">Total Events</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orgRows.map((row) => (
                          <tr key={row.organizationId || 'platform'} className="border-b border-border/50 last:border-0">
                            <td className="px-3 py-2.5 font-medium text-foreground">{row.organizationName}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{row.activeFeatures}</td>
                            <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-foreground">
                              {row.totalEvents.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                        {orgRows.length === 0 && (
                          <tr>
                            <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">
                              No organization usage recorded in this window.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="sm:hidden space-y-2">
                    {orgRows.map((row) => (
                      <div key={row.organizationId || 'platform'} className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-xs">
                        <span className="font-medium text-foreground truncate">{row.organizationName}</span>
                        <span className="font-mono tabular-nums shrink-0">{row.totalEvents.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                  {orgPagination && orgPagination.totalPages > 1 && (
                    <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
                      <span>
                        Page {orgPagination.page} of {orgPagination.totalPages}
                      </span>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2"
                          disabled={page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2"
                          disabled={page >= orgPagination.totalPages}
                          onClick={() => setPage((p) => p + 1)}
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="bg-card border-border">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <GitFork className="w-4 h-4 text-blue-500" />
                    Hostel-wise Usage
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-muted-foreground uppercase bg-secondary/40">
                        <tr>
                          <th className="px-3 py-2 rounded-l-lg">Hostel Branch</th>
                          <th className="px-3 py-2 text-right">Modules</th>
                          <th className="px-3 py-2 text-right">Total Events</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hostelRows.map((row) => (
                          <tr key={`${row.organizationId || 'org'}-${row.hostelId || 'all'}`} className="border-b border-border/50 last:border-0">
                            <td className="px-3 py-2.5">
                              <span className="font-medium text-foreground">{row.hostelName}</span>
                              {row.hostelCode && (
                                <span className="ml-1.5 text-[10px] font-mono text-muted-foreground">({row.hostelCode})</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{row.activeFeatures}</td>
                            <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-foreground">
                              {row.totalEvents.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                        {hostelRows.length === 0 && (
                          <tr>
                            <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">
                              No hostel usage recorded in this window.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="sm:hidden space-y-2">
                    {hostelRows.map((row) => (
                      <div key={`${row.organizationId || 'org'}-${row.hostelId || 'all'}`} className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-xs">
                        <span className="font-medium text-foreground truncate">{row.hostelName}</span>
                        <span className="font-mono tabular-nums shrink-0">{row.totalEvents.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                  {hostelPagination && hostelPagination.totalPages > 1 && (
                    <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
                      <span>
                        Page {hostelPagination.page} of {hostelPagination.totalPages}
                      </span>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2"
                          disabled={page <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2"
                          disabled={page >= hostelPagination.totalPages}
                          onClick={() => setPage((p) => p + 1)}
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
