import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCode2,
  Loader2,
  MessageSquareReply,
  Plus,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  CustomizationRequestCategory,
  CustomizationRequestDoc,
  CustomizationRequestPriority,
  registrationFormService,
} from '@/services/api/registrationForm.service';
import { formatDateDMY } from '@/utils/dateUtils';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';

const CATEGORY_OPTIONS: Array<{ value: CustomizationRequestCategory; label: string; desc: string }> = [
  { value: 'conditional_logic', label: 'Conditional Logic', desc: 'Show/hide fields dynamically based on answers' },
  { value: 'new_field_type', label: 'Custom Field Type / Schema', desc: 'Specialized input formats not in Level 1 builder' },
  { value: 'workflow_change', label: 'Approval / Onboarding Workflow', desc: 'Multi-step sign-offs or admission gates' },
  { value: 'external_integration', label: 'External System / Webhook', desc: 'Sync registrations with ERP / KYC / college portals' },
  { value: 'sensitive_data', label: 'Sensitive / Regulated Data', desc: 'Medical, Aadhaar-like IDs, financial or compliance records' },
  { value: 'advanced_processing', label: 'Automated Verification / Scoring', desc: 'OCR, verification checks or scoring workflows' },
  { value: 'architecture_change', label: 'Tenant Architecture Change', desc: 'Custom database routing or data residency changes' },
];

const STATUS_BADGE_MAP: Record<string, string> = {
  draft: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  submitted: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  under_review: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  need_more_info: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  rejected: 'bg-red-500/15 text-red-300 border-red-500/30',
  implemented: 'bg-primary/20 text-primary border-primary/40',
  closed: 'bg-zinc-600/20 text-zinc-400 border-zinc-600/30',
};

interface CustomizationRequestsTabProps {
  activeHostelId?: string | null;
  registrationFormId?: string | null;
}

