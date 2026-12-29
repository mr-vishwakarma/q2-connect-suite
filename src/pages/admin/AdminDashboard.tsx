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
  ChevronRight,
  ChevronDown,
  BarChart2,
  Star,
  FileText,
  Pencil,
  AlertCircle,
  RefreshCw,
  IndianRupee,
  Wallet,
  TrendingUp,
  ShieldCheck,
  Percent,
  Clock,
  EyeOff,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AreaChart,
  Area,
  CartesianGrid,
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
    <div className="rounded-lg border border-white/10 bg-[#121622] px-2.5 py-1.5 text-[11px] text-white shadow-lg">
      <p className="text-zinc-400">{label || 'Period'}</p>
      <p className="font-bold text-white">Value: {MASKED_FINANCIAL_VALUE}</p>
    </div>
  );
}

function getTrendPresentation(rawTrend: string | undefined, positiveIsGood: boolean) {
  const trend = (rawTrend || '+0%').trim();
  const isNegative = trend.startsWith('-');
  const arrow = isNegative ? '↓' : '↑';
  const colorClass = isNegative
    ? (positiveIsGood ? 'text-rose-400' : 'text-emerald-400')
    : 'text-emerald-400';
  return { arrow, text: trend, colorClass };
}

function EmptyComplaintsIllustration() {
  return (
    <svg viewBox="0 0 120 84" className="w-24 h-[68px] sm:w-28 sm:h-[78px]" aria-hidden="true">
      <defs>
        <linearGradient id="emptyCompBubble" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#9d8df1" />
          <stop offset="100%" stopColor="#5b4f9c" />
        </linearGradient>
      </defs>
      <path d="M22 25 L24 29 L28 31 L24 33 L22 37 L20 33 L16 31 L20 29 Z" fill="#6b5ea6" opacity="0.7" />
      <path d="M16 47 L17.3 49.6 L20 51 L17.3 52.4 L16 55 L14.7 52.4 L12 51 L14.7 49.6 Z" fill="#8b7bd4" opacity="0.8" />
      <path d="M98 18 L99.4 20.6 L102 22 L99.4 23.4 L98 26 L96.6 23.4 L94 22 L96.6 20.6 Z" fill="#6b5ea6" opacity="0.75" />
      <rect x="33" y="20" width="52" height="36" rx="11" fill="url(#emptyCompBubble)" />
      <path d="M44 54 L41 64 L54 55 Z" fill="#6b5ea6" />
      <rect x="43" y="31" width="22" height="3.5" rx="1.75" fill="#1b1530" opacity="0.65" />
      <rect x="43" y="38.5" width="16" height="3.5" rx="1.75" fill="#1b1530" opacity="0.65" />
      <rect x="43" y="46" width="12" height="3.5" rx="1.75" fill="#1b1530" opacity="0.5" />
      <circle cx="80" cy="49" r="14" fill="#ef4444" stroke="#09090c" strokeWidth="3.5" />
      <rect x="78.2" y="40.5" width="3.6" height="10" rx="1.8" fill="#ffffff" />
      <circle cx="80" cy="54.8" r="2.1" fill="#ffffff" />
    </svg>
  );
}

