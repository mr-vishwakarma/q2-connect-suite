import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Separator } from '@/components/ui/separator';
import { useSmoothScroll } from '@/lib/smoothScroll';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function LandingFooter() {
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const { scrollTo } = useSmoothScroll();

  const handleSectionScroll = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    const el = document.getElementById(id);
    if (el) {
      e.preventDefault();
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      scrollTo(el, { offset: -72, immediate: prefersReducedMotion });
    }
  };

  return (
    <footer className="w-full bg-white border-t border-slate-200/80 text-slate-600">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-16">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-8 lg:gap-10">
          {/* Column 1: Brand */}
          <div className="col-span-2 sm:col-span-4 lg:col-span-1 space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5 group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2" aria-label="Hostel IQ Home">
              <img
                src="/hosteliq-logo.png"
                alt="Hostel IQ Logo"
                width={36}
                height={36}
                loading="lazy"
                decoding="async"
                className="h-9 w-auto object-contain"
              />
              <span className="font-extrabold text-lg text-slate-950 tracking-tight">
                Hostel IQ
              </span>
            </Link>
            <p className="text-xs text-slate-500 leading-relaxed max-w-xs">
              A simpler way to manage hostel life.
            </p>
          </div>

          {/* Column 2: Platform */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-950">
              Platform
            </h3>
            <ul className="space-y-0.5 text-xs">
              <li>
                <Link
                  to="/#platform"
                  onClick={(e) => handleSectionScroll(e, 'platform')}
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  Platform
                </Link>
              </li>
              <li>
                <Link
                  to="/hostel-management-system"
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  Hostel Management System
                </Link>
              </li>
              <li>
                <Link
                  to="/hostels"
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  Hostels Near Me (India)
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Company */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-950">
              Company
            </h3>
            <ul className="space-y-0.5 text-xs">
              <li>
                <Link
                  to="/about"
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  About Hosteliq
                </Link>
              </li>
              <li>
                <Link
                  to="/our-team"
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  Our Team
                </Link>
              </li>
              <li>
                <Link
                  to="/contact"
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  Contact
                </Link>
              </li>
              <li>
                <Link
                  to="/connect"
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  Connect With Us
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Account */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-950">
              Account
            </h3>
            <ul className="space-y-0.5 text-xs">
              <li>
                <Link
                  to="/login"
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  Login
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 5: Legal */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-950">
              Legal
            </h3>
            <ul className="space-y-0.5 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => setLegalModal('privacy')}
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setLegalModal('terms')}
                  className="landing-footer-link py-1 hover:text-slate-950 transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
                >
                  Terms &amp; Conditions
                </button>
              </li>
            </ul>
          </div>
        </div>

        <Separator className="my-8 bg-slate-200/80" />

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
          <p>&copy; {new Date().getFullYear()} Hosteliq. All rights reserved.</p>
          <a
            href="mailto:hosteliq6@gmail.com"
            className="landing-footer-link py-1 hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 rounded"
          >
            hosteliq6@gmail.com
          </a>
        </div>
      </div>

      {/* Concise Legal Summary Modal */}
      <Dialog
        open={legalModal !== null}
        onOpenChange={(open) => {
          if (!open) setLegalModal(null);
        }}
      >
        <DialogContent className="bg-white border border-slate-200 text-slate-800 max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-slate-950 text-lg">
              {legalModal === 'terms' ? 'Hostel IQ Terms & Conditions' : 'Hostel IQ Privacy Policy'}
            </DialogTitle>
            <DialogDescription className="text-slate-500 text-xs">
              {legalModal === 'terms'
                ? 'Platform onboarding and workspace evaluation terms'
                : 'How Hosteliq protects enquiry and account information'}
            </DialogDescription>
          </DialogHeader>
          {legalModal === 'terms' ? (
            <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>
                Submitting an enquiry via Connect With Us initiates a consultative onboarding discussion with the Hosteliq team. No paid subscription is created until an authorized administrator completes tenant setup.
              </p>
              <p>
                Tenant workspaces, resident data isolation, and feature entitlements are governed by your organization&apos;s activated Hosteliq subscription plan.
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>
                We collect contact details submitted through our enquiry forms solely to respond to onboarding requests and assist with configuring your Hosteliq workspace.
              </p>
              <p>
                For privacy or data removal inquiries, reach out to{' '}
                <a href="mailto:hosteliq6@gmail.com" className="text-[#E8503A] underline">
                  hosteliq6@gmail.com
                </a>
                .
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </footer>
  );
}
