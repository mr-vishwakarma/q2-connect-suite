import { Link } from 'react-router-dom';
import { ArrowRight, ExternalLink, Globe, Mail, MapPin, Phone } from 'lucide-react';
import type { PublicHostelIdentity } from '@/services/api/publicIdentity.service';
import { buildGoogleMapsSearchUrl } from './hostelIdentityHelpers';

export interface HostelIdentityContactProps {
  identity: PublicHostelIdentity;
}

export function HostelIdentityContact({ identity }: HostelIdentityContactProps) {
  const fullAddress = [identity.address, identity.city, identity.state, identity.pincode]
    .map((p) => (p || '').trim())
    .filter(Boolean)
    .join(', ');

  const hasAnyContact = Boolean(
    fullAddress ||
      identity.publicPhone ||
      identity.publicEmail ||
      identity.googleMapsUrl ||
      identity.website
  );
  if (!hasAnyContact) return null;

  const mapsUrl =
    identity.googleMapsUrl || (fullAddress ? buildGoogleMapsSearchUrl(fullAddress) : null);
  const telHref = identity.publicPhone
    ? `tel:${identity.publicPhone.replace(/[^\d+]/g, '')}`
    : null;
  const loginState = { fromHostelSlug: identity.slug };

  return (
    <section
      id="contact"
      aria-labelledby="hi-contact-heading"
      className="py-14 sm:py-20 lg:py-24 px-4 sm:px-6 lg:px-10 border-t border-[var(--hi-border)]/70"
      style={{ backgroundColor: 'var(--hi-surface-alt)' }}
    >
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Structured Public Contact Details */}
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <p className="hi-eyebrow">Get In Touch</p>
            <h2
              id="hi-contact-heading"
              className="hi-serif text-3xl sm:text-4xl lg:text-[3rem] font-semibold text-[var(--hi-primary)] leading-[1.1]"
            >
              Connect with {identity.name}
            </h2>
            <p className="text-sm sm:text-base text-[var(--hi-muted)] max-w-lg">
              Reach out using the official hostel contact details below for visits, admissions, or resident assistance.
            </p>
          </div>

          <div className="space-y-4">
            {fullAddress && (
              <div className="flex items-start gap-4">
                <span className="w-11 h-11 rounded-xl bg-white border border-[var(--hi-border)] text-[var(--hi-primary)] flex items-center justify-center shrink-0 shadow-sm">
                  <MapPin className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--hi-muted)]">
                    Hostel Address
                  </p>
                  <p className="text-sm sm:text-base text-[var(--hi-ink)] leading-relaxed">
                    {fullAddress}
                  </p>
                </div>
              </div>
            )}

            {identity.publicPhone && telHref && (
              <div className="flex items-start gap-4">
                <span className="w-11 h-11 rounded-xl bg-white border border-[var(--hi-border)] text-[var(--hi-primary)] flex items-center justify-center shrink-0 shadow-sm">
                  <Phone className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--hi-muted)]">
                    Call Reception
                  </p>
                  <a
                    href={telHref}
                    className="text-sm sm:text-base font-medium text-[var(--hi-ink)] hover:text-[var(--hi-primary)] tabular-nums"
                  >
                    {identity.publicPhone}
                  </a>
                </div>
              </div>
            )}

            {identity.publicEmail && (
              <div className="flex items-start gap-4">
                <span className="w-11 h-11 rounded-xl bg-white border border-[var(--hi-border)] text-[var(--hi-primary)] flex items-center justify-center shrink-0 shadow-sm">
                  <Mail className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--hi-muted)]">
                    Email Support
                  </p>
                  <a
                    href={`mailto:${identity.publicEmail}`}
                    className="text-sm sm:text-base font-medium text-[var(--hi-ink)] hover:text-[var(--hi-primary)] break-all"
                  >
                    {identity.publicEmail}
                  </a>
                </div>
              </div>
            )}

            {identity.website && (
              <div className="flex items-start gap-4">
                <span className="w-11 h-11 rounded-xl bg-white border border-[var(--hi-border)] text-[var(--hi-primary)] flex items-center justify-center shrink-0 shadow-sm">
                  <Globe className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--hi-muted)]">
                    Official Website
                  </p>
                  <a
                    href={identity.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm sm:text-base font-medium text-[var(--hi-ink)] hover:text-[var(--hi-primary)] break-all"
                  >
                    <span>{identity.website.replace(/^https?:\/\//, '')}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Quick Contact Actions Card (NO unapproved enquiry form!) */}
        <div className="lg:col-span-5">
          <div className="hi-section-card rounded-[1.75rem] p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <h3 className="hi-serif text-2xl sm:text-3xl font-semibold text-[var(--hi-primary)]">
                Quick Actions
              </h3>
              <p className="text-xs sm:text-sm text-[var(--hi-muted)] leading-relaxed">
                Contact the hostel directly or sign in to your existing Hosteliq resident account.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              {telHref && (
                <a
                  href={telHref}
                  className="hi-btn-primary w-full inline-flex items-center justify-center gap-2.5 rounded-xl px-5 py-3.5 text-sm font-semibold min-h-[48px]"
                >
                  <Phone className="w-4 h-4" aria-hidden="true" />
                  <span>Call Hostel</span>
                </a>
              )}

              {identity.publicEmail && (
                <a
                  href={`mailto:${identity.publicEmail}`}
                  className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-[var(--hi-primary)]/25 bg-[var(--hi-surface)] hover:bg-[var(--hi-surface-alt)] text-[var(--hi-primary)] px-5 py-3.5 text-sm font-semibold min-h-[48px] transition-colors"
                >
                  <Mail className="w-4 h-4" aria-hidden="true" />
                  <span>Email Hostel</span>
                </a>
              )}

              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-[var(--hi-border)] bg-white hover:bg-[var(--hi-surface)] text-[var(--hi-ink)] px-5 py-3.5 text-sm font-semibold min-h-[48px] transition-colors"
                >
                  <MapPin className="w-4 h-4 text-[var(--hi-accent)]" aria-hidden="true" />
                  <span>View on Maps</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                </a>
              )}

              <div className="pt-3 mt-1 border-t border-[var(--hi-border)]">
                <Link
                  to="/login"
                  state={loginState}
                  className="w-full inline-flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-[var(--hi-primary)] hover:bg-[var(--hi-surface-alt)] transition-colors min-h-[44px]"
                >
                  <span>Already a resident? Student Login</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
