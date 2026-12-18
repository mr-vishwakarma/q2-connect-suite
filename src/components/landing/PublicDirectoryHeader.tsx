import { Link } from 'react-router-dom';
import { ArrowUpRight, Building2, Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function PublicDirectoryHeader() {
  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 shrink-0" aria-label="Hosteliq Home">
          <img
            src="/hosteliq-logo.png"
            alt="Hosteliq Logo"
            width={36}
            height={36}
            className="h-9 w-auto object-contain"
          />
          <span className="font-extrabold text-lg text-slate-950 tracking-tight">
            Hosteliq
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600" aria-label="Public navigation">
          <Link to="/" className="hover:text-slate-950 transition-colors">
            Home
          </Link>
          <Link to="/hostels" className="hover:text-slate-950 transition-colors inline-flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-[#E8503A]" />
            Hostels Near Me
          </Link>
          <Link to="/hostel-management-system" className="hover:text-slate-950 transition-colors inline-flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-[#E8503A]" />
            Hostel Management System
          </Link>
          <Link to="/about" className="hover:text-slate-950 transition-colors">
            About
          </Link>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Link
            to="/login"
            className="text-xs sm:text-sm font-semibold text-slate-700 hover:text-slate-950 px-2.5 py-1.5 rounded-full hover:bg-slate-100 transition-colors"
          >
            Login
          </Link>
          <Button
            asChild
            size="sm"
            className="rounded-full bg-slate-950 hover:bg-black text-white px-4 h-9 text-xs font-semibold gap-1.5"
          >
            <Link to="/connect">
              <span>List Your Hostel</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
