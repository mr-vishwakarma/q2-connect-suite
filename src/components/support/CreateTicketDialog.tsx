import { useRef, useState } from 'react';
import { Loader2, Paperclip, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  SupportTicket,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TicketCategory,
  TicketPriority,
  supportTicketService,
} from '@/services/api/supportTicket.service';
import { getErrorMessage } from '@/utils/errorHandling';
import {
  MAX_SUPPORT_ATTACHMENTS,
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_META,
  formatAttachmentSize,
  validateSupportAttachmentSelection,
} from './ticketBadges';

interface CreateTicketDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultHostelId?: string;
  onCreated: (ticket: SupportTicket) => void;
}

export function CreateTicketDialog({
  open,
  onOpenChange,
  defaultHostelId,
  onCreated,
}: CreateTicketDialogProps) {
  const [category, setCategory] = useState<TicketCategory>('TECHNICAL_ISSUE');
  const [priority, setPriority] = useState<TicketPriority>('MEDIUM');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resetForm = () => {
    setCategory('TECHNICAL_ISSUE');
    setPriority('MEDIUM');
    setSubject('');
    setDescription('');
    setFiles([]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files || []);
    if (incoming.length === 0) return;
    const { accepted, error } = validateSupportAttachmentSelection(files.length, incoming);
    if (error) toast.error(error);
    if (accepted.length > 0) setFiles((prev) => [...prev, ...accepted]);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (subject.trim().length < 3) {
      toast.error('Please enter a subject (at least 3 characters).');
      return;
    }
    if (description.trim().length < 10) {
      toast.error('Please describe your issue (at least 10 characters).');
      return;
    }

    try {
      setSubmitting(true);
      const res = await supportTicketService.createTicket({
        category,
        priority,
        subject: subject.trim(),
        description: description.trim(),
        hostelId: defaultHostelId && defaultHostelId !== 'All' ? defaultHostelId : undefined,
        attachments: files,
      });
      toast.success(res.message || 'Support ticket created.');
      resetForm();
      onOpenChange(false);
      onCreated(res.data);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to create support ticket.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">New Support Ticket</DialogTitle>
          <DialogDescription className="text-xs">
            Describe your issue and our platform support team will respond shortly. Attachments are stored privately (max 5 files, 5 MB each, JPG/PNG/WebP/PDF).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-1 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Category</Label>
              <Select
                value={category}
                onValueChange={(v) => setCategory(v as TicketCategory)}
                disabled={submitting}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TICKET_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {TICKET_CATEGORY_LABELS[cat]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Priority</Label>
              <Select
                value={priority}
                onValueChange={(v) => setPriority(v as TicketPriority)}
                disabled={submitting}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TICKET_PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {TICKET_PRIORITY_META[p].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="support-ticket-subject" className="text-xs">Subject</Label>
            <Input
              id="support-ticket-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of the issue"
              maxLength={180}
              disabled={submitting}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="support-ticket-desc" className="text-xs">Description</Label>
            <Textarea
              id="support-ticket-desc"
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include steps to reproduce, affected students/rooms, or screenshots..."
              maxLength={5000}
              disabled={submitting}
              className="text-xs"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Attachments (optional)</Label>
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
                Add Files ({files.length}/{MAX_SUPPORT_ATTACHMENTS})
              </Button>
            </div>

            {files.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {files.map((file, idx) => (
                  <span
                    key={`${file.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-secondary border border-border text-[11px]"
                  >
                    <Paperclip className="w-3 h-3 shrink-0" />
                    <span className="truncate max-w-[160px]">{file.name}</span>
                    <span className="text-muted-foreground">({formatAttachmentSize(file.size)})</span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${file.name}`}
                      className="hover:text-destructive"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="text-xs font-semibold">
              {submitting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              Submit Ticket
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