export function CustomizationRequestsTab({
  activeHostelId,
  registrationFormId,
}: CustomizationRequestsTabProps) {
  const [requests, setRequests] = useState<CustomizationRequestDoc[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [replyTarget, setReplyTarget] = useState<CustomizationRequestDoc | null>(null);
  const [followUpText, setFollowUpText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'conditional_logic' as CustomizationRequestCategory,
    description: '',
    businessJustification: '',
    priority: 'medium' as CustomizationRequestPriority,
    businessPurpose: '',
    dataCollected: '',
    authorizedAccessRoles: ['hostel_admin', 'super_admin'] as string[],
    necessityReason: '',
    retentionPeriodDays: 365,
    legalBasisOrConsentRequired: true,
    consentTextSummary: '',
  });

  const loadRequests = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await registrationFormService.listOrgCustomizationRequests({ limit: 50 });
      setRequests(res.data || []);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to load customization requests'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleSubmitNew = async (submitNow: boolean) => {
    if (!form.title.trim() || !form.description.trim() || !form.businessJustification.trim()) {
      toast.error('Please enter a title, detailed requirement description, and business justification.');
      return;
    }

    if (
      form.category === 'sensitive_data' &&
      (!form.businessPurpose.trim() || !form.dataCollected.trim() || !form.necessityReason.trim() || form.authorizedAccessRoles.length === 0)
    ) {
      toast.error('Complete all required privacy compliance questions for sensitive data requests.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await registrationFormService.createOrgCustomizationRequest({
        hostelId: activeHostelId || null,
        registrationFormId: registrationFormId || null,
        title: form.title.trim(),
        category: form.category,
        description: form.description.trim(),
        businessJustification: form.businessJustification.trim(),
        priority: form.priority,
        submitNow,
        sensitiveDataDetails:
          form.category === 'sensitive_data'
            ? {
                businessPurpose: form.businessPurpose.trim(),
                dataCollected: form.dataCollected.trim(),
                authorizedAccessRoles: form.authorizedAccessRoles,
                necessityReason: form.necessityReason.trim(),
                retentionPeriodDays: Number(form.retentionPeriodDays) || 365,
                legalBasisOrConsentRequired: form.legalBasisOrConsentRequired,
                consentTextSummary: form.consentTextSummary.trim(),
              }
            : undefined,
      });
      toast.success(res.message);
      setIsDialogOpen(false);
      setForm({
        title: '',
        category: 'conditional_logic',
        description: '',
        businessJustification: '',
        priority: 'medium',
        businessPurpose: '',
        dataCollected: '',
        authorizedAccessRoles: ['hostel_admin', 'super_admin'],
        necessityReason: '',
        retentionPeriodDays: 365,
        legalBasisOrConsentRequired: true,
        consentTextSummary: '',
      });
      loadRequests();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to create customization request'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendFollowUp = async () => {
    if (!replyTarget || !followUpText.trim()) {
      toast.error('Enter your clarification response before resubmitting.');
      return;
    }
    try {
      setSubmitting(true);
      const res = await registrationFormService.updateOrgCustomizationRequest(replyTarget._id, {
        adminFollowUpResponse: followUpText.trim(),
      });
      toast.success(res.message);
      setReplyTarget(null);
      setFollowUpText('');
      loadRequests();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to submit follow-up details'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitDraft = async (reqDoc: CustomizationRequestDoc) => {
    try {
      setSubmitting(true);
      const res = await registrationFormService.updateOrgCustomizationRequest(reqDoc._id, {
        submitNow: true,
      });
      toast.success(res.message);
      loadRequests();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to submit draft'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="border-border">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border/60">
          <div>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-primary" />
              Level 2 Advanced Customization Requests
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              Request conditional logic, external integrations, sensitive-data fields, or workflow changes requiring Hosteliq Super Admin review.
            </CardDescription>
          </div>
          <Button type="button" onClick={() => setIsDialogOpen(true)} className="gap-1.5 h-9 text-xs font-semibold shrink-0">
            <Plus className="w-4 h-4" /> New Customization Request
          </Button>
        </CardHeader>
        <CardContent className="pt-4">
          {isLoading ? (
            <div className="flex items-center justify-center py-10 text-xs text-muted-foreground gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading requests...
            </div>
          ) : requests.length === 0 ? (
            <div className="text-center py-10 space-y-2">
              <p className="text-sm font-medium">No Level 2 customization requests submitted yet</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Use the Level 1 Form Builder tabs for custom sections and fields. Submit a Level 2 request here when you need conditional rules, integrations, or regulated sensitive data fields.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((reqItem) => (
                <div
                  key={reqItem._id}
                  className="p-4 rounded-xl border border-border bg-secondary/15 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-primary">{reqItem.requestCode}</span>
                        <Badge className={STATUS_BADGE_MAP[reqItem.status] || ''}>
                          {reqItem.status.replace(/_/g, ' ').toUpperCase()}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {reqItem.category.replace(/_/g, ' ')}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          Priority: {reqItem.priority}
                        </Badge>
                      </div>
                      <h4 className="text-sm font-bold text-foreground">{reqItem.title}</h4>
                    </div>
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {formatDateDMY(reqItem.createdAt)}
                    </span>
                  </div>

                  <p className="text-xs text-muted-foreground leading-relaxed">{reqItem.description}</p>

                  {reqItem.implementationTaskRef?.taskId && (
                    <div className="p-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-emerald-300 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Queued Engineering Task: <strong className="font-mono">{reqItem.implementationTaskRef.taskId}</strong>
                      </span>
                      {reqItem.implementationTaskRef.targetRelease && (
                        <span className="text-[11px] text-emerald-300/80">
                          Target Release: {reqItem.implementationTaskRef.targetRelease}
                        </span>
                      )}
                    </div>
                  )}

                  {reqItem.rejectionReason && (
                    <div className="p-2.5 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-300 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">Decision Reason: </span>
                        {reqItem.rejectionReason}
                      </div>
                    </div>
                  )}

                  {reqItem.reviewHistory && reqItem.reviewHistory.length > 0 && (
                    <div className="pt-2 border-t border-border/60 space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Status Timeline
                      </span>
                      <div className="space-y-1">
                        {reqItem.reviewHistory.slice(-3).map((evt, idx) => (
                          <div key={idx} className="text-[11px] text-muted-foreground flex items-start gap-2">
                            <Clock className="w-3 h-3 mt-0.5 shrink-0" />
                            <span>
                              <strong className="text-foreground">{evt.toStatus.replace(/_/g, ' ')}</strong>
                              {evt.comment ? ` — ${evt.comment}` : ''} ({evt.actorName || evt.actorRole}, {formatDateDMY(evt.timestamp)})
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {reqItem.status === 'draft' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={submitting}
                        onClick={() => handleSubmitDraft(reqItem)}
                        className="h-8 text-xs gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" /> Submit Request
                      </Button>
                    )}
                    {reqItem.status === 'need_more_info' && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          setReplyTarget(reqItem);
                          setFollowUpText('');
                        }}
                        className="h-8 text-xs gap-1.5"
                      >
                        <MessageSquareReply className="w-3.5 h-3.5" /> Provide Requested Info &amp; Resubmit
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* New Level 2 Request Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Submit Level 2 Customization Request</DialogTitle>
            <DialogDescription className="text-xs">
              Requests are reviewed by Hosteliq Super Admin before platform engineering implementation.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Request Title *</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., Conditional Scholarship Document Section"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Category *</Label>
                <Select
                  value={form.category}
                  onValueChange={(v: CustomizationRequestCategory) => setForm({ ...form, category: v })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORY_OPTIONS.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Priority</Label>
                <Select
                  value={form.priority}
                  onValueChange={(v: CustomizationRequestPriority) => setForm({ ...form, priority: v })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Requirement Description *</Label>
              <Textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe exact fields, behavior, triggers, or integrations required..."
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Business Justification *</Label>
              <Textarea
                rows={2}
                value={form.businessJustification}
                onChange={(e) => setForm({ ...form, businessJustification: e.target.value })}
                placeholder="Why does your hostel require this customization?"
                className="text-xs"
              />
            </div>

            {form.category === 'sensitive_data' && (
              <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Mandatory Privacy &amp; Security Assessment (Sensitive Data)
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Business Purpose *</Label>
                  <Input
                    value={form.businessPurpose}
                    onChange={(e) => setForm({ ...form, businessPurpose: e.target.value })}
                    placeholder="Legal / emergency / medical necessity..."
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Exact Data Fields Collected *</Label>
                  <Input
                    value={form.dataCollected}
                    onChange={(e) => setForm({ ...form, dataCollected: e.target.value })}
                    placeholder="e.g., Medical allergy summary, blood group certificate..."
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Why Standard Fields Are Insufficient (Necessity) *</Label>
                  <Textarea
                    rows={2}
                    value={form.necessityReason}
                    onChange={(e) => setForm({ ...form, necessityReason: e.target.value })}
                    className="text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Retention Period (Days) *</Label>
                    <Input
                      type="number"
                      min={1}
                      max={3650}
                      value={form.retentionPeriodDays}
                      onChange={(e) =>
                        setForm({ ...form, retentionPeriodDays: Number(e.target.value) || 365 })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Authorized Access Roles *</Label>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {['hostel_admin', 'warden', 'super_admin'].map((role) => {
                        const checked = form.authorizedAccessRoles.includes(role);
                        return (
                          <label key={role} className="flex items-center gap-1.5 text-xs cursor-pointer">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(chk) =>
                                setForm((prev) => ({
                                  ...prev,
                                  authorizedAccessRoles: chk
                                    ? [...prev.authorizedAccessRoles, role]
                                    : prev.authorizedAccessRoles.filter((r) => r !== role),
                                }))
                              }
                            />
                            <span>{role}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Student Consent Notice Summary</Label>
                  <Input
                    value={form.consentTextSummary}
                    onChange={(e) => setForm({ ...form, consentTextSummary: e.target.value })}
                    placeholder="How consent is disclosed to residents..."
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => handleSubmitNew(false)}
              className="text-xs"
            >
              Save as Draft
            </Button>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmitNew(true)}
              className="text-xs gap-1.5"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Submit for Super Admin Review
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Follow-Up Dialog */}
      <Dialog open={!!replyTarget} onOpenChange={(open) => !open && setReplyTarget(null)}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">Respond to Super Admin Clarification</DialogTitle>
            <DialogDescription className="text-xs">
              {replyTarget?.requestCode} — {replyTarget?.title}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Textarea
              rows={4}
              value={followUpText}
              onChange={(e) => setFollowUpText(e.target.value)}
              placeholder="Provide the requested technical or compliance clarification..."
              className="text-xs"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReplyTarget(null)} className="text-xs">
              Cancel
            </Button>
            <Button type="button" disabled={submitting} onClick={handleSendFollowUp} className="text-xs gap-1.5">
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Send &amp; Resubmit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
