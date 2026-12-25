import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { HostelBrandLogo } from '@/components/common/HostelBrandLogo';

export interface HostelNavItem {
  id: string;
  label: string;
}

export interface HostelIdentityNavbarProps {
  name: string;
  slug: string;
  logo: string | null;
  tagline: string | null;
  navItems: HostelNavItem[];
}

export function HostelIdentityNavbar({
  name,
  slug,
  logo,
  tagline,
  navItems,
}: HostelIdentityNavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const loginState = { fromHostelSlug: slug };

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-colors duration-300 ${
        scrolled || menuOpen
          ? 'bg-[var(--hi-surface)]/95 backdrop-blur-md border-b border-[var(--hi-border)] shadow-sm'
          : 'bg-[var(--hi-surface)]/80 lg:bg-transparent backdrop-blur-sm lg:backdrop-blur-none border-b border-[var(--hi-border)]/40 lg:border-b-0'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 sm:h-[76px] flex items-center justify-between gap-3">
        {/* Left: Uploaded Logo + Official Name + Optional Tagline */}
        <a
          href="#top"
          className="flex items-center gap-2.5 sm:gap-3 min-w-0 max-w-[60%] sm:max-w-none"
          aria-label={`${name} home`}
        >
          <HostelBrandLogo
            logo={logo}
            name={name}
            size="sm"
            className="border border-[var(--hi-border)] bg-white shadow-sm shrink-0"
          />
          <div className="min-w-0">
            <p className="hi-serif text-lg sm:text-xl font-bold leading-tight text-[var(--hi-primary)] truncate">
              {name}
            </p>
            {tagline && (
              <p className="hidden sm:block text-[10px] tracking-[0.14em] uppercase text-[var(--hi-accent)] font-semibold truncate max-w-[260px]">
                {tagline}
              </p>
            )}
          </div>
        </a>

        {/* Desktop Right: Dynamic Section Links + Student Login */}
        <nav aria-label="Hostel sections" className="hidden lg:flex items-center gap-7">
          {navItems.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="text-sm font-medium text-[var(--hi-ink)]/85 hover:text-[var(--hi-primary)] transition-colors whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
          <Link
            to="/login"
            state={loginState}
            className="hi-btn-primary inline-flex items-center justify-center rounded-md px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] whitespace-nowrap"
          >
            Student Login
          </Link>
        </nav>

        {/* Mobile Right: Visible Login + Accessible Hamburger */}
        <div className="flex lg:hidden items-center gap-2 shrink-0">
          <Link
            to="/login"
            state={loginState}
            className="hi-btn-primary inline-flex items-center justify-center rounded-md px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] min-h-[38px] whitespace-nowrap"
          >
            Login
          </Link>
          {navItems.length > 0 && (
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-controls="hostel-mobile-nav"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="w-10 h-10 rounded-md border border-[var(--hi-border)] bg-white/80 text-[var(--hi-primary)] flex items-center justify-center"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          )}
        </div>
      </div>

      {/* Expandable Mobile Menu */}
      {menuOpen && navItems.length > 0 && (
        <nav
          id="hostel-mobile-nav"
          aria-label="Mobile hostel navigation"
          className="lg:hidden border-t border-[var(--hi-border)] bg-[var(--hi-surface)] px-4 py-3 space-y-1 shadow-lg"
        >
          {navItems.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={() => setMenuOpen(false)}
              className="block rounded-md px-3 py-2.5 text-sm font-medium text-[var(--hi-ink)] hover:bg-[var(--hi-surface-alt)]"
            >
              {item.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
