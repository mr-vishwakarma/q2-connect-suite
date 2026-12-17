import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RegistrationSection } from '@/services/api/registrationForm.service';

interface SectionEditDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  section?: RegistrationSection | null;
  onOpenChange: (open: boolean) => void;
  onSave: (data: { title: string; description: string; enabled: boolean }) => void;
}

export function SectionEditDialog({
  open,
  mode,
  section,
  onOpenChange,
  onSave,
}: SectionEditDialogProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    if (!open) return;
    if (mode === 'edit' && section) {
      setTitle(section.title || '');
      setDescription(section.description || '');
      setEnabled(section.enabled !== false);
    } else {
      setTitle('');
      setDescription('');
      setEnabled(true);
    }
  }, [open, mode, section]);

  const isSystem = Boolean(mode === 'edit' && section?.isSystem);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      title: title.trim(),
      description: description.trim(),
      enabled,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base flex items-center gap-2">
            <span>{mode === 'create' ? 'Create Custom Section' : 'Edit Section'}</span>
            {isSystem && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">
                <Lock className="w-3 h-3" /> System
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {mode === 'create'
              ? 'Group related admission questions (e.g., Scholarship, Employment, or Sports Info).'
              : isSystem
                ? 'Core system section identifiers are locked; you can update helper instructions shown to admins.'
                : 'Update section heading, instructions, or visibility.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <div className="space-y-1.5">
            <Label htmlFor="section-title-input" className="text-xs">
              Section Title *
            </Label>
            <Input
              id="section-title-input"
              value={title}
              disabled={isSystem}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Academic Details"
              required
              autoFocus={mode === 'create'}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="section-desc-input" className="text-xs">
              Description <span className="text-muted-foreground font-normal">(optional)</span>
            </Label>
            <Textarea
              id="section-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief helper text displayed under the section heading..."
              className="text-xs"
            />
          </div>

          {!isSystem && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
              <div>
                <p className="text-xs font-medium">Section Enabled</p>
                <p className="text-[11px] text-muted-foreground">
                  Show this section during student registration
                </p>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim()} className="text-xs font-semibold">
              {mode === 'create' ? 'Add Section' : 'Save Section'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
