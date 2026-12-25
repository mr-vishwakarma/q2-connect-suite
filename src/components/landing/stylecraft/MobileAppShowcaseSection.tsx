import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  ArrowUpRight,
  Battery,
  BedDouble,
  Bell,
  Building2,
  CalendarCheck,
  CreditCard,
  DoorOpen,
  IndianRupee,
  QrCode,
  Search,
  Signal,
  Users,
  Wifi,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { ParallaxLayer, ParallaxScene } from '@/components/ParallaxScene';
import mobileWardenCluster from '@/assets/landing/cutouts/mobile-warden-cluster.webp';
import mobileObsidianBg from '@/assets/landing/spatial/mobile-l1-obsidian-bg.webp';
import mobileRfidCard from '@/assets/landing/spatial/mobile-l4-rfid-card.webp';
import mobileQrTile from '@/assets/landing/spatial/mobile-l4-qr-tile.webp';
import { SkeletonImage } from './SkeletonImage';

type QuickActionTab = 'allotment' | 'payments' | 'daily';

interface FeatureFact {
  stat: string;
  caption: string;
}

interface DemoKpi {
  value: string;
  label: string;
  icon: LucideIcon;
  iconTone: string;
}

interface QuickActionItem {
  id: string;
  category: QuickActionTab;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  iconTone: string;
}

const FEATURE_FACTS: readonly FeatureFact[] = [
  { stat: 'Real-Time', caption: 'Live bed & room status' },
  { stat: '100%', caption: 'Digital receipt tracking' },
  { stat: '24/7', caption: 'Resident & warden portal access' },
];

const DEMO_KPIS: readonly DemoKpi[] = [
  {
    value: '248',
    label: 'Beds',
    icon: Users,
    iconTone: 'text-[#FF986D] bg-[#FF986D]/15',
  },
  {
    value: '91.1%',
    label: 'Occupied',
    icon: DoorOpen,
    iconTone: 'text-rose-400 bg-rose-500/15',
  },
  {
    value: '22',
    label: 'Open',
    icon: BedDouble,
    iconTone: 'text-sky-400 bg-sky-500/15',
  },
  {
    value: '₹18.45L',
    label: 'Collected',
    icon: IndianRupee,
    iconTone: 'text-emerald-400 bg-emerald-500/15',
  },
];

const QUICK_ACTION_TABS: readonly { id: QuickActionTab; label: string }[] = [
  { id: 'allotment', label: 'Allotment' },
  { id: 'payments', label: 'Payments' },
  { id: 'daily', label: 'Daily Ops' },
];

const QUICK_ACTIONS: readonly QuickActionItem[] = [
  {
    id: 'allocate-bed',
    category: 'allotment',
    title: 'Allocate vacant bed',
    subtitle: 'Assign student to Wing A, Floor 2',
    icon: BedDouble,
    iconTone: 'bg-sky-500/15 text-sky-400',
  },
  {
    id: 'collect-fee',
    category: 'payments',
    title: 'Collect fee payment',
    subtitle: 'Record rent & security deposit',
    icon: CreditCard,
    iconTone: 'bg-amber-500/15 text-amber-400',
  },
  {
    id: 'approve-leave',
    category: 'daily',
    title: 'Approve leave request',
    subtitle: 'Verify parent & warden consent',
    icon: CalendarCheck,
    iconTone: 'bg-emerald-500/15 text-emerald-400',
  },
  {
    id: 'log-complaint',
    category: 'daily',
    title: 'Log maintenance complaint',
    subtitle: 'Assign room repair ticket',
    icon: Wrench,
    iconTone: 'bg-[#FF986D]/15 text-[#FF986D]',
  },
];

