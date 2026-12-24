import { useState } from 'react';
import { ExternalLink, FileText, Image as ImageIcon, Loader2, Paperclip } from 'lucide-react';
import { toast } from 'react-toastify';
import {
  SupportTicketAttachment,
  supportTicketService,
} from '@/services/api/supportTicket.service';
import { getErrorMessage } from '@/utils/errorHandling';
import { formatAttachmentSize } from './ticketBadges';

interface TicketAttachmentListProps {
  ticketId: string;
  attachments: SupportTicketAttachment[];
  isSuperAdmin?: boolean;
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function TicketAttachmentList({
  ticketId,
  attachments,
  isSuperAdmin = false,
}: TicketAttachmentListProps) {
  const [loadingId, setLoadingId] = useState<string | null>(null);

  if (!attachments || attachments.length === 0) return null;

  const handleOpen = async (att: SupportTicketAttachment) => {
    const targetId = att.mediaId || att.fileId;
    if (!targetId) return;

    try {
      setLoadingId(targetId);
      const signed = isSuperAdmin
        ? await supportTicketService.getAttachmentUrlSuperAdmin(ticketId, targetId)
        : await supportTicketService.getAttachmentUrl(ticketId, targetId);

      if (!signed?.url || !isSafeHttpUrl(signed.url)) {
        toast.error('Invalid or unsafe attachment download URL received.');
        return;
      }
      window.open(signed.url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Unable to open attachment securely.'));
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {attachments.map((att) => {
        const key = att.mediaId || att.fileId;
        const isImage = att.mimeType?.startsWith('image/');
        const isLoading = loadingId === key;

        return (
          <button
            key={key}
            type="button"
            onClick={() => handleOpen(att)}
            disabled={isLoading}
            className="inline-flex items-center gap-2 max-w-full px-2.5 py-1.5 rounded-lg border border-border bg-background/80 hover:bg-secondary/60 text-xs text-foreground transition-colors disabled:opacity-60"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-primary" />
            ) : isImage ? (
              <ImageIcon className="w-3.5 h-3.5 shrink-0 text-sky-400" />
            ) : att.mimeType === 'application/pdf' ? (
              <FileText className="w-3.5 h-3.5 shrink-0 text-rose-400" />
            ) : (
              <Paperclip className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate max-w-[180px] font-medium">
              {att.originalName || att.fileName}
            </span>
            <span className="text-[10px] text-muted-foreground shrink-0">
              {formatAttachmentSize(att.size)}
            </span>
            <ExternalLink className="w-3 h-3 shrink-0 text-muted-foreground" />
          </button>
        );
      })}
    </div>
  );
}
