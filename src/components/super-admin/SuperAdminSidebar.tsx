import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  GitFork,
  CreditCard,
  ToggleLeft,
  ShieldAlert,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Shield,
  X,
  Users,
  BarChart3,
  Lock,
  UserCheck,
  Activity,
  FileDown,
  Ticket,
  FileCode2,
  LifeBuoy,
  LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';

interface NavSection {
  title?: string;
  links: Array<{
    to: string;
    icon: LucideIcon;
    label: string;
  }>;
}

const SUPER_ADMIN_NAV_SECTIONS: NavSection[] = [
  {
    title: 'Platform Overview',
    links: [
      { to: '/super-admin/dashboard', icon: LayoutDashboard, label: 'Control Center' },
      { to: '/super-admin/analytics', icon: BarChart3, label: 'Platform Analytics' },
    ],
  },
  {
    title: 'Tenant Operations',
    links: [
      { to: '/super-admin/organizations', icon: Building2, label: 'Organizations' },
      { to: '/super-admin/hostels', icon: GitFork, label: 'Hostel Properties' },
      { to: '/super-admin/users', icon: Users, label: 'Global Users' },
    ],
  },
  {
    title: 'SaaS & Entitlements',
    links: [
      { to: '/super-admin/plans', icon: CreditCard, label: 'Plans & Pricing' },
      { to: '/super-admin/subscriptions', icon: CreditCard, label: 'Subscriptions' },
      { to: '/super-admin/vouchers', icon: Ticket, label: 'Coupons & Vouchers' },
      { to: '/super-admin/features', icon: ToggleLeft, label: 'Feature Catalog' },
      { to: '/super-admin/customization-requests', icon: FileCode2, label: 'Customization Requests' },
      { to: '/super-admin/support', icon: LifeBuoy, label: 'Support Tickets' },
    ],
  },
  {
    title: 'Governance & Control',
    links: [
      { to: '/super-admin/audit-logs', icon: ShieldAlert, label: 'Audit Logs' },
      { to: '/super-admin/security', icon: Lock, label: 'Security Center' },
      { to: '/super-admin/impersonation', icon: UserCheck, label: 'Impersonation' },
      { to: '/super-admin/system-health', icon: Activity, label: 'System Health' },
      { to: '/super-admin/reports', icon: FileDown, label: 'Reports & Exports' },
      { to: '/super-admin/settings', icon: Settings, label: 'Settings' },
    ],
  },
];

export interface SuperAdminSidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onClose?: () => void;
}

export function SuperAdminSidebar({
  isCollapsed,
  onToggleCollapse,
  onClose,
}: SuperAdminSidebarProps) {
  const location = useLocation();
  const { signOut } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    onClose?.();
    await signOut();
    navigate('/login');
  };

  return (
    <aside
      className={cn(
        'h-dvh bg-card border-r border-border flex flex-col transition-all duration-300 select-none z-30',
        onClose ? 'w-full' : isCollapsed ? 'w-20' : 'w-64'
      )}
    >
      {/* Header */}
      <div className="p-4 sm:p-5 flex items-center justify-between border-b border-border/50 relative shrink-0">
        <Link to="/super-admin/dashboard" onClick={onClose} className="flex items-center gap-3">
          <img
            src="/hosteliq-logo.png"
            alt="Hosteliq Platform"
            width={40}
            height={40}
            className="h-10 w-auto max-w-[42px] object-contain shrink-0"
          />
          {!isCollapsed && (
            <div className="overflow-hidden flex flex-col justify-center">
              <span className="font-bold text-base text-foreground leading-tight block tracking-tight">Hosteliq</span>
              <span className="text-[11px] text-purple-400 font-semibold uppercase tracking-wider mt-0.5">Super Admin</span>
            </div>
          )}
        </Link>

        {/* Mobile close button */}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors lg:hidden -mr-1"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        {/* Collapse toggle */}
        <button
          onClick={onToggleCollapse}
          className="absolute -right-3.5 top-6 bg-card border border-border rounded-full p-1 shadow-md text-muted-foreground hover:text-foreground transition-colors hidden lg:flex"
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto custom-scrollbar">
        {SUPER_ADMIN_NAV_SECTIONS.map((section, secIdx) => (
          <div key={secIdx} className="space-y-1">
            {!isCollapsed && section.title && (
              <p className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/70">
                {section.title}
              </p>
            )}
            {section.links.map((link) => {
              const Icon = link.icon;
              const isActive = location.pathname === link.to;

              return (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={onClose}
                  className={cn(
                    'flex items-center px-3.5 min-h-[44px] lg:min-h-[38px] py-2 rounded-xl transition-all duration-200 relative group text-sm lg:text-xs font-medium',
                    isCollapsed ? 'justify-center py-2.5' : 'gap-3',
                    isActive
                      ? 'bg-amber-500/20 text-amber-400 font-semibold border border-amber-500/30 shadow-sm'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!isCollapsed && <span className="truncate">{link.label}</span>}
                  {isCollapsed && (
                    <div className="absolute left-full ml-3 px-2.5 py-1 bg-popover text-popover-foreground text-xs rounded-md shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity whitespace-nowrap z-50">
                      {link.label}
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-border/50 shrink-0">
        <button
          type="button"
          onClick={handleLogout}
          className={cn(
            'flex items-center w-full min-h-[44px] rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors p-3 active:scale-95',
            isCollapsed ? 'justify-center' : 'gap-3'
          )}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!isCollapsed && <span className="text-sm lg:text-xs font-medium">Log out</span>}
        </button>
      </div>
    </aside>
  );
}
