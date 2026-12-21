import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowUpRight,
  BedDouble,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  CreditCard,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { SeoHead } from '@/components/seo/SeoHead';
import { CANONICAL_SITE_URL } from '@/config/env';
import { PublicDirectoryHeader } from '@/components/landing/PublicDirectoryHeader';
import { LandingFooter } from '@/components/landing/stylecraft/LandingFooter';

const MODULES = [
  {
    id: 'students',
    icon: ClipboardCheck,
    title: 'Dynamic Two-Stage Student Registration',
    desc: 'Customize registration forms per branch, collect guardian and academic details cleanly, and onboard residents digitally.',
  },
  {
    id: 'rooms',
    icon: BedDouble,
    title: 'Room, Bed & Multi-Branch Occupancy Control',
    desc: 'Prevent double-booking beds across floors, track vacant capacity in real time, and manage multiple hostel branches under one organization.',
  },
  {
    id: 'payments',
    icon: CreditCard,
    title: 'Automated Fee Billing, Deposits & PDF Receipts',
    desc: 'Generate monthly hostel rent invoices, track security deposits, verify Razorpay or cash payments, and issue QR-verifiable PDF receipts.',
  },
  {
    id: 'policies',
    icon: ShieldCheck,
    title: 'Digital Document & Hostel Rules Acceptance',
    desc: 'Ensure every student accepts Terms & Conditions, Policies, and Rules & Regulations before accessing portal facilities.',
  },
  {
    id: 'governance',
    icon: Users,
    title: 'Warden, Admin & Super Admin Governance',
    desc: 'Strict role-based access control separating organization owners, branch wardens, and students across tenants.',
  },
  {
    id: 'operations',
    icon: Smartphone,
    title: 'Dedicated Student Self-Service Portal',
    desc: 'Students view payment history, book laundry slots, submit complaints or mess leave requests, and carry a digital Hostel ID card.',
  },
];

const FAQS = [
  {
    q: 'What makes Hosteliq a complete hostel management platform in India?',
    a: 'Hosteliq combines student onboarding, custom admission forms, room & bed allocation, automated fee receipts, laundry & mess operations, policy acceptance, and an All-India verified hostel discovery directory on hosteliq.in.',
  },
  {
    q: 'Can students and parents also find verified hostels near them on Hosteliq?',
    a: 'Yes. Anyone searching for hostels near me or city-specific boys and girls hostels across India can explore verified partner hostels at hosteliq.in/hostels.',
  },
  {
    q: 'Does the hostel management system support multiple branches and wardens?',
    a: 'Yes. Multi-branch hostel operators can manage separate branches, assign scoped warden accounts, configure branch-specific fee or laundry rules, and view unified organization analytics.',
  },
];

export default function HostelManagementSystem() {
  const { hash } = useLocation();

  useEffect(() => {
    const targetId = hash.replace(/^#/, '');
    if (!targetId) return;
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [hash]);

  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Hostel Management System',
            item: `${CANONICAL_SITE_URL}/hostel-management-system`,
          },
        ],
      },
      {
        '@type': 'SoftwareApplication',
        name: 'Hosteliq Hostel Management System',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web, Android, iOS',
        url: `${CANONICAL_SITE_URL}/hostel-management-system`,
        areaServed: 'India',
        description:
          'Cloud hostel management platform and hostel ERP software in India for student admissions, room allocation, fee receipts, mess, laundry, and multi-branch management.',
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <SeoHead
        title="Hostel Management System & Platform India (2026) | Hosteliq"
        description="Hosteliq is India's cloud hostel management platform & hostel ERP system. Automate student registration, bed allocation, fee billing, QR receipts, laundry, mess, and multi-branch hostel operations."
        keywords="hostel management system, hostel management platform, hostel management software India, PG management software, hostel ERP India, student accommodation management platform"
        canonicalPath="/hostel-management-system"
        structuredData={structuredData}
      />

      <PublicDirectoryHeader />

      <main className="flex-1">
        <section className="bg-slate-950 text-white py-16 sm:py-24 px-4 sm:px-6 lg:px-10">
          <div className="max-w-5xl mx-auto text-center space-y-6">
            <Badge className="bg-white/10 text-white border-white/20 text-xs">
              Cloud Hostel Management Platform • Serving All India
            </Badge>
            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-tight">
              All-in-One Hostel Management System for Modern Hostels in India
            </h1>
            <p className="text-sm sm:text-lg text-slate-300 max-w-3xl mx-auto leading-relaxed">
              Replace spreadsheets and disconnected tools with Hosteliq. Manage student admissions, room allocation, automated monthly fees, QR-verified receipts, laundry slots, and multi-branch teams from one reliable platform.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button
                asChild
                size="lg"
                className="rounded-full bg-[#E8503A] hover:bg-[#D43F2A] text-white px-7 h-12 text-sm font-semibold gap-2"
              >
                <Link to="/connect">
                  Book Live Platform Demo <ArrowUpRight className="w-4 h-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="rounded-full border-white/25 bg-white/5 hover:bg-white/10 text-white px-7 h-12 text-sm font-semibold gap-2"
              >
                <Link to="/hostels">
                  <Compass className="w-4 h-4" /> Explore Verified Hostels Near Me
                </Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="text-2xl sm:text-4xl font-bold text-slate-950">
              Built for Hostel Owners, Wardens &amp; Residents
            </h2>
            <p className="text-sm text-slate-600">
              Every core module required to operate single-property hostels, student residencies, and pan-India hostel chains.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {MODULES.map((m) => {
              const Icon = m.icon;
              const isHighlighted = hash.replace(/^#/, '') === m.id;
              return (
                <Card
                  key={m.id}
                  id={m.id}
                  className={`bg-white border-slate-200 rounded-2xl shadow-sm scroll-mt-24 transition-shadow ${
                    isHighlighted ? 'ring-2 ring-[#7C3AED] ring-offset-2' : ''
                  }`}
                >
                  <CardContent className="p-6 space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-950 text-white flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-slate-950">{m.title}</h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{m.desc}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        <section className="bg-white border-t border-slate-200 py-14 sm:py-20 px-4 sm:px-6 lg:px-10">
          <div className="max-w-4xl mx-auto space-y-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 text-center">
              Frequently Asked Questions
            </h2>
            <div className="space-y-4">
              {FAQS.map((item) => (
                <div
                  key={item.q}
                  className="p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2"
                >
                  <h3 className="text-sm sm:text-base font-bold text-slate-950 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                    <span>{item.q}</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed pl-6">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
