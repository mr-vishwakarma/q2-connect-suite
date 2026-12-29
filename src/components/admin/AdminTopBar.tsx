import { memo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { api } from '@/lib/api';
import { useNavigate } from 'react-router-dom';
import { HostelSelector } from './HostelSelector';
import { Bell, LifeBuoy, Settings, Menu, CheckCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import { Skeleton } from '@/components/ui/skeleton';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDateTimeSafe } from '@/utils/dateUtils';
import { isWardenOnlyRole } from '@/utils/financialMask';

interface TopBarNotification {
  _id: string;
  title: string;
  message: string;
  isRead: boolean;
  actionUrl?: string | null;
  createdAt: string;
}

interface AdminTopBarProps {
  title: string;
  subtitle?: string;
  isTitleLoading?: boolean;
  onMenuToggle?: () => void;
  isMenuOpen?: boolean;
  showMenu?: boolean;
  variant?: 'default' | 'dashboard';
}

function AdminTopBarInner({
  title,
  subtitle,
  isTitleLoading = false,
  onMenuToggle,
  isMenuOpen = false,
  showMenu = true,
  variant = 'default',
}: AdminTopBarProps) {
  const { user, profile, isAdmin, isWarden } = useAuth();
  const { selectedHostel } = useHostel();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [notifOpen, setNotifOpen] = useState(false);

  const canViewAlerts = !!(user && (isAdmin || isWarden || user.role === 'warden'));
  const isWardenOnly = isWardenOnlyRole(user, isAdmin, isWarden);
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

  const { data: notifData } = useQuery({
    queryKey: ['adminPersonalNotifications', scopeKey, user?.id || 'anon'],
    queryFn: async ({ signal }) => {
      const response = await api.get('/notifications', {
        params: { scope: 'mine', limit: 6 },
        signal,
      });
      return {
        items: (response.data?.data || []) as TopBarNotification[],
        unreadCount: Number(response.data?.unreadCount ?? 0),
      };
    },
    staleTime: 45 * 1000,
    enabled: canViewAlerts,
  });

  const unreadCount = notifData?.unreadCount ?? 0;
  const badgeCount = unreadCount > 0 ? unreadCount : alertCount;

  const handleMarkRead = async (item: TopBarNotification) => {
    try {
      if (!item.isRead) {
        await api.put(`/notifications/${item._id}/read`);
        void queryClient.invalidateQueries({ queryKey: ['adminPersonalNotifications'] });
      }
    } catch {
      // Non-fatal
    }
    setNotifOpen(false);
    if (item.actionUrl && item.actionUrl.startsWith('/')) {
      navigate(item.actionUrl);
    } else {
      navigate('/admin/notifications');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.put('/notifications/read-all');
      void queryClient.invalidateQueries({ queryKey: ['adminPersonalNotifications'] });
    } catch {
      // Non-fatal
    }
  };

  return (
    <header
      className={
        variant === 'dashboard'
          ? 'h-14 sm:h-16 bg-black border-b border-white/[0.08] flex items-center justify-between px-3 sm:px-6 sticky top-0 z-20'
          : 'h-14 sm:h-16 bg-card border-b border-border flex items-center justify-between px-3 sm:px-6 sticky top-0 z-20'
      }
    >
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
          {profile?.name || (isWardenOnly ? 'Warden' : 'Admin')}
        </span>
        <motion.button
          onClick={() => navigate('/admin/support')}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors hidden sm:flex"
          aria-label="Support Tickets"
          title="Support Tickets"
        >
          <LifeBuoy className="w-5 h-5" />
        </motion.button>
        <motion.button
          onClick={() => navigate('/admin/settings')}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors hidden sm:flex"
          aria-label="Settings"
        >
          <Settings className="w-5 h-5" />
        </motion.button>
        <Popover open={notifOpen} onOpenChange={setNotifOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="relative p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
              aria-label={badgeCount > 0 ? `Notifications (${badgeCount} unread)` : 'Notifications'}
            >
              <Bell className="w-5 h-5" />
              {badgeCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500 ring-2 ring-card" />
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-border">
              <span className="text-xs font-bold">Notifications</span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[11px] text-primary hover:underline flex items-center gap-1"
                >
                  <CheckCheck className="w-3 h-3" /> Mark all read
                </button>
              )}
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-border/60">
              {(notifData?.items || []).length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No new personal notifications.
                </p>
              ) : (
                (notifData?.items || []).map((item) => (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => handleMarkRead(item)}
                    className={`w-full text-left px-3 py-2.5 hover:bg-secondary/50 transition-colors space-y-0.5 ${
                      !item.isRead ? 'bg-primary/5' : ''
                    }`}
                  >
                    <p className="text-xs font-semibold text-foreground line-clamp-1">{item.title}</p>
                    <p className="text-[11px] text-muted-foreground line-clamp-2">{item.message}</p>
                    <p className="text-[10px] text-muted-foreground/80">
                      {formatDateTimeSafe(item.createdAt, '')}
                    </p>
                  </button>
                ))
              )}
            </div>
            <div className="px-3 py-2 border-t border-border flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  navigate('/admin/notifications');
                }}
                className="text-primary hover:underline font-medium"
              >
                View all notifications
              </button>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  navigate('/admin/support');
                }}
                className="text-muted-foreground hover:text-foreground font-medium"
              >
                Support
              </button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </header>
  );
}

// Memo — title/subtitle prop changes drive re-renders, not auth state changes
export const AdminTopBar = memo(AdminTopBarInner);
