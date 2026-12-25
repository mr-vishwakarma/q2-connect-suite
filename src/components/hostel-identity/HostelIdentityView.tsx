import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
  Utensils,
  Wifi,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { HostelBrandLogo } from '@/components/common/HostelBrandLogo';
import type { PublicHostelIdentity } from '@/services/api/publicIdentity.service';

export interface HostelIdentityViewProps {
  identity: PublicHostelIdentity;
  isPreview?: boolean;
  previewBannerText?: string;
}

function formatAmenityLabel(raw: string): string {
  return String(raw || '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function AmenityIcon({ name }: { name: string }) {
  const key = name.toUpperCase();
  if (key.includes('WIFI') || key.includes('INTERNET')) {
    return <Wifi className="w-4 h-4 shrink-0 text-purple-300" aria-hidden="true" />;
  }
  if (key.includes('MESS') || key.includes('FOOD') || key.includes('DINING')) {
    return <Utensils className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />;
  }
  if (key.includes('SECURITY') || key.includes('CCTV') || key.includes('GUARD')) {
    return <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" aria-hidden="true" />;
  }
  return <Sparkles className="w-4 h-4 shrink-0 text-purple-300" aria-hidden="true" />;
}

export function HostelIdentityView({
  identity,
  isPreview = false,
  previewBannerText,
}: HostelIdentityViewProps) {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const locationParts = [identity.address, identity.city, identity.state, identity.pincode]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  const fullAddress = locationParts.join(', ');
  const cityState = [identity.city, identity.state].filter(Boolean).join(', ');

  const hasContactInfo = Boolean(
    fullAddress ||
      identity.publicPhone ||
      identity.publicEmail ||
      identity.googleMapsUrl ||
      identity.website
  );

  const stats: Array<{ label: string; value: string; icon: typeof Users }> = [];
  if (identity.capacity && identity.capacity > 0) {
    stats.push({ label: 'Capacity', value: `${identity.capacity} Beds`, icon: Users });
  }
  if (identity.totalRooms && identity.totalRooms > 0) {
    stats.push({ label: 'Rooms', value: `${identity.totalRooms}`, icon: BedDouble });
  }
  if (identity.curfewTime) {
    stats.push({ label: 'Curfew', value: identity.curfewTime, icon: Clock });
  }
  if (identity.hasMess !== null) {
    stats.push({
      label: 'Dining / Mess',
      value: identity.hasMess ? 'Available' : 'Self-catered',
      icon: Utensils,
    });
  }

  const loginState = { fromHostelSlug: identity.slug };

  return (
    <div className="min-h-screen w-full bg-[#07070b] text-slate-100 flex flex-col overflow-x-clip">
      {isPreview && (
        <div className="w-full bg-amber-500/15 border-b border-amber-500/35 px-4 py-2 text-center text-xs font-medium text-amber-200">
          {previewBannerText ||
            'Preview Mode — This hostel identity page is not publicly visible until published by Super Admin.'}
        </div>
      )}

      {/* Sticky Branded Header */}
      <header className="sticky top-0 z-30 w-full border-b border-white/10 bg-[#07070b]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <HostelBrandLogo logo={identity.logo} name={identity.name} size="sm" />
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold text-white truncate leading-tight">
                {identity.name}
              </p>
              <p className="text-[11px] text-slate-400 truncate leading-tight">
                Powered by <span className="text-purple-300 font-medium">Hosteliq</span>
              </p>
            </div>
          </div>

          <Button
            asChild
            size="sm"
            className="min-h-[40px] sm:min-h-9 rounded-full bg-primary hover:bg-primary/90 text-primary-foreground px-4 sm:px-5 font-semibold text-xs sm:text-sm shrink-0 gap-1.5"
          >
            <Link to="/login" state={loginState}>
              <span>Login</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Cover & Branded Identity */}
        <section className="relative w-full overflow-hidden border-b border-white/10">
          <div className="relative h-56 sm:h-72 lg:h-80 w-full bg-gradient-to-br from-[#1b122b] via-[#0f172a] to-[#0b1f1e]">
            {identity.coverImage ? (
              <img
                src={identity.coverImage}
                alt={`${identity.name} cover`}
                className="w-full h-full object-cover object-center"
                loading="eager"
                decoding="async"
              />
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(circle_at_22%_30%,rgba(147,51,234,0.32),transparent_48%),radial-gradient(circle_at_78%_68%,rgba(45,212,191,0.20),transparent_46%)]"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#07070b] via-[#07070b]/45 to-black/15"
            />
          </div>

          <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-8 sm:pb-10 -mt-14 sm:-mt-16 relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5">
              <div className="flex flex-col sm:flex-row sm:items-end gap-4 min-w-0">
                <HostelBrandLogo
                  logo={identity.logo}
                  name={identity.name}
                  size="xl"
                  className="border-2 border-[#07070b] shadow-2xl"
                />
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="outline"
                      className="rounded-full bg-emerald-500/15 text-emerald-300 border-emerald-500/35 text-[11px] font-semibold gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      <span>Verified on Hosteliq</span>
                    </Badge>
                    {identity.genderType && (
                      <Badge
                        variant="outline"
                        className="rounded-full bg-primary/15 text-purple-200 border-primary/35 text-[11px] font-medium"
                      >
                        {identity.genderType === 'COED'
                          ? 'Co-Ed Hostel'
                          : identity.genderType === 'BOYS'
                            ? 'Boys Hostel'
                            : 'Girls Hostel'}
                      </Badge>
                    )}
                    {cityState && (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <span>{cityState}</span>
                      </span>
                    )}
                  </div>

                  <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight break-words">
                    {identity.name}
                  </h1>

                  {identity.tagline && (
                    <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
                      {identity.tagline}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col xs:flex-row sm:flex-col lg:flex-row gap-2.5 shrink-0 w-full sm:w-auto">
                <Button
                  asChild
                  size="lg"
                  className="min-h-[46px] rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground px-6 font-semibold text-sm gap-2 shadow-lg shadow-primary/25 w-full sm:w-auto"
                >
                  <Link to="/login" state={loginState}>
                    <span>Student Login</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </Button>
                {identity.googleMapsUrl && (
                  <Button
                    asChild
                    size="lg"
                    variant="outline"
                    className="min-h-[46px] rounded-xl border-white/15 bg-white/5 hover:bg-white/10 text-white px-5 text-sm gap-2 w-full sm:w-auto"
                  >
                    <a href={identity.googleMapsUrl} target="_blank" rel="noopener noreferrer">
                      <MapPin className="w-4 h-4" aria-hidden="true" />
                      <span>Directions</span>
                    </a>
                  </Button>
                )}
              </div>
            </div>

            {/* Key Facts Row (strictly real non-empty stats) */}
            {stats.length > 0 && (
              <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                {stats.map((s) => {
                  const Icon = s.icon;
                  return (
                    <div
                      key={s.label}
                      className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 flex items-center gap-3 min-w-0"
                    >
                      <span className="w-9 h-9 rounded-lg bg-primary/15 border border-primary/25 text-purple-300 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-400 leading-tight">{s.label}</p>
                        <p className="text-sm font-bold text-white truncate tabular-nums">
                          {s.value}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10 sm:space-y-12">
          {/* About, Dining & Accommodation */}
          {(identity.description || identity.diningInfo || identity.accommodationInfo) && (
            <section aria-labelledby="about-hostel-heading" className="space-y-4">
              <h2
                id="about-hostel-heading"
                className="text-lg sm:text-xl font-bold tracking-tight text-white"
              >
                About {identity.name}
              </h2>
              {identity.description && (
                <div className="rounded-2xl border border-white/10 bg-[#0e0f15] p-5 sm:p-6">
                  <p className="text-sm sm:text-base text-slate-300 leading-relaxed whitespace-pre-line">
                    {identity.description}
                  </p>
                </div>
              )}
              {(identity.diningInfo || identity.accommodationInfo) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {identity.diningInfo && (
                    <div className="rounded-2xl border border-white/10 bg-[#0e0f15] p-5 space-y-2">
                      <div className="flex items-center gap-2 text-amber-300">
                        <Utensils className="w-4 h-4" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-white">Dining &amp; Meals</h3>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                        {identity.diningInfo}
                      </p>
                    </div>
                  )}
                  {identity.accommodationInfo && (
                    <div className="rounded-2xl border border-white/10 bg-[#0e0f15] p-5 space-y-2">
                      <div className="flex items-center gap-2 text-purple-300">
                        <BedDouble className="w-4 h-4" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-white">Accommodation</h3>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                        {identity.accommodationInfo}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Facilities & Amenities (hidden if empty) */}
          {identity.amenities.length > 0 && (
            <section aria-labelledby="facilities-heading" className="space-y-4">
              <h2
                id="facilities-heading"
                className="text-lg sm:text-xl font-bold tracking-tight text-white"
              >
                Facilities &amp; Amenities
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
                {identity.amenities.map((item) => (
                  <div
                    key={item}
                    className="rounded-xl border border-white/10 bg-[#0e0f15] px-3.5 py-3 flex items-center gap-2.5 min-w-0"
                  >
                    <AmenityIcon name={item} />
                    <span className="text-xs sm:text-sm font-medium text-slate-200 truncate">
                      {formatAmenityLabel(item)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Image Gallery (hidden completely if no photos uploaded) */}
          {identity.galleryImages.length > 0 && (
            <section aria-labelledby="gallery-heading" className="space-y-4">
              <h2
                id="gallery-heading"
                className="text-lg sm:text-xl font-bold tracking-tight text-white"
              >
                Photo Gallery
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                {identity.galleryImages.map((photo, idx) => (
                  <button
                    key={`${photo.url}-${idx}`}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    className="group relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[#0e0f15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <img
                      src={photo.url}
                      alt={photo.caption || `${identity.name} photograph ${idx + 1}`}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    {photo.caption && (
                      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2.5 py-2 text-[11px] text-white text-left truncate">
                        {photo.caption}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Active Branches (shown when organization operates multiple branches) */}
          {identity.branches.length > 1 && (
            <section aria-labelledby="branches-heading" className="space-y-4">
              <h2
                id="branches-heading"
                className="text-lg sm:text-xl font-bold tracking-tight text-white"
              >
                Our Branches
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {identity.branches.map((branch) => (
                  <div
                    key={branch.id}
                    className="rounded-xl border border-white/10 bg-[#0e0f15] p-4 space-y-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-purple-300 shrink-0" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-white truncate">{branch.name}</h3>
                    </div>
                    <p className="text-xs text-slate-400 truncate">
                      {[branch.city, branch.state].filter(Boolean).join(', ') || branch.address || 'Active branch'}
                    </p>
                    <p className="text-[11px] text-slate-300 tabular-nums">
                      {branch.genderType} · {branch.capacity} beds · {branch.totalRooms} rooms
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Contact & Location (public configured details only) */}
          {hasContactInfo && (
            <section aria-labelledby="contact-heading" className="space-y-4">
              <h2
                id="contact-heading"
                className="text-lg sm:text-xl font-bold tracking-tight text-white"
              >
                Contact &amp; Location
              </h2>
              <div className="rounded-2xl border border-white/10 bg-[#0e0f15] p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                {fullAddress && (
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-lg bg-primary/15 text-purple-300 flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Address</p>
                      <p className="text-slate-200 leading-relaxed">{fullAddress}</p>
                    </div>
                  </div>
                )}
                {identity.publicPhone && (
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                      <Phone className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Reception</p>
                      <a
                        href={`tel:${identity.publicPhone.replace(/[^\d+]/g, '')}`}
                        className="text-slate-100 hover:text-purple-300 transition-colors tabular-nums"
                      >
                        {identity.publicPhone}
                      </a>
                    </div>
                  </div>
                )}
                {identity.publicEmail && (
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-lg bg-blue-500/15 text-blue-300 flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Email</p>
                      <a
                        href={`mailto:${identity.publicEmail}`}
                        className="text-slate-100 hover:text-purple-300 transition-colors break-all"
                      >
                        {identity.publicEmail}
                      </a>
                    </div>
                  </div>
                )}
                {identity.website && (
                  <div className="flex items-start gap-3">
                    <span className="w-9 h-9 rounded-lg bg-teal-500/15 text-teal-300 flex items-center justify-center shrink-0">
                      <Globe className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs text-slate-400">Website</p>
                      <a
                        href={identity.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-slate-100 hover:text-purple-300 transition-colors break-all"
                      >
                        <span>{identity.website.replace(/^https?:\/\//, '')}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Branded Footer with Hosteliq Attribution */}
      <footer className="border-t border-white/10 bg-[#050508]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <HostelBrandLogo logo={identity.logo} name={identity.name} size="sm" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{identity.name}</p>
              {cityState && <p className="text-xs text-slate-400 truncate">{cityState}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
            <Link to="/login" state={loginState} className="hover:text-white transition-colors">
              Student Login
            </Link>
            <Link to="/" className="inline-flex items-center gap-1.5 hover:text-white transition-colors">
              <img
                src="/hosteliq-logo.png"
                alt="Hosteliq"
                width={18}
                height={18}
                className="w-4 h-4 object-contain"
              />
              <span>
                Powered by <strong className="text-purple-300 font-semibold">Hosteliq</strong>
              </span>
            </Link>
          </div>
        </div>
      </footer>

      {/* Lightbox Modal for Photo Gallery */}
      <Dialog open={lightboxIdx !== null} onOpenChange={(open) => !open && setLightboxIdx(null)}>
        <DialogContent className="bg-[#0b0d12] border-white/15 max-w-3xl p-2 sm:p-4">
          <DialogTitle className="sr-only">
            {lightboxIdx !== null
              ? identity.galleryImages[lightboxIdx]?.caption || `${identity.name} photo`
              : 'Photo preview'}
          </DialogTitle>
          {lightboxIdx !== null && identity.galleryImages[lightboxIdx] && (
            <div className="relative space-y-2">
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                aria-label="Close gallery preview"
                className="absolute right-2 top-2 z-10 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
              >
                <X className="w-4 h-4" />
              </button>
              <img
                src={identity.galleryImages[lightboxIdx].url}
                alt={identity.galleryImages[lightboxIdx].caption || `${identity.name} photo`}
                className="w-full max-h-[75vh] object-contain rounded-lg"
              />
              {identity.galleryImages[lightboxIdx].caption && (
                <p className="text-xs text-slate-300 text-center px-2">
                  {identity.galleryImages[lightboxIdx].caption}
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
