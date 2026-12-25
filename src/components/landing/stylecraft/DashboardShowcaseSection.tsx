import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  Users,
  MessageSquareWarning,
  Lightbulb,
  BedDouble,
  ArrowRight,
  CheckCircle2,
  TrendingDown,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import emblemHostelCube from '@/assets/landing/emblem-hostel-cube.png';
import emblemKeycardCube from '@/assets/landing/emblem-keycard-cube.png';
import emblemSecurityPrism from '@/assets/landing/emblem-security-prism.png';
import emblemCoinBadge from '@/assets/landing/emblem-coin-badge.png';
import { ParallaxLayer, ParallaxScene } from '@/components/ParallaxScene';
import { BackElementsLayer } from '@/components/ParallaxScene/BackElementsLayer';
import { SkeletonImage } from './SkeletonImage';
import './DashboardShowcaseSection.css';

type LeftTabId = 'overview' | 'complaints' | 'suggestions' | 'rooms';

const LEFT_TABS: ReadonlyArray<{ id: LeftTabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'complaints', label: 'Complaints' },
  { id: 'suggestions', label: 'Suggestions' },
  { id: 'rooms', label: 'Rooms' },
];

interface StatTile {
  label: string;
  value: string;
  icon: typeof Users;
  accent: string;
}

interface SampleRow {
  title: string;
  meta: string;
  status: string;
  tone: 'emerald' | 'violet' | 'lime';
}

interface LeftTabPanelData {
  stats: StatTile[];
  rows?: SampleRow[];
  occupancyBar?: {
    label: string;
    detail: string;
    percent: string;
  };
  lowerTitle: string;
  lowerBadge: string;
  lowerSummary: string;
  ctaLabel: string;
  ctaTo: string;
}

const LEFT_PANEL_DATA: Record<LeftTabId, LeftTabPanelData> = {
  overview: {
    stats: [
      { label: 'Total Students', value: '248', icon: Users, accent: 'text-[#CFA8FF]' },
      { label: 'Total Complaints', value: '0', icon: MessageSquareWarning, accent: 'text-emerald-400' },
      { label: 'Total Suggestions', value: '0', icon: Lightbulb, accent: 'text-[#D3FC38]' },
    ],
    occupancyBar: {
      label: 'Demo Residency Occupancy',
      detail: '226 / 248 beds allocated · 22 vacant',
      percent: '91.1%',
    },
    lowerTitle: 'New Complaints',
    lowerBadge: '0 open',
    lowerSummary: 'All maintenance and resident requests in Demo Residency are resolved and up to date.',
    ctaLabel: 'Manage Complaints',
    ctaTo: '/hostel-management-system#operations',
  },
  complaints: {
    stats: [
      { label: 'Open Now', value: '0', icon: MessageSquareWarning, accent: 'text-emerald-400' },
      { label: 'In Progress', value: '0', icon: Users, accent: 'text-[#CFA8FF]' },
      { label: 'Resolved (7d)', value: '8', icon: CheckCircle2, accent: 'text-[#D3FC38]' },
    ],
    rows: [
      { title: 'RO Water Filter · Wing A', meta: 'Sample demo ticket #CMP-204', status: 'Resolved', tone: 'emerald' },
      { title: 'Floor 2 Wi-Fi Access Point', meta: 'Sample demo ticket #CMP-203', status: 'Resolved', tone: 'emerald' },
    ],
    lowerTitle: 'New Complaints',
    lowerBadge: 'Queue clear',
    lowerSummary: 'Assign wardens, track turnaround SLAs, and keep every floor ticket transparent.',
    ctaLabel: 'Manage Complaints',
    ctaTo: '/hostel-management-system#operations',
  },
  suggestions: {
    stats: [
      { label: 'New Today', value: '0', icon: Lightbulb, accent: 'text-[#D3FC38]' },
      { label: 'Reviewed', value: '4', icon: Users, accent: 'text-[#CFA8FF]' },
      { label: 'Adopted', value: '2', icon: CheckCircle2, accent: 'text-emerald-400' },
    ],
    rows: [
      { title: 'Extended Reading Room Hours', meta: 'Sample resident feedback', status: 'Adopted', tone: 'lime' },
      { title: 'Extra Cycle Rack · Block B', meta: 'Sample resident feedback', status: 'Planned', tone: 'violet' },
    ],
    lowerTitle: 'New Suggestions',
    lowerBadge: '0 unread',
    lowerSummary: 'Collect student ideas cleanly and close the loop on campus improvements.',
    ctaLabel: 'Manage Suggestions',
    ctaTo: '/hostel-management-system#operations',
  },
  rooms: {
    stats: [
      { label: 'Allocated', value: '226', icon: BedDouble, accent: 'text-[#CFA8FF]' },
      { label: 'Vacant Beds', value: '22', icon: Users, accent: 'text-[#D3FC38]' },
      { label: 'Occupancy', value: '91.1%', icon: CheckCircle2, accent: 'text-emerald-400' },
    ],
    rows: [
      { title: 'Room A-102 · 3-Sharing', meta: 'Demo Wing A · 2 / 3 occupied', status: '1 Bed Open', tone: 'lime' },
      { title: 'Room B-204 · 2-Sharing', meta: 'Demo Wing B · 1 / 2 occupied', status: '1 Bed Open', tone: 'violet' },
    ],
    lowerTitle: 'Room Allocation',
    lowerBadge: '22 vacant',
    lowerSummary: 'Prevent double-booking with instant bed-level availability across every branch.',
    ctaLabel: 'Manage Rooms',
    ctaTo: '/hostel-management-system#rooms',
  },
};

