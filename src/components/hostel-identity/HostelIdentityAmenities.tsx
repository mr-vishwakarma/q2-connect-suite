import type { PublicHostelIdentity } from '@/services/api/publicIdentity.service';
import { formatAmenityLabel, getAmenityIcon } from './hostelIdentityHelpers';

export interface HostelIdentityAmenitiesProps {
  identity: PublicHostelIdentity;
}

export function HostelIdentityAmenities({ identity }: HostelIdentityAmenitiesProps) {
  const amenities = identity.amenities || [];
  if (amenities.length === 0) return null;

  const bgImage = identity.amenitiesBgImage || identity.coverImage || null;

  return (
    <section
      id="facilities"
      aria-labelledby="hi-facilities-heading"
      className="py-14 sm:py-20 px-4 sm:px-6 lg:px-10"
      style={{ backgroundColor: 'var(--hi-surface)' }}
    >
      <div className="max-w-7xl mx-auto space-y-6">
        <p className="hi-eyebrow text-center">Thoughtful Facilities</p>

        <div
          className="relative overflow-hidden rounded-[2rem] shadow-2xl border border-[var(--hi-border)] min-h-[380px] sm:min-h-[440px] flex flex-col justify-center px-5 py-14 sm:px-10 sm:py-20 lg:px-16"
          style={{ backgroundColor: 'var(--hi-primary-dark)' }}
        >
          {bgImage && (
            <img
              src={bgImage}
              alt={`${identity.name} facilities background`}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
          )}
          <div aria-hidden="true" className="absolute inset-0 hi-amenities-overlay" />

          <div className="relative z-10 max-w-5xl mx-auto w-full text-center space-y-8">
            <div className="space-y-3 max-w-2xl mx-auto">
              <h2
                id="hi-facilities-heading"
                className="hi-serif text-3xl sm:text-4xl lg:text-[3.25rem] font-semibold text-white leading-tight"
              >
                Amenities Designed for Better Living
              </h2>
              <p className="text-sm sm:text-base text-white/85 leading-relaxed">
                Everyday essentials, safety infrastructure, and peaceful surroundings available at {identity.name}.
              </p>
            </div>

            {/* Frosted dark horizontal strip on desktop; responsive 2-col grid on mobile */}
            <div className="rounded-xl border border-white/15 bg-black/25 backdrop-blur-md overflow-hidden">
              <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-x divide-y divide-white/15">
                {amenities.map((raw) => {
                  const Icon = getAmenityIcon(raw);
                  return (
                    <li
                      key={raw}
                      className="flex flex-col items-center justify-center gap-2.5 px-4 py-6 text-center min-h-[112px]"
                    >
                      <Icon
                        className="w-6 h-6 text-[var(--hi-accent)] shrink-0"
                        strokeWidth={1.6}
                        aria-hidden="true"
                      />
                      <span className="text-xs sm:text-[13px] font-semibold text-white leading-snug">
                        {formatAmenityLabel(raw)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
