import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Users,
  BedDouble,
  DoorOpen,
  IndianRupee,
  Clock,
  Wallet,
  CheckCircle2,
  Building2,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';

const DEMO_METRICS = [
  {
    label: 'Total Students',
    value: '248',
    detail: 'Across 3 floors',
    icon: Users,
    accent: 'text-slate-900 bg-slate-100',
  },
  {
    label: 'Room Occupancy',
    value: '91.8%',
    detail: '248 / 270 beds filled',
    icon: BedDouble,
    accent: 'text-emerald-700 bg-emerald-50',
  },
  {
    label: 'Available Beds',
    value: '22',
    detail: 'Ready for allocation',
    icon: DoorOpen,
    accent: 'text-sky-700 bg-sky-50',
  },
  {
    label: 'Fee Collection',
    value: '₹18.45L',
    detail: 'This billing cycle',
    icon: IndianRupee,
    accent: 'text-[#E8503A] bg-[#E8503A]/10',
  },
  {
    label: 'Pending Payments',
    value: '14',
    detail: '₹1,12,000 balance',
    icon: Clock,
    accent: 'text-amber-700 bg-amber-50',
  },
  {
    label: 'Financial Overview',
    value: '94.3%',
    detail: 'Rent collection rate',
    icon: Wallet,
    accent: 'text-teal-700 bg-teal-50',
  },
];

const DEMO_RECENT_PAYMENTS = [
  { name: 'Riya Sharma', room: 'A-204', receipt: 'RCPT-DEMO-1084', amount: '₹8,500', mode: 'UPI', status: 'Settled' },
  { name: 'Arjun Nair', room: 'B-102', receipt: 'RCPT-DEMO-1083', amount: '₹9,000', mode: 'Bank', status: 'Settled' },
  { name: 'Neha Verma', room: 'C-301', receipt: 'RCPT-DEMO-1082', amount: '₹7,500', mode: 'Cash', status: 'Partial' },
];

const DEMO_ROOMS = [
  { room: 'A-101', sharing: '3-Sharing', occupied: 3, capacity: 3, rent: '₹8,000', state: 'Full' },
  { room: 'A-102', sharing: '3-Sharing', occupied: 2, capacity: 3, rent: '₹8,000', state: '1 Bed Open' },
  { room: 'B-201', sharing: '2-Sharing', occupied: 1, capacity: 2, rent: '₹9,500', state: '1 Bed Open' },
  { room: 'C-304', sharing: '2-Sharing', occupied: 2, capacity: 2, rent: '₹9,500', state: 'Full' },
];

