import { useMemo, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { PublicHostelIdentity } from '@/services/api/publicIdentity.service';
import '@/styles/hostelIdentity.css';
import {
  DEFAULT_BRAND_THEME,
  darkenHex,
  parseEmbeddableVideo,
  sanitizeThemeHex,
} from './hostelIdentityHelpers';
import { HostelIdentityNavbar, type HostelNavItem } from './HostelIdentityNavbar';
import { HostelIdentityHero } from './HostelIdentityHero';
import { HostelIdentityAbout } from './HostelIdentityAbout';
import { HostelIdentitySpaces } from './HostelIdentitySpaces';
import { HostelIdentityAmenities } from './HostelIdentityAmenities';
import { HostelIdentityLocation } from './HostelIdentityLocation';
import { HostelIdentityContact } from './HostelIdentityContact';
import { HostelIdentityFooter } from './HostelIdentityFooter';

export interface HostelIdentityViewProps {
  identity: PublicHostelIdentity;
  isPreview?: boolean;
  previewBannerText?: string;
}

export function HostelIdentityView({
  identity,
  isPreview = false,
  previewBannerText,
}: HostelIdentityViewProps) {
  const [lightbox, setLightbox] = useState<{ url: string; caption: string } | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);

  const primaryColor = sanitizeThemeHex(
    identity.brandTheme?.primaryColor,
    DEFAULT_BRAND_THEME.primaryColor
  );
  const primaryDark = darkenHex(primaryColor, 0.72);
  const accentColor = sanitizeThemeHex(
    identity.brandTheme?.accentColor,
    DEFAULT_BRAND_THEME.accentColor
  );
  const surfaceColor = sanitizeThemeHex(
    identity.brandTheme?.surfaceColor,
    DEFAULT_BRAND_THEME.surfaceColor
  );

  const themeStyle = useMemo(
    () =>
      ({
        '--hi-primary': primaryColor,
        '--hi-primary-dark': primaryDark,
        '--hi-accent': accentColor,
        '--hi-surface': surfaceColor,
      }) as CSSProperties,
    [primaryColor, primaryDark, accentColor, surfaceColor]
  );

  const hasAbout = Boolean(
    identity.description ||
      identity.aboutImage ||
      (identity.highlights && identity.highlights.length > 0) ||
      identity.diningInfo ||
      identity.accommodationInfo
  );
  const hasSpaces = Boolean(
    (identity.accommodationCards && identity.accommodationCards.length > 0) ||
      (identity.galleryImages && identity.galleryImages.length > 0) ||
      (identity.branches && identity.branches.length > 1)
  );
  const hasFacilities = Boolean(identity.amenities && identity.amenities.length > 0);
  const hasLocation = Boolean(
    identity.address ||
      identity.city ||
      identity.locationMapImage ||
      (identity.nearbyDestinations && identity.nearbyDestinations.length > 0) ||
      identity.googleMapsUrl
  );
  const hasContact = Boolean(
    identity.address ||
      identity.city ||
      identity.publicPhone ||
      identity.publicEmail ||
      identity.googleMapsUrl ||
      identity.website
  );

  const navItems: HostelNavItem[] = useMemo(() => {
    const items: HostelNavItem[] = [];
    if (hasAbout) items.push({ id: 'about', label: 'About' });
    if (hasSpaces) items.push({ id: 'accommodation', label: 'Accommodation' });
    if (hasFacilities) items.push({ id: 'facilities', label: 'Facilities' });
    if (hasLocation) items.push({ id: 'location', label: 'Location' });
    if (hasContact) items.push({ id: 'contact', label: 'Contact' });
    return items;
  }, [hasAbout, hasSpaces, hasFacilities, hasLocation, hasContact]);

  const exploreHref = navItems[0] ? `#${navItems[0].id}` : '#top';
  const nextAfterAbout = hasSpaces
    ? '#accommodation'
    : hasFacilities
      ? '#facilities'
      : hasLocation
        ? '#location'
        : undefined;

  const parsedVideo = parseEmbeddableVideo(identity.aboutVideoUrl);

  return (
    <div className="hi-editorial min-h-screen w-full flex flex-col" style={themeStyle}>
      {isPreview && (
        <div
          role="status"
          className="relative z-50 w-full bg-amber-100 border-b border-amber-300 px-4 py-2 text-center text-xs font-medium text-amber-950"
        >
          {previewBannerText ||
            'Preview Mode — This hostel identity page is not publicly visible until published by Super Admin.'}
        </div>
      )}

      <HostelIdentityNavbar
        name={identity.name}
        slug={identity.slug}
        logo={identity.logo}
        tagline={identity.tagline}
        navItems={navItems}
      />

      <main className="flex-1">
        <HostelIdentityHero
          identity={identity}
          exploreHref={exploreHref}
          onOpenVideo={() => parsedVideo && setVideoOpen(true)}
        />

        <HostelIdentityAbout
          identity={identity}
          onOpenVideo={() => parsedVideo && setVideoOpen(true)}
          nextSectionHref={nextAfterAbout}
        />

        <HostelIdentitySpaces
          identity={identity}
          onOpenLightbox={(url, caption) => setLightbox({ url, caption })}
        />

        <HostelIdentityAmenities identity={identity} />

        <HostelIdentityLocation
          identity={identity}
          onOpenLightbox={(url, caption) => setLightbox({ url, caption })}
        />

        <HostelIdentityContact identity={identity} />
      </main>

      <HostelIdentityFooter identity={identity} navItems={navItems} />

      {/* Shared Photo Lightbox Modal */}
      <Dialog open={Boolean(lightbox)} onOpenChange={(open) => !open && setLightbox(null)}>
        <DialogContent className="bg-[#0e1512] border-white/15 max-w-3xl p-2 sm:p-4 text-white">
          <DialogTitle className="sr-only">{lightbox?.caption || `${identity.name} photo`}</DialogTitle>
          {lightbox && (
            <div className="relative space-y-2">
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close photo preview"
                className="absolute right-2 top-2 z-10 w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-black"
              >
                <X className="w-4 h-4" />
              </button>
              <img
                src={lightbox.url}
                alt={lightbox.caption}
                className="w-full max-h-[75vh] object-contain rounded-lg"
              />
              {lightbox.caption && (
                <p className="text-xs text-white/85 text-center px-2">{lightbox.caption}</p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Optional Video Tour Modal (rendered only when a valid video URL exists) */}
      {parsedVideo && (
        <Dialog open={videoOpen} onOpenChange={setVideoOpen}>
          <DialogContent className="bg-[#0b100e] border-white/15 max-w-4xl p-2 sm:p-3 text-white">
            <DialogTitle className="sr-only">{identity.name} Tour Video</DialogTitle>
            <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
              {parsedVideo.kind === 'iframe' ? (
                <iframe
                  title={`${identity.name} tour video`}
                  src={parsedVideo.src}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              ) : (
                <video
                  src={parsedVideo.src}
                  controls
                  autoPlay
                  className="w-full h-full object-contain"
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