function EmptySuggestionsIllustration() {
  return (
    <svg viewBox="0 0 100 76" className="w-20 h-[60px] sm:w-24 sm:h-[70px]" aria-hidden="true">
      <defs>
        <linearGradient id="emptySuggBubble" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4c1d95" />
          <stop offset="100%" stopColor="#2e1065" />
        </linearGradient>
      </defs>
      <rect x="20" y="10" width="60" height="44" rx="13" fill="url(#emptySuggBubble)" stroke="#7c3aed" strokeOpacity="0.45" strokeWidth="1.5" />
      <path d="M35 53 L31 64 L46 53 Z" fill="#3b157a" />
      <path
        d="M50 20 L53.4 27.2 L61.2 28.2 L55.5 33.7 L57 41.5 L50 37.7 L43 41.5 L44.5 33.7 L38.8 28.2 L46.6 27.2 Z"
        fill="#a855f7"
      />
    </svg>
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
  const { user, profile, isAdmin, isWarden } = useAuth();
  const hasStaffAccess = isAdmin || isWarden;
  const isWardenOnly = isWardenOnlyRole(user, isAdmin, isWarden);
  const { selectedHostel, currentBranch, isLoading: hostelLoading } = useHostel();
  const navigate = useNavigate();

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
    const hasRealDistribution = (allocation.allocated + allocation.pending + allocation.vacant) > 0;
    const donutData = hasRealDistribution
      ? [
          { name: 'Allocated', value: allocation.allocated || 0, color: '#3b82f6' },
          { name: 'Pending', value: allocation.pending || 0, color: '#a855f7' },
          { name: 'Vacant', value: allocation.vacant || 0, color: '#52525b' },
        ]
      : [
          { name: 'Allocated', value: 1, color: '#3b82f6' },
          { name: 'Pending', value: 0, color: '#a855f7' },
          { name: 'Vacant', value: 0, color: '#52525b' },
        ];
    const studentsTrend = getTrendPresentation(stats.studentsTrend, true);
    const complaintsTrend = getTrendPresentation(stats.complaintsTrend, false);
    const suggestionsTrend = getTrendPresentation(stats.suggestionsTrend, true);
    return { stats, complaintsSummary, recentComplaints, recentSuggestions, complaintsData, allocation, ratingSummary, totalAllocCapacity, allocatedPct, pendingPct, vacantPct, donutData, hasRealDistribution, studentsTrend, complaintsTrend, suggestionsTrend };
  }, [dashboardData]);

  const { stats, complaintsSummary, recentComplaints, recentSuggestions, complaintsData, allocation, ratingSummary, allocatedPct, pendingPct, vacantPct, donutData, hasRealDistribution, studentsTrend, complaintsTrend, suggestionsTrend } = dashboardDerived;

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
        <div className="bg-[#0b0b0f] border border-destructive/30 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-destructive">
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

      {/* 1. HERO WELCOME BANNER — compact, dark indigo-purple-charcoal, no Leave Records button */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-2xl border border-white/[0.1] shadow-2xl min-h-[126px] sm:min-h-[146px] md:min-h-[164px] flex items-stretch"
        style={{
          background: 'linear-gradient(115deg, #0d1122 0%, #16102c 42%, #32124f 62%, #130e1c 82%, #09090d 100%)',
        }}
      >
        {/* Subtle curved purple highlight matching reference */}
        <div
          className="pointer-events-none absolute -top-12 left-[34%] w-56 sm:w-80 h-56 sm:h-80 rounded-full opacity-55"
          style={{
            background: 'radial-gradient(circle, rgba(168, 85, 247, 0.35) 0%, rgba(126, 34, 206, 0.14) 45%, transparent 72%)',
          }}
        />
        <div className="pointer-events-none absolute inset-y-0 left-0 w-3/5 bg-gradient-to-r from-[#0a0e1d]/90 via-[#120e24]/55 to-transparent" />

        {/* Right building backdrop seamlessly blended via edge mask */}
        <div className="pointer-events-none absolute right-0 bottom-0 top-0 w-[56%] sm:w-[48%] md:w-[44%] overflow-hidden">
          <img
            src="/assets/hostel-3d-building.png"
            alt="Hostel building"
            width={448}
            height={252}
            decoding="async"
            loading="eager"
            className="w-full h-full object-cover object-right-bottom opacity-95"
            style={{
              WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.45) 18%, rgba(0,0,0,1) 46%)',
              maskImage: 'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.45) 18%, rgba(0,0,0,1) 46%)',
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090d]/45 via-transparent to-[#140c24]/55" />
        </div>

        {/* Foreground content */}
        <div className="relative z-10 flex w-full items-stretch justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
          {/* Left welcome copy */}
          <div className="flex flex-col justify-center min-w-0 max-w-[60%] sm:max-w-[56%]">
            <h1 className="text-[17px] xs:text-[19px] sm:text-2xl md:text-[26px] font-bold text-white leading-[1.18] tracking-tight">
              Welcome back,
            </h1>
            <p className="text-[18px] xs:text-[20px] sm:text-2xl md:text-[27px] font-extrabold leading-[1.18] tracking-tight mt-0.5 truncate">
              <span className="bg-gradient-to-r from-[#c084fc] via-[#a855f7] to-[#d8b4fe] bg-clip-text text-transparent">
                {managerName}!
              </span>{' '}
              <span aria-hidden="true" className="text-base sm:text-xl align-middle">👋</span>
            </p>
            <p className="text-[11px] sm:text-xs text-zinc-300/80 italic leading-snug mt-2 max-w-[260px] sm:max-w-sm">
              “A well-managed hostel builds brighter futures.”
            </p>
            <p className="text-[10px] sm:text-[11px] text-zinc-400/90 mt-1.5 truncate">
              {hostelLoading && !currentBranch
                ? 'Loading branch details...'
                : `${isWardenOnly ? 'Warden' : 'Manager'}, ${currentBranch?.name?.trim() || selectedHostel || 'Branch not configured'}`}
            </p>
          </div>

          {/* Right micro tagline */}
          <div className="flex flex-col items-end justify-start text-right shrink-0">
            <p className="text-[8px] sm:text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-300/90 leading-tight">
              Manage Today
            </p>
            <p className="text-[10px] sm:text-xs md:text-sm font-bold text-white leading-tight mt-0.5">
              For a Better
            </p>
            <p className="text-[10px] sm:text-xs md:text-sm font-bold text-white leading-tight">
              Tomorrow
            </p>
            <div className="w-6 sm:w-8 h-[2px] bg-red-500 rounded-full mt-1" />
          </div>
        </div>
      </motion.div>

      {/* 2. 3 METRIC SUMMARY CARDS ROW (3 equal columns on mobile & desktop) */}
      <WidgetErrorBoundary title="Dashboard Metrics">
      <div className="grid grid-cols-3 gap-1.5 min-[390px]:gap-2 sm:gap-3.5 md:gap-4">
        {/* Card 1: Total Students — Blue */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          onClick={() => navigate('/admin/students')}
          className="relative overflow-hidden cursor-pointer group rounded-2xl border border-blue-500/20 p-2 min-[390px]:p-2.5 sm:p-4 hover:border-blue-400/45 transition-all shadow-lg flex flex-col justify-between min-h-[120px] sm:min-h-[146px]"
          style={{
            background: 'linear-gradient(145deg, #0b1630 0%, #090d19 55%, #07080c 100%)',
          }}
        >
          <Users
            className="pointer-events-none absolute -right-2 -bottom-2 w-12 h-12 sm:w-16 sm:h-16 text-blue-500/[0.12]"
            aria-hidden="true"
          />
          <div className="relative z-10 flex items-center justify-between gap-1">
            <div className="w-8 h-8 min-[390px]:w-9 min-[390px]:h-9 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 border border-blue-400/40 shadow-[0_0_16px_rgba(59,130,246,0.35)] flex items-center justify-center text-white shrink-0">
              <Users className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="w-5 h-5 min-[390px]:w-6 min-[390px]:h-6 sm:w-7 sm:h-7 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-zinc-400 group-hover:text-white group-hover:bg-white/[0.1] transition-colors shrink-0">
              <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div className="relative z-10 mt-2.5">
            <p className="text-[9.5px] min-[390px]:text-[10.5px] sm:text-xs font-semibold text-zinc-200 leading-tight tracking-[-0.015em] truncate">
              Total Students
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-white mt-0.5 tabular-nums leading-none">
              {stats.totalStudents}
            </p>
            <div className="mt-2 flex items-center gap-1 flex-wrap">
              <span className={`text-[10px] sm:text-xs font-semibold ${studentsTrend.colorClass}`}>
                {studentsTrend.arrow} {studentsTrend.text}
              </span>
              <span className="text-[9px] text-zinc-500 hidden sm:inline">from last month</span>
            </div>
          </div>
        </motion.div>

        {/* Card 2: Total Complaints — Amber */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
          onClick={() => navigate('/admin/complaints')}
          className="relative overflow-hidden cursor-pointer group rounded-2xl border border-amber-500/20 p-2 min-[390px]:p-2.5 sm:p-4 hover:border-amber-400/45 transition-all shadow-lg flex flex-col justify-between min-h-[120px] sm:min-h-[146px]"
          style={{
            background: 'linear-gradient(145deg, #1d1508 0%, #100c08 55%, #07080c 100%)',
          }}
        >
          <FileText
            className="pointer-events-none absolute -right-2 -bottom-2 w-12 h-12 sm:w-16 sm:h-16 text-amber-500/[0.1]"
            aria-hidden="true"
          />
          <div className="relative z-10 flex items-center justify-between gap-1">
            <div className="w-8 h-8 min-[390px]:w-9 min-[390px]:h-9 sm:w-11 sm:h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 shadow-[0_0_16px_rgba(245,158,11,0.22)] flex items-center justify-center text-amber-400 shrink-0">
              <MessageSquare className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="w-5 h-5 min-[390px]:w-6 min-[390px]:h-6 sm:w-7 sm:h-7 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-zinc-400 group-hover:text-white group-hover:bg-white/[0.1] transition-colors shrink-0">
              <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div className="relative z-10 mt-2.5">
            <p className="text-[9.5px] min-[390px]:text-[10.5px] sm:text-xs font-semibold text-zinc-200 leading-tight tracking-[-0.015em] truncate">
              Total Complaints
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-white mt-0.5 tabular-nums leading-none">
              {stats.totalComplaints}
            </p>
            <div className="mt-2 flex items-center gap-1 flex-wrap">
              <span className={`text-[10px] sm:text-xs font-semibold ${complaintsTrend.colorClass}`}>
                {complaintsTrend.arrow} {complaintsTrend.text}
              </span>
              <span className="text-[9px] text-zinc-500 hidden sm:inline">from last month</span>
            </div>
          </div>
        </motion.div>

        {/* Card 3: Total Suggestions — Emerald */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16 }}
          onClick={() => navigate('/admin/suggestions')}
          className="relative overflow-hidden cursor-pointer group rounded-2xl border border-emerald-500/20 p-2 min-[390px]:p-2.5 sm:p-4 hover:border-emerald-400/45 transition-all shadow-lg flex flex-col justify-between min-h-[120px] sm:min-h-[146px]"
          style={{
            background: 'linear-gradient(145deg, #081b14 0%, #07100c 55%, #07080c 100%)',
          }}
        >
          <Lightbulb
            className="pointer-events-none absolute -right-2 -bottom-2 w-12 h-12 sm:w-16 sm:h-16 text-emerald-500/[0.11]"
            aria-hidden="true"
          />
          <div className="relative z-10 flex items-center justify-between gap-1">
            <div className="w-8 h-8 min-[390px]:w-9 min-[390px]:h-9 sm:w-11 sm:h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/40 shadow-[0_0_16px_rgba(16,185,129,0.28)] flex items-center justify-center text-emerald-400 shrink-0">
              <Lightbulb className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="w-5 h-5 min-[390px]:w-6 min-[390px]:h-6 sm:w-7 sm:h-7 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-zinc-400 group-hover:text-white group-hover:bg-white/[0.1] transition-colors shrink-0">
              <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div className="relative z-10 mt-2.5">
            <p className="text-[9.5px] min-[390px]:text-[10.5px] sm:text-xs font-semibold text-zinc-200 leading-tight tracking-[-0.015em] truncate">
              Total Suggestions
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-white mt-0.5 tabular-nums leading-none">
              {stats.totalSuggestions}
            </p>
            <div className="mt-2 flex items-center gap-1 flex-wrap">
              <span className={`text-[10px] sm:text-xs font-semibold ${suggestionsTrend.colorClass}`}>
                {suggestionsTrend.arrow} {suggestionsTrend.text}
              </span>
              <span className="text-[9px] text-zinc-500 hidden sm:inline">from last month</span>
            </div>
          </div>
        </motion.div>
      </div>
      </WidgetErrorBoundary>

      {/* 3. ROW 2: NEW COMPLAINTS + DAILY COMPLAINTS (2-Column Grid matching reference) */}
      <div className="grid grid-cols-1 min-[350px]:grid-cols-2 gap-2 sm:gap-4">
        {/* NEW COMPLAINTS CARD */}
        <WidgetErrorBoundary title="New Complaints">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="h-full flex flex-col"
        >
          <Card className="rounded-2xl border-white/[0.08] bg-[#09090c] flex flex-col h-full shadow-lg overflow-hidden">
            <CardHeader className="p-2.5 sm:p-4 pb-2 flex flex-row items-center justify-between space-y-0 gap-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-5 h-5 min-[410px]:w-6 min-[410px]:h-6 sm:w-8 sm:h-8 rounded-full bg-red-500/15 border border-red-500/25 flex items-center justify-center text-red-400 shrink-0">
                  <FileText className="w-3 h-3 sm:w-4 sm:h-4" />
                </div>
                <CardTitle className="text-[9.5px] min-[410px]:text-[11px] sm:text-sm md:text-base font-bold text-white tracking-[-0.02em] truncate">
                  New Complaints
                </CardTitle>
              </div>
              <Link
                to="/admin/complaints"
                className="text-[8.5px] min-[410px]:text-[9.5px] sm:text-xs text-zinc-300 hover:text-white flex items-center gap-0.5 font-medium transition-colors shrink-0 whitespace-nowrap"
              >
                <span>View All</span>
                <ChevronRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </Link>
            </CardHeader>

            <CardContent className="p-3 sm:p-4 pt-1 flex-1 flex flex-col justify-between gap-3">
              {recentComplaints.length > 0 ? (
                <div className="space-y-1.5 flex-1 overflow-y-auto max-h-[190px] pr-0.5">
                  {recentComplaints.map((item) => (
                    <div
                      key={item._id}
                      onClick={() => navigate('/admin/complaints')}
                      className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] transition-all cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] sm:text-xs font-semibold text-white truncate">
                          {item.title}
                        </span>
                        <span className="text-[8px] sm:text-[10px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 font-medium shrink-0">
                          {item.category || 'General'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[9px] sm:text-[10px] text-zinc-400 mt-1">
                        <span>Room {item.room_no || 'N/A'}</span>
                        <span className="text-[8px] sm:text-[9px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                          {item.tag || item.category || 'Room'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center py-6 sm:py-8 text-center">
                  <EmptyComplaintsIllustration />
                  <p className="text-[11px] sm:text-xs text-zinc-300 mt-2">
                    No recent complaints logged.
                  </p>
                </div>
              )}

              {/* Footer Actions */}
              <div className="mt-auto space-y-1.5">
                <Link
                  to="/admin/complaints"
                  className="w-full py-2 px-3 bg-gradient-to-r from-[#171026] to-[#110d1b] hover:from-[#221638] hover:to-[#1a132a] border border-purple-500/25 rounded-xl text-[10px] sm:text-xs font-semibold flex items-center justify-between transition-all text-white"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Users className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    <span className="truncate">Manage Complaints</span>
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                </Link>
                <Link
                  to="/admin/complaints?tab=community"
                  className="w-full py-1.5 px-3 bg-purple-500/[0.08] hover:bg-purple-500/[0.15] border border-purple-500/20 rounded-xl text-[9px] sm:text-[11px] font-medium flex items-center justify-between transition-colors text-purple-300"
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
          transition={{ delay: 0.24 }}
          className="h-full flex flex-col"
        >
          <Card className="rounded-2xl border-white/[0.08] bg-[#09090c] flex flex-col h-full shadow-lg overflow-hidden">
            <CardHeader className="p-2.5 sm:p-4 pb-2 flex flex-row items-center justify-between space-y-0 gap-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-5 h-5 min-[410px]:w-6 min-[410px]:h-6 sm:w-8 sm:h-8 rounded-full bg-red-500/15 border border-red-500/25 flex items-center justify-center text-red-400 shrink-0">
                  <BarChart2 className="w-3 h-3 sm:w-4 sm:h-4" />
                </div>
                <CardTitle className="text-[9.5px] min-[410px]:text-[11px] sm:text-sm md:text-base font-bold text-white tracking-[-0.02em] truncate">
                  Daily Complaints
                </CardTitle>
              </div>
              <div className="flex items-center gap-0.5 text-[7.5px] min-[410px]:text-[9px] sm:text-[11px] text-zinc-300 bg-[#14141a] border border-white/[0.1] px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full shrink-0 whitespace-nowrap">
                <span>Last 7 Days</span>
                <ChevronDown className="w-2 h-2 sm:w-3 sm:h-3" />
              </div>
            </CardHeader>

            <CardContent className="p-2.5 sm:p-4 pt-1 flex-1 flex flex-col justify-between gap-2.5">
              {/* Red Trend Chart with Dark Square Grid */}
              <div className="h-[142px] sm:h-[180px] w-full min-w-0 pt-1">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <AreaChart data={complaintsData} margin={{ top: 8, right: 6, left: -34, bottom: 2 }}>
                    <defs>
                      <linearGradient id="complaintRedGlow" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#ef4444" stopOpacity={0.35} />
                        <stop offset="90%" stopColor="#ef4444" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="0" vertical={true} horizontal={true} />
                    <XAxis
                      dataKey="name"
                      stroke="#a1a1aa"
                      fontSize={7.5}
                      minTickGap={6}
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                    />
                    <YAxis
                      stroke="#a1a1aa"
                      fontSize={9}
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#121622',
                        border: '1px solid rgba(239,68,68,0.35)',
                        borderRadius: '8px',
                        color: '#fff',
                        fontSize: '10px',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.55)',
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
                      dot={{ r: 3.5, fill: '#ef4444', stroke: '#ef4444', strokeWidth: 1 }}
                      activeDot={{ r: 4.5, fill: '#ef4444', stroke: '#fff', strokeWidth: 1.5 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {/* Bottom 3 Summary Boxes (Today / This Week / This Month) */}
              <div className="grid grid-cols-3 gap-1 sm:gap-2 mt-auto">
                <div className="bg-[#0f131f] border border-white/[0.08] rounded-xl py-2 px-0.5 text-center">
                  <p className="text-sm sm:text-base font-bold text-white leading-tight tabular-nums">
                    {complaintsSummary.today}
                  </p>
                  <p className="text-[7.5px] min-[400px]:text-[8.5px] sm:text-[10px] text-zinc-400 mt-0.5 tracking-[-0.02em] whitespace-nowrap">Today</p>
                </div>
                <div className="bg-[#0f131f] border border-white/[0.08] rounded-xl py-2 px-0.5 text-center">
                  <p className="text-sm sm:text-base font-bold text-white leading-tight tabular-nums">
                    {complaintsSummary.thisWeek}
                  </p>
                  <p className="text-[7.5px] min-[400px]:text-[8.5px] sm:text-[10px] text-zinc-400 mt-0.5 tracking-[-0.02em] whitespace-nowrap">This Week</p>
                </div>
                <div className="bg-[#0f131f] border border-white/[0.08] rounded-xl py-2 px-0.5 text-center">
                  <p className="text-sm sm:text-base font-bold text-white leading-tight tabular-nums">
                    {complaintsSummary.thisMonth}
                  </p>
                  <p className="text-[7.5px] min-[400px]:text-[8.5px] sm:text-[10px] text-zinc-400 mt-0.5 tracking-[-0.02em] whitespace-nowrap">This Month</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
        </WidgetErrorBoundary>
      </div>

      {/* 4. ROW 3: DISTRIBUTION + NEW SUGGESTIONS (2-Column Grid matching reference) */}
      <div className="grid grid-cols-1 min-[350px]:grid-cols-2 gap-2 sm:gap-4">
        {/* DISTRIBUTION CARD */}
        <WidgetErrorBoundary title="Student Distribution">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.28 }}
          className="h-full flex flex-col"
        >
          <Card className="rounded-2xl border-white/[0.08] bg-[#09090c] flex flex-col h-full shadow-lg overflow-hidden">
            <CardHeader className="p-2.5 sm:p-4 pb-2 flex flex-row items-center justify-between space-y-0 gap-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-5 h-5 min-[410px]:w-6 min-[410px]:h-6 sm:w-8 sm:h-8 rounded-full bg-red-500/15 border border-red-500/25 flex items-center justify-center text-red-400 shrink-0">
                  <Users className="w-3 h-3 sm:w-4 sm:h-4" />
                </div>
                <CardTitle className="text-[9.5px] min-[410px]:text-[11px] sm:text-sm md:text-base font-bold text-white tracking-[-0.02em] truncate">
                  Distribution
                </CardTitle>
              </div>
              <div className="flex items-center gap-0.5 text-[7.5px] min-[410px]:text-[9px] sm:text-[11px] text-zinc-300 bg-[#14141a] border border-white/[0.1] px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full shrink-0 whitespace-nowrap">
                <span>Students</span>
                <ChevronDown className="w-2 h-2 sm:w-3 sm:h-3" />
              </div>
            </CardHeader>

            <CardContent className="p-2.5 sm:p-4 pt-1 flex-1 flex flex-col items-center justify-between gap-3">
              {/* Donut Chart with Center Total */}
              <div className="relative w-[124px] h-[124px] sm:w-[144px] sm:h-[144px] md:w-[164px] md:h-[164px] shrink-0 flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      cx="50%"
                      cy="50%"
                      innerRadius="64%"
                      outerRadius="88%"
                      paddingAngle={2}
                      dataKey="value"
                      stroke="none"
                      startAngle={90}
                      endAngle={-270}
                    >
                      {donutData.map((entry, index) => (
                        <Cell key={`donut-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    {hasRealDistribution && (
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#121622',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: '8px',
                          color: '#fff',
                          fontSize: '11px',
                        }}
                      />
                    )}
                  </PieChart>
                </ResponsiveContainer>
                {/* Center Content */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-xl sm:text-2xl font-extrabold text-white leading-tight tabular-nums">
                    {allocation.total || stats.totalStudents}
                  </span>
                  <span className="text-[9px] sm:text-[10px] text-zinc-400 font-medium">Total</span>
                </div>
              </div>

              {/* Legend Rows */}
              <div className="w-full space-y-1.5 sm:space-y-2 mt-auto">
                <div className="flex items-center justify-between text-[10.5px] sm:text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shrink-0" />
                    <span className="text-zinc-200">Allocated</span>
                  </div>
                  <span className="font-bold text-white tabular-nums">
                    {allocation.allocated} ({allocatedPct}%)
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10.5px] sm:text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-500 shrink-0" />
                    <span className="text-zinc-200">Pending</span>
                  </div>
                  <span className="font-bold text-white tabular-nums">
                    {allocation.pending} ({pendingPct}%)
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10.5px] sm:text-xs">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-zinc-500 shrink-0" />
                    <span className="text-zinc-200">Vacant</span>
                  </div>
                  <span className="font-bold text-white tabular-nums">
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
          transition={{ delay: 0.32 }}
          className="h-full flex flex-col"
        >
          <Card className="rounded-2xl border-white/[0.08] bg-[#09090c] flex flex-col h-full shadow-lg overflow-hidden">
            <CardHeader className="p-2.5 sm:p-4 pb-2 flex flex-row items-center justify-between space-y-0 gap-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <div className="w-5 h-5 min-[410px]:w-6 min-[410px]:h-6 sm:w-8 sm:h-8 rounded-full bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                  <Lightbulb className="w-3 h-3 sm:w-4 sm:h-4" />
                </div>
                <CardTitle className="text-[9.5px] min-[410px]:text-[11px] sm:text-sm md:text-base font-bold text-white tracking-[-0.02em] truncate">
                  New Suggestions
                </CardTitle>
              </div>
              <Link
                to="/admin/suggestions"
                className="text-[8.5px] min-[410px]:text-[9.5px] sm:text-xs text-zinc-300 hover:text-white flex items-center gap-0.5 font-medium transition-colors shrink-0 whitespace-nowrap"
              >
                <span>View All</span>
                <ChevronRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
              </Link>
            </CardHeader>

            <CardContent className="p-3 sm:p-4 pt-1 flex-1 flex flex-col justify-between gap-3">
              {recentSuggestions.length > 0 ? (
                <div className="space-y-1.5 flex-1 overflow-y-auto max-h-[190px] pr-0.5">
                  {recentSuggestions.map((item) => (
                    <div
                      key={item._id}
                      onClick={() => navigate('/admin/suggestions')}
                      className="p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] transition-all cursor-pointer"
                    >
                      <p className="text-[11px] sm:text-xs font-semibold text-white truncate">{item.title}</p>
                      <p className="text-[9.5px] sm:text-[10.5px] text-zinc-400 line-clamp-2 mt-0.5">{item.description}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center py-5 sm:py-7 text-center">
                  <EmptySuggestionsIllustration />
                  <p className="text-[11.5px] sm:text-xs font-bold text-white mt-2">No recent suggestions</p>
                  <p className="text-[9.5px] sm:text-[10.5px] text-zinc-400 mt-1 px-1 leading-snug">
                    Suggestions from students will appear here.
                  </p>
                </div>
              )}

              {/* Footer Button: Manage Suggestions */}
              <Link
                to="/admin/suggestions"
                className="w-full mt-auto py-2 px-3 bg-gradient-to-r from-[#171026] to-[#110d1b] hover:from-[#221638] hover:to-[#1a132a] border border-purple-500/25 rounded-xl text-[10px] sm:text-xs font-semibold flex items-center justify-between transition-all text-white"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Pencil className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span className="truncate">Manage Suggestions</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              </Link>
            </CardContent>
          </Card>
        </motion.div>
        </WidgetErrorBoundary>
      </div>

      {/* 5. ROW 4: FULL-WIDTH MENU RATINGS OVERVIEW CARD */}
      <WidgetErrorBoundary title="Menu Ratings Overview">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.36 }}
      >
        <Card className="rounded-2xl border-white/[0.08] bg-[#09090c] shadow-lg overflow-hidden">
          <CardHeader className="p-4 pb-2.5 flex flex-row items-center justify-between space-y-0 gap-2">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 fill-amber-400 shrink-0" />
              <CardTitle className="text-sm sm:text-base font-bold text-white">
                Menu Ratings Overview
              </CardTitle>
            </div>
            {!isWardenOnly && (
              <Link
                to="/admin/analytics"
                className="text-[11px] sm:text-xs text-zinc-300 hover:text-white flex items-center gap-0.5 font-medium transition-colors shrink-0"
              >
                <span>View Details</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </CardHeader>

          <CardContent className="p-4 pt-1 sm:p-5 sm:pt-2">
            <div className="grid grid-cols-1 min-[350px]:grid-cols-[1fr_auto_1.35fr] gap-4 min-[350px]:gap-5 items-center">
              {/* Left: Average Rating & Stars */}
              <div className="space-y-1">
                <p className="text-3xl sm:text-4xl font-extrabold text-white leading-none tabular-nums">
                  {ratingSummary.averageRating || 0}
                </p>
                <p className="text-xs text-zinc-300 font-medium pt-0.5">Average Rating</p>
                <div className="flex items-center flex-wrap gap-1 pt-1.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${
                        s <= Math.round(ratingSummary.averageRating || 0)
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-zinc-600'
                      }`}
                    />
                  ))}
                  <span className="text-[11px] sm:text-xs text-zinc-400 ml-1">
                    ({ratingSummary.totalRatings || 0} ratings)
                  </span>
                </div>
              </div>

              {/* Subtle Vertical Divider */}
              <div className="hidden min-[350px]:block w-px h-16 bg-white/[0.08]" aria-hidden="true" />

              {/* Right: Status / Empty State */}
              <div className="flex items-center gap-3.5 py-1">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-purple-500/15 border border-purple-500/25 flex items-center justify-center shrink-0 text-purple-400">
                  <BarChart2 className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-white leading-snug">
                    {ratingSummary.totalRatings > 0
                      ? 'Ratings collected this week.'
                      : 'No rating data available.'}
                  </p>
                  <p className="text-[10.5px] sm:text-xs text-zinc-400 mt-0.5 leading-snug">
                    Ratings from students will appear here.
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>
      </WidgetErrorBoundary>

      {/* 6. WARDEN-ONLY: FINANCIAL OVERVIEW (Retains cards & chart layout, masks all figures as ****) */}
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
                    className="rounded-2xl border-white/[0.08] bg-[#09090c] shadow-lg"
                  >
                    <CardContent className="p-3 sm:p-4">
                      <div className="flex items-center justify-between mb-2">
                        <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center ${card.box} ${card.accent}`}>
                          <CardIcon className="w-4 h-4" />
                        </div>
                        <EyeOff className="w-3 h-3 text-zinc-500" aria-hidden="true" />
                      </div>
                      <p className="text-[10px] sm:text-xs text-zinc-400 font-medium truncate">
                        {card.label}
                      </p>
                      <p
                        className="text-base sm:text-xl font-extrabold text-white mt-1 tracking-widest"
                        aria-label={`${card.label}: masked`}
                      >
                        {MASKED_FINANCIAL_VALUE}
                      </p>
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            <Card className="rounded-2xl border-white/[0.08] bg-[#09090c] shadow-lg overflow-hidden">
              <CardHeader className="p-3 sm:p-4 pb-2 flex flex-row items-center justify-between space-y-0 gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                    <BarChart2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                  <CardTitle className="text-xs sm:text-sm md:text-base font-bold text-white truncate">
                    Fee Analytics &amp; Collection Trend
                  </CardTitle>
                </div>
                <Badge variant="outline" className="text-[10px] border-white/10 text-zinc-300 shrink-0">
                  {MASKED_FINANCIAL_VALUE}
                </Badge>
              </CardHeader>
              <CardContent className="p-3 sm:p-4 pt-1">
                <div
                  className="h-[155px] sm:h-[175px] w-full min-w-0"
                  aria-label="Fee analytics chart with masked financial values"
                >
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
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
                <div className="grid grid-cols-3 gap-2 mt-3 pt-2 border-t border-white/[0.08]">
                  <div className="bg-[#0f131f] border border-white/[0.08] rounded-xl py-1.5 px-2 text-center">
                    <p className="text-xs sm:text-sm font-bold text-white tracking-widest">{MASKED_FINANCIAL_VALUE}</p>
                    <p className="text-[9px] sm:text-[10px] text-zinc-400">Collected</p>
                  </div>
                  <div className="bg-[#0f131f] border border-white/[0.08] rounded-xl py-1.5 px-2 text-center">
                    <p className="text-xs sm:text-sm font-bold text-white tracking-widest">{MASKED_FINANCIAL_VALUE}</p>
                    <p className="text-[9px] sm:text-[10px] text-zinc-400">Pending</p>
                  </div>
                  <div className="bg-[#0f131f] border border-white/[0.08] rounded-xl py-1.5 px-2 text-center">
                    <p className="text-xs sm:text-sm font-bold text-white tracking-widest">{MASKED_FINANCIAL_VALUE}</p>
                    <p className="text-[9px] sm:text-[10px] text-zinc-400">Collection Rate</p>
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
