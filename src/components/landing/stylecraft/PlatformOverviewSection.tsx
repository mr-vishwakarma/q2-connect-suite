import { motion, useReducedMotion } from 'framer-motion';
import { Users, BedDouble, IndianRupee, Wrench, ArrowUpRight, Check } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

const PLATFORM_CARDS = [
  {
    title: 'Student Management',
    description:
      'Keep student profiles, registrations and essential information organized in one place.',
    icon: Users,
    badge: 'Residents & KYC',
    previewRows: [
      { label: 'Ananya Sharma · Room A-204', tag: 'Guardian Verified' },
      { label: 'Rohan Kulkarni · Room B-108', tag: 'Active Resident' },
    ],
  },
  {
    title: 'Room & Accommodation',
    description:
      'Manage room allocation, bed availability and hostel occupancy with greater clarity.',
    icon: BedDouble,
    badge: 'Beds & Floors',
    previewRows: [
      { label: 'Floor 2 · Room 204 (3/3 Occupied)', tag: 'Full' },
      { label: 'Floor 2 · Room 205 (2/3 Occupied)', tag: '1 Bed Open' },
    ],
  },
  {
    title: 'Fees & Finance',
    description:
      'Track fee collections, outstanding balances, digital receipts and financial activity.',
    icon: IndianRupee,
    badge: 'Billing & Receipts',
    previewRows: [
      { label: 'Monthly Rent Receipt #RCPT-1084', tag: '₹8,500 Paid' },
      { label: 'Security Deposit Ledger', tag: 'Refundable Tracked' },
    ],
  },
  {
    title: 'Hostel Operations',
    description:
      'Coordinate the everyday activities that keep your hostel running smoothly.',
    icon: Wrench,
    badge: 'Daily Services',
    previewRows: [
      { label: 'Leave & Mess-Off Approvals', tag: '3 Pending' },
      { label: 'Laundry Slots & Maintenance Desk', tag: 'Live Capacity' },
    ],
  },
];

export function PlatformOverviewSection() {
  const shouldReduceMotion = useReducedMotion();

  return (
    <section
      id="platform"
      className="w-full bg-white py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 border-t border-slate-100"
      aria-labelledby="platform-overview-heading"
    >
      <div className="max-w-7xl mx-auto">
        <div className="max-w-2xl mb-12 sm:mb-16 space-y-3 sm:space-y-4">
          <Badge
            variant="outline"
            className="rounded-full px-3.5 py-1 text-xs font-semibold border-slate-200 bg-slate-50 text-slate-700"
          >
            Platform Overview
          </Badge>
          <h2
            id="platform-overview-heading"
            className="text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-950 tracking-tight leading-[1.12]"
          >
            Everything Connected. Nothing Complicated.
          </h2>
          <p className="text-sm sm:text-base lg:text-lg text-slate-600 leading-relaxed">
            One platform designed to bring your hostel operations, finances and student experience together.
          </p>
        </div>

        {/* Balanced 2x2 Bento Grid (1 col mobile, 2 cols tablet/desktop) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
          {PLATFORM_CARDS.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.title}
                initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
                whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: idx * 0.06, ease: [0.16, 1, 0.3, 1] }}
              >
                <Card className="group h-full rounded-2xl border-slate-200/90 bg-[#F8FAFC]/70 hover:bg-white shadow-xs hover:shadow-md transition-all duration-300 flex flex-col justify-between">
                  <CardHeader className="p-6 pb-4">
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="w-11 h-11 rounded-xl bg-white border border-slate-200/80 text-slate-900 flex items-center justify-center shadow-2xs shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary" className="text-[11px] font-medium bg-white border border-slate-200 text-slate-600">
                          {card.badge}
                        </Badge>
                        <ArrowUpRight className="w-4 h-4 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#E8503A]" />
                      </div>
                    </div>
                    <CardTitle className="text-xl font-bold text-slate-950">
                      {card.title}
                    </CardTitle>
                    <CardDescription className="text-sm text-slate-600 leading-relaxed pt-1">
                      {card.description}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="p-6 pt-0">
                    <div className="rounded-xl bg-white border border-slate-200/80 p-3.5 space-y-2.5">
                      {card.previewRows.map((row) => (
                        <div
                          key={row.label}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-slate-700 font-medium flex items-center gap-1.5 min-w-0 truncate">
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="truncate">{row.label}</span>
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 bg-slate-50 border border-slate-200/70 rounded-full px-2.5 py-0.5 shrink-0">
                            {row.tag}
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
