

import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import { getAvatarUrl } from '@/utils/imageUtils';
import {
  LayoutDashboard,
  UtensilsCrossed,
  MessageSquare,
  Lightbulb,
  LogOut,

  UserPlus,
  Users,
  CalendarCheck,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  X,
  Shirt,
} from 'lucide-react';

interface SidebarProps {
  isAdmin?: boolean;
  onNavigate?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function Sidebar({ isAdmin = false, onNavigate, isCollapsed = false, onToggleCollapse }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut, profile } = useAuth();

  const studentLinks = [
    { to: '/student/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/student/profile-completion', icon: ClipboardCheck, label: 'Complete Profile' },
    { to: '/student/laundry', icon: Shirt, label: 'Laundry' },
    { to: '/student/mess-off', icon: UtensilsCrossed, label: 'Leave Request' },
    { to: '/student/fee-history', icon: CalendarCheck, label: 'Fee History' },
    { to: '/student/complaints', icon: MessageSquare, label: 'Complaints' },
    { to: '/student/suggestions', icon: Lightbulb, label: 'Suggestions' },
  ];

  const adminLinks = [
    { to: '/admin/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/admin/register-student', icon: UserPlus, label: 'Register Student' },
    { to: '/admin/attendance', icon: CalendarCheck, label: 'Attendance' },
    { to: '/admin/mess-management', icon: ChefHat, label: 'Mess Management' },
    { to: '/admin/complaints', icon: MessageSquare, label: 'Complaints' },
    { to: '/admin/suggestions', icon: Lightbulb, label: 'Suggestions' },
    { to: '/admin/students', icon: Users, label: 'All Students' },
  ];

  const links = isAdmin ? adminLinks : studentLinks;

  const handleLinkClick = () => {
    onNavigate?.();
  };

  return (
    <aside className={cn("fixed left-0 top-0 h-screen bg-sidebar border-r border-sidebar-border flex flex-col transition-all duration-300", isCollapsed ? "w-20" : "w-64")}>
      {/* Logo */}
      <div className="p-5 relative flex items-center justify-between border-b border-sidebar-border/40">
        <Link
          to={isAdmin ? "/admin/dashboard" : "/student/dashboard"}
          className={cn("flex items-center select-none", isCollapsed ? "justify-center w-full" : "gap-3")}
          onClick={handleLinkClick}
        >
          <div className="w-10 h-10 flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src="/hosteliq-logo.png"
              alt="Hosteliq Logo"
              width={40}
              height={40}
              decoding="async"
              className="w-full h-full object-contain drop-shadow-sm"
            />
          </div>
          {!isCollapsed && (
            <motion.div
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: 'auto' }}
              exit={{ opacity: 0, width: 0 }}
              className="overflow-hidden whitespace-nowrap flex flex-col justify-center text-left"
            >
              <span className="text-sidebar-foreground font-bold text-base tracking-tight leading-tight block">
                Hosteliq
              </span>
              <span className="text-xs text-muted-foreground font-medium mt-0.5 block">
                {isAdmin ? 'Admin Portal' : 'Student Portal'}
              </span>
            </motion.div>
          )}
        </Link>
        {onNavigate && (
          <button
            onClick={handleLinkClick}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        )}
        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className="absolute -right-3 top-6 bg-card border border-border rounded-full p-1 shadow-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors z-20"
          >
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-4 space-y-1 overflow-y-auto">
        {links.map((link) => {
          const isActive = location.pathname === link.to;
          return (
            <motion.div
              key={link.to}
              whileHover={{ x: 4 }}
              transition={{ duration: 0.2 }}
              onClick={handleLinkClick}
            >
              <Link
                to={link.to}
                onClick={handleLinkClick}
                className={cn(
                  'flex items-center px-4 py-3 rounded-xl transition-all duration-200 group relative',
                  isCollapsed ? 'justify-center' : 'gap-3',
                  isActive
                    ? 'bg-primary text-primary-foreground font-medium shadow-lg'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                )}
                style={isActive ? { boxShadow: '0 0 20px hsl(0 100% 50% / 0.4)' } : {}}
              >
                <link.icon className="w-5 h-5 shrink-0" />
                {!isCollapsed && <span className="flex-1 whitespace-nowrap">{link.label}</span>}

                {/* Tooltip for collapsed state */}
                {isCollapsed && (
                  <div className="absolute left-full ml-4 px-2 py-1 bg-popover text-popover-foreground text-xs rounded-md opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all whitespace-nowrap z-50">
                    {link.label}
                  </div>
                )}
              </Link>
            </motion.div>
          );
        })}
      </nav>

      {/* User section */}
      <div className="p-4 border-t border-sidebar-border">
        <div className={cn("flex items-center rounded-xl bg-sidebar-accent/30", isCollapsed ? "justify-center p-2" : "gap-3 px-4 py-3")}>
          <div className="w-10 h-10 rounded-full gradient-primary flex items-center justify-center shrink-0 overflow-hidden">
            {profile?.profilePhoto ? (
              <img
                src={getAvatarUrl(profile.profilePhoto, 80)}
                alt="Profile"
                width={40}
                height={40}
                decoding="async"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-primary-foreground font-medium text-sm">
                {profile?.name?.charAt(0).toUpperCase() || 'U'}
              </span>
            )}
          </div>
          {!isCollapsed && (
            <div className="flex-1 min-w-0 overflow-hidden whitespace-nowrap">
              <p className="text-sm font-medium text-sidebar-foreground truncate">
                {profile?.name || 'User'}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {isAdmin ? 'Administrator' : 'Student'}
              </p>
            </div>
          )}
        </div>

        <button
          onClick={async () => {
            handleLinkClick();
            await signOut();
            navigate('/');
          }}
          className={cn("flex items-center mt-2 w-full rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors group relative", isCollapsed ? "justify-center p-3" : "gap-3 px-4 py-3")}
        >
          <LogOut className="w-5 h-5 shrink-0" />
          {!isCollapsed && <span>Logout</span>}
          {isCollapsed && (
            <div className="absolute left-full ml-4 px-2 py-1 bg-popover text-popover-foreground text-xs rounded-md opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all whitespace-nowrap z-50">
              Logout
            </div>
          )}
        </button>
      </div>
    </aside>
  );
}
