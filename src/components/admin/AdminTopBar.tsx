import { memo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { api } from '@/lib/api';
import { useNavigate } from 'react-router-dom';
import { HostelSelector } from './HostelSelector';
import { Bell, Settings, Menu } from 'lucide-react';
import { motion } from 'framer-motion';
import { Skeleton } from '@/components/ui/skeleton';

interface AdminTopBarProps {
  title: string;
  subtitle?: string;
  isTitleLoading?: boolean;
  onMenuToggle?: () => void;
  isMenuOpen?: boolean;
  showMenu?: boolean;
}

function AdminTopBarInner({
  title,
  subtitle,
  isTitleLoading = false,
  onMenuToggle,
  isMenuOpen = false,
  showMenu = true,
}: AdminTopBarProps) {
  const { user, profile, isAdmin, isWarden } = useAuth();
  const { selectedHostel } = useHostel();
  const navigate = useNavigate();
  const canViewAlerts = !!(user && (isAdmin || isWarden || user.role === 'warden'));
  const scopeKey = user?.organizationId || user?.id || 'anon';

  const { data: alertCount = 0 } = useQuery({
    queryKey: ['adminAlertsCount', scopeKey, selectedHostel || 'All'],
    queryFn: async ({ signal }) => {
      const response = await api.get('/students/alerts/count', {
        params: { hostel: selectedHostel },
        signal,
      });
      if (response.data?.success) {
        return Number(response.data?.data?.count ?? response.data?.count ?? 0);
      }
      return 0;
    },
    staleTime: 60 * 1000,
    enabled: canViewAlerts,
  });

  return (
    <header className="h-14 sm:h-16 bg-card border-b border-border flex items-center justify-between px-3 sm:px-6 sticky top-0 z-20">
      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
        {showMenu && (
          <button
            onClick={onMenuToggle}
            className="lg:hidden p-2 rounded-lg text-foreground hover:bg-secondary transition-colors shrink-0"
            aria-label="Toggle navigation menu"
            aria-expanded={isMenuOpen}
            aria-controls="admin-sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div className="flex flex-col min-w-0">
          {isTitleLoading ? (
            <div className="space-y-1.5 py-0.5" aria-label="Loading hostel branch">
              <Skeleton className="h-4 sm:h-5 w-32 sm:w-44 rounded-md" />
              {subtitle && <Skeleton className="h-3 w-24 rounded-md" />}
            </div>
          ) : (
            <>
              <h1 className="text-sm sm:text-lg font-bold text-foreground truncate max-w-[150px] sm:max-w-none leading-tight">
                {title}
              </h1>
              {subtitle && (
                <span className="text-[11px] sm:text-xs text-muted-foreground font-normal leading-tight">
                  {subtitle}
                </span>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <HostelSelector />
        <span className="text-foreground font-medium hidden lg:block text-sm">
          {profile?.name || 'Admin'}
        </span>
        <motion.button 
          onClick={() => navigate('/admin/settings')}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors hidden sm:flex"
          aria-label="Settings"
        >
          <Settings className="w-5 h-5" />
        </motion.button>
        <motion.button 
          onClick={() => navigate('/admin/notifications')}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          className="relative p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          aria-label={alertCount > 0 ? `Notifications (${alertCount} alerts)` : 'Notifications'}
        >
          <Bell className="w-5 h-5" />
          {alertCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500 ring-2 ring-card" />
          )}
        </motion.button>
      </div>
    </header>
  );
}

// Memo — title/subtitle prop changes drive re-renders, not auth state changes
export const AdminTopBar = memo(AdminTopBarInner);
