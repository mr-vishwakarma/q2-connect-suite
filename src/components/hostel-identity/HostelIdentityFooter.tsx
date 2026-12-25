import { Link } from 'react-router-dom';
import { CheckCircle2, Mail, MapPin, Phone } from 'lucide-react';
import { HostelBrandLogo } from '@/components/common/HostelBrandLogo';
import type { PublicHostelIdentity } from '@/services/api/publicIdentity.service';
import type { HostelNavItem } from './HostelIdentityNavbar';

export interface HostelIdentityFooterProps {
  identity: PublicHostelIdentity;
  navItems: HostelNavItem[];
}

export function HostelIdentityFooter({ identity, navItems }: HostelIdentityFooterProps) {
  const shortDesc = identity.description
    ? identity.description.length > 150
      ? `${identity.description.slice(0, 147).trim()}...`
      : identity.description
    : identity.tagline || '';

  const cityState = [identity.city, identity.state].filter(Boolean).join(', ');
  const loginState = { fromHostelSlug: identity.slug };
  const year = new Date().getFullYear();

  return (
    <footer
      className="text-white"
      style={{ backgroundColor: 'var(--hi-primary-dark)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Brand Column */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-3">
              <HostelBrandLogo
                logo={identity.logo}
                name={identity.name}
                size="md"
                className="bg-white/95 border border-white/20"
              />
              <div className="min-w-0">
                <p className="hi-serif text-2xl font-semibold text-white leading-tight truncate">
                  {identity.name}
                </p>
                {identity.tagline && (
                  <p className="text-[10px] uppercase tracking-[0.16em] text-[var(--hi-accent)] font-semibold truncate">
                    {identity.tagline}
                  </p>
                )}
              </div>
            </div>
            {shortDesc && (
              <p className="text-xs sm:text-sm leading-relaxed text-white/70 max-w-sm">
                {shortDesc}
              </p>
            )}
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--hi-accent)]">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Verified Hostel on Hosteliq</span>
            </p>
          </div>

          {/* Quick Navigation (only links to rendered sections!) */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-white">
              Navigation
            </h3>
            <ul className="space-y-2.5 text-sm text-white/70">
              <li>
                <a href="#top" className="hover:text-white transition-colors">
                  Home
                </a>
              </li>
              {navItems.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} className="hover:text-white transition-colors">
                    {item.label}
                  </a>
                </li>
              ))}
              <li>
                <Link to="/login" state={loginState} className="hover:text-white transition-colors">
                  Student Login
                </Link>
              </li>
            </ul>
          </div>

          {/* Public Contact Summary */}
          <div className="lg:col-span-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-white">
              Public Contact
            </h3>
            <ul className="space-y-2.5 text-sm text-white/70">
              {cityState && (
                <li className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 mt-0.5 text-[var(--hi-accent)] shrink-0" aria-hidden="true" />
                  <span>{identity.address ? `${identity.address}, ${cityState}` : cityState}</span>
                </li>
              )}
              {identity.publicPhone && (
                <li className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-[var(--hi-accent)] shrink-0" aria-hidden="true" />
                  <a
                    href={`tel:${identity.publicPhone.replace(/[^\d+]/g, '')}`}
                    className="hover:text-white transition-colors tabular-nums"
                  >
                    {identity.publicPhone}
                  </a>
                </li>
              )}
              {identity.publicEmail && (
                <li className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[var(--hi-accent)] shrink-0" aria-hidden="true" />
                  <a
                    href={`mailto:${identity.publicEmail}`}
                    className="hover:text-white transition-colors break-all"
                  >
                    {identity.publicEmail}
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* Attribution & Existing Hosteliq Platform Links Only */}
      <div className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-white/60">
          <p>
            © {year} {identity.name}. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link to="/hostels" className="hover:text-white transition-colors">
              Explore Hostels
            </Link>
            <Link to="/about" className="hover:text-white transition-colors">
              About Hosteliq
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-white/80 hover:text-white transition-colors"
            >
              <img
                src="/hosteliq-logo.png"
                alt="Hosteliq"
                width={16}
                height={16}
                className="w-4 h-4 object-contain"
              />
              <span>
                Powered by <strong className="text-[var(--hi-accent)] font-semibold">Hosteliq</strong>
              </span>
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
