import { ArrowRight, BedDouble, Play, Utensils } from 'lucide-react';
import type { PublicHostelIdentity } from '@/services/api/publicIdentity.service';
import { getHighlightIcon, parseEmbeddableVideo } from './hostelIdentityHelpers';

export interface HostelIdentityAboutProps {
  identity: PublicHostelIdentity;
  onOpenVideo: () => void;
  nextSectionHref?: string;
}

export function HostelIdentityAbout({
  identity,
  onOpenVideo,
  nextSectionHref,
}: HostelIdentityAboutProps) {
  const hasContent = Boolean(
    identity.description ||
      identity.aboutImage ||
      (identity.highlights && identity.highlights.length > 0) ||
      identity.diningInfo ||
      identity.accommodationInfo
  );
  if (!hasContent) return null;

  const displayImage = identity.aboutImage || identity.coverImage || identity.galleryImages[0]?.url || null;
  const hasValidVideo = Boolean(parseEmbeddableVideo(identity.aboutVideoUrl));
  const heading = identity.aboutHeading || `Welcome to ${identity.name}`;
  const highlights = (identity.highlights || []).slice(0, 4);

  return (
    <section
      id="about"
      aria-labelledby="hi-about-heading"
      className="relative py-14 sm:py-20 lg:py-24 overflow-hidden"
    >
      {/* Subtle botanical leaf watermark (left edge, restrained) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 240 420"
        className="hidden lg:block absolute left-0 top-10 w-44 h-80 opacity-[0.06] pointer-events-none"
        fill="none"
        stroke="var(--hi-primary)"
        strokeWidth="1.4"
      >
        <path d="M12 410 C32 280, 68 180, 185 40" />
        <ellipse cx="95" cy="145" rx="52" ry="22" transform="rotate(-38 95 145)" />
        <ellipse cx="145" cy="215" rx="58" ry="24" transform="rotate(-12 145 215)" />
        <ellipse cx="72" cy="260" rx="46" ry="20" transform="rotate(-48 72 260)" />
        <ellipse cx="118" cy="325" rx="50" ry="22" transform="rotate(-16 118 325)" />
      </svg>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div
          className={`grid grid-cols-1 gap-10 lg:gap-14 items-center ${
            displayImage ? 'lg:grid-cols-12' : ''
          }`}
        >
          {/* Left Editorial Column */}
          <div className={`${displayImage ? 'lg:col-span-6' : 'max-w-3xl'} space-y-6`}>
            <div className="flex items-center gap-3">
              <span className="h-px w-8 bg-[var(--hi-accent)]" aria-hidden="true" />
              <span className="hi-eyebrow">About Our Hostel</span>
            </div>

            <h2
              id="hi-about-heading"
              className="hi-serif text-3xl sm:text-4xl lg:text-[3.1rem] font-semibold leading-[1.1] text-[var(--hi-primary)]"
            >
              {heading}
            </h2>

            {identity.description && (
              <p className="text-sm sm:text-base leading-relaxed text-[var(--hi-muted)] whitespace-pre-line max-w-xl">
                {identity.description}
              </p>
            )}

            {/* Optional 3–4 Highlights Row */}
            {highlights.length > 0 && (
              <div
                className={`grid gap-4 pt-3 ${
                  highlights.length <= 2
                    ? 'grid-cols-2 max-w-md'
                    : highlights.length === 3
                      ? 'grid-cols-1 sm:grid-cols-3'
                      : 'grid-cols-2 sm:grid-cols-4'
                }`}
              >
                {highlights.map((h, idx) => {
                  const Icon = getHighlightIcon(h.icon);
                  return (
                    <div
                      key={`${h.title}-${idx}`}
                      className={`space-y-1.5 text-center sm:text-left ${
                        idx > 0 ? 'sm:border-l sm:border-[var(--hi-border)] sm:pl-4' : ''
                      }`}
                    >
                      <Icon
                        className="w-6 h-6 mx-auto sm:mx-0 text-[var(--hi-accent)]"
                        aria-hidden="true"
                      />
                      <p className="text-xs font-semibold text-[var(--hi-ink)] leading-snug">
                        {h.title}
                      </p>
                      {h.subtitle && (
                        <p className="text-[11px] text-[var(--hi-muted)] leading-snug">
                          {h.subtitle}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Optional compact dining / accommodation notes */}
            {(identity.diningInfo || identity.accommodationInfo) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {identity.diningInfo && (
                  <div className="rounded-xl border border-[var(--hi-border)] bg-white/75 p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-[var(--hi-primary)]">
                      <Utensils className="w-4 h-4 text-[var(--hi-accent)] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold uppercase tracking-[0.08em]">
                        Dining &amp; Meals
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--hi-muted)]">
                      {identity.diningInfo}
                    </p>
                  </div>
                )}
                {identity.accommodationInfo && (
                  <div className="rounded-xl border border-[var(--hi-border)] bg-white/75 p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-[var(--hi-primary)]">
                      <BedDouble className="w-4 h-4 text-[var(--hi-accent)] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold uppercase tracking-[0.08em]">
                        Living Spaces
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--hi-muted)]">
                      {identity.accommodationInfo}
                    </p>
                  </div>
                )}
              </div>
            )}

            {nextSectionHref && (
              <a
                href={nextSectionHref}
                className="inline-flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--hi-primary)] hover:opacity-80 pt-1"
              >
                <span>Explore Spaces</span>
                <span className="w-7 h-7 rounded-full border border-[var(--hi-border)] flex items-center justify-center">
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </a>
            )}
          </div>

          {/* Right Large Rounded Photograph + Optional Video Play Overlay */}
          {displayImage && (
            <div className="lg:col-span-6">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[1.75rem] shadow-2xl border border-[var(--hi-border)] bg-[var(--hi-surface-alt)]">
                <img
                  src={displayImage}
                  alt={`${identity.name} living environment`}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
                {hasValidVideo && (
                  <button
                    type="button"
                    onClick={onOpenVideo}
                    aria-label={`Play ${identity.name} tour video`}
                    className="absolute inset-0 bg-black/20 hover:bg-black/30 transition-colors flex items-center justify-center group"
                  >
                    <span className="w-16 h-16 rounded-full bg-white/95 shadow-2xl flex items-center justify-center transition-transform duration-300 group-hover:scale-105">
                      <Play
                        className="w-6 h-6 fill-[var(--hi-primary)] text-[var(--hi-primary)] ml-1"
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                )}
                {identity.city && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/25 to-transparent px-6 py-5">
                    <p className="hi-serif text-lg sm:text-xl text-white/95 leading-tight">
                      A serene student home in {[identity.city, identity.state].filter(Boolean).join(', ')}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