const DISTRIBUTION_LEGEND = [
  { label: 'Allocated', value: '226 (91.1%)', dotClass: 'bg-[#CFA8FF]' },
  { label: 'Pending', value: '0 (0%)', dotClass: 'bg-[#FF986D]' },
  { label: 'Vacant', value: '22 (8.9%)', dotClass: 'bg-[#D3FC38]' },
] as const;

const SPARKLINE_POINTS = [
  { day: 'Dec 14', value: 2, x: 10, y: 22 },
  { day: 'Dec 15', value: 1, x: 53, y: 34 },
  { day: 'Dec 16', value: 3, x: 97, y: 10 },
  { day: 'Dec 17', value: 1, x: 140, y: 34 },
  { day: 'Dec 18', value: 1, x: 183, y: 34 },
  { day: 'Dec 19', value: 0, x: 227, y: 46 },
  { day: 'Dec 20', value: 0, x: 270, y: 46 },
] as const;

const SPARKLINE_LINE_PATH = SPARKLINE_POINTS.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
const SPARKLINE_AREA_PATH = `${SPARKLINE_LINE_PATH} L 270 50 L 10 50 Z`;

function getRowToneClasses(tone: SampleRow['tone']) {
  if (tone === 'lime') {
    return 'bg-[#D3FC38]/15 text-[#D3FC38] border-[#D3FC38]/25';
  }
  if (tone === 'violet') {
    return 'bg-[#CFA8FF]/15 text-[#CFA8FF] border-[#CFA8FF]/25';
  }
  return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25';
}

