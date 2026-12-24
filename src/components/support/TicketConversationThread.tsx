import { useRef, useState } from 'react';
import { Loader2, Lock, Paperclip, Send, ShieldCheck, User, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import {
  SupportTicketMessage,
  TicketStatus,
  supportTicketService,
} from '@/services/api/supportTicket.service';
import { formatDateTimeSafe } from '@/utils/dateUtils';
import { getErrorMessage } from '@/utils/errorHandling';
import { TicketAttachmentList } from './TicketAttachmentList';
import {
  MAX_SUPPORT_ATTACHMENTS,
  formatAttachmentSize,
  validateSupportAttachmentSelection,
} from './ticketBadges';

interface TicketConversationThreadProps {
  ticketId: string;
  ticketStatus: TicketStatus;
  messages: SupportTicketMessage[];
  isSuperAdmin?: boolean;
  onMessageSent: (msg: SupportTicketMessage, nextStatus?: TicketStatus) => void;
}

export function TicketConversationThread({
  ticketId,
  ticketStatus,
  messages,
  isSuperAdmin = false,
  onMessageSent,
}: TicketConversationThreadProps) {
  const [body, setBody] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canReply = isSuperAdmin || ticketStatus !== 'CLOSED';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files || []);
    if (incoming.length === 0) return;
    const { accepted, error } = validateSupportAttachmentSelection(files.length, incoming);
    if (error) toast.error(error);
    if (accepted.length > 0) setFiles((prev) => [...prev, ...accepted]);
    e.target.value = '';
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed && files.length === 0) {
      toast.error('Please enter a message or attach a file.');
      return;
    }

    try {
      setSubmitting(true);
      const res = isSuperAdmin
        ? await supportTicketService.replySuperAdmin(ticketId, {
            body: trimmed,
            isInternal,
            attachments: files,
          })
        : await supportTicketService.addMessage(ticketId, {
            body: trimmed,
            attachments: files,
          });

      setBody('');
      setFiles([]);
      setIsInternal(false);
      toast.success(res.message || 'Reply posted.');
      onMessageSent(res.data, res.ticketStatus);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to send reply.'));
    } finally {
      setSubmitting(false);
    }
  };

  const visibleMessages = isSuperAdmin ? messages : messages.filter((m) => !m.isInternal);

  return (
    <div className="space-y-4">
      {/* Messages timeline */}
      <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
        {visibleMessages.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border rounded-xl">
            No replies yet. Start the conversation below.
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const isStaffSupport = msg.senderRole === 'super_admin';
            const isNote = isSuperAdmin && msg.isInternal;

            return (
              <div
                key={msg._id}
                className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                  isNote
                    ? 'border-amber-500/40 bg-amber-500/10'
                    : isStaffSupport
                    ? 'border-primary/30 bg-primary/5'
                    : 'border-border bg-secondary/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    {isNote ? (
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                    ) : isStaffSupport ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                    ) : (
                      <User className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                    <span>{msg.senderName || (isStaffSupport ? 'Hosteliq Support' : 'Hostel Staff')}</span>
                    <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-background/70 border border-border text-muted-foreground">
                      {isNote ? 'Internal Note' : isStaffSupport ? 'Support' : msg.senderRole}
                    </span>
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    {formatDateTimeSafe(msg.createdAt, '')}
                  </span>
                </div>

                <p className="text-foreground whitespace-pre-wrap break-words leading-relaxed">
                  {msg.body}
                </p>

                <TicketAttachmentList
                  ticketId={ticketId}
                  attachments={msg.attachments}
                  isSuperAdmin={isSuperAdmin}
                />
              </div>
            );
          })
        )}
      </div>

      {/* Composer */}
      {canReply ? (
        <form onSubmit={handleSubmit} className="space-y-3 p-3.5 rounded-xl border border-border bg-card">
          <Textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={
              isSuperAdmin && isInternal
                ? 'Write a private internal note (hidden from hostel admin)...'
                : 'Write your reply...'
            }
            className="text-xs resize-none"
            disabled={submitting}
          />

          {files.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {files.map((file, idx) => (
                <span
                  key={`${file.name}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-secondary text-[11px] text-foreground border border-border"
                >
                  <Paperclip className="w-3 h-3 shrink-0" />
                  <span className="truncate max-w-[140px]">{file.name}</span>
                  <span className="text-muted-foreground">({formatAttachmentSize(file.size)})</span>
                  <button
                    type="button"
                    onClick={() => removeFile(idx)}
                    aria-label={`Remove ${file.name}`}
                    className="hover:text-destructive"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-3 flex-wrap">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={submitting || files.length >= MAX_SUPPORT_ATTACHMENTS}
                className="h-8 text-xs"
              >
                <Paperclip className="w-3.5 h-3.5 mr-1.5" />
                Attach ({files.length}/{MAX_SUPPORT_ATTACHMENTS})
              </Button>

              {isSuperAdmin && (
                <label className="flex items-center gap-2 text-xs font-medium text-amber-300 cursor-pointer select-none">
                  <Checkbox
                    checked={isInternal}
                    onCheckedChange={(chk) => setIsInternal(chk === true)}
                    disabled={submitting}
                  />
                  <Lock className="w-3.5 h-3.5" />
                  <span>Internal note (Super Admin only)</span>
                </label>
              )}
            </div>

            <Button
              type="submit"
              size="sm"
              disabled={submitting || (!body.trim() && files.length === 0)}
              className={`h-8 text-xs font-semibold ${
                isSuperAdmin && isInternal
                  ? 'bg-amber-500 hover:bg-amber-600 text-black'
                  : ''
              }`}
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5 mr-1.5" />
              )}
              {isSuperAdmin && isInternal ? 'Add Internal Note' : 'Send Reply'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="p-3 rounded-xl border border-border bg-secondary/20 text-xs text-muted-foreground text-center">
          This ticket is closed and cannot receive new replies. Please create a new support ticket if you need further help.
        </div>
      )}
    </div>
  );
}
