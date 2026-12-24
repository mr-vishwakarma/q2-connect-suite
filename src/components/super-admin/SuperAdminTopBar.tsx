import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { Bell, CheckCheck, LifeBuoy, Menu, User } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatDateTimeSafe } from '@/utils/dateUtils';

interface SuperAdminNotifItem {
  _id: string;
  title: string;
  message: string;
  isRead: boolean;
  actionUrl?: string | null;
  createdAt: string;
}

export interface SuperAdminTopBarProps {
  title: string;
  onMenuToggle?: () => void;
  isMenuOpen?: boolean;
}

export function SuperAdminTopBar({ title, onMenuToggle, isMenuOpen = false }: SuperAdminTopBarProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [notifOpen, setNotifOpen] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ['superAdminNotifications', user?.id || 'anon'],
    queryFn: async ({ signal }) => {
      const res = await api.get('/notifications', {
        params: { limit: 6 },
        signal,
      });
      return {
        items: (res.data?.data || []) as SuperAdminNotifItem[],
        unreadCount: Number(res.data?.unreadCount ?? 0),
      };
    },
    staleTime: 45 * 1000,
    enabled: Boolean(user),
  });

  const unreadCount = notifData?.unreadCount ?? 0;

  const handleNotificationClick = async (item: SuperAdminNotifItem) => {
    try {
      if (!item.isRead) {
        await api.put(`/notifications/${item._id}/read`);
        void queryClient.invalidateQueries({ queryKey: ['superAdminNotifications'] });
      }
    } catch {
      // Non-fatal
    }
    setNotifOpen(false);
    if (item.actionUrl && item.actionUrl.startsWith('/')) {
      navigate(item.actionUrl);
    } else {
      navigate('/super-admin/support');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.put('/notifications/read-all');
      void queryClient.invalidateQueries({ queryKey: ['superAdminNotifications'] });
    } catch {
      // Non-fatal
    }
  };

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

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={() => navigate('/super-admin/support')}
          className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors hidden sm:flex"
          aria-label="Support Tickets"
          title="Support Tickets"
        >
          <LifeBuoy className="w-4 h-4" />
        </button>

        <Popover open={notifOpen} onOpenChange={setNotifOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="relative p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-black text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-border">
              <span className="text-xs font-bold">Platform Notifications</span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[11px] text-amber-400 hover:underline flex items-center gap-1"
                >
                  <CheckCheck className="w-3 h-3" /> Mark all read
                </button>
              )}
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-border/60">
              {(notifData?.items || []).length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No notifications yet.
                </p>
              ) : (
                (notifData?.items || []).map((item) => (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => handleNotificationClick(item)}
                    className={`w-full text-left px-3 py-2.5 hover:bg-secondary/50 transition-colors space-y-0.5 ${
                      !item.isRead ? 'bg-amber-500/5' : ''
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
            <div className="px-3 py-2 border-t border-border text-right">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  navigate('/super-admin/support');
                }}
                className="text-[11px] text-amber-400 hover:underline font-medium"
              >
                Open Support Queue
              </button>
            </div>
          </PopoverContent>
        </Popover>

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
