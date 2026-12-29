import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { dashboardService } from '@/services/api';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  MessageSquare,
  Lightbulb,
  ListChecks,
  ChevronRight,
  ChevronDown,
  BarChart2,
  Star,
  FileText,
  MessageSquareDiff,
  AlertCircle,
  RefreshCw,
  IndianRupee,
  Wallet,
  TrendingUp,
  ShieldCheck,
  Percent,
  Clock,
  EyeOff,
  LayoutGrid,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { WidgetErrorBoundary } from '@/components/common/WidgetErrorBoundary';
import { DashboardSkeleton } from '@/components/ui/dashboard-skeleton';
import { ADMIN_NAV_LINKS } from '@/components/admin/sidebar/adminNavLinks';
import { MASKED_FINANCIAL_VALUE, isWardenOnlyRole } from '@/utils/financialMask';

const WARDEN_MASKED_FINANCIAL_CARDS = [
  { key: 'thisMonthCollection', label: "This Month's Collection", icon: IndianRupee, accent: 'text-emerald-400', box: 'bg-emerald-500/10 border-emerald-500/20' },
  { key: 'totalCollection', label: 'Total Collection', icon: Wallet, accent: 'text-blue-400', box: 'bg-blue-500/10 border-blue-500/20' },
  { key: 'pendingFees', label: 'Pending Fees', icon: Clock, accent: 'text-amber-400', box: 'bg-amber-500/10 border-amber-500/20' },
  { key: 'outstandingAmount', label: 'Outstanding Amount', icon: AlertCircle, accent: 'text-rose-400', box: 'bg-rose-500/10 border-rose-500/20' },
  { key: 'securityDepositTotal', label: 'Security Deposit Total', icon: ShieldCheck, accent: 'text-violet-400', box: 'bg-violet-500/10 border-violet-500/20' },
  { key: 'monthlyRevenue', label: 'Monthly Revenue', icon: TrendingUp, accent: 'text-cyan-400', box: 'bg-cyan-500/10 border-cyan-500/20' },
  { key: 'collectionPercentage', label: 'Collection Percentage', icon: Percent, accent: 'text-emerald-400', box: 'bg-emerald-500/10 border-emerald-500/20' },
] as const;

const MASKED_FEE_CHART_SERIES = [
  { month: 'M1', level: 50 },
  { month: 'M2', level: 50 },
  { month: 'M3', level: 50 },
  { month: 'M4', level: 50 },
  { month: 'M5', level: 50 },
  { month: 'M6', level: 50 },
];

function MaskedFinancialTooltip({ active, label }: { active?: boolean; label?: string }) {
  if (!active) return null;
  return (
    <div className="rounded-lg border border-border bg-[#121622] px-2.5 py-1.5 text-[11px] text-white shadow-lg">
      <p className="text-zinc-400">{label || 'Period'}</p>
      <p className="font-bold text-white">Value: {MASKED_FINANCIAL_VALUE}</p>
    </div>
  );
}

interface DashboardStats {
  totalStudents: number;
  totalComplaints: number;
  totalSuggestions: number;
  studentsTrend?: string;
  complaintsTrend?: string;
  suggestionsTrend?: string;
}

interface RecentComplaint {
  _id: string;
  title: string;
  description: string;
  createdAt: string;
  category?: string;
  tag?: string;
  isNew?: boolean;
  room_no?: string;
}

interface RecentSuggestion {
  _id: string;
  title: string;
  description: string;
  createdAt: string;
}

