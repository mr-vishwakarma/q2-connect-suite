import { Link } from 'react-router-dom';
import { ArrowRight, Play, Sparkles } from 'lucide-react';
import type { PublicHostelIdentity } from '@/services/api/publicIdentity.service';
import { parseEmbeddableVideo, splitEditorialHeadline } from './hostelIdentityHelpers';

export interface HostelIdentityHeroProps {
  identity: PublicHostelIdentity;
  exploreHref: string;
  onOpenVideo: () => void;
}

export function HostelIdentityHero({
  identity,
  exploreHref,
  onOpenVideo,
}: HostelIdentityHeroProps) {
  const genderLabel =
    identity.genderType === 'BOYS'
      ? 'Boys Residence'
      : identity.genderType === 'GIRLS'
        ? 'Girls Residence'
        : identity.genderType === 'COED'
          ? 'Co-Ed Residence'
          : 'Student Residence';

  const eyebrowParts = [genderLabel, identity.city].filter(Boolean).join(' · ');
  const rawHeadline = identity.heroHeadline || identity.tagline || identity.name;
  const { lead, accent } = splitEditorialHeadline(rawHeadline);
  const introText =
    identity.description && identity.description.length > 0
      ? identity.description.length > 180
        ? `${identity.description.slice(0, 177).trim()}...`
        : identity.description
      : identity.tagline || '';

  const hasValidVideo = Boolean(parseEmbeddableVideo(identity.aboutVideoUrl));
  const loginState = { fromHostelSlug: identity.slug };

  return (
    <section
      id="top"
      aria-label={`${identity.name} hero`}
      className="relative w-full min-h-[540px] sm:min-h-[620px] lg:min-h-[82vh] flex flex-col justify-between overflow-hidden -mt-16 sm:-mt-[76px] pt-16 sm:pt-[76px]"
      style={{
        background:
          'linear-gradient(135deg, var(--hi-surface) 0%, var(--hi-surface-alt) 52%, color-mix(in srgb, var(--hi-primary) 20%, var(--hi-surface)) 100%)',
      }}
    >
      {/* Full-bleed background photograph (never uses another hostel's photo) */}
      {identity.coverImage ? (
        <img
          src={identity.coverImage}
          alt={`${identity.name} exterior`}
          fetchPriority="high"
          loading="eager"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-center scale-[1.01]"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 82% 35%, color-mix(in srgb, var(--hi-primary) 26%, transparent), transparent 52%), radial-gradient(circle at 72% 78%, color-mix(in srgb, var(--hi-accent) 22%, transparent), transparent 46%)',
          }}
        />
      )}

      {/* Editorial ivory gradient veil for readable serif contrast */}
      <div aria-hidden="true" className="absolute inset-0 hi-hero-veil" />

      {/* Main Content */}
      <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-10 pt-10 sm:pt-16 lg:pt-20 pb-16 sm:pb-24 flex-1 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
        <div className="max-w-2xl space-y-5 sm:space-y-6">
          <p className="hi-eyebrow">{eyebrowParts}</p>

          <h1 className="hi-serif text-[2.45rem] sm:text-5xl lg:text-[4.15rem] font-semibold leading-[1.04] text-[var(--hi-primary)] break-words">
            <span>{lead}</span>
            {accent && (
              <>
                {' '}
                <em className="italic font-medium text-[var(--hi-accent)]">{accent}</em>
              </>
            )}
          </h1>

          {introText && (
            <p className="text-sm sm:text-base lg:text-[17px] leading-relaxed text-[var(--hi-ink)]/80 max-w-lg">
              {introText}
            </p>
          )}

          {/* CTAs */}
          <div className="flex flex-wrap items-center gap-3.5 pt-1">
            <a
              href={exploreHref}
              className="hi-btn-primary inline-flex items-center gap-3 rounded-md px-5 sm:px-6 py-3.5 text-xs font-semibold uppercase tracking-[0.14em] min-h-[48px]"
            >
              <span>Explore Hostel</span>
              <span className="w-6 h-6 rounded-full border border-white/40 flex items-center justify-center">
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </a>

            <Link
              to="/login"
              state={loginState}
              className="inline-flex items-center gap-2 rounded-md border border-[var(--hi-primary)]/25 bg-white/80 hover:bg-white text-[var(--hi-primary)] px-5 py-3.5 text-xs font-semibold uppercase tracking-[0.12em] min-h-[48px] transition-colors"
            >
              <span>Student Login</span>
            </Link>

            {hasValidVideo && (
              <button
                type="button"
                onClick={onOpenVideo}
                className="inline-flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--hi-primary)] hover:opacity-80 min-h-[48px] px-1"
              >
                <span className="w-10 h-10 rounded-full bg-white/95 border border-[var(--hi-border)] shadow-md flex items-center justify-center">
                  <Play className="w-3.5 h-3.5 fill-[var(--hi-primary)] ml-0.5" aria-hidden="true" />
                </span>
                <span>Watch Tour</span>
              </button>
            )}
          </div>
        </div>

        {/* Optional Highlight Card (inspired by Image 1 bottom-right forest card — ONLY rendered when configured!) */}
        {identity.heroHighlight && identity.heroHighlight.title && (
          <div
            className="w-full max-w-xs lg:w-64 lg:self-end rounded-2xl p-6 text-white shadow-2xl border border-white/15 shrink-0"
            style={{ backgroundColor: 'var(--hi-primary)' }}
          >
            <div className="flex flex-col items-center text-center space-y-2.5">
              <Sparkles className="w-6 h-6 text-[var(--hi-accent)]" aria-hidden="true" />
              {identity.heroHighlight.eyebrow && (
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--hi-accent)]">
                  {identity.heroHighlight.eyebrow}
                </p>
              )}
              <p className="hi-serif text-3xl font-semibold leading-tight text-white">
                {identity.heroHighlight.title}
              </p>
              {identity.heroHighlight.subtitle && (
                <p className="text-xs leading-relaxed text-white/80">
                  {identity.heroHighlight.subtitle}
                </p>
              )}
              <Link
                to="/login"
                state={loginState}
                className="pt-2 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--hi-accent)] hover:text-white transition-colors"
              >
                <span>Portal Access</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Decorative curved SVG wave transition into the warm ivory canvas */}
      <div aria-hidden="true" className="relative z-10 w-full leading-none pointer-events-none">
        <svg
          viewBox="0 0 1440 72"
          preserveAspectRatio="none"
          className="block w-full h-9 sm:h-14 lg:h-[72px]"
        >
          <path
            d="M0,42 C320,82 540,4 860,36 C1140,64 1300,18 1440,34 L1440,72 L0,72 Z"
            fill="var(--hi-surface)"
          />
          <path
            d="M0,42 C320,82 540,4 860,36 C1140,64 1300,18 1440,34"
            fill="none"
            stroke="var(--hi-accent)"
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />
        </svg>
      </div>
    </section>
  );
}
