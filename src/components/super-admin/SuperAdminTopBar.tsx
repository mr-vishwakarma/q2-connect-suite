import { useAuth } from '@/hooks/useAuth';
import { Menu, User } from 'lucide-react';

export interface SuperAdminTopBarProps {
  title: string;
  onMenuToggle?: () => void;
  isMenuOpen?: boolean;
}

export function SuperAdminTopBar({ title, onMenuToggle, isMenuOpen = false }: SuperAdminTopBarProps) {
  const { user } = useAuth();

  const displayName = user?.name || 'Super Administrator';
  const displayEmail = user?.email || 'superadmin@hosteliq.in';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'SA';

  return (
    <header className="h-16 bg-card/95 backdrop-blur-md border-b border-border flex items-center justify-between gap-2 px-3 sm:px-6 sticky top-0 z-20 w-full min-w-0">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={onMenuToggle}
          className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-foreground hover:bg-secondary transition-colors shrink-0 -ml-1"
          aria-label="Toggle Menu"
          aria-expanded={isMenuOpen}
          aria-controls="super-admin-sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-base sm:text-xl font-bold text-foreground truncate">{title}</h1>
            <span className="lg:hidden shrink-0 inline-flex items-center px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-[10px] font-semibold uppercase tracking-wider text-purple-300">
              Admin
            </span>
          </div>
          <p className="text-xs text-muted-foreground hidden sm:block truncate">SaaS Governance &amp; Platform Operations</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2.5 pl-1 sm:pl-2">
          <div className="text-right hidden sm:flex flex-col justify-center min-w-0">
            <p className="text-sm font-semibold text-foreground leading-snug tracking-tight truncate max-w-[180px] md:max-w-[260px]">
              {displayName}
            </p>
            <p className="text-xs text-muted-foreground font-normal leading-tight mt-0.5 truncate max-w-[180px] md:max-w-[260px]">
              {displayEmail}
            </p>
          </div>

          <div
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-gradient-to-br from-amber-500/20 to-purple-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold text-xs shadow-sm shrink-0 select-none"
            title={`${displayName} (${displayEmail})`}
            aria-label={`Logged in as ${displayName}`}
          >
            {initials ? initials : <User className="w-4 h-4" />}
          </div>
        </div>
      </div>
    </header>
  );
}
