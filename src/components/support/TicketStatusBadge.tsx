import { Badge } from '@/components/ui/badge';
import type { TicketStatus } from '@/services/api/supportTicket.service';
import { TICKET_STATUS_META } from './ticketBadges';

interface TicketStatusBadgeProps {
  status: TicketStatus | string;
  className?: string;
}

export function TicketStatusBadge({ status, className = '' }: TicketStatusBadgeProps) {
  const key = String(status || 'OPEN').toUpperCase() as TicketStatus;
  const meta = TICKET_STATUS_META[key] || {
    label: String(status || 'Unknown').replace(/_/g, ' '),
    className: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  };

  return (
    <Badge
      variant="outline"
      className={`text-[10px] font-semibold tracking-wide whitespace-nowrap ${meta.className} ${className}`}
    >
      {meta.label}
    </Badge>
  );
}
