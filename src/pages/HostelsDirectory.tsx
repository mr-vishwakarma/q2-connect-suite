import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  ShieldCheck,
  Utensils,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { SeoHead } from '@/components/seo/SeoHead';
import { CANONICAL_SITE_URL } from '@/config/env';
import { PublicDirectoryHeader } from '@/components/landing/PublicDirectoryHeader';
import { LandingFooter } from '@/components/landing/stylecraft/LandingFooter';
import { ALL_INDIA_SEO_CITIES, findSeoCityBySlug } from '@/data/indianCitiesSeo';
import {
  PublicHostelItem,
  publicDirectoryService,
} from '@/services/api/publicDirectory.service';
import { useDebounce } from '@/hooks/useDebounce';
import { getErrorMessage } from '@/utils/errorHandling';
import { toast } from 'react-toastify';

const PAGE_LIMIT = 36;

function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { name?: string; code?: string };
  return err.name === 'CanceledError' || err.name === 'AbortError' || err.code === 'ERR_CANCELED';
}

const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  delhi: { lat: 28.6139, lng: 77.209 },
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  kota: { lat: 25.2138, lng: 75.8648 },
  pune: { lat: 18.5204, lng: 73.8567 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  ahmedabad: { lat: 23.0225, lng: 72.5714 },
  chandigarh: { lat: 30.7333, lng: 76.7794 },
  indore: { lat: 22.7196, lng: 75.8577 },
  lucknow: { lat: 26.8467, lng: 80.9462 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  patna: { lat: 25.5941, lng: 85.1376 },
  bhubaneswar: { lat: 20.2961, lng: 85.8245 },
};

function findNearestHubCitySlug(lat: number, lng: number): string {
  let bestSlug = 'delhi';
  let bestDist = Infinity;
  for (const [slug, coords] of Object.entries(CITY_COORDINATES)) {
    const dLat = coords.lat - lat;
    const dLng = coords.lng - lng;
    const d = dLat * dLat + dLng * dLng;
    if (d < bestDist) {
      bestDist = d;
      bestSlug = slug;
    }
  }
  return bestSlug;
}

function formatGenderBadge(genderType: PublicHostelItem['genderType']) {
  if (genderType === 'GIRLS') return 'Girls Hostel';
  if (genderType === 'BOYS') return 'Boys Hostel';
  return 'Co-Ed Hostel';
}

export default function HostelsDirectory() {
  const { citySlug } = useParams<{ citySlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const cityInfo = useMemo(() => findSeoCityBySlug(citySlug), [citySlug]);
  const initialQuery = searchParams.get('search') || '';
  const initialGender = (searchParams.get('type') || 'ALL').toUpperCase() as
    | 'ALL'
    | 'GIRLS'
    | 'BOYS'
    | 'COED';

  const [searchInput, setSearchInput] = useState(initialQuery);
  const debouncedSearch = useDebounce(searchInput, 280);
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'GIRLS' | 'BOYS' | 'COED'>(
    ['ALL', 'GIRLS', 'BOYS', 'COED'].includes(initialGender) ? initialGender : 'ALL'
  );
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [retryNonce, setRetryNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [hostels, setHostels] = useState<PublicHostelItem[]>([]);
  const [totalHostels, setTotalHostels] = useState(0);
  const [facets, setFacets] = useState<{ cities: string[]; states: string[] }>({
    cities: [],
    states: [],
  });

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, cityInfo?.city, genderFilter]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    publicDirectoryService
      .listHostels(
        {
          search: debouncedSearch.trim(),
          city: cityInfo?.city || undefined,
          genderType: genderFilter,
          page,
          limit: PAGE_LIMIT,
        },
        { signal: controller.signal }
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setHostels(res.hostels);
        setTotalHostels(res.pagination.total);
        setTotalPages(Math.max(1, res.pagination.totalPages || Math.ceil(res.pagination.total / PAGE_LIMIT)));
        setFacets(res.facets);
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        setHostels([]);
        setTotalHostels(0);
        setTotalPages(1);
        setLoadError(getErrorMessage(err, 'Unable to load hostels right now. Please try again.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [debouncedSearch, cityInfo?.city, genderFilter, page, retryNonce]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (searchInput.trim()) next.set('search', searchInput.trim());
    else next.delete('search');
    setSearchParams(next, { replace: true });
    setPage(1);
  };

  const handleNearMe = () => {
    if (!navigator.geolocation) {
      toast.info('Select your city below to view top hostels near you across India.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const nearestSlug = findNearestHubCitySlug(pos.coords.latitude, pos.coords.longitude);
        const matchedCity = findSeoCityBySlug(nearestSlug);
        toast.success(`Showing verified hostels near ${matchedCity?.city || 'your area'}`);
        navigate(`/hostels/city/${nearestSlug}`);
      },
      () => {
        setLocating(false);
        toast.info('Location permission not granted. Choose your city below to browse hostels.');
      },
      { timeout: 6000 }
    );
  };

  const pageTitle = cityInfo
    ? `Best Hostels in ${cityInfo.city}, ${cityInfo.state} — Hostels Near Me | Hosteliq`
    : 'Hostels Near Me Across India — Verified Boys, Girls & Student Hostels | Hosteliq';

  const pageDescription = cityInfo
    ? `${cityInfo.description} Browse verified ${cityInfo.city} hostels (${cityInfo.popularAreas.join(', ')}) powered by Hosteliq.`
    : 'Discover top-rated verified boys hostels, girls hostels, and student residences near you across India on hosteliq.in. Search by city, area, or pincode and schedule visits directly.';

  const canonicalPath = cityInfo ? `/hostels/city/${cityInfo.slug}` : '/hostels';

  const structuredData = useMemo(() => {
    const breadcrumb = {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Hostels Near Me Across India', item: `${CANONICAL_SITE_URL}/hostels` },
        ...(cityInfo
          ? [
              {
                '@type': 'ListItem',
                position: 3,
                name: `Hostels in ${cityInfo.city}`,
                item: `${CANONICAL_SITE_URL}/hostels/city/${cityInfo.slug}`,
              },
            ]
          : []),
      ],
    };

    const itemList = {
      '@type': 'ItemList',
      name: cityInfo ? `Verified Hostels in ${cityInfo.city}` : 'Top Verified Hostels in India',
      itemListElement: hostels.slice(0, 20).map((h, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: `${CANONICAL_SITE_URL}/hostels/${encodeURIComponent(h.slug)}`,
        name: h.name,
      })),
    };

    const faq = {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How can I find verified hostels near me on Hosteliq?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Use the All-India Hostels Directory at hosteliq.in/hostels to search by city, locality, pincode, or click Near Me to discover verified boys, girls, and co-ed hostels powered by Hosteliq.',
          },
        },
        {
          '@type': 'Question',
          name: 'Does Hosteliq serve hostels across all of India?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Hosteliq supports verified partner hostels and hostel chains across major Indian education and work hubs including Delhi NCR, Bengaluru, Kota, Pune, Mumbai, Hyderabad, Jaipur, Chennai, Ahmedabad, Chandigarh, Indore, Lucknow, Kolkata, Patna, and Bhubaneswar.',
          },
        },
      ],
    };

    return {
      '@context': 'https://schema.org',
      '@graph': [breadcrumb, itemList, faq],
    };
  }, [cityInfo, hostels]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <SeoHead
        title={pageTitle}
        description={pageDescription}
        keywords={`hostel near me, hostels in ${cityInfo?.city || 'India'}, boys hostel ${cityInfo?.city || 'near me'}, girls hostel ${cityInfo?.city || 'near me'}, verified student hostels India, hosteliq`}
        canonicalPath={canonicalPath}
        structuredData={structuredData}
      />

      <PublicDirectoryHeader />

      <main className="flex-1">
        {/* Hero Search Band */}
        <section className="bg-slate-950 text-white py-12 sm:py-16 px-4 sm:px-6 lg:px-10 relative overflow-hidden">
          <div
            className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(232,80,58,0.2),transparent_50%)] pointer-events-none"
            aria-hidden="true"
          />
          <div className="max-w-7xl mx-auto relative z-10 space-y-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <Link to="/" className="hover:text-white">Home</Link>
              <span>/</span>
              <Link to="/hostels" className="hover:text-white">All-India Hostels</Link>
              {cityInfo && (
                <>
                  <span>/</span>
                  <span className="text-white font-medium">{cityInfo.city}</span>
                </>
              )}
            </div>

            <div className="max-w-3xl space-y-3">
              <Badge className="bg-white/10 text-white border-white/20 text-[11px] font-medium">
                All-India Verified Hostel Network • hosteliq.in
              </Badge>
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight">
                {cityInfo
                  ? `Top Verified Hostels in ${cityInfo.city}, ${cityInfo.state}`
                  : 'Find Top Verified Hostels Near You Across India'}
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                {cityInfo
                  ? `${cityInfo.description} Popular neighborhoods: ${cityInfo.popularAreas.join(', ')}.`
                  : 'Explore boys, girls, and co-ed student hostels managed transparently with Hosteliq across India — with digital fee receipts, structured safety, and direct visit enquiries.'}
              </p>
            </div>

            {/* Search & Near Me Bar */}
            <form
              onSubmit={handleSearchSubmit}
              className="bg-white rounded-2xl p-2 sm:p-2.5 shadow-xl flex flex-col md:flex-row items-stretch md:items-center gap-2 max-w-4xl"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search hostel name, city (e.g. Kota, Bengaluru), area, or pincode..."
                  className="pl-10 h-11 border-0 bg-transparent text-slate-900 placeholder:text-slate-400 focus-visible:ring-0"
                />
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={locating}
                  onClick={handleNearMe}
                  className="h-11 px-4 rounded-xl border-slate-200 text-slate-800 hover:bg-slate-100 text-xs font-semibold gap-1.5 shrink-0"
                >
                  {locating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Navigation className="w-3.5 h-3.5 text-[#E8503A]" />
                  )}
                  Near Me
                </Button>
                <Button
                  type="submit"
                  className="h-11 px-6 rounded-xl bg-[#E8503A] hover:bg-[#D43F2A] text-white text-xs sm:text-sm font-semibold shrink-0"
                >
                  Search Hostels
                </Button>
              </div>
            </form>

            {/* Category Filters */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {(
                [
                  { id: 'ALL', label: 'All Hostels' },
                  { id: 'GIRLS', label: 'Girls Hostels' },
                  { id: 'BOYS', label: 'Boys Hostels' },
                  { id: 'COED', label: 'Co-Ed Hostels' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGenderFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    genderFilter === tab.id
                      ? 'bg-white text-slate-950 border-white'
                      : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              {cityInfo && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate('/hostels')}
                  className="text-xs text-slate-300 hover:text-white hover:bg-white/10 h-8"
                >
                  Clear City Filter ({cityInfo.city}) ×
                </Button>
              )}
            </div>
          </div>
        </section>

        {/* Directory Results */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-950">
                {cityInfo ? `Verified Partner Hostels in ${cityInfo.city}` : 'Top Verified Hostels on Hosteliq'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {loading
                  ? 'Searching Hosteliq directory...'
                  : `${totalHostels} ${totalHostels === 1 ? 'hostel' : 'hostels'} matching your criteria`}
              </p>
            </div>
            <Link
              to="/hostel-management-system"
              className="text-xs font-semibold text-[#E8503A] hover:underline inline-flex items-center gap-1"
            >
              Run a hostel? Explore our Hostel Management System <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((idx) => (
                <div key={idx} className="h-64 rounded-2xl bg-white border border-slate-200 animate-pulse" />
              ))}
            </div>
          ) : loadError ? (
            <Card className="bg-white border-rose-200 rounded-2xl shadow-sm">
              <CardContent className="p-8 sm:p-10 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 max-w-lg mx-auto">
                  <h3 className="text-lg font-bold text-slate-950">Unable to load hostels</h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{loadError}</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <Button
                    type="button"
                    onClick={() => setRetryNonce((n) => n + 1)}
                    className="rounded-full bg-[#E8503A] hover:bg-[#D43F2A] text-white text-xs font-semibold px-5 gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Try Again
                  </Button>
                  {cityInfo && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => navigate('/hostels')}
                      className="rounded-full text-xs"
                    >
                      View All India Hostels
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : hostels.length === 0 ? (
            <Card className="bg-white border-slate-200 rounded-2xl shadow-sm">
              <CardContent className="p-8 sm:p-10 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
                  <Compass className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 max-w-lg mx-auto">
                  <h3 className="text-lg font-bold text-slate-950">
                    {cityInfo
                      ? `Expanding Verified Hosteliq Partners in ${cityInfo.city}`
                      : 'No hostels matched that exact filter'}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {cityInfo
                      ? `We actively onboard verified boys and girls hostels across ${cityInfo.city} (${cityInfo.popularAreas.join(', ')}). Request availability or partner your property with Hosteliq today.`
                      : 'Try clearing filters or choose one of our active Indian cities below to browse verified partner hostels.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <Button
                    asChild
                    className="rounded-full bg-[#E8503A] hover:bg-[#D43F2A] text-white text-xs font-semibold px-5"
                  >
                    <Link to={`/connect${cityInfo ? `?city=${encodeURIComponent(cityInfo.city)}` : ''}`}>
                      Enquire / Onboard Your Hostel
                    </Link>
                  </Button>
                  {cityInfo && (
                    <Button
                      variant="outline"
                      onClick={() => navigate('/hostels')}
                      className="rounded-full text-xs"
                    >
                      View All India Hostels
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {hostels.map((h) => (
                <Card
                  key={h.id}
                  className="bg-white border-slate-200 hover:border-slate-300 rounded-2xl shadow-sm hover:shadow-md transition-all flex flex-col justify-between overflow-hidden"
                >
                  <CardContent className="p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {h.logo ? (
                          <img
                            src={h.logo}
                            alt={`${h.name} logo`}
                            width={44}
                            height={44}
                            loading="lazy"
                            className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-slate-950 text-white flex items-center justify-center font-bold text-sm shrink-0">
                            <Building2 className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-slate-950 truncate">
                            {h.name}
                          </h3>
                          <p className="text-xs text-slate-500 flex items-center gap-1 truncate mt-0.5">
                            <MapPin className="w-3 h-3 text-[#E8503A] shrink-0" />
                            <span>
                              {[h.city, h.state].filter(Boolean).join(', ') || 'India'}
                            </span>
                          </p>
                        </div>
                      </div>

                      <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] gap-1 shrink-0">
                        <CheckCircle2 className="w-3 h-3" /> Verified
                      </Badge>
                    </div>

                    <p className="text-xs text-slate-600 line-clamp-2 min-h-[32px]">
                      {h.tagline || h.address || `Verified student accommodation in ${h.city || 'India'} managed via Hosteliq.`}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <Badge variant="outline" className="border-slate-200 text-slate-700">
                        {formatGenderBadge(h.genderType)}
                      </Badge>
                      {h.capacity > 0 && (
                        <Badge variant="outline" className="border-slate-200 text-slate-700 gap-1">
                          <BedDouble className="w-3 h-3" /> {h.capacity} Beds
                        </Badge>
                      )}
                      {h.hasMess && (
                        <Badge variant="outline" className="border-slate-200 text-slate-700 gap-1">
                          <Utensils className="w-3 h-3" /> Mess Available
                        </Badge>
                      )}
                    </div>

                    {h.amenities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {h.amenities.slice(0, 4).map((am) => (
                          <span
                            key={am}
                            className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-medium"
                          >
                            {am}
                          </span>
                        ))}
                      </div>
                    )}
                  </CardContent>

                  <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                    <Link
                      to={`/hostels/${encodeURIComponent(h.slug)}`}
                      className="text-xs font-semibold text-slate-900 hover:text-[#E8503A] transition-colors inline-flex items-center gap-1"
                    >
                      View Hostel Details <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Button
                      asChild
                      size="sm"
                      className="h-8 rounded-lg bg-slate-950 hover:bg-black text-white text-xs px-3"
                    >
                      <Link
                        to={`/connect?hostel=${encodeURIComponent(h.name)}${h.city ? `&city=${encodeURIComponent(h.city)}` : ''}`}
                      >
                        Enquire Visit
                      </Link>
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {!loading && !loadError && totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <p className="text-xs text-slate-600">
                Showing {(page - 1) * PAGE_LIMIT + 1}–{Math.min(page * PAGE_LIMIT, totalHostels)} of{' '}
                {totalHostels} hostels
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="h-9 rounded-lg border-slate-200 text-xs gap-1"
                >
                  <ChevronLeft className="w-4 h-4" /> Previous
                </Button>
                <span className="text-xs font-medium text-slate-700 px-2">
                  Page {page} of {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => {
                    setPage((p) => Math.min(totalPages, p + 1));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="h-9 rounded-lg border-slate-200 text-xs gap-1"
                >
                  Next <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* Active Database Cities + All-India City Coverage Hub */}
          <div className="pt-4 space-y-6 border-t border-slate-200">
            {facets.cities.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900">
                  Cities with Active Live Listings
                </h3>
                <div className="flex flex-wrap gap-2">
                  {facets.cities.map((c) => {
                    const matched = ALL_INDIA_SEO_CITIES.find(
                      (item) => item.city.toLowerCase() === c.toLowerCase()
                    );
                    return (
                      <Button
                        key={c}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (matched) {
                            navigate(`/hostels/city/${matched.slug}`);
                          } else {
                            setSearchInput(c);
                            setPage(1);
                          }
                        }}
                        className="h-8 rounded-full text-xs bg-white border-slate-200 hover:border-slate-400"
                      >
                        Hostels in {c}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-950 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#E8503A]" />
                  Browse Hostels Across Top Cities in India
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  Hosteliq connects students, coaching aspirants, and parents with digitally managed hostels pan-India.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                {ALL_INDIA_SEO_CITIES.map((cityItem) => {
                  const isActive = cityInfo?.slug === cityItem.slug;
                  return (
                    <Link
                      key={cityItem.slug}
                      to={`/hostels/city/${cityItem.slug}`}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        isActive
                          ? 'bg-slate-950 text-white border-slate-950'
                          : 'bg-white border-slate-200 hover:border-slate-400 text-slate-800'
                      }`}
                    >
                      <p className="text-xs font-bold">Hostels in {cityItem.city}</p>
                      <p className={`text-[10px] mt-0.5 truncate ${isActive ? 'text-slate-300' : 'text-slate-500'}`}>
                        {cityItem.state}
                      </p>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
