import { useEffect, useState, useCallback, useMemo } from 'react';
import type { Socket } from 'socket.io-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { api, getSocket } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Bell, AlertTriangle, Info, CheckCircle } from 'lucide-react';
import { formatDateTimeSafe } from '@/utils/dateUtils';

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

interface BackendNotification {
  _id: string;
  title: string;
  message: string;
  type?: string;
  isRead: boolean;
  createdAt: string;
}

export function NotificationBell() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const queryKey = useMemo(() => ['notifications', user?.id, user?.organizationId], [user?.id, user?.organizationId]);

  const { data: notifications = [] } = useQuery<Notification[]>({
    queryKey,
    queryFn: async () => {
      const response = await api.get('/notifications');
      if (!response.data?.success) return [];
      const items: BackendNotification[] = Array.isArray(response.data.data) ? response.data.data : [];
      return items.map((n) => ({
        id: n._id,
        title: n.title,
        message: n.message,
        type: n.type || 'info',
        is_read: n.isRead,
        created_at: n.createdAt,
      }));
    },
    enabled: Boolean(user),
    staleTime: 30 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: 1,
  });

  // Real-time subscription using Socket.io updates query cache directly
  useEffect(() => {
    if (!user) return;

    let cancelled = false;
    let activeSocket: Socket | null = null;

    const handleNewNotification = (notification: BackendNotification) => {
      const newNotif: Notification = {
        id: notification._id,
        title: notification.title,
        message: notification.message,
        type: notification.type || 'info',
        is_read: notification.isRead,
        created_at: notification.createdAt,
      };
      qc.setQueryData<Notification[]>(queryKey, (prev = []) => [newNotif, ...prev]);
    };

    void getSocket().then((socket) => {
      if (cancelled) return;
      activeSocket = socket;
      socket.on('notification', handleNewNotification);
    });

    return () => {
      cancelled = true;
      activeSocket?.off('notification', handleNewNotification);
    };
  }, [user, qc, queryKey]);

  const markAsRead = useCallback(async (id: string) => {
    qc.setQueryData<Notification[]>(queryKey, (prev = []) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    try {
      await api.put(`/notifications/${id}/read`);
    } catch (err) {
      qc.setQueryData<Notification[]>(queryKey, (prev = []) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: false } : n))
      );
      console.error('Error marking read:', err);
    }
  }, [qc, queryKey]);

  const markAllAsRead = useCallback(async () => {
    if (!user) return;
    qc.setQueryData<Notification[]>(queryKey, (prev = []) => prev.map((n) => ({ ...n, is_read: true })));
    try {
      await api.put('/notifications/read-all');
    } catch (err) {
      qc.invalidateQueries({ queryKey });
      console.error('Error marking all read:', err);
    }
  }, [user, qc, queryKey]);

  const getTypeIcon = useMemo(() => (type: string) => {
    switch (type) {
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-warning" />;
      case 'success':
        return <CheckCircle className="w-4 h-4 text-success" />;
      case 'error':
        return <AlertTriangle className="w-4 h-4 text-destructive" />;
      default:
        return <Info className="w-4 h-4 text-primary" />;
    }
  }, []);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.is_read).length, [notifications]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <Badge
              className="absolute -top-1 -right-1 min-w-5 h-5 flex items-center justify-center p-0 text-xs"
              variant="destructive"
            >
              {unreadCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h4 className="font-semibold">Notifications</h4>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={markAllAsRead}
              className="text-xs"
            >
              Mark all read
            </Button>
          )}
        </div>
        <ScrollArea className="h-[300px]">
          {notifications.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground">
              No notifications
            </div>
          ) : (
            <div className="divide-y divide-border">
              {notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`p-4 cursor-pointer hover:bg-muted/50 transition-colors ${
                    !notification.is_read ? 'bg-primary/5' : ''
                  }`}
                  onClick={() => markAsRead(notification.id)}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5">{getTypeIcon(notification.type)}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-sm truncate">
                          {notification.title}
                        </p>
                        {!notification.is_read && (
                          <div className="w-2 h-2 rounded-full bg-primary" />
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {notification.message}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {formatDateTimeSafe(notification.created_at, 'Recent')}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
