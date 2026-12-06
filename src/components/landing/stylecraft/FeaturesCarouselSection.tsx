import { useEffect, useState } from 'react';
import {
  Users,
  BedDouble,
  Receipt,
  WashingMachine,
  Building2,
  CheckCircle2,
  QrCode,
  Clock,
  TrendingUp,
} from 'lucide-react';
import {
  Carousel,
  CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

const FEATURE_SLIDES = [
  {
    id: 'student-management',
    category: 'Residents',
    title: 'Student Management',
    description:
      'Maintain complete resident profiles, room assignments, guardian details, and registration records in one searchable directory.',
    icon: Users,
    uiHeader: 'Resident Directory · Sunrise Wing',
    uiBadges: ['248 Active', 'Guardian Linked'],
    rows: [
      { left: 'Meera Kulkarni · Room A-104', right: 'Parent Contact Verified' },
      { left: 'Siddharth Rao · Room B-202', right: 'Monthly Billing Active' },
      { left: 'Kavya Nair · Room A-301', right: 'ID & Deposit Recorded' },
    ],
  },
  {
    id: 'room-bed-management',
    category: 'Accommodation',
    title: 'Room & Bed Management',
    description:
      'Monitor bed occupancy across floors, check room capacity in real time, and allocate vacant beds without double booking.',
    icon: BedDouble,
    uiHeader: 'Floor Occupancy · Wing A & B',
    uiBadges: ['91.8% Occupied', '22 Beds Open'],
    rows: [
      { left: 'Room 101 · 3-Sharing', right: '3 / 3 Occupied' },
      { left: 'Room 102 · 3-Sharing', right: '2 / 3 Occupied · 1 Open' },
      { left: 'Room 204 · 2-Sharing', right: '1 / 2 Occupied · 1 Open' },
    ],
  },
  {
    id: 'fee-receipts',
    category: 'Finance',
    title: 'Fee Management and Digital Receipts',
    description:
      'Record monthly fee collections, separate security deposits clearly, and generate QR-verifiable PDF receipts automatically.',
    icon: Receipt,
    uiHeader: 'Fee Ledger & Digital Receipts',
    uiBadges: ['Rent vs Deposit Split', 'QR Verified'],
    rows: [
      { left: 'RCPT-DEMO-1084 · Monthly Fee', right: '₹8,500 · Settled' },
      { left: 'RCPT-DEP-0412 · Refundable Deposit', right: '₹5,000 · Held Safely' },
      { left: 'Balance Alert Sync', right: 'Auto-Cleared on Payment' },
    ],
  },
  {
    id: 'laundry-services',
    category: 'Resident Services',
    title: 'Laundry and Student Services',
    description:
      'Configure washing machine schedules and slot capacities while giving students mobile slot booking, leave requests, and support.',
    icon: WashingMachine,
    uiHeader: 'Hostel Services · Daily Schedule',
    uiBadges: ['Live Slot Capacity', 'Mobile Friendly'],
    rows: [
      { left: '08:00 AM – 09:00 AM · Machine #1', right: '1 / 2 Booked' },
      { left: 'Mess-Off Request · 14–18 Nov', right: 'Approved' },
      { left: 'Maintenance Ticket · Room B-104', right: 'Assigned' },
    ],
  },
  {
    id: 'analytics-branches',
    category: 'Multi-Branch',
    title: 'Hostel Analytics and Branch Management',
    description:
      'Switch between hostel branches cleanly, track collection trends, and monitor branch capacity limits from a unified portal.',
    icon: Building2,
    uiHeader: 'Branch Control & Performance',
    uiBadges: ['Multi-Branch', 'Role Scoped'],
    rows: [
      { left: 'North Campus Residency', right: '94% Occupancy' },
      { left: 'Central Women’s Wing', right: '89% Occupancy' },
      { left: 'Monthly Net Collection Rate', right: '94.3% Collected' },
    ],
  },
];

export function FeaturesCarouselSection() {
  const [api, setApi] = useState<CarouselApi>();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [scrollSnaps, setScrollSnaps] = useState<number[]>([]);

  useEffect(() => {
    if (!api) return;

    const updateSelection = () => {
      setSelectedIndex(api.selectedScrollSnap());
      setScrollSnaps(api.scrollSnapList());
    };

    updateSelection();
    api.on('select', updateSelection);
    api.on('reInit', updateSelection);

    return () => {
      api.off('select', updateSelection);
      api.off('reInit', updateSelection);
    };
  }, [api]);

  return (
    <section
      id="features"
      className="w-full bg-[#F8FAFC] py-16 sm:py-24 lg:py-28 px-4 sm:px-6 lg:px-10 border-t border-slate-200/70 overflow-x-clip"
      aria-labelledby="features-carousel-heading"
    >
      <div className="max-w-7xl mx-auto">
        <Carousel
          setApi={setApi}
          opts={{ align: 'start', loop: false }}
          className="w-full"
          aria-roledescription="carousel"
          aria-label="Hosteliq Product Features"
        >
          {/* Header Row + Desktop Controls */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-10 sm:mb-12">
            <div className="max-w-2xl space-y-3 sm:space-y-4">
              <Badge
                variant="outline"
                className="rounded-full px-3.5 py-1 text-xs font-semibold border-slate-200 bg-white text-slate-700"
              >
                Feature Explorer
              </Badge>
              <h2
                id="features-carousel-heading"
                className="text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-950 tracking-tight leading-[1.12]"
              >
                Powerful Tools for Everyday Hostel Life.
              </h2>
              <p className="text-sm sm:text-base lg:text-lg text-slate-600 leading-relaxed">
                Explore the features that help simplify hostel management.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-start sm:self-end">
              <CarouselPrevious
                className="static translate-y-0 h-10 w-10 rounded-full border-slate-300 bg-white text-slate-900 hover:bg-slate-900 hover:text-white disabled:opacity-35"
                aria-label="Previous feature slide"
              />
              <CarouselNext
                className="static translate-y-0 h-10 w-10 rounded-full border-slate-300 bg-white text-slate-900 hover:bg-slate-900 hover:text-white disabled:opacity-35"
                aria-label="Next feature slide"
              />
            </div>
          </div>

          {/* Slides Container (1 slide on mobile, partial peek of next slide on md/lg+) */}
          <CarouselContent className="-ml-4 sm:-ml-6">
            {FEATURE_SLIDES.map((slide, idx) => {
              const Icon = slide.icon;
              return (
                <CarouselItem
                  key={slide.id}
                  className="pl-4 sm:pl-6 basis-full md:basis-[82%] lg:basis-[66%]"
                  aria-roledescription="slide"
                  aria-label={`${idx + 1} of ${FEATURE_SLIDES.length}: ${slide.title}`}
                >
                  <Card className="h-full rounded-2xl sm:rounded-3xl border-slate-200/90 bg-white shadow-sm overflow-hidden flex flex-col justify-between">
                    <CardContent className="p-6 sm:p-8 space-y-6">
                      {/* Slide Meta & Title */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-2.5">
                          <div className="flex items-center gap-2.5">
                            <span className="w-9 h-9 rounded-xl bg-[#E8503A]/10 text-[#E8503A] flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4" />
                            </span>
                            <Badge variant="secondary" className="text-xs font-medium bg-slate-100 text-slate-700">
                              {slide.category}
                            </Badge>
                          </div>
                          <h3 className="text-xl sm:text-2xl font-bold text-slate-950 tracking-tight">
                            {slide.title}
                          </h3>
                          <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
                            {slide.description}
                          </p>
                        </div>
                      </div>

                      {/* Sanitized Product UI Mockup Visual */}
                      <div className="rounded-xl sm:rounded-2xl bg-[#F8FAFC] border border-slate-200/90 p-4 sm:p-5 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                            {slide.id === 'fee-receipts' ? (
                              <QrCode className="w-4 h-4 text-[#E8503A]" />
                            ) : slide.id === 'analytics-branches' ? (
                              <TrendingUp className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Clock className="w-4 h-4 text-slate-500" />
                            )}
                            <span>{slide.uiHeader}</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {slide.uiBadges.map((b) => (
                              <Badge
                                key={b}
                                variant="outline"
                                className="text-[10px] font-semibold bg-white border-slate-200 text-slate-600"
                              >
                                {b}
                              </Badge>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          {slide.rows.map((row) => (
                            <div
                              key={row.left}
                              className="flex flex-col xs:flex-row xs:items-center justify-between gap-1 xs:gap-3 rounded-xl bg-white border border-slate-200/70 px-3.5 py-2.5 text-xs"
                            >
                              <span className="font-medium text-slate-800 flex items-center gap-2 min-w-0">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span className="truncate">{row.left}</span>
                              </span>
                              <span className="text-[11px] font-semibold text-slate-600 shrink-0 pl-5 xs:pl-0">
                                {row.right}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </CarouselItem>
              );
            })}
          </CarouselContent>

          {/* Dot Slide Indicators */}
          <div className="flex items-center justify-between gap-4 mt-6 sm:mt-8">
            <div className="flex items-center gap-2" role="tablist" aria-label="Feature slides navigation">
              {scrollSnaps.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={selectedIndex === idx}
                  aria-label={`Go to slide ${idx + 1}`}
                  onClick={() => api?.scrollTo(idx)}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    selectedIndex === idx
                      ? 'w-7 bg-slate-950'
                      : 'w-2 bg-slate-300 hover:bg-slate-400'
                  }`}
                />
              ))}
            </div>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {selectedIndex + 1} / {FEATURE_SLIDES.length}
            </span>
          </div>
        </Carousel>
      </div>
    </section>
  );
}