export function MobileAppShowcaseSection() {
  const shouldReduceMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<QuickActionTab>('allotment');
  const sectionRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });
  const glowParallaxY = useTransform(scrollYProgress, [0, 1], [-18, 18]);
  const clusterY = useTransform(scrollYProgress, [0, 1], [26, -20]);
  const clusterRotate = useTransform(scrollYProgress, [0, 1], [-5, 4]);
  const clusterScale = useTransform(scrollYProgress, [0, 0.5, 1], [0.95, 1.05, 0.98]);
  const phoneY = useTransform(scrollYProgress, [0, 1], [16, -12]);
  const phoneRotateY = useTransform(scrollYProgress, [0, 0.45, 1], [-5, 0, 2]);
  const phoneScale = useTransform(scrollYProgress, [0, 0.45, 1], [0.95, 1, 0.99]);

  return (
    <section
      ref={sectionRef}
      id="mobile-portal"
      className="relative w-full bg-[#080C12] text-white overflow-hidden"
      aria-labelledby="mobile-showcase-heading"
    >
      <ParallaxScene
        className="w-full"
        stageClassName="relative w-full py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 overflow-hidden"
        planeClassName="relative w-full"
        showMotionControl={false}
        renderLighting={false}
        damping={0.09}
        maxTiltDeg={0}
        perspective={1200}
      >
        {/* Layer 1 — Dark moody architectural studio atmosphere (subtle spatial depth) */}
        <ParallaxLayer
          depth={0.08}
          maxMove={10}
          maxRotate={0}
          className="pointer-events-none select-none absolute -inset-[4%] w-[108%] h-[108%] z-0"
        >
          <motion.img
            src={mobileObsidianBg}
            alt="Dark obsidian architectural studio backdrop with soft sapphire, teal, and violet atmospheric lighting"
            width={1600}
            height={900}
            loading="lazy"
            decoding="async"
            style={shouldReduceMotion ? undefined : { y: glowParallaxY }}
            className="w-full h-full object-cover object-center opacity-90 will-change-transform"
          />
        </ParallaxLayer>

        {/* Layer 5 — Dynamic subtle obsidian rim light & directional sheen */}
        <div aria-hidden="true" className="mobile-ps-rimlight" />

        <div className="relative z-10 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
        {/* Left Column: Editorial Headline, Coral Portal Card & Truthful Facts */}
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 space-y-6 sm:space-y-7"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-slate-200">
            <span className="w-4 h-4 rounded bg-[#FF986D]/15 text-[#FF986D] flex items-center justify-center shrink-0">
              <Building2 className="w-3 h-3" aria-hidden="true" />
            </span>
            <span>Hosteliq Mobile &amp; Web Portal</span>
          </div>

          <div className="space-y-4">
            <h2
              id="mobile-showcase-heading"
              className="landing-display-heading text-4xl sm:text-5xl lg:text-6xl text-white"
            >
              Hostel operations at your fingertips
            </h2>
            <p className="text-sm sm:text-base text-slate-300 max-w-md leading-relaxed">
              Room allotments, fee collections, student records, and daily complaints — managed on the go. Built for wardens, owners, and staff.
            </p>
          </div>

          <div>
            <Link
              to="/login"
              className="landing-pill-cta group bg-[#FF986D] hover:bg-[#ff8a58] text-slate-950 rounded-2xl p-3.5 inline-flex items-center gap-3.5 shadow-lg shadow-[#FF986D]/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF986D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#080C12] max-w-full"
            >
              <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white text-slate-950 flex items-center justify-center shrink-0 shadow-sm">
                <QrCode className="w-9 h-9 sm:w-10 sm:h-10 stroke-[1.75]" aria-hidden="true" />
              </span>
              <span className="min-w-0 pr-1">
                <span className="block font-bold text-sm sm:text-[15px] leading-tight text-slate-950">
                  Open Hosteliq Web &amp; PWA
                </span>
                <span className="block text-xs text-slate-900/80 leading-snug mt-0.5">
                  Instant mobile browser &amp; installable web app
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-950 mt-1.5">
                  <span>Sign in to console</span>
                  <ArrowUpRight
                    className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </span>
              </span>
            </Link>
          </div>

          <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-3 sm:gap-6 pt-5 border-t border-slate-800/80 max-w-md">
            {FEATURE_FACTS.map((fact) => (
              <div
                key={fact.stat}
                className="min-w-0 flex items-baseline justify-between gap-3 min-[420px]:block"
              >
                <p className="font-display font-extrabold text-xl xs:text-2xl sm:text-3xl text-white tracking-tight leading-none shrink-0">
                  {fact.stat}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-400 leading-snug min-[420px]:mt-1.5 text-right min-[420px]:text-left">
                  {fact.caption}
                </p>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Right Column: Overlapping 3D Cluster + Realistic Dark Phone Bezel */}
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{
            duration: shouldReduceMotion ? 0 : 0.55,
            delay: shouldReduceMotion ? 0 : 0.08,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="lg:col-span-7 flex justify-center lg:justify-end"
        >
          <div
            className="relative w-full flex flex-col sm:flex-row items-center justify-center lg:justify-end gap-4 sm:gap-0 mx-auto lg:mx-0"
            style={{ perspective: '1200px' }}
          >
            {/* Layer 2 — Rear subtle frosted orbital halo ring behind the cluster & phone */}
            <ParallaxLayer
              depth={0.26}
              maxMove={14}
              maxRotate={1}
              className="hidden sm:block pointer-events-none absolute right-2 top-8 w-[380px] h-[380px] lg:w-[440px] lg:h-[440px] rounded-full border border-[#CFA8FF]/18 bg-[radial-gradient(circle,rgba(59,124,246,0.10)_0%,rgba(45,212,191,0.06)_48%,transparent_72%)] z-0"
            >
              <span aria-hidden="true" />
            </ParallaxLayer>

            {/* Layer 4 — Floating matte-obsidian smart RFID keycard (top-left foreground) */}
            <ParallaxLayer
              depth={0.82}
              maxMove={26}
              maxRotate={3}
              className="hidden sm:block pointer-events-none select-none absolute -top-6 left-2 lg:left-4 xl:left-6 w-20 lg:w-24 xl:w-28 aspect-square z-30"
            >
              <SkeletonImage
                tone="dark"
                skeletonClassName="rounded-xl"
                src={mobileRfidCard}
                alt="Floating matte-obsidian smart RFID hostel keycard with electric-lime edge trim"
                width={320}
                height={320}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-contain [filter:drop-shadow(0_16px_24px_rgba(0,0,0,0.6))]"
              />
            </ParallaxLayer>

            {/* Layer 4 — Floating smoked-glass coral QR verification tile (bottom-right foreground) */}
            <ParallaxLayer
              depth={0.82}
              maxMove={28}
              maxRotate={3}
              className="hidden sm:block pointer-events-none select-none absolute -bottom-7 -right-2 lg:-right-4 w-20 lg:w-24 xl:w-28 aspect-square z-30"
            >
              <SkeletonImage
                tone="dark"
                skeletonClassName="rounded-xl"
                src={mobileQrTile}
                alt="Floating dark smoked-glass and coral QR receipt verification tile"
                width={320}
                height={320}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-contain [filter:drop-shadow(0_16px_24px_rgba(0,0,0,0.65))]"
              />
            </ParallaxLayer>

            {/* Layer 3a — Glowing transparent 3D glass hostel cluster */}
            <ParallaxLayer
              depth={0.44}
              maxMove={18}
              maxRotate={1.5}
              className="hidden sm:flex items-end justify-center w-40 md:w-40 lg:w-44 xl:w-60 aspect-square shrink-0 sm:-mr-6 md:-mr-8 lg:-mr-6 xl:-mr-5 z-10 pointer-events-none select-none self-center sm:mt-16"
            >
              <motion.div
                style={
                  shouldReduceMotion
                    ? undefined
                    : { y: clusterY, rotate: clusterRotate, scale: clusterScale }
                }
                className="w-full h-full will-change-transform"
              >
                <SkeletonImage
                  tone="dark"
                  skeletonClassName="rounded-3xl"
                  src={mobileWardenCluster}
                  alt="3D glowing glass hostel building, gold room key, rupee coin, and bunk bed for mobile warden management"
                  width={640}
                  height={640}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-contain [filter:drop-shadow(0_20px_30px_rgba(0,0,0,0.55))]"
                />
              </motion.div>
            </ParallaxLayer>

            {/* Layer 3b — Realistic Dark Phone Bezel (interactive tabs stay razor-sharp!) */}
            <ParallaxLayer
              depth={0.32}
              maxMove={12}
              maxRotate={1}
              className="relative z-20 shrink w-full max-w-[330px] sm:max-w-[348px] xl:max-w-[368px]"
            >
            <motion.div
              style={
                shouldReduceMotion
                  ? undefined
                  : { y: phoneY, rotateY: phoneRotateY, scale: phoneScale, transformStyle: 'preserve-3d' }
              }
              className="w-full rounded-[36px] border-[6px] border-slate-800/90 bg-[#0D1117] ring-1 ring-white/10 shadow-[0_30px_80px_-15px_rgba(0,0,0,0.85)] overflow-hidden relative will-change-transform"
            >
              {/* Top Phone Status Bar */}
              <div className="flex items-center justify-between px-5 pt-3 pb-2 text-slate-200">
                <span className="text-[11px] font-semibold tabular-nums">09:41</span>
                <span
                  className="w-20 h-5 rounded-full bg-black border border-white/5"
                  aria-hidden="true"
                />
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <Signal className="w-3 h-3" />
                  <Wifi className="w-3 h-3" />
                  <Battery className="w-3.5 h-3.5" />
                </span>
              </div>

              {/* Console App Header */}
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.06]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-[#FF986D]/15 border border-[#FF986D]/30 text-[#FF986D] flex items-center justify-center shrink-0">
                    <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate leading-tight">
                      Hosteliq · Warden Console
                    </p>
                    <p className="text-[10px] text-slate-400 truncate leading-tight">
                      Demo Residency
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="rounded-full bg-[#D3FC38]/15 border border-[#D3FC38]/30 px-2 py-0.5 text-[10px] font-semibold text-[#D3FC38]">
                    Demo Preview
                  </span>
                  <Bell className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                </div>
              </div>

              {/* Demo Dashboard Metrics */}
              <div className="p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center gap-2 rounded-xl bg-white/[0.04] border border-white/[0.08] px-3 py-2 text-[11px] text-slate-400">
                  <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                  <span className="truncate">Search students, rooms, receipts...</span>
                </div>

                <div
                  className="grid grid-cols-2 gap-2"
                  aria-label="Sample hostel KPI metrics (Demo Preview)"
                >
                  {DEMO_KPIS.map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                      <div
                        key={kpi.label}
                        className="rounded-xl bg-white/[0.04] border border-white/[0.07] p-2 space-y-1.5"
                      >
                        <div
                          className={`w-5 h-5 rounded-md flex items-center justify-center ${kpi.iconTone}`}
                        >
                          <Icon className="w-3 h-3" aria-hidden="true" />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-white tabular-nums leading-tight">
                            {kpi.value}{' '}
                          </p>
                          <p className="text-[10px] text-slate-400 leading-tight truncate">
                            {kpi.label}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] px-3 py-2 flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-300">Wing A · Floor 2</span>
                  <span className="text-[10px] font-medium text-emerald-400">
                    Demo Preview
                  </span>
                </div>
              </div>

              {/* Bottom Quick Action Sheet */}
              <div className="rounded-t-2xl bg-[#151A22] border-t border-white/10 p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-white">Choose quick action</p>
                  <X className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                </div>

                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="tablist"
                  aria-label="Quick action categories"
                >
                  {QUICK_ACTION_TABS.map((tab) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        id={`mobile-qa-tab-${tab.id}`}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-controls="mobile-quick-action-panel"
                        onClick={() => setActiveTab(tab.id)}
                        className={`relative rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF986D] ${
                          isActive
                            ? 'text-white'
                            : 'bg-white/[0.04] text-slate-400 border border-white/[0.08] hover:text-slate-200'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="mobile-quick-action-tab"
                            transition={
                              shouldReduceMotion
                                ? { duration: 0 }
                                : { type: 'spring', stiffness: 420, damping: 34 }
                            }
                            className="absolute inset-0 rounded-full bg-white/15 border border-white/25"
                            aria-hidden="true"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  id="mobile-quick-action-panel"
                  role="tabpanel"
                  aria-labelledby={`mobile-qa-tab-${activeTab}`}
                  className="space-y-2"
                >
                  {QUICK_ACTIONS.map((action) => {
                    const Icon = action.icon;
                    const highlighted = action.category === activeTab;
                    return (
                      <button
                        key={action.id}
                        type="button"
                        onClick={() => setActiveTab(action.category)}
                        className={`w-full text-left flex items-center gap-2.5 rounded-xl border px-2.5 py-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF986D] ${
                          highlighted
                            ? 'border-white/25 bg-white/[0.09] shadow-sm'
                            : 'border-white/[0.06] bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.06]'
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${action.iconTone}`}
                        >
                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-white truncate leading-tight">
                            {action.title}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate leading-tight mt-0.5">
                            {action.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
            </ParallaxLayer>
          </div>
        </motion.div>
      </div>
      </ParallaxScene>
    </section>
  );
}
