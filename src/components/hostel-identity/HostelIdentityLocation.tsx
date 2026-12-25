import { ExternalLink, MapPin, ZoomIn } from 'lucide-react';
import type { PublicHostelIdentity } from '@/services/api/publicIdentity.service';
import {
  buildGoogleMapsEmbedUrl,
  buildGoogleMapsSearchUrl,
  getNearbyIcon,
} from './hostelIdentityHelpers';

export interface HostelIdentityLocationProps {
  identity: PublicHostelIdentity;
  onOpenLightbox: (url: string, caption: string) => void;
}

export function HostelIdentityLocation({ identity, onOpenLightbox }: HostelIdentityLocationProps) {
  const fullAddress = [identity.address, identity.city, identity.state, identity.pincode]
    .map((p) => (p || '').trim())
    .filter(Boolean)
    .join(', ');
  const nearby = identity.nearbyDestinations || [];
  const hasMapImage = Boolean(identity.locationMapImage);

  if (!fullAddress && !hasMapImage && nearby.length === 0 && !identity.googleMapsUrl) {
    return null;
  }

  const mapsDestinationUrl =
    identity.googleMapsUrl || (fullAddress ? buildGoogleMapsSearchUrl(fullAddress) : null);
  const embedMapSrc = !hasMapImage && fullAddress ? buildGoogleMapsEmbedUrl(fullAddress) : null;

  return (
    <section
      id="location"
      aria-labelledby="hi-location-heading"
      className="py-14 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-10"
      style={{ backgroundColor: 'var(--hi-surface)' }}
    >
      <div className="max-w-7xl mx-auto space-y-8">
        <p className="hi-eyebrow text-center">Location &amp; Connectivity</p>

        <div className="hi-section-card rounded-[2rem] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Map Preview or Uploaded Location Layout */}
          {(hasMapImage || embedMapSrc) && (
            <div className="lg:col-span-6 relative min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] bg-[var(--hi-surface-alt)] border-b lg:border-b-0 lg:border-r border-[var(--hi-border)]">
              {hasMapImage ? (
                <>
                  <img
                    src={identity.locationMapImage as string}
                    alt={`${identity.name} location map`}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onOpenLightbox(
                        identity.locationMapImage as string,
                        `${identity.name} location layout`
                      )
                    }
                    className="hi-btn-primary absolute right-4 bottom-4 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold shadow-lg"
                  >
                    <ZoomIn className="w-4 h-4" aria-hidden="true" />
                    <span>View Map</span>
                  </button>
                </>
              ) : (
                <>
                  <iframe
                    title={`${identity.name} location on Google Maps`}
                    src={embedMapSrc as string}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    className="w-full h-full min-h-[280px] sm:min-h-[380px] lg:min-h-[460px] border-0"
                  />
                  {mapsDestinationUrl && (
                    <a
                      href={mapsDestinationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hi-btn-primary absolute right-4 bottom-4 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold shadow-lg"
                    >
                      <MapPin className="w-4 h-4" aria-hidden="true" />
                      <span>View Map</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                </>
              )}
            </div>
          )}

          {/* Right Editorial Location Details + Nearby Destinations */}
          <div
            className={`${
              hasMapImage || embedMapSrc ? 'lg:col-span-6' : 'lg:col-span-12'
            } p-6 sm:p-10 lg:p-12 flex flex-col justify-center space-y-6`}
          >
            <div className="space-y-3">
              <h2
                id="hi-location-heading"
                className="hi-serif text-3xl sm:text-4xl lg:text-[2.9rem] font-semibold text-[var(--hi-primary)] leading-[1.1]"
              >
                Prime Location. Connected Living.
              </h2>
              {fullAddress && (
                <p className="text-sm sm:text-base leading-relaxed text-[var(--hi-muted)] flex items-start gap-2.5">
                  <MapPin
                    className="w-4 h-4 mt-1 text-[var(--hi-accent)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{fullAddress}</span>
                </p>
              )}
            </div>

            {nearby.length > 0 && (
              <div className="space-y-4 pt-2 border-t border-[var(--hi-border)]">
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--hi-ink)]">
                  Nearby Destinations
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {nearby.map((dest, idx) => {
                    const Icon = getNearbyIcon(dest.category);
                    return (
                      <li key={`${dest.label}-${idx}`} className="flex items-start gap-3">
                        <span
                          className="w-9 h-9 rounded-lg border border-[var(--hi-border)] flex items-center justify-center shrink-0"
                          style={{ backgroundColor: 'var(--hi-surface)' }}
                        >
                          <Icon className="w-4 h-4 text-[var(--hi-accent)]" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--hi-ink)] leading-snug">
                            {dest.label}
                          </p>
                          {dest.distance && (
                            <p className="text-xs text-[var(--hi-muted)]">{dest.distance}</p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {mapsDestinationUrl && (
              <div className="pt-1">
                <a
                  href={mapsDestinationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-md border border-[var(--hi-primary)]/25 px-5 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--hi-primary)] hover:bg-[var(--hi-surface-alt)] transition-colors min-h-[44px]"
                >
                  <MapPin className="w-4 h-4" aria-hidden="true" />
                  <span>Open Directions in Maps</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
