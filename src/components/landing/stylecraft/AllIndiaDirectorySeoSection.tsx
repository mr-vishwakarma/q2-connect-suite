import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BedDouble, Building2, CheckCircle2, Compass, MapPin, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ALL_INDIA_SEO_CITIES } from '@/data/indianCitiesSeo';
import {
  PublicHostelItem,
  publicDirectoryService,
} from '@/services/api/publicDirectory.service';

export function AllIndiaDirectorySeoSection() {
  const [featuredHostels, setFeaturedHostels] = useState<PublicHostelItem[]>([]);

  useEffect(() => {
    let active = true;
    publicDirectoryService
      .listHostels({ limit: 6 })
      .then((res) => {
        if (active) setFeaturedHostels(res.hostels || []);
      })
      .catch(() => {
        // Non-blocking enrichment on homepage
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section
      id="hostels-india"
      className="w-full bg-white py-16 sm:py-24 px-4 sm:px-6 lg:px-10 border-t border-slate-200/70"
      aria-labelledby="all-india-hostels-heading"
    >
      <div className="max-w-7xl mx-auto space-y-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <Badge
              variant="outline"
              className="rounded-full px-3.5 py-1 text-xs font-semibold border-slate-200 bg-slate-50 text-slate-700 inline-flex items-center gap-1.5"
            >
              <Compass className="w-3.5 h-3.5 text-[#E8503A]" />
              Pan-India Network • Hostels Near Me
            </Badge>
            <h2
              id="all-india-hostels-heading"
              className="text-3xl sm:text-4xl lg:text-5xl font-bold text-slate-950 tracking-tight leading-[1.12]"
            >
              Top Verified Hostels Across India on Hosteliq.
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Searching for a trusted boys hostel, girls hostel, or student accommodation near you? Explore Hosteliq-managed properties across India with verified facilities and transparent fee billing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Button
              asChild
              className="rounded-full bg-slate-950 hover:bg-black text-white px-5 h-10 text-xs font-semibold gap-2"
            >
              <Link to="/hostels">
                Explore All Hostels Near Me <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="rounded-full bg-white border-slate-300 text-slate-900 hover:bg-slate-50 hover:text-slate-950 px-5 h-10 text-xs font-semibold"
            >
              <Link to="/hostel-management-system">Hostel ERP Overview</Link>
            </Button>
          </div>
        </div>

        {/* Live Onboarded Verified Hostels Preview */}
        {featuredHostels.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredHostels.map((h) => (
              <Link
                key={h.id}
                to={`/hostels/${encodeURIComponent(h.slug)}`}
                className="group p-5 rounded-2xl border border-slate-200 bg-[#F8FAFC] hover:bg-white hover:border-slate-300 hover:shadow-md transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-slate-950 text-white flex items-center justify-center shrink-0">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-950 truncate group-hover:text-[#E8503A] transition-colors">
                          {h.name}
                        </h3>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 text-[#E8503A] shrink-0" />
                          {[h.city, h.state].filter(Boolean).join(', ') || 'India'}
                        </p>
                      </div>
                    </div>
                    <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] gap-1 shrink-0">
                      <CheckCircle2 className="w-2.5 h-2.5" /> Verified
                    </Badge>
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2">
                    {h.tagline || h.address || `Verified student accommodation in ${h.city || 'India'}.`}
                  </p>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-600 pt-2 border-t border-slate-200/70">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <BedDouble className="w-3.5 h-3.5 text-slate-500" />
                    {h.genderType === 'GIRLS' ? 'Girls' : h.genderType === 'BOYS' ? 'Boys' : 'Co-Ed'} Hostel
                  </span>
                  <span className="font-semibold text-[#C93B26]">View Property →</span>
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* All-India City Coverage Directory Pills */}
        <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-950 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#E8503A]" />
              All-India City Hostel Coverage
            </h3>
            <span className="text-xs text-slate-500">
              Serving hostel operators, students, and parents across 15+ major Indian hubs
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {ALL_INDIA_SEO_CITIES.map((c) => (
              <Link
                key={c.slug}
                to={`/hostels/city/${c.slug}`}
                className="px-3 py-1.5 rounded-full bg-white border border-slate-200 hover:border-slate-400 text-xs font-medium text-slate-700 hover:text-slate-950 transition-colors"
              >
                Hostels in {c.city}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
