import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BedDouble,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Utensils,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { SeoHead } from '@/components/seo/SeoHead';
import { CANONICAL_SITE_URL } from '@/config/env';
import { PublicDirectoryHeader } from '@/components/landing/PublicDirectoryHeader';
import { LandingFooter } from '@/components/landing/stylecraft/LandingFooter';
import {
  PublicHostelItem,
  publicDirectoryService,
} from '@/services/api/publicDirectory.service';
import { getErrorMessage } from '@/utils/errorHandling';

function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { name?: string; code?: string };
  return err.name === 'CanceledError' || err.name === 'AbortError' || err.code === 'ERR_CANCELED';
}

export default function HostelPublicDetail() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [hostel, setHostel] = useState<PublicHostelItem | null>(null);
  const [related, setRelated] = useState<PublicHostelItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    setLoadError(null);
    publicDirectoryService
      .getHostelDetail(slug, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setHostel(res.hostel);
        setRelated(res.relatedHostels || []);
      })
      .catch((err: unknown) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        const status =
          typeof err === 'object' && err !== null
            ? (err as { response?: { status?: number } }).response?.status
            : undefined;
        setHostel(null);
        setRelated([]);
        if (status === 404 || status === 400) {
          setNotFound(true);
        } else {
          setLoadError(getErrorMessage(err, 'Unable to load hostel details right now. Please try again.'));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [slug, retryNonce]);

  const title = hostel
    ? `${hostel.name}${hostel.city ? ` in ${hostel.city}` : ''} — Verified Hostel | Hosteliq`
    : 'Verified Hostel Profile | Hosteliq';

  const description = hostel
    ? `${hostel.name} in ${[hostel.city, hostel.state, 'India'].filter(Boolean).join(', ')}. ${hostel.tagline || 'Verified hostel accommodation managed via Hosteliq with digital admissions, receipts, and student safety.'}`
    : 'View verified student and resident hostel profiles across India on Hosteliq.';

  const structuredData = useMemo(() => {
    if (!hostel) return undefined;
    const url = `${CANONICAL_SITE_URL}/hostels/${encodeURIComponent(hostel.slug)}`;
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Hostels Across India', item: `${CANONICAL_SITE_URL}/hostels` },
            { '@type': 'ListItem', position: 3, name: hostel.name, item: url },
          ],
        },
        {
          '@type': 'Hostel',
          name: hostel.name,
          url,
          description,
          address: {
            '@type': 'PostalAddress',
            streetAddress: hostel.address || undefined,
            addressLocality: hostel.city || undefined,
            addressRegion: hostel.state || undefined,
            postalCode: hostel.pincode || undefined,
            addressCountry: 'IN',
          },
          numberOfRooms: hostel.totalRooms || undefined,
          amenityFeature: (hostel.amenities || []).map((a) => ({
            '@type': 'LocationFeatureSpecification',
            name: a,
            value: true,
          })),
        },
      ],
    };
  }, [hostel, description]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <SeoHead
        title={title}
        description={description}
        canonicalPath={`/hostels/${encodeURIComponent(slug)}`}
        noIndex={notFound}
        structuredData={structuredData}
      />

      <PublicDirectoryHeader />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-12 space-y-8">
        <div>
          <Link
            to="/hostels"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to All-India Hostels Directory
          </Link>
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-[#E8503A]" />
            <p className="text-xs text-slate-500">Loading verified hostel details...</p>
          </div>
        ) : loadError ? (
          <Card className="bg-white border-rose-200 rounded-2xl">
            <CardContent className="p-8 text-center space-y-4">
              <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
              <h1 className="text-xl font-bold text-slate-950">Unable to Load Hostel Profile</h1>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                {loadError}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button
                  type="button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="rounded-full bg-[#E8503A] hover:bg-[#D43F2A] text-white text-xs gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Try Again
                </Button>
                <Button asChild variant="outline" className="rounded-full text-xs">
                  <Link to="/hostels">Browse All Hostels</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : notFound || !hostel ? (
          <Card className="bg-white border-slate-200 rounded-2xl">
            <CardContent className="p-8 text-center space-y-4">
              <Building2 className="w-10 h-10 text-slate-400 mx-auto" />
              <h1 className="text-xl font-bold text-slate-950">Hostel Listing Not Found</h1>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                This hostel profile may have moved or is not currently listed publicly. Explore all active hostels across India below.
              </p>
              <Button asChild className="rounded-full bg-slate-950 text-white text-xs">
                <Link to="/hostels">Browse All Hostels</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card className="bg-white border-slate-200 rounded-3xl shadow-sm overflow-hidden">
              <CardContent className="p-6 sm:p-10 space-y-6">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                  <div className="flex items-start gap-4">
                    {hostel.logo ? (
                      <img
                        src={hostel.logo}
                        alt={hostel.name}
                        width={64}
                        height={64}
                        className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-slate-950 text-white flex items-center justify-center shrink-0">
                        <Building2 className="w-7 h-7" />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Hosteliq Verified Property
                        </Badge>
                        <Badge variant="outline" className="text-[11px] border-slate-200">
                          {hostel.genderType === 'GIRLS'
                            ? 'Girls Hostel'
                            : hostel.genderType === 'BOYS'
                              ? 'Boys Hostel'
                              : 'Co-Ed Residence'}
                        </Badge>
                      </div>
                      <h1 className="text-2xl sm:text-4xl font-bold text-slate-950 tracking-tight">
                        {hostel.name}
                      </h1>
                      <p className="text-sm text-slate-600 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#E8503A] shrink-0" />
                        <span>
                          {[hostel.address, hostel.city, hostel.state, hostel.pincode, 'India']
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <Button
                      asChild
                      size="lg"
                      className="rounded-full bg-[#E8503A] hover:bg-[#D43F2A] text-white px-6 h-11 text-xs sm:text-sm font-semibold gap-2"
                    >
                      <Link
                        to={`/connect?hostel=${encodeURIComponent(hostel.name)}${hostel.city ? `&city=${encodeURIComponent(hostel.city)}` : ''}`}
                      >
                        <span>Request Visit / Admission Info</span>
                        <ArrowUpRight className="w-4 h-4" />
                      </Link>
                    </Button>
                  </div>
                </div>

                {hostel.tagline && (
                  <p className="text-sm sm:text-base text-slate-700 leading-relaxed bg-slate-50 border border-slate-100 rounded-2xl p-4">
                    {hostel.tagline}
                  </p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <p className="text-[11px] text-slate-500">Total Capacity</p>
                    <p className="text-lg font-bold text-slate-950 flex items-center gap-1.5 mt-1">
                      <BedDouble className="w-4 h-4 text-[#E8503A]" />
                      {hostel.capacity > 0 ? `${hostel.capacity} Beds` : 'Available'}
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <p className="text-[11px] text-slate-500">Managed Rooms</p>
                    <p className="text-lg font-bold text-slate-950 mt-1">
                      {hostel.totalRooms > 0 ? `${hostel.totalRooms} Rooms` : 'Multiple'}
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <p className="text-[11px] text-slate-500">Dining / Mess</p>
                    <p className="text-lg font-bold text-slate-950 flex items-center gap-1.5 mt-1">
                      <Utensils className="w-4 h-4 text-emerald-600" />
                      {hostel.hasMess ? 'Included / Available' : 'Self-Dining'}
                    </p>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <p className="text-[11px] text-slate-500">Resident Gate Timing</p>
                    <p className="text-lg font-bold text-slate-950 flex items-center gap-1.5 mt-1">
                      <Clock className="w-4 h-4 text-slate-700" />
                      {hostel.curfewTime || 'Standard Policy'}
                    </p>
                  </div>
                </div>

                {hostel.amenities.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-base font-bold text-slate-950">Amenities &amp; Facilities</h2>
                    <div className="flex flex-wrap gap-2">
                      {hostel.amenities.map((a) => (
                        <Badge
                          key={a}
                          variant="secondary"
                          className="bg-slate-100 text-slate-800 border-slate-200 px-3 py-1 text-xs"
                        >
                          {a}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Digital student admissions, transparent monthly fee receipts, and resident portal operations powered by Hosteliq.
                  </span>
                </div>
              </CardContent>
            </Card>

            {related.length > 0 && (
              <div className="space-y-4">
                <h2 className="text-lg font-bold text-slate-950">
                  More Verified Hostels in {hostel.city || 'India'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {related.map((r) => (
                    <Link
                      key={r.id}
                      to={`/hostels/${encodeURIComponent(r.slug)}`}
                      className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-slate-400 transition-all space-y-1.5"
                    >
                      <p className="text-sm font-bold text-slate-950 truncate">{r.name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {[r.city, r.state].filter(Boolean).join(', ')}
                      </p>
                      <p className="text-[11px] font-semibold text-[#E8503A] pt-1">
                        View Hostel →
                      </p>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <LandingFooter />
    </div>
  );
}