export default function AdminDashboard() {
  const { user, profile, isAdmin, isWarden, hasFeature } = useAuth();
  const hasStaffAccess = isAdmin || isWarden;
  const isWardenOnly = isWardenOnlyRole(user, isAdmin, isWarden);
  const { selectedHostel, currentBranch, isLoading: hostelLoading } = useHostel();
  const navigate = useNavigate();

  const wardenOperationalModules = useMemo(() => {
    if (!isWardenOnly) return [];
    return ADMIN_NAV_LINKS.filter((link) => {
      if (link.to === '/admin/dashboard' || !link.allowWarden) return false;
      if (!('featureKey' in link) || !link.featureKey) return true;
      return hasFeature(link.featureKey);
    });
  }, [hasFeature, isWardenOnly]);

  const { data: dashboardData, isLoading, isError, refetch } = useQuery({
    queryKey: ['adminDashboard', selectedHostel],
    queryFn: async () => {
      const response = await dashboardService.getAdminDashboard({ hostel: selectedHostel });
      return response.data;
    },
    staleTime: 60 * 1000,
    enabled: !!(user && hasStaffAccess && !hostelLoading),
  });

  const dashboardDerived = useMemo(() => {
    const stats: DashboardStats = dashboardData?.stats || {
      totalStudents: 0,
      totalComplaints: 0,
      totalSuggestions: 0,
      studentsTrend: '+0%',
      complaintsTrend: '+0%',
      suggestionsTrend: '+0%',
    };
    const complaintsSummary = dashboardData?.complaintsSummary || { today: 0, thisWeek: 0, thisMonth: 0 };
    const recentComplaints: RecentComplaint[] = Array.isArray(dashboardData?.recentComplaints)
      ? dashboardData.recentComplaints
      : [];
    const recentSuggestions: RecentSuggestion[] = Array.isArray(dashboardData?.recentSuggestions)
      ? dashboardData.recentSuggestions
      : [];
    const complaintsData = Array.isArray(dashboardData?.complaintsData)
      ? dashboardData.complaintsData.map((item) => ({
          name: String(item?.name ?? item?.date ?? ''),
          value: Number(item?.value ?? item?.count ?? 0),
        }))
      : [];
    const allocation = dashboardData?.allocationDistribution || {
      total: stats.totalStudents || 0,
      allocated: stats.totalStudents || 0,
      pending: 0,
      vacant: 0,
    };
    const ratingSummary = dashboardData?.ratingSummary || { averageRating: 0, totalRatings: 0 };
    const totalAllocCapacity = (allocation.allocated + allocation.pending + allocation.vacant) || (stats.totalStudents || 1);
    const allocatedPct = totalAllocCapacity > 0 ? Math.round((allocation.allocated / totalAllocCapacity) * 100) : 0;
    const pendingPct = totalAllocCapacity > 0 ? Math.round((allocation.pending / totalAllocCapacity) * 100) : 0;
    const vacantPct = totalAllocCapacity > 0 ? Math.round((allocation.vacant / totalAllocCapacity) * 100) : 0;
    const donutData = [
      { name: 'Allocated', value: allocation.allocated || (stats.totalStudents ? stats.totalStudents : 1), color: '#3b82f6' },
      { name: 'Pending', value: allocation.pending || 0, color: '#a855f7' },
      { name: 'Vacant', value: allocation.vacant || 0, color: '#64748b' },
    ];
    return { stats, complaintsSummary, recentComplaints, recentSuggestions, complaintsData, allocation, ratingSummary, totalAllocCapacity, allocatedPct, pendingPct, vacantPct, donutData };
  }, [dashboardData]);

  const { stats, complaintsSummary, recentComplaints, recentSuggestions, complaintsData, allocation, ratingSummary, allocatedPct, pendingPct, vacantPct, donutData } = dashboardDerived;

  // Manager / Warden display name — recomputes only when profile/user changes
  const managerName = useMemo(
    () => profile?.name || user?.email?.split('@')[0] || (isWardenOnly ? 'Warden' : 'Manager'),
    [profile?.name, user?.email, isWardenOnly]
  );

  if ((hostelLoading || isLoading) && !dashboardData) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-3 sm:space-y-4 md:space-y-5 pb-8 max-w-7xl mx-auto">
      {isError && (
        <div className="bg-card border border-destructive/30 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-destructive">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">Could not refresh latest dashboard metrics. Showing last available data.</span>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => refetch()} className="h-7 px-2.5 text-xs shrink-0 gap-1">
            <RefreshCw className="w-3 h-3" />
            Retry
          </Button>
        </div>
      )}
      {/* 1. HERO BANNER - Compact size matching mobile screen */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-xl sm:rounded-2xl md:rounded-3xl border border-white/5 bg-gradient-to-r from-[#170e14] via-[#121622] to-[#14121a] p-3 sm:p-5 md:p-6 shadow-xl"
      >
        {/* Ambient Red Glow Aura */}
        <div className="pointer-events-none absolute -top-8 -left-8 w-44 sm:w-60 h-44 sm:h-60 rounded-full bg-red-600/15 blur-2xl sm:blur-3xl" />
        <div className="pointer-events-none absolute -bottom-8 right-10 w-48 sm:w-64 h-48 sm:h-64 rounded-full bg-red-600/20 blur-2xl sm:blur-3xl" />

        <div className="relative z-10 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left Text & Action */}
          <div className="flex-1 min-w-0 pr-1 sm:pr-4">
            <h1 className="text-base sm:text-xl md:text-2xl font-bold text-white tracking-tight leading-snug">
              Welcome back, <span className="text-red-500 font-extrabold">{managerName}</span>! 👋
            </h1>
            <p className="text-[11px] sm:text-xs md:text-sm text-zinc-400 mt-0.5 truncate">
              {hostelLoading && !currentBranch
                ? 'Loading branch details...'
                : `${isWardenOnly ? 'Warden' : 'Manager'}, ${currentBranch?.name?.trim() || selectedHostel || 'Branch not configured'}`}
            </p>
            <p className="text-[9px] sm:text-[11px] md:text-xs text-zinc-500 italic mt-1 line-clamp-1 sm:line-clamp-none">
              “A well-managed hostel builds brighter futures.”
            </p>
            <div className="mt-2.5 sm:mt-4">
              <Button
                asChild
                className="bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg sm:rounded-xl px-2.5 sm:px-4 py-1.5 sm:py-2.5 h-auto shadow-md sm:shadow-lg shadow-red-600/30 gap-1.5 transition-all text-[11px] sm:text-xs md:text-sm"
              >
                <Link to="/admin/leave-requests">
                  <ListChecks className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>View Leave Records</span>
                </Link>
              </Button>
            </div>
          </div>

          {/* Right Text & 3D Building artwork */}
          <div className="flex flex-col items-end shrink-0 pl-1">
            <div className="text-right mb-1 sm:mb-2">
              <p className="text-[8px] sm:text-[10px] md:text-xs text-zinc-400 uppercase tracking-wider font-medium">Manage Today</p>
              <p className="text-[10px] sm:text-xs md:text-sm font-bold text-white leading-tight">For a Better</p>
              <p className="text-[10px] sm:text-xs md:text-sm font-bold text-white leading-tight">Tomorrow</p>
              <div className="w-5 sm:w-8 h-[2px] bg-red-500 ml-auto mt-0.5 rounded-full" />
            </div>

            <div className="relative flex items-center justify-center w-24 h-20 sm:w-36 sm:h-32 md:w-44 md:h-36">
              {/* Central ambient red aura */}
              <div
                className="absolute inset-0 m-auto w-20 h-20 sm:w-32 sm:h-32 rounded-full pointer-events-none"
                style={{
                  background: 'radial-gradient(circle, rgba(239, 68, 68, 0.45) 0%, rgba(220, 38, 38, 0.2) 45%, transparent 75%)',
                  filter: 'blur(8px)',
                }}
              />
              <img
                src="/assets/hostel-3d-building.png"
                alt="Hostel 3D View"
                width={176}
                height={144}
                decoding="async"
                className="relative z-10 w-full h-full object-contain drop-shadow-[0_8px_16px_rgba(0,0,0,0.7)]"
                loading="eager"
              />
            </div>
          </div>
        </div>
      </motion.div>

      {/* 2. 3 METRIC STAT CARDS ROW (Maintains 3-column row on mobile) */}
      <WidgetErrorBoundary title="Dashboard Metrics">
      <div className="grid grid-cols-3 gap-2 sm:gap-3 md:gap-4">
        {/* Card 1: Total Students */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          onClick={() => navigate('/admin/students')}
          className="cursor-pointer group rounded-xl sm:rounded-2xl bg-card border border-border/50 p-2.5 sm:p-3.5 hover:border-blue-500/40 hover:bg-card/90 transition-all shadow-sm"
        >
          <div className="flex items-center justify-between mb-1.5">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
          </div>
          <p className="text-[10px] sm:text-xs text-muted-foreground font-medium truncate">Total Students</p>
          <p className="text-base sm:text-xl md:text-2xl font-extrabold text-blue-400 mt-0.5">
            {stats.totalStudents}
          </p>
          <div className="mt-1 flex items-center flex-wrap gap-0.5">
            <span className="text-[9px] sm:text-[11px] font-semibold text-emerald-400">
              ↑ {stats.studentsTrend || '+0%'}
            </span>
            <span className="text-[8px] sm:text-[9px] text-muted-foreground hidden sm:inline">from last month</span>
          </div>
        </motion.div>

        {/* Card 2: Total Complaints */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          onClick={() => navigate('/admin/complaints')}
          className="cursor-pointer group rounded-xl sm:rounded-2xl bg-card border border-border/50 p-2.5 sm:p-3.5 hover:border-amber-500/40 hover:bg-card/90 transition-all shadow-sm"
        >
          <div className="flex items-center justify-between mb-1.5">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <MessageSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
          </div>
          <p className="text-[10px] sm:text-xs text-muted-foreground font-medium truncate">Total Complaints</p>
          <p className="text-base sm:text-xl md:text-2xl font-extrabold text-amber-400 mt-0.5">
            {stats.totalComplaints}
          </p>
          <div className="mt-1 flex items-center flex-wrap gap-0.5">
            <span className="text-[9px] sm:text-[11px] font-semibold text-emerald-400">
              ↓ {stats.complaintsTrend || '-50%'}
            </span>
            <span className="text-[8px] sm:text-[9px] text-muted-foreground hidden sm:inline">from last month</span>
          </div>
        </motion.div>

        {/* Card 3: Total Suggestions */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          onClick={() => navigate('/admin/suggestions')}
          className="cursor-pointer group rounded-xl sm:rounded-2xl bg-card border border-border/50 p-2.5 sm:p-3.5 hover:border-emerald-500/40 hover:bg-card/90 transition-all shadow-sm"
        >
          <div className="flex items-center justify-between mb-1.5">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Lightbulb className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-muted-foreground group-hover:text-foreground transition-colors" />
          </div>
          <p className="text-[10px] sm:text-xs text-muted-foreground font-medium truncate">Total Suggestions</p>
          <p className="text-base sm:text-xl md:text-2xl font-extrabold text-emerald-400 mt-0.5">
            {stats.totalSuggestions}
          </p>
          <div className="mt-1 flex items-center flex-wrap gap-0.5">
            <span className="text-[9px] sm:text-[11px] font-semibold text-muted-foreground">
              {stats.suggestionsTrend || '+0%'}
            </span>
            <span className="text-[8px] sm:text-[9px] text-muted-foreground hidden sm:inline">from last month</span>
          </div>
        </motion.div>
      </div>
      </WidgetErrorBoundary>

      {/* 3. ROW 2: NEW COMPLAINTS + DAILY COMPLAINTS (2-Column Row on Mobile!) */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:gap-4">
        {/* NEW COMPLAINTS CARD */}
        <WidgetErrorBoundary title="New Complaints">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="h-full flex flex-col"
        >
          <Card className="rounded-xl sm:rounded-2xl border-border/50 bg-card flex flex-col h-full shadow-sm overflow-hidden">
            <CardHeader className="p-2.5 sm:p-3.5 pb-2 flex flex-row items-center justify-between space-y-0">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500 shrink-0">
                  <FileText className="w-3.5 h-3.5" />
                </div>
                <CardTitle className="text-xs sm:text-sm md:text-base font-bold text-foreground truncate">
                  New Complaints
                </CardTitle>
              </div>
              <Link
                to="/admin/complaints"
                className="text-[9px] sm:text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5 font-medium transition-colors shrink-0"
              >
                <span>View All</span>
                <ChevronRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </Link>
            </CardHeader>

            <CardContent className="p-2.5 sm:p-3.5 pt-0 flex-1 flex flex-col justify-between space-y-2">
              {/* Complaints List (Limited to 2 items on mobile for compact fit) */}
              <div className="space-y-1.5 flex-1 overflow-y-auto max-h-[140px]">
                {recentComplaints.length > 0 ? (
                  recentComplaints.map((item) => (
                    <div
                      key={item._id}
                      onClick={() => navigate('/admin/complaints')}
                      className="p-2 rounded-lg bg-secondary/30 hover:bg-secondary/60 border border-border/40 transition-all cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] sm:text-xs font-semibold text-foreground truncate">
                          {item.title}
                        </span>
                        <span className="text-[8px] sm:text-[10px] px-1.5 py-0.5 rounded bg-red-500/10 text-red-400 font-medium shrink-0">
                          {item.category || 'General'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[9px] sm:text-[10px] text-muted-foreground mt-0.5">
                        <span>Room {item.room_no || 'N/A'}</span>
                        <span className="text-[8px] sm:text-[9px] px-1 py-0.2 rounded bg-secondary text-foreground/70">
                          {item.tag || item.category || 'Room'}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="py-6 text-center text-muted-foreground text-[10px] sm:text-xs">
                    <p>No recent complaints logged.</p>
                  </div>
                )}
              </div>

              {/* Footer Button: Manage Complaints */}
              <div className="mt-auto space-y-1.5">
                <Link
                  to="/admin/complaints"
                  className="w-full py-1.5 sm:py-2 px-2.5 sm:px-3 bg-secondary/40 hover:bg-secondary/80 border border-border/50 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-medium flex items-center justify-between transition-colors text-foreground"
                >
                  <span className="truncate">Manage Complaints</span>
                  <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-muted-foreground shrink-0" />
                </Link>
                <Link
                  to="/admin/complaints?tab=community"
                  className="w-full py-1 px-2.5 sm:px-3 bg-primary/10 hover:bg-primary/20 border border-primary/25 rounded-lg text-[9px] sm:text-[11px] font-semibold flex items-center justify-between transition-colors text-primary"
                >
                  <span className="truncate">Community Issues Board</span>
                  <ChevronRight className="w-3 h-3 shrink-0" />
                </Link>
              </div>
            </CardContent>
          </Card>
        </motion.div>
        </WidgetErrorBoundary>

        {/* DAILY COMPLAINTS CHART CARD */}
        <WidgetErrorBoundary title="Daily Complaints Chart">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="h-full flex flex-col"
        >
          <Card className="rounded-xl sm:rounded-2xl border-border/50 bg-card flex flex-col h-full shadow-sm overflow-hidden">
            <CardHeader className="p-2.5 sm:p-3.5 pb-1 flex flex-row items-center justify-between space-y-0">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500 shrink-0">
                  <BarChart2 className="w-3.5 h-3.5" />
                </div>
                <CardTitle className="text-xs sm:text-sm md:text-base font-bold text-foreground truncate">
                  Daily Complaints
                </CardTitle>
              </div>
              <div className="flex items-center gap-0.5 text-[8px] sm:text-[10px] md:text-xs text-muted-foreground bg-secondary/50 border border-border/50 px-1.5 py-0.5 sm:px-2 rounded-md shrink-0">
                <span>Last 7 Days</span>
                <ChevronDown className="w-2.5 h-2.5" />
              </div>
            </CardHeader>

            <CardContent className="p-2.5 sm:p-3.5 pt-0 flex-1 flex flex-col justify-between">
              {/* Glowing Red Curve Chart */}
              <div className="h-[105px] sm:h-[135px] w-full min-w-0 pt-1">
                <ResponsiveContainer width="100%" height={122} minWidth={0}>
                  <AreaChart data={complaintsData} margin={{ top: 5, right: 4, left: -32, bottom: 0 }}>
                    <defs>
                      <linearGradient id="complaintRedGlow" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#ef4444" stopOpacity={0.4} />
                        <stop offset="90%" stopColor="#ef4444" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="name"
                      stroke="hsl(var(--muted-foreground))"
                      fontSize={8}
                      tickLine={false}
                      axisLine={{ stroke: 'hsl(var(--border) / 0.4)' }}
                    />
                    <YAxis
                      stroke="hsl(var(--muted-foreground))"
                      fontSize={8}
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#121622',
                        border: '1px solid rgba(239,68,68,0.3)',
                        borderRadius: '8px',
                        color: '#fff',
                        fontSize: '10px',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                        padding: '4px 8px',
                      }}
                      itemStyle={{ color: '#ef4444' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#ef4444"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#complaintRedGlow)"
                      dot={{ r: 2.5, fill: '#ef4444', stroke: '#ff0033', strokeWidth: 1 }}
                      activeDot={{ r: 4, fill: '#ef4444', stroke: '#fff', strokeWidth: 1.5 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Bottom 3 Summary Boxes (Today / This Week / This Month) */}
              <div className="grid grid-cols-3 gap-1 sm:gap-1.5 mt-2 pt-1.5 border-t border-border/30">
                <div className="bg-[#111622] border border-border/40 rounded-lg py-1 px-0.5 text-center">
                  <p className="text-[11px] sm:text-sm font-bold text-white leading-tight">
                    {complaintsSummary.today}
                  </p>
                  <p className="text-[7px] sm:text-[9px] text-zinc-400 mt-0.5">Today</p>
                </div>
                <div className="bg-[#111622] border border-border/40 rounded-lg py-1 px-0.5 text-center">
                  <p className="text-[11px] sm:text-sm font-bold text-white leading-tight">
                    {complaintsSummary.thisWeek}
                  </p>
                  <p className="text-[7px] sm:text-[9px] text-zinc-400 mt-0.5 truncate">This Week</p>
                </div>
                <div className="bg-[#111622] border border-border/40 rounded-lg py-1 px-0.5 text-center">
                  <p className="text-[11px] sm:text-sm font-bold text-white leading-tight">
                    {complaintsSummary.thisMonth}
                  </p>
                  <p className="text-[7px] sm:text-[9px] text-zinc-400 mt-0.5 truncate">This Month</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
        </WidgetErrorBoundary>
      </div>

      {/* 4. ROW 3: DISTRIBUTION + NEW SUGGESTIONS (2-Column Row on Mobile!) */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:gap-4">
        {/* DISTRIBUTION CARD */}
        <WidgetErrorBoundary title="Student Distribution">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="h-full flex flex-col"
        >
          <Card className="rounded-xl sm:rounded-2xl border-border/50 bg-card flex flex-col h-full shadow-sm overflow-hidden">
            <CardHeader className="p-2.5 sm:p-3.5 pb-2 flex flex-row items-center justify-between space-y-0">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500 shrink-0">
                  <Users className="w-3.5 h-3.5" />
                </div>
                <CardTitle className="text-xs sm:text-sm md:text-base font-bold text-foreground truncate">
                  Distribution
                </CardTitle>
              </div>
              <div className="flex items-center gap-0.5 text-[8px] sm:text-[10px] md:text-xs text-muted-foreground bg-secondary/50 border border-border/50 px-1.5 py-0.5 sm:px-2 rounded-md shrink-0">
                <span>Students</span>
                <ChevronDown className="w-2.5 h-2.5" />
              </div>
            </CardHeader>

            <CardContent className="p-2.5 sm:p-3.5 pt-0 flex-1 flex flex-col sm:flex-row items-center justify-between gap-2">
              {/* Donut Chart with Center Text */}
              <div className="relative w-[95px] h-[95px] sm:w-[125px] sm:h-[125px] min-w-[95px] shrink-0 flex items-center justify-center mx-auto sm:mx-0">
                <ResponsiveContainer width={115} height={115}>
                  <PieChart>
                    <Pie
                      data={donutData}
                      cx="50%"
                      cy="50%"
                      innerRadius={30}
                      outerRadius={45}
                      paddingAngle={3}
                      dataKey="value"
                      stroke="none"
                    >
                      {donutData.map((entry, index) => (
                        <Cell key={`donut-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                {/* Center Content */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-sm sm:text-base font-extrabold text-foreground leading-tight">
                    {allocation.total || stats.totalStudents}
                  </span>
                  <span className="text-[8px] sm:text-[10px] text-muted-foreground font-medium">Total</span>
                </div>
              </div>

              {/* Legend with percentages */}
              <div className="w-full sm:flex-1 space-y-1 sm:space-y-1.5 sm:pr-1">
                <div className="flex items-center justify-between text-[9px] sm:text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                    <span className="text-muted-foreground">Allocated</span>
                  </div>
                  <span className="font-bold text-foreground">
                    {allocation.allocated} ({allocatedPct}%)
                  </span>
                </div>

                <div className="flex items-center justify-between text-[9px] sm:text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0" />
                    <span className="text-muted-foreground">Pending</span>
                  </div>
                  <span className="font-bold text-foreground">
                    {allocation.pending} ({pendingPct}%)
                  </span>
                </div>

                <div className="flex items-center justify-between text-[9px] sm:text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-500 shrink-0" />
                    <span className="text-muted-foreground">Vacant</span>
                  </div>
                  <span className="font-bold text-foreground">
                    {allocation.vacant} ({vacantPct}%)
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
        </WidgetErrorBoundary>

        {/* NEW SUGGESTIONS CARD */}
        <WidgetErrorBoundary title="New Suggestions">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="h-full flex flex-col"
        >
          <Card className="rounded-xl sm:rounded-2xl border-border/50 bg-card flex flex-col h-full shadow-sm overflow-hidden">
            <CardHeader className="p-2.5 sm:p-3.5 pb-2 flex flex-row items-center justify-between space-y-0">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                  <Lightbulb className="w-3.5 h-3.5" />
                </div>
                <CardTitle className="text-xs sm:text-sm md:text-base font-bold text-foreground truncate">
                  New Suggestions
                </CardTitle>
              </div>
              <Link
                to="/admin/suggestions"
                className="text-[9px] sm:text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5 font-medium transition-colors shrink-0"
              >
                <span>View All</span>
                <ChevronRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </Link>
            </CardHeader>

            <CardContent className="p-2.5 sm:p-3.5 pt-0 flex-1 flex flex-col justify-between space-y-2">
              {recentSuggestions.length > 0 ? (
                <div className="space-y-1.5 flex-1 overflow-y-auto max-h-[140px]">
                  {recentSuggestions.map((item) => (
                    <div
                      key={item._id}
                      onClick={() => navigate('/admin/suggestions')}
                      className="p-2 rounded-lg bg-secondary/30 hover:bg-secondary/60 border border-border/40 transition-all cursor-pointer"
                    >
                      <p className="text-[11px] sm:text-xs font-semibold text-foreground truncate">{item.title}</p>
                      <p className="text-[9px] sm:text-[10px] text-muted-foreground line-clamp-1">{item.description}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-4 sm:py-6 text-center">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-secondary/40 border border-border/40 flex items-center justify-center text-muted-foreground/60 mb-1.5">
                    <MessageSquareDiff className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <p className="text-[11px] sm:text-xs font-semibold text-foreground">No recent suggestions</p>
                  <p className="text-[8px] sm:text-[10px] text-muted-foreground mt-0.5 px-1">
                    Suggestions from students will appear here.
                  </p>
                </div>
              )}

              {/* Footer Button: Manage Suggestions */}
              <Link
                to="/admin/suggestions"
                className="w-full mt-auto py-1.5 sm:py-2 px-2.5 sm:px-3 bg-secondary/40 hover:bg-secondary/80 border border-border/50 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-medium flex items-center justify-between transition-colors text-foreground"
              >
                <span className="truncate">Manage Suggestions</span>
                <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-muted-foreground shrink-0" />
              </Link>
            </CardContent>
          </Card>
        </motion.div>
        </WidgetErrorBoundary>
      </div>

      {/* 5. ROW 4: MENU RATINGS OVERVIEW CARD */}
      <WidgetErrorBoundary title="Menu Ratings Overview">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.45 }}
      >
        <Card className="rounded-xl sm:rounded-2xl border-border/50 bg-card shadow-sm">
          <CardHeader className="p-3 sm:p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 fill-amber-500 shrink-0" />
              <CardTitle className="text-xs sm:text-sm md:text-base font-bold text-foreground">
                Menu Ratings Overview
              </CardTitle>
            </div>
            {!isWardenOnly && (
              <Link
                to="/admin/analytics"
                className="text-[10px] sm:text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5 font-medium transition-colors"
              >
                <span>View Details</span>
                <ChevronRight className="w-3 h-3" />
              </Link>
            )}
          </CardHeader>

          <CardContent className="p-3 sm:p-4 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 items-center">
              {/* Left: Score & Stars */}
              <div className="space-y-0.5 sm:space-y-1 sm:pr-4 sm:border-r border-border/30">
                <p className="text-xl sm:text-2xl md:text-3xl font-extrabold text-foreground">
                  {ratingSummary.averageRating || 0}
                </p>
                <p className="text-[10px] sm:text-xs text-muted-foreground font-medium">Average Rating</p>
                <div className="flex items-center gap-1 pt-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
                        s <= Math.round(ratingSummary.averageRating || 0)
                          ? 'text-amber-500 fill-amber-500'
                          : 'text-zinc-600'
                      }`}
                    />
                  ))}
                  <span className="text-[10px] sm:text-xs text-muted-foreground ml-1">
                    ({ratingSummary.totalRatings || 0} ratings)
                  </span>
                </div>
              </div>

              {/* Right: Message or Status */}
              <div className="flex items-center gap-2.5 py-1">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-secondary/50 border border-border/40 flex items-center justify-center shrink-0 text-muted-foreground">
                  <Star className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-semibold text-foreground">
                    {ratingSummary.totalRatings > 0
                      ? 'Ratings collected this week.'
                      : 'No rating data available.'}
                  </p>
                  <p className="text-[9px] sm:text-xs text-muted-foreground mt-0.5">
                    Ratings from students will appear here.
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>
      </WidgetErrorBoundary>

      {/* 6. WARDEN-ONLY: AVAILABLE OPERATIONAL MODULES (feature-gated from shared nav config) */}
      {isWardenOnly && (
        <WidgetErrorBoundary title="Available Hostel Modules">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
          >
            <Card className="rounded-xl sm:rounded-2xl border-border/50 bg-card shadow-sm">
              <CardHeader className="p-3 sm:p-4 pb-2 flex flex-row items-center justify-between space-y-0 gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </div>
                  <CardTitle className="text-xs sm:text-sm md:text-base font-bold text-foreground truncate">
                    Available Hostel Modules
                  </CardTitle>
                </div>
                <Badge variant="outline" className="text-[10px] shrink-0">
                  {wardenOperationalModules.length} enabled
                </Badge>
              </CardHeader>
              <CardContent className="p-3 sm:p-4 pt-1">
                {wardenOperationalModules.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">
                    No operational modules are currently enabled for this hostel.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
                    {wardenOperationalModules.map((mod) => {
                      const ModIcon = mod.icon;
                      return (
                        <Link
                          key={mod.to}
                          to={mod.to}
                          className="group flex items-center gap-2.5 p-2.5 sm:p-3 rounded-xl bg-secondary/30 hover:bg-secondary/60 border border-border/40 hover:border-primary/40 transition-all"
                        >
                          <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                            <ModIcon className="w-4 h-4" />
                          </div>
                          <span className="text-[11px] sm:text-xs font-semibold text-foreground truncate flex-1">
                            {mod.label}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-foreground shrink-0" />
                        </Link>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </WidgetErrorBoundary>
      )}

      {/* 7. WARDEN-ONLY: FINANCIAL OVERVIEW (Retains cards & chart layout, masks all figures as ****) */}
      {isWardenOnly && (
        <WidgetErrorBoundary title="Financial Overview">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.55 }}
            className="space-y-3 sm:space-y-4"
            data-testid="warden-financial-overview"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                  <IndianRupee className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-foreground leading-tight">
                    Financial Overview
                  </h2>
                  <p className="text-[10px] sm:text-xs text-muted-foreground">
                    Hostel financial summary cards retained with sensitive values hidden
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-[10px] gap-1 border-amber-500/30 text-amber-400 bg-amber-500/10">
                <EyeOff className="w-3 h-3" />
                Restricted ({MASKED_FINANCIAL_VALUE})
              </Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
              {WARDEN_MASKED_FINANCIAL_CARDS.map((card) => {
                const CardIcon = card.icon;
                return (
                  <Card
                    key={card.key}
                    className="rounded-xl sm:rounded-2xl border-border/50 bg-card shadow-sm"
                  >
                    <CardContent className="p-3 sm:p-4">
                      <div className="flex items-center justify-between mb-2">
                        <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border flex items-center justify-center ${card.box} ${card.accent}`}>
                          <CardIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        </div>
                        <EyeOff className="w-3 h-3 text-muted-foreground/60" aria-hidden="true" />
                      </div>
                      <p className="text-[10px] sm:text-xs text-muted-foreground font-medium truncate">
                        {card.label}
                      </p>
                      <p
                        className="text-base sm:text-xl font-extrabold text-foreground mt-1 tracking-widest"
                        aria-label={`${card.label}: masked`}
                      >
                        {MASKED_FINANCIAL_VALUE}
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            <Card className="rounded-xl sm:rounded-2xl border-border/50 bg-card shadow-sm overflow-hidden">
              <CardHeader className="p-3 sm:p-4 pb-2 flex flex-row items-center justify-between space-y-0 gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                    <BarChart2 className="w-3.5 h-3.5" />
                  </div>
                  <CardTitle className="text-xs sm:text-sm md:text-base font-bold text-foreground truncate">
                    Fee Analytics &amp; Collection Trend
                  </CardTitle>
                </div>
                <Badge variant="outline" className="text-[10px] shrink-0">
                  {MASKED_FINANCIAL_VALUE}
                </Badge>
              </CardHeader>
              <CardContent className="p-3 sm:p-4 pt-1">
                <div
                  className="h-[140px] sm:h-[170px] w-full min-w-0"
                  aria-label="Fee analytics chart with masked financial values"
                >
                  <ResponsiveContainer width="100%" height={155} minWidth={0}>
                    <AreaChart data={MASKED_FEE_CHART_SERIES} margin={{ top: 12, right: 12, left: -10, bottom: 0 }}>
                      <XAxis
                        dataKey="month"
                        stroke="hsl(var(--muted-foreground))"
                        fontSize={10}
                        tickLine={false}
                        axisLine={{ stroke: 'hsl(var(--border) / 0.4)' }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 50, 100]}
                        tickFormatter={() => MASKED_FINANCIAL_VALUE}
                        stroke="hsl(var(--muted-foreground))"
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip content={<MaskedFinancialTooltip />} />
                      <Area
                        type="linear"
                        dataKey="level"
                        stroke="#64748b"
                        strokeWidth={2}
                        strokeDasharray="4 4"
                        fillOpacity={0.08}
                        fill="#64748b"
                        dot={false}
                        activeDot={{ r: 4, fill: '#94a3b8', stroke: '#fff', strokeWidth: 1.5 }}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3 pt-2 border-t border-border/30">
                  <div className="bg-secondary/30 border border-border/40 rounded-lg py-1.5 px-2 text-center">
                    <p className="text-xs sm:text-sm font-bold text-foreground tracking-widest">{MASKED_FINANCIAL_VALUE}</p>
                    <p className="text-[9px] sm:text-[10px] text-muted-foreground">Collected</p>
                  </div>
                  <div className="bg-secondary/30 border border-border/40 rounded-lg py-1.5 px-2 text-center">
                    <p className="text-xs sm:text-sm font-bold text-foreground tracking-widest">{MASKED_FINANCIAL_VALUE}</p>
                    <p className="text-[9px] sm:text-[10px] text-muted-foreground">Pending</p>
                  </div>
                  <div className="bg-secondary/30 border border-border/40 rounded-lg py-1.5 px-2 text-center">
                    <p className="text-xs sm:text-sm font-bold text-foreground tracking-widest">{MASKED_FINANCIAL_VALUE}</p>
                    <p className="text-[9px] sm:text-[10px] text-muted-foreground">Collection Rate</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </WidgetErrorBoundary>
      )}
    </div>
  );
}
