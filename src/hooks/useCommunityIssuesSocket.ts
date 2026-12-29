import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getSocket } from '@/lib/api';

interface CommunityIssueSocketEvent {
  eventType?: string;
  issueId?: string;
  hostel?: string | null;
}

/**
 * Subscribes to hostel-scoped real-time community issue updates using the
 * existing Socket.IO client. Invalidates only targeted React Query keys —
 * zero polling and zero duplicate network requests.
 */
export function useCommunityIssuesSocket(
  hostelKey: string | null | undefined,
  enabled = true
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let cleanup: (() => void) | null = null;

    getSocket()
      .then((socket) => {
        if (!active || !socket) return;
        if (!socket.connected) {
          socket.connect();
        }
        if (hostelKey) {
          socket.emit('join:hostel', hostelKey);
        }

        const handleUpdate = (payload: CommunityIssueSocketEvent) => {
          void queryClient.invalidateQueries({ queryKey: ['community-issues-summary'] });
          void queryClient.invalidateQueries({ queryKey: ['community-issues'] });
          void queryClient.invalidateQueries({ queryKey: ['student-complaints'] });
          if (payload?.issueId) {
            void queryClient.invalidateQueries({ queryKey: ['community-issue-detail', payload.issueId] });
          }
        };

        socket.on('community-issue:updated', handleUpdate);
        cleanup = () => {
          socket.off('community-issue:updated', handleUpdate);
        };
      })
      .catch(() => {
        // Non-fatal: UI still works via normal fetch/refresh
      });

    return () => {
      active = false;
      if (cleanup) cleanup();
    };
  }, [hostelKey, enabled, queryClient]);
}
