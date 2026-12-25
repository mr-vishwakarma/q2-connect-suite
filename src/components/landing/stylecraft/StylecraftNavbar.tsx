import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useSmoothScroll } from '@/lib/smoothScroll';

export interface StylecraftNavbarProps {
  onConnect?: () => void;
}

export function StylecraftNavbar({ onConnect }: StylecraftNavbarProps) {
  const navigate = useNavigate();
  const { scrollTo } = useSmoothScroll();
  const [activeSection, setActiveSection] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const sectionIds = ['platform'];
    let observer: IntersectionObserver | null = null;
    let mutationObserver: MutationObserver | null = null;

    const attachObserver = () => {
      const elements = sectionIds
        .map((id) => document.getElementById(id))
        .filter((el): el is HTMLElement => el !== null);

      if (elements.length === 0) {
        return false;
      }

      observer = new IntersectionObserver(
        (entries) => {
          const visible = entries.find((entry) => entry.isIntersecting);
          setActiveSection(visible ? `#${visible.target.id}` : null);
        },
        {
          rootMargin: '-25% 0px -55% 0px',
          threshold: 0.05,
        }
      );

      elements.forEach((el) => observer?.observe(el));
      return true;
    };

    if (!attachObserver() && typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        if (attachObserver()) {
          mutationObserver?.disconnect();
          mutationObserver = null;
        }
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }

    return () => {
      observer?.disconnect();
      mutationObserver?.disconnect();
    };
  }, []);

  const handleLoginClick = () => {
    navigate('/login');
  };

  const handleConnectClick = () => {
    if (onConnect) {
      onConnect();
    } else {
      navigate('/connect');
    }
  };

  const navLinks = [
    { label: 'Platform', href: '#platform', isRoute: false },
    { label: 'Features', href: '/hostel-management-system', isRoute: true },
    { label: 'About', href: '/about', isRoute: true },
  ];

  const handleAnchorClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    const id = href.replace('#', '');
    const target = document.getElementById(id);
    if (target) {
      e.preventDefault();
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scrollTo(target, { offset: -72, immediate: prefersReducedMotion });
    }
  };

  return (
    <header className="relative w-full z-30 select-none">
      {/*
        ========================================================================
        MAIN NAVBAR: 3-PART CSS GRID LAYOUT
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)
        - Fluid pocket widths prevent 320–1024px collisions while keeping the
          center capsule mathematically centered across breakpoints.
        ========================================================================
      */}
      <div className="w-full grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center">
        {/* 1. TOP-LEFT WHITE POCKET (LOGO) */}
        <div className="justify-self-start relative bg-white h-[54px] xs:h-[60px] sm:h-[68px] md:h-[76px] w-[46px] xs:w-[58px] sm:w-auto sm:min-w-[148px] md:min-w-[172px] lg:min-w-[196px] xl:w-[290px] shrink-0 px-1.5 xs:px-2.5 sm:pl-4 md:pl-6 sm:pr-3 rounded-br-[18px] xs:rounded-br-[22px] sm:rounded-br-[30px] md:rounded-br-[34px] flex items-center justify-center sm:justify-start z-20">
          <Link
            to="/"
            className="flex items-center gap-2 sm:gap-2.5 md:gap-3 group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            aria-label="Hostel IQ Home"
          >
            <img
              src="/hosteliq-logo.png"
              alt="Hostel IQ Platform"
              width={48}
              height={48}
              className="h-8 xs:h-9 sm:h-10 md:h-11 w-auto max-w-[38px] xs:max-w-[46px] sm:max-w-[54px] object-contain transition-transform duration-200 group-hover:scale-105"
            />
            <span className="hidden sm:inline font-extrabold text-sm md:text-lg xl:text-xl text-slate-950 tracking-tight leading-none whitespace-nowrap">
              Hostel IQ
            </span>
          </Link>

          {/* Top-Right Pure CSS Inverted Fillet */}
          <div
            className="absolute top-0 left-[calc(100%-1px)] w-[18px] xs:w-[22px] sm:w-[26px] md:w-[28px] h-[18px] xs:h-[22px] sm:h-[26px] md:h-[28px] overflow-hidden pointer-events-none"
            aria-hidden="true"
          >
            <div
              className="absolute top-0 left-0 w-[36px] xs:w-[44px] sm:w-[52px] md:w-[56px] h-[36px] xs:h-[44px] sm:h-[52px] md:h-[56px] rounded-full"
              style={{ boxShadow: '0 0 0 50px #ffffff' }}
            />
          </div>

          {/* Bottom-Left Pure CSS Inverted Fillet */}
          <div
            className="absolute top-[calc(100%-1px)] left-0 w-[18px] xs:w-[22px] sm:w-[26px] md:w-[28px] h-[18px] xs:h-[22px] sm:h-[26px] md:h-[28px] overflow-hidden pointer-events-none"
            aria-hidden="true"
          >
            <div
              className="absolute top-0 left-0 w-[36px] xs:w-[44px] sm:w-[52px] md:w-[56px] h-[36px] xs:h-[44px] sm:h-[52px] md:h-[56px] rounded-full"
              style={{ boxShadow: '0 0 0 50px #ffffff' }}
            />
          </div>
        </div>

        {/* 2. CENTER NAVIGATION CAPSULE */}
        <div className="relative z-30 justify-self-center flex items-center px-0.5 xs:px-1.5 sm:px-2">
          <nav
            className="flex items-center gap-0.5 xs:gap-1 sm:grid sm:grid-cols-3 sm:gap-1 md:gap-2.5 lg:gap-4 xl:gap-6 bg-black/55 backdrop-blur-md border border-white/15 rounded-full px-1.5 xs:px-2.5 sm:px-2.5 md:px-4 lg:px-6 xl:px-8 py-1 sm:py-1.5 md:py-2 shadow-[0_4px_24px_rgba(0,0,0,0.3)]"
            aria-label="Main Navigation"
          >
            {navLinks.map((item) => {
              const isSectionActive = !item.isRoute && activeSection === item.href;
              const linkClass = `inline-flex items-center justify-center min-h-[36px] sm:min-h-[34px] rounded-full text-[11px] xs:text-[12px] sm:text-xs lg:text-sm font-semibold tracking-normal sm:tracking-wide transition-colors duration-200 px-1.5 xs:px-2.5 sm:px-2 md:px-3 lg:px-4 xl:px-5 text-center whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                isSectionActive
                  ? 'bg-white/20 text-white shadow-sm'
                  : 'text-white/90 hover:text-white hover:bg-white/10'
              }`;

              return item.isRoute ? (
                <Link key={item.label} to={item.href} className={linkClass}>
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={(e) => handleAnchorClick(e, item.href)}
                  aria-current={isSectionActive ? 'location' : undefined}
                  className={linkClass}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
        </div>

        {/* 3. TOP-RIGHT WHITE POCKET (LOGIN / ACTIONS) */}
        <div className="justify-self-end relative bg-white h-[54px] xs:h-[60px] sm:h-[68px] md:h-[76px] w-[46px] xs:w-[58px] sm:w-auto sm:min-w-[148px] md:min-w-[172px] lg:min-w-[196px] xl:w-[290px] shrink-0 px-1.5 xs:px-2 sm:pl-2.5 sm:pr-4 md:pr-5 xl:pr-5 rounded-bl-[18px] xs:rounded-bl-[22px] sm:rounded-bl-[30px] md:rounded-bl-[34px] flex items-center justify-center sm:justify-end gap-1.5 sm:gap-2 xl:gap-2.5 z-20">
          {/* Top-Left Pure CSS Inverted Fillet */}
          <div
            className="absolute top-0 right-[calc(100%-1px)] w-[18px] xs:w-[22px] sm:w-[26px] md:w-[28px] h-[18px] xs:h-[22px] sm:h-[26px] md:h-[28px] overflow-hidden pointer-events-none"
            aria-hidden="true"
          >
            <div
              className="absolute top-0 right-0 w-[36px] xs:w-[44px] sm:w-[52px] md:w-[56px] h-[36px] xs:h-[44px] sm:h-[52px] md:h-[56px] rounded-full"
              style={{ boxShadow: '0 0 0 50px #ffffff' }}
            />
          </div>

          {/* Bottom-Right Pure CSS Inverted Fillet */}
          <div
            className="absolute top-[calc(100%-1px)] right-0 w-[18px] xs:w-[22px] sm:w-[26px] md:w-[28px] h-[18px] xs:h-[22px] sm:h-[26px] md:h-[28px] overflow-hidden pointer-events-none"
            aria-hidden="true"
          >
            <div
              className="absolute top-0 right-0 w-[36px] xs:w-[44px] sm:w-[52px] md:w-[56px] h-[36px] xs:h-[44px] sm:h-[52px] md:h-[56px] rounded-full"
              style={{ boxShadow: '0 0 0 50px #ffffff' }}
            />
          </div>

          {/* XL+ Desktop: Login text with diagonal arrow */}
          <button
            onClick={handleLoginClick}
            type="button"
            className="hidden xl:inline-flex items-center gap-1 text-slate-800 hover:text-black font-semibold text-sm px-2.5 py-1.5 rounded-full hover:bg-slate-100 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            aria-label="Login"
          >
            <span>Login</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
          </button>

          {/* Tablet/Desktop: Connect with us Pill Button */}
          <button
            onClick={handleConnectClick}
            type="button"
            className="hidden sm:inline-flex rounded-full bg-slate-950 hover:bg-black text-white px-3 md:px-4 xl:px-4 py-1.5 md:py-2 text-xs md:text-sm font-semibold shadow-md hover:shadow-lg transition-all duration-200 active:scale-95 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            aria-label="Connect With Us"
          >
            Connect with us
          </button>

          {/* Circular Arrow Button */}
          <button
            onClick={handleLoginClick}
            type="button"
            className="flex w-8 h-8 xs:w-9 xs:h-9 sm:w-9 sm:h-9 md:w-10 md:h-10 rounded-full bg-slate-950 hover:bg-black text-white items-center justify-center shadow-md hover:shadow-lg transition-all duration-200 hover:scale-105 active:scale-95 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            title="Login to Portal"
            aria-label="Login to Portal"
          >
            <ArrowUpRight className="w-3.5 h-3.5 xs:w-4 xs:h-4 sm:w-4 sm:h-4 stroke-[2.5]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