export function DashboardShowcaseSection() {
  const [activeTab, setActiveTab] = useState<'overview' | 'rooms' | 'finance'>('overview');
  const shouldReduceMotion = useReducedMotion();

  return (
    <section
      id="dashboard-showcase"
      className="relative w-full bg-gradient-to-b from-[#F8FAFC] via-white to-[#F8FAFC] py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 overflow-x-clip"
      aria-labelledby="dashboard-showcase-heading"
    >
      <div className="max-w-7xl mx-auto">
        {/* Centered Header */}
        <motion.div
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
          whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="text-center max-w-2xl mx-auto mb-12 sm:mb-16 space-y-3 sm:space-y-4"
        >
          <Badge variant="outline" className="rounded-full px-3.5 py-1 text-xs font-semibold border-slate-200 bg-white text-slate-700 shadow-xs">
            Unified Control Console
          </Badge>
          <h2
            id="dashboard-showcase-heading"
            className="text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-950 tracking-tight leading-[1.12]"
          >
            Your Entire Hostel. One Clear View.
          </h2>
          <p className="text-sm sm:text-base lg:text-lg text-slate-600 leading-relaxed">
            Manage students, rooms, payments and everyday hostel operations from one connected platform.
          </p>
        </motion.div>

        {/* Main Mockup Stage with Subtle Optional Floating Callouts (Desktop Only, max 3) */}
        <div className="relative max-w-6xl mx-auto">
          <motion.div
            initial={
              shouldReduceMotion
                ? { opacity: 1, scale: 1, y: 0 }
                : { opacity: 0, scale: 0.94, y: 24 }
            }
            whileInView={{ opacity: 1, scale: 1, y: 0 }}
            viewport={{ once: true, amount: 0.18 }}
            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            className="relative rounded-2xl sm:rounded-3xl bg-white border border-slate-200/90 shadow-[0_32px_70px_-18px_rgba(15,23,42,0.14)] overflow-hidden"
          >
            <Tabs
              value={activeTab}
              onValueChange={(val) => setActiveTab(val as 'overview' | 'rooms' | 'finance')}
            >
              {/* Browser / App Window Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 bg-slate-50/90 border-b border-slate-200/80">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src="/hosteliq-logo.png"
                      alt="Hostel IQ"
                      width={24}
                      height={24}
                      loading="lazy"
                      decoding="async"
                      className="w-6 h-6 object-contain shrink-0"
                    />
                    <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                      Sunrise Residency
                    </span>
                    <Badge variant="secondary" className="text-[10px] font-medium bg-white border border-slate-200 text-slate-600 shrink-0">
                      Demo Preview
                    </Badge>
                  </div>
                </div>

                {/* Clean View Switcher Tabs */}
                <TabsList className="grid w-full sm:w-auto grid-cols-3 h-8 bg-slate-200/70 p-0.5 rounded-full">
                  <TabsTrigger value="overview" className="text-[11px] sm:text-xs rounded-full px-3 data-[state=active]:bg-white data-[state=active]:text-slate-950">
                    Overview
                  </TabsTrigger>
                  <TabsTrigger value="rooms" className="text-[11px] sm:text-xs rounded-full px-3 data-[state=active]:bg-white data-[state=active]:text-slate-950">
                    Rooms
                  </TabsTrigger>
                  <TabsTrigger value="finance" className="text-[11px] sm:text-xs rounded-full px-3 data-[state=active]:bg-white data-[state=active]:text-slate-950">
                    Finance
                  </TabsTrigger>
                </TabsList>
              </div>

              {/* Inner Dashboard Canvas */}
              <div className="p-4 sm:p-6 lg:p-8 bg-white">
                <TabsContent value="overview" className="mt-0 space-y-5 sm:space-y-6">
                  {/* 6 Supported Application Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    {DEMO_METRICS.map((m) => {
                      const Icon = m.icon;
                      return (
                        <Card key={m.label} className="rounded-xl border-slate-200/80 bg-slate-50/50 shadow-none hover:shadow-sm transition-shadow">
                          <CardContent className="p-3.5 sm:p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-medium text-slate-500 leading-tight">
                                {m.label}
                              </span>
                              <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${m.accent}`}>
                                <Icon className="w-3.5 h-3.5" />
                              </span>
                            </div>
                            <p className="text-lg sm:text-xl font-bold text-slate-950 tracking-tight">
                              {m.value}
                            </p>
                            <p className="text-[11px] text-slate-500">{m.detail}</p>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>

                  {/* Lower Split: Occupancy Overview + Payment Activity */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
                    <Card className="lg:col-span-5 rounded-xl border-slate-200/80 bg-white shadow-xs hover:shadow-sm">
                      <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-sm font-semibold text-slate-900">
                          Occupancy Overview
                        </CardTitle>
                        <Building2 className="w-4 h-4 text-slate-400" />
                      </CardHeader>
                      <CardContent className="p-4 pt-2 space-y-3.5">
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-600 font-medium">Occupied Beds (248)</span>
                            <span className="font-semibold text-slate-900">91.8%</span>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full w-[91.8%] rounded-full bg-slate-900" />
                          </div>
                        </div>

                        <Separator className="bg-slate-100" />

                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-lg bg-slate-50 p-2.5">
                            <p className="text-[11px] text-slate-500">Wing A</p>
                            <p className="text-sm font-bold text-slate-900">96%</p>
                          </div>
                          <div className="rounded-lg bg-slate-50 p-2.5">
                            <p className="text-[11px] text-slate-500">Wing B</p>
                            <p className="text-sm font-bold text-slate-900">90%</p>
                          </div>
                          <div className="rounded-lg bg-slate-50 p-2.5">
                            <p className="text-[11px] text-slate-500">Wing C</p>
                            <p className="text-sm font-bold text-slate-900">89%</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card className="lg:col-span-7 rounded-xl border-slate-200/80 bg-white shadow-xs hover:shadow-sm">
                      <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-sm font-semibold text-slate-900">
                          Recent Payment Activity
                        </CardTitle>
                        <Receipt className="w-4 h-4 text-slate-400" />
                      </CardHeader>
                      <CardContent className="p-4 pt-2">
                        <div className="divide-y divide-slate-100">
                          {DEMO_RECENT_PAYMENTS.map((item) => (
                            <div
                              key={item.receipt}
                              className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 truncate">
                                  {item.name} · <span className="font-normal text-slate-500">Room {item.room}</span>
                                </p>
                                <p className="text-[11px] text-slate-500 font-mono">{item.receipt}</p>
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="font-bold text-slate-900">{item.amount}</span>
                                <Badge
                                  variant="outline"
                                  className={
                                    item.status === 'Settled'
                                      ? 'text-[10px] border-emerald-200 bg-emerald-50 text-emerald-700'
                                      : 'text-[10px] border-amber-200 bg-amber-50 text-amber-700'
                                  }
                                >
                                  {item.status}
                                </Badge>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                </TabsContent>

                <TabsContent value="rooms" className="mt-0 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Room & Bed Allocation Matrix</h3>
                      <p className="text-xs text-slate-500">Real-time bed vacancy across active branches</p>
                    </div>
                    <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-50">
                      22 Vacant Beds
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {DEMO_ROOMS.map((room) => (
                      <Card key={room.room} className="rounded-xl border-slate-200/80 bg-slate-50/50 shadow-none">
                        <CardContent className="p-4 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900 text-sm">Room {room.room}</span>
                            <Badge variant="outline" className="text-[10px] bg-white">
                              {room.state}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-500">
                            {room.sharing} · {room.rent}/mo
                          </p>
                          <div className="flex gap-1.5 pt-1">
                            {Array.from({ length: room.capacity }).map((_, idx) => (
                              <span
                                key={idx}
                                className={`h-2 flex-1 rounded-full ${
                                  idx < room.occupied ? 'bg-slate-900' : 'bg-emerald-400/70'
                                }`}
                              />
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </TabsContent>

                <TabsContent value="finance" className="mt-0 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Card className="rounded-xl border-slate-200/80 bg-slate-50/50 shadow-none">
                      <CardContent className="p-4">
                        <p className="text-xs text-slate-500">Operating Rent Collected</p>
                        <p className="text-2xl font-bold text-slate-950 mt-1">₹18,45,000</p>
                        <p className="text-[11px] text-emerald-700 mt-1 flex items-center gap-1">
                          <TrendingUp className="w-3 h-3" /> 94.3% settled
                        </p>
                      </CardContent>
                    </Card>
                    <Card className="rounded-xl border-slate-200/80 bg-slate-50/50 shadow-none">
                      <CardContent className="p-4">
                        <p className="text-xs text-slate-500">Security Deposit Liability</p>
                        <p className="text-2xl font-bold text-slate-950 mt-1">₹12,40,000</p>
                        <p className="text-[11px] text-slate-500 mt-1">Held in separate refundable ledger</p>
                      </CardContent>
                    </Card>
                    <Card className="rounded-xl border-slate-200/80 bg-slate-50/50 shadow-none">
                      <CardContent className="p-4">
                        <p className="text-xs text-slate-500">Outstanding Rent Dues</p>
                        <p className="text-2xl font-bold text-[#E8503A] mt-1">₹1,12,000</p>
                        <p className="text-[11px] text-slate-500 mt-1">14 pending invoices</p>
                      </CardContent>
                    </Card>
                  </div>
                </TabsContent>
              </div>
            </Tabs>
          </motion.div>

          {/* Subtle Desktop Context Badges (Static/Gentle Depth — Max 3, Zero Continuous Floating) */}
          <div className="hidden xl:flex items-center justify-between gap-4 mt-5 px-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-white border border-slate-200/90 px-4 py-2 shadow-sm text-xs text-slate-700">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                <strong className="text-slate-950">Occupancy Overview:</strong> 91.8% beds allocated
              </span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white border border-slate-200/90 px-4 py-2 shadow-sm text-xs text-slate-700">
              <IndianRupee className="w-3.5 h-3.5 text-[#E8503A]" />
              <span>
                <strong className="text-slate-950">Fee Collection:</strong> Separate rent & refundable deposits
              </span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white border border-slate-200/90 px-4 py-2 shadow-sm text-xs text-slate-700">
              <Receipt className="w-3.5 h-3.5 text-slate-700" />
              <span>
                <strong className="text-slate-950">Payment Activity:</strong> Instant verifiable receipts
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
