import { Badge } from '@/components/ui/badge';
import type { TicketPriority } from '@/services/api/supportTicket.service';
import { TICKET_PRIORITY_META } from './ticketBadges';

interface TicketPriorityBadgeProps {
  priority: TicketPriority | string;
  className?: string;
}

export function TicketPriorityBadge({ priority, className = '' }: TicketPriorityBadgeProps) {
  const key = String(priority || 'MEDIUM').toUpperCase() as TicketPriority;
  const meta = TICKET_PRIORITY_META[key] || {
    label: String(priority || 'Medium'),
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  };

  return (
    <Badge
      variant="outline"
      className={`text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${meta.className} ${className}`}
    >
      {meta.label}
    </Badge>
  );
}