export function DashboardShowcaseSection() {
  const [activeTab, setActiveTab] = useState<LeftTabId>('overview');
  const shouldReduceMotion = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start end', 'end start'],
  });
  const purpleScale = useTransform(scrollYProgress, [0, 0.5, 1], [0.92, 1, 0.97]);
  const purpleY = useTransform(scrollYProgress, [0, 1], [18, -14]);

  const leftPanelY = useTransform(scrollYProgress, [0, 0.5, 1], [26, 0, -10]);
  const leftPanelRotateX = useTransform(scrollYProgress, [0, 0.45, 1], [7, 0, -2]);
  const leftPanelRotateY = useTransform(scrollYProgress, [0, 0.45, 1], [4, 0, -1]);
  const leftPanelScale = useTransform(scrollYProgress, [0, 0.45, 1], [0.95, 1, 0.99]);

  const rightPanelY = useTransform(scrollYProgress, [0, 0.5, 1], [42, -8, -20]);
  const rightPanelRotateX = useTransform(scrollYProgress, [0, 0.45, 1], [8, 0, -2]);
  const rightPanelRotateY = useTransform(scrollYProgress, [0, 0.45, 1], [-4, 0, 1]);
  const rightPanelScale = useTransform(scrollYProgress, [0, 0.45, 1], [0.94, 1, 0.99]);

  const emblem1Y = useTransform(scrollYProgress, [0, 1], [22, -24]);
  const emblem1Rotate = useTransform(scrollYProgress, [0, 1], [-12, 4]);
  const emblem2Y = useTransform(scrollYProgress, [0, 1], [-18, 22]);
  const emblem2Rotate = useTransform(scrollYProgress, [0, 1], [10, -6]);
  const emblem3Y = useTransform(scrollYProgress, [0, 1], [-22, 18]);
  const emblem3Rotate = useTransform(scrollYProgress, [0, 1], [16, -2]);
  const emblem4Y = useTransform(scrollYProgress, [0, 1], [24, -18]);
  const emblem4Rotate = useTransform(scrollYProgress, [0, 1], [-8, 8]);
  const emblemScale = useTransform(scrollYProgress, [0, 0.5, 1], [0.92, 1.06, 0.98]);
  const panelData = LEFT_PANEL_DATA[activeTab];

  return (
    <section
      id="dashboard-showcase"
      aria-labelledby="dashboard-showcase-heading"
      className="relative w-full bg-transparent py-10 sm:py-14 lg:py-16 px-4 sm:px-6 lg:px-10 overflow-x-clip"
    >
      <div className="max-w-5xl mx-auto">
        {/* Visual Stage: 5-Layer iPhone-Style Spatial Parallax Composition */}
        <ParallaxScene
          ariaLabel="Interactive 3D Hosteliq dashboard showcase"
          className="mx-auto max-w-[780px]"
          stageClassName="relative px-2 py-4 sm:px-10 sm:py-8 lg:px-12 lg:py-8"
          damping={0.1}
          maxTiltDeg={3.5}
          perspective={1100}
        >
          <div ref={stageRef} className="relative w-full">
            {/* Layer 1 — Background: Compact atmospheric purple backdrop slab (moves least) */}
            <ParallaxLayer
              depth={0.08}
              maxMove={5}
              className="pointer-events-none absolute inset-x-1 top-8 bottom-8 sm:inset-x-6 sm:top-12 sm:bottom-12 lg:inset-x-8 lg:top-14 lg:bottom-14 z-0"
            >
              <motion.div
                aria-hidden="true"
                style={shouldReduceMotion ? undefined : { scale: purpleScale, y: purpleY }}
                className="ds-purple-stage bg-[#CFA8FF] w-full h-full rounded-[26px] sm:rounded-[34px] will-change-transform"
              />
            </ParallaxLayer>

            {/* Layer 2 — Rear Elements: Coordinated inline SVG glass shapes behind dashboard */}
            <ParallaxLayer
              depth={0.22}
              maxMove={12}
              className="pointer-events-none absolute inset-x-1 top-8 bottom-8 sm:inset-x-6 sm:top-12 sm:bottom-12 lg:inset-x-8 lg:top-14 lg:bottom-14 z-10 overflow-hidden rounded-[26px] sm:rounded-[34px]"
            >
              <BackElementsLayer className="w-full h-full" />
            </ParallaxLayer>

            {/* Layer 4 — Foreground Elements: 4 True Transparent PNG 3D Stickers (moves fastest) */}
            <ParallaxLayer
              depth={0.7}
              maxMove={24}
              maxRotate={2.5}
              className="hidden sm:block pointer-events-none select-none absolute inset-0 z-30"
            >
              <motion.div
                className="ds-emblem-parallax absolute top-1 left-0 md:top-2 md:-left-2 lg:top-1 lg:-left-3"
                style={shouldReduceMotion ? undefined : { y: emblem1Y, rotate: emblem1Rotate, scale: emblemScale }}
              >
                <SkeletonImage
                  tone="light"
                  skeletonClassName="rounded-2xl"
                  src={emblemHostelCube}
                  alt="3D glossy Hosteliq isometric hostel building emblem"
                  width={320}
                  height={320}
                  loading="lazy"
                  decoding="async"
                  className="ds-emblem-float ds-emblem-delay-1 w-16 h-16 md:w-20 md:h-20 lg:w-24 lg:h-24 aspect-square object-contain [filter:drop-shadow(0_14px_20px_rgba(15,23,42,0.28))]"
                />
              </motion.div>
              <motion.div
                className="ds-emblem-parallax absolute bottom-14 -left-2 md:bottom-16 md:-left-3 lg:bottom-16 lg:-left-4"
                style={shouldReduceMotion ? undefined : { y: emblem2Y, rotate: emblem2Rotate, scale: emblemScale }}
              >
                <SkeletonImage
                  tone="light"
                  skeletonClassName="rounded-2xl"
                  src={emblemKeycardCube}
                  alt="3D glossy Hosteliq digital keycard access cube emblem"
                  width={320}
                  height={320}
                  loading="lazy"
                  decoding="async"
                  className="ds-emblem-float-alt ds-emblem-delay-2 w-14 h-14 md:w-18 md:h-18 lg:w-20 lg:h-20 aspect-square object-contain [filter:drop-shadow(0_14px_20px_rgba(15,23,42,0.28))]"
                />
              </motion.div>
              <motion.div
                className="ds-emblem-parallax absolute -top-2 right-2 md:-top-3 md:right-1 lg:-top-2 lg:right-0"
                style={shouldReduceMotion ? undefined : { y: emblem3Y, rotate: emblem3Rotate, scale: emblemScale }}
              >
                <SkeletonImage
                  tone="light"
                  skeletonClassName="rounded-2xl"
                  src={emblemSecurityPrism}
                  alt="3D glossy Hosteliq verified security shield prism emblem"
                  width={320}
                  height={320}
                  loading="lazy"
                  decoding="async"
                  className="ds-emblem-float ds-emblem-delay-3 w-16 h-16 md:w-20 md:h-20 lg:w-24 lg:h-24 aspect-square object-contain [filter:drop-shadow(0_14px_20px_rgba(15,23,42,0.28))]"
                />
              </motion.div>
              <motion.div
                className="ds-emblem-parallax absolute bottom-2 right-1 md:bottom-3 md:right-0 lg:bottom-4 lg:-right-2"
                style={shouldReduceMotion ? undefined : { y: emblem4Y, rotate: emblem4Rotate, scale: emblemScale }}
              >
                <SkeletonImage
                  tone="light"
                  skeletonClassName="rounded-full"
                  src={emblemCoinBadge}
                  alt="3D glossy Hosteliq residency ledger coin badge emblem"
                  width={320}
                  height={320}
                  loading="lazy"
                  decoding="async"
                  className="ds-emblem-float-alt ds-emblem-delay-4 w-16 h-16 md:w-20 md:h-20 lg:w-[88px] lg:h-[88px] aspect-square object-contain [filter:drop-shadow(0_14px_20px_rgba(15,23,42,0.28))]"
                />
              </motion.div>
            </ParallaxLayer>

            {/* Layer 3 — Main Subject: Live Interactive Dual Dark Dashboard Panels */}
            <ParallaxLayer
              depth={0.42}
              maxMove={16}
              maxRotate={1.5}
              className="relative z-20"
            >
              <div className="max-w-[660px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-start">
            {/* LEFT FLOATING PANEL (scroll-linked 3D tilt-in) */}
            <motion.div
              style={
                shouldReduceMotion
                  ? undefined
                  : {
                      y: leftPanelY,
                      rotateX: leftPanelRotateX,
                      rotateY: leftPanelRotateY,
                      scale: leftPanelScale,
                      transformStyle: 'preserve-3d',
                    }
              }
              className="ds-dark-panel bg-[#0B0D12] border border-white/15 rounded-2xl p-3.5 sm:p-4 text-white lg:mt-6 min-w-0 will-change-transform"
            >
              {/* Top Interactive Mini-Tabs */}
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <div
                  role="tablist"
                  aria-label="Hosteliq sample dashboard views"
                  className="inline-flex flex-wrap items-center gap-1 rounded-2xl sm:rounded-full bg-white/[0.06] border border-white/10 p-1 w-full sm:w-auto"
                >
                  {LEFT_TABS.map((tab) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-controls="showcase-left-panel-body"
                        onClick={() => setActiveTab(tab.id)}
                        className={`relative px-2.5 sm:px-3 py-1 rounded-full text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CFA8FF] ${
                          isActive
                            ? 'text-[#0B0D12] font-semibold'
                            : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="ds-active-tab"
                            transition={
                              shouldReduceMotion
                                ? { duration: 0 }
                                : { type: 'spring', stiffness: 420, damping: 34 }
                            }
                            className="absolute inset-0 rounded-full bg-white shadow-sm"
                            aria-hidden="true"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Warden Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3.5 border-b border-white/10">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="ds-live-dot w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-medium text-slate-200 truncate">
                    Warden Admin • Demo Residency · Active now
                  </span>
                </div>
                <Badge
                  variant="outline"
                  className="rounded-full border-[#CFA8FF]/30 bg-[#CFA8FF]/15 text-[#CFA8FF] text-[10px] font-semibold px-2 py-0.5 shrink-0"
                >
                  Interactive Demo
                </Badge>
              </div>

              {/* Dynamic Tab Content */}
              <div id="showcase-left-panel-body" role="tabpanel">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTab}
                    initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: -6 }}
                    transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-3.5"
                  >
                    {/* 3 Compact Stat Tiles */}
                    <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2.5">
                      {panelData.stats.map((stat) => {
                        const Icon = stat.icon;
                        return (
                          <div
                            key={stat.label}
                            className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-2.5 sm:p-3 flex flex-col justify-between gap-1.5"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[10px] sm:text-[11px] font-medium text-slate-400 leading-tight">
                                {stat.label}
                              </span>
                              <Icon className={`w-3.5 h-3.5 shrink-0 ${stat.accent}`} aria-hidden="true" />
                            </div>
                            <p className="text-lg sm:text-xl font-bold text-white tracking-tight tabular-nums">
                              {stat.value}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {/* Middle Context Strip (Occupancy bar on Overview OR sample rows on other tabs) */}
                    {panelData.occupancyBar && (
                      <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-200">{panelData.occupancyBar.label}</span>
                          <span className="font-semibold text-[#CFA8FF] tabular-nums">
                            {panelData.occupancyBar.percent}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            initial={shouldReduceMotion ? { scaleX: 0.911 } : { scaleX: 0 }}
                            whileInView={{ scaleX: 0.911 }}
                            viewport={{ once: true, amount: 0.3 }}
                            transition={{ duration: shouldReduceMotion ? 0 : 0.85, ease: [0.16, 1, 0.3, 1] }}
                            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#CFA8FF] to-[#D3FC38]"
                          />
                        </div>
                        <p className="text-[11px] text-slate-400">{panelData.occupancyBar.detail}</p>
                      </div>
                    )}

                    {panelData.rows && (
                      <div className="space-y-2">
                        {panelData.rows.map((row) => (
                          <div
                            key={row.title}
                            className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-100 truncate">{row.title}</p>
                              <p className="text-[10px] text-slate-400 truncate">{row.meta}</p>
                            </div>
                            <Badge
                              variant="outline"
                              className={`text-[10px] font-semibold rounded-full px-2 py-0.5 shrink-0 ${getRowToneClasses(row.tone)}`}
                            >
                              {row.status}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Lower New Complaints / Action Card */}
                    <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-white">
                          {panelData.lowerTitle}
                        </span>
                        <Badge
                          variant="outline"
                          className="rounded-full border-emerald-500/30 bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold px-2 py-0.5"
                        >
                          {panelData.lowerBadge}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{panelData.lowerSummary}</p>
                      <div className="pt-0.5">
                        <Link
                          to={panelData.ctaTo}
                          className="group/cta landing-pill-cta inline-flex items-center gap-1.5 rounded-full bg-[#CFA8FF] hover:bg-[#dcbeff] text-[#0B0D12] font-semibold text-xs px-3.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CFA8FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0D12]"
                        >
                          <span>{panelData.ctaLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5 landing-cta-arrow transition-transform duration-200 group-hover/cta:translate-x-0.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>

            {/* RIGHT FLOATING PANEL (scroll-linked 3D tilt-in) */}
            <motion.div
              style={
                shouldReduceMotion
                  ? undefined
                  : {
                      y: rightPanelY,
                      rotateX: rightPanelRotateX,
                      rotateY: rightPanelRotateY,
                      scale: rightPanelScale,
                      transformStyle: 'preserve-3d',
                    }
              }
              className="ds-dark-panel bg-[#0B0D12] border border-white/15 rounded-2xl p-3.5 sm:p-4 text-white space-y-3 lg:mb-6 lg:-mt-3 min-w-0 will-change-transform"
            >
              {/* Top Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                <span className="text-xs sm:text-sm font-semibold text-white">
                  Student Distribution • Demo Residency
                </span>
                <span className="text-[10px] font-medium text-slate-400 bg-white/[0.06] border border-white/10 rounded-full px-2 py-0.5">
                  Demo Snapshot
                </span>
              </div>

              {/* Donut Ring SVG + Legend */}
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3.5 flex flex-col min-[375px]:flex-row items-center gap-4">
                <div className="relative w-24 h-24 sm:w-[104px] sm:h-[104px] shrink-0 flex items-center justify-center">
                  <svg
                    viewBox="0 0 120 120"
                    className="w-full h-full"
                    role="img"
                    aria-label="Student Distribution donut chart: 248 Total, 226 Allocated (91.1%), 0 Pending (0%), 22 Vacant (8.9%)"
                  >
                    <circle
                      cx={60}
                      cy={60}
                      r={44}
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth={12}
                    />
                    {/* Allocated 91.1% */}
                    <motion.circle
                      cx={60}
                      cy={60}
                      r={44}
                      fill="none"
                      stroke="#CFA8FF"
                      strokeWidth={12}
                      initial={
                        shouldReduceMotion
                          ? { strokeDasharray: '249.8 276.46' }
                          : { strokeDasharray: '0 276.46' }
                      }
                      whileInView={{ strokeDasharray: '249.8 276.46' }}
                      viewport={{ once: true, amount: 0.3 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.9, ease: [0.16, 1, 0.3, 1] }}
                      strokeDashoffset={0}
                      transform="rotate(-90 60 60)"
                    />
                    {/* Vacant 8.9% */}
                    <motion.circle
                      cx={60}
                      cy={60}
                      r={44}
                      fill="none"
                      stroke="#D3FC38"
                      strokeWidth={12}
                      initial={
                        shouldReduceMotion
                          ? { strokeDasharray: '22.8 276.46' }
                          : { strokeDasharray: '0 276.46' }
                      }
                      whileInView={{ strokeDasharray: '22.8 276.46' }}
                      viewport={{ once: true, amount: 0.3 }}
                      transition={{
                        duration: shouldReduceMotion ? 0 : 0.65,
                        delay: shouldReduceMotion ? 0 : 0.25,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      strokeDashoffset={-251.8}
                      transform="rotate(-90 60 60)"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-lg sm:text-xl font-bold text-white leading-none tabular-nums">
                      248
                    </span>
                    <span className="text-[10px] font-medium text-slate-400 mt-1">Total</span>
                  </div>
                </div>

                <ul className="w-full min-w-0 flex-1 space-y-2 text-xs">
                  {DISTRIBUTION_LEGEND.map((item) => (
                    <li key={item.label} className="flex items-center gap-2 text-slate-300 min-w-0">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${item.dotClass}`} aria-hidden="true" />
                      <span className="break-words">
                        {item.label} •{' '}
                        <strong className="font-semibold text-white tabular-nums">{item.value}</strong>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Middle Sparkline: Daily Complaints • Last 7 Days */}
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100">
                    Daily Complaints • Last 7 Days
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/25 rounded-full px-2 py-0.5">
                    <TrendingDown className="w-3 h-3" aria-hidden="true" />
                    0 today
                  </span>
                </div>

                <div className="w-full">
                  <svg
                    viewBox="0 0 280 54"
                    className="w-full h-14 overflow-visible"
                    role="img"
                    aria-label="Daily complaints sparkline trend from Dec 14 to Dec 20 dropping to 0"
                  >
                    <defs>
                      <linearGradient id="dsSparkAreaGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#CFA8FF" stopOpacity="0.32" />
                        <stop offset="100%" stopColor="#CFA8FF" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <line
                      x1="6"
                      y1="46"
                      x2="274"
                      y2="46"
                      stroke="rgba(255,255,255,0.1)"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <motion.path
                      d={SPARKLINE_AREA_PATH}
                      fill="url(#dsSparkAreaGradient)"
                      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0 }}
                      whileInView={{ opacity: 1 }}
                      viewport={{ once: true, amount: 0.3 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.7, delay: shouldReduceMotion ? 0 : 0.25 }}
                    />
                    <motion.path
                      d={SPARKLINE_LINE_PATH}
                      fill="none"
                      stroke="#CFA8FF"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={shouldReduceMotion ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.4 }}
                      whileInView={{ pathLength: 1, opacity: 1 }}
                      viewport={{ once: true, amount: 0.3 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.95, ease: [0.16, 1, 0.3, 1] }}
                    />
                    {SPARKLINE_POINTS.map((point, index) => {
                      const isLast = index === SPARKLINE_POINTS.length - 1;
                      return (
                        <motion.circle
                          key={point.day}
                          cx={point.x}
                          cy={point.y}
                          r={isLast ? 4 : 2.5}
                          fill={isLast ? '#D3FC38' : '#CFA8FF'}
                          stroke="#0B0D12"
                          strokeWidth="1.5"
                          initial={shouldReduceMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }}
                          whileInView={{ opacity: 1, scale: 1 }}
                          viewport={{ once: true, amount: 0.3 }}
                          transition={{
                            duration: shouldReduceMotion ? 0 : 0.3,
                            delay: shouldReduceMotion ? 0 : 0.12 + index * 0.08,
                          }}
                        />
                      );
                    })}
                  </svg>
                  <div className="flex items-center justify-between text-[10px] font-medium text-slate-400 tabular-nums pt-1">
                    <span>Dec 14</span>
                    <span>Dec 17</span>
                    <span>Dec 20</span>
                  </div>
                </div>
              </div>

              {/* Lower New Suggestions Card */}
              <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-white">New Suggestions</span>
                  <Badge
                    variant="outline"
                    className="rounded-full border-[#D3FC38]/30 bg-[#D3FC38]/15 text-[#D3FC38] text-[10px] font-semibold px-2 py-0.5"
                  >
                    0 new
                  </Badge>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Review resident feedback across floors and convert approved ideas into hostel upgrades.
                </p>
                <div className="pt-0.5">
                  <Link
                    to="/hostel-management-system#operations"
                    className="group/cta landing-pill-cta inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-slate-100 text-[#0B0D12] font-semibold text-xs px-3.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CFA8FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0D12]"
                  >
                    <span>Manage Suggestions</span>
                    <ArrowRight className="w-3.5 h-3.5 landing-cta-arrow transition-transform duration-200 group-hover/cta:translate-x-0.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </motion.div>
              </div>
            </ParallaxLayer>
          </div>
        </ParallaxScene>

        {/* Centered Editorial Headline & Caption Below the Visual Stage */}
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 18, scale: 0.95 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="text-center max-w-xl mx-auto mt-6 sm:mt-8 space-y-2.5 sm:space-y-3"
        >
          <h2
            id="dashboard-showcase-heading"
            className="landing-display-heading text-3xl sm:text-4xl lg:text-5xl text-slate-950"
          >
            Hostel management is better together
          </h2>
          <p className="text-xs sm:text-sm lg:text-base text-slate-600 leading-relaxed">
            Track student occupancy, resolve complaints, and manage room allocations in real-time. Keep your residency organized, compliant, and running smoothly from one connected platform.
          </p>
          <p className="text-[11px] font-medium text-slate-500 pt-0.5">
            Illustrative demo preview • Connect your live branches in minutes
          </p>
        </motion.div>
      </div>
    </section>
  );
}
