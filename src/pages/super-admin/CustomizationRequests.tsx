import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileCode2,
  Loader2,
  Lock,
  MessageSquare,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
  CustomizationRequestDoc,
  CustomizationRequestStatus,
  registrationFormService,
} from '@/services/api/registrationForm.service';
import { formatDateDMY } from '@/utils/dateUtils';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';

const STATUS_STYLES: Record<string, string> = {
  submitted: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  under_review: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  need_more_info: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  rejected: 'bg-red-500/15 text-red-300 border-red-500/30',
  implemented: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  closed: 'bg-zinc-600/20 text-zinc-400 border-zinc-600/30',
  draft: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
};

const NEXT_STATUS_BY_CURRENT: Record<string, CustomizationRequestStatus[]> = {
  submitted: ['under_review', 'need_more_info', 'approved', 'rejected', 'closed'],
  under_review: ['need_more_info', 'approved', 'rejected', 'closed'],
  need_more_info: ['submitted', 'under_review', 'rejected', 'closed'],
  approved: ['implemented', 'closed'],
  rejected: ['closed'],
  implemented: ['closed'],
  closed: [],
};

export default function CustomizationRequests() {
  const [requests, setRequests] = useState<CustomizationRequestDoc[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Review detail modal
  const [selectedReq, setSelectedReq] = useState<CustomizationRequestDoc | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [savingReview, setSavingReview] = useState(false);

  const [reviewForm, setReviewForm] = useState({
    nextStatus: '',
    comment: '',
    internalNote: '',
    privacyReviewed: false,
    targetRelease: '',
    taskSummary: '',
  });

  const fetchRequests = useCallback(async () => {
    try {
      setLoading(true);
      const res = await registrationFormService.listSuperAdminCustomizationRequests({
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
        search: search.trim() || undefined,
        limit: 40,
      });
      setRequests(res.data || []);
      setSummary(res.summary || {});
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to fetch customization requests'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, search]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const handleOpenDetail = async (item: CustomizationRequestDoc) => {
    try {
      setDetailLoading(true);
      setSelectedReq(item);
      const full = await registrationFormService.getSuperAdminCustomizationRequestDetail(item._id);
      setSelectedReq(full);
      setReviewForm({
        nextStatus: '',
        comment: '',
        internalNote: '',
        privacyReviewed: Boolean(full.sensitiveDataDetails?.securityPrivacyReviewed),
        targetRelease: full.implementationTaskRef?.targetRelease || '',
        taskSummary: full.implementationTaskRef?.summary || '',
      });
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to load request detail'));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveReview = async () => {
    if (!selectedReq) return;
    if (!reviewForm.nextStatus && !reviewForm.internalNote.trim() && !reviewForm.privacyReviewed) {
      toast.info('Select a status transition or enter an internal review note.');
      return;
    }

    try {
      setSavingReview(true);
      const res = await registrationFormService.reviewSuperAdminCustomizationRequest(selectedReq._id, {
        status: (reviewForm.nextStatus || undefined) as CustomizationRequestStatus | undefined,
        comment: reviewForm.comment.trim() || undefined,
        internalNote: reviewForm.internalNote.trim() || undefined,
        privacyReviewed: reviewForm.privacyReviewed,
        targetRelease: reviewForm.targetRelease.trim() || undefined,
        taskSummary: reviewForm.taskSummary.trim() || undefined,
      });
      toast.success(res.message);
      setSelectedReq(res.data);
      setReviewForm((prev) => ({
        ...prev,
        nextStatus: '',
        comment: '',
        internalNote: '',
      }));
      fetchRequests();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to save review decision'));
    } finally {
      setSavingReview(false);
    }
  };

  const allowedTransitions = selectedReq ? NEXT_STATUS_BY_CURRENT[selectedReq.status] || [] : [];

  return (
    <div className="space-y-5 pb-12">
      {/* Header Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Submitted Queue', count: (summary.submitted || 0) + (summary.under_review || 0), tone: 'text-amber-400' },
          { label: 'Needs Info', count: summary.need_more_info || 0, tone: 'text-orange-400' },
          { label: 'Approved / Queued', count: summary.approved || 0, tone: 'text-emerald-400' },
          { label: 'Implemented', count: summary.implemented || 0, tone: 'text-primary' },
        ].map((kpi) => (
          <Card key={kpi.label} className="bg-card border-border">
            <CardContent className="p-4">
              <p className="text-[11px] text-muted-foreground">{kpi.label}</p>
              <p className={`text-2xl font-bold mt-1 ${kpi.tone}`}>{kpi.count}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters Bar */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3 border-b border-border/60">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-amber-400" />
            Hostel Customization Governance Queue
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code or title..."
                className="pl-9 h-9 text-xs"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Status Filter" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Statuses</SelectItem>
                <SelectItem value="submitted">Submitted</SelectItem>
                <SelectItem value="under_review">Under Review</SelectItem>
                <SelectItem value="need_more_info">Needs More Info</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
                <SelectItem value="implemented">Implemented</SelectItem>
                <SelectItem value="closed">Closed</SelectItem>
              </SelectContent>
            </Select>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Category Filter" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                <SelectItem value="conditional_logic">Conditional Logic</SelectItem>
                <SelectItem value="new_field_type">Custom Field Type</SelectItem>
                <SelectItem value="workflow_change">Workflow Change</SelectItem>
                <SelectItem value="external_integration">External Integration</SelectItem>
                <SelectItem value="sensitive_data">Sensitive Data</SelectItem>
                <SelectItem value="advanced_processing">Advanced Processing</SelectItem>
                <SelectItem value="architecture_change">Architecture Change</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-muted-foreground gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-amber-400" /> Loading customization queue...
            </div>
          ) : requests.length === 0 ? (
            <div className="text-center py-12 text-xs text-muted-foreground">
              No customization requests match the selected filters.
            </div>
          ) : (
            <>
              {/* Mobile Responsive Cards */}
              <div className="space-y-3 lg:hidden">
                {requests.map((item) => {
                  const orgName =
                    typeof item.organizationId === 'object' && item.organizationId
                      ? item.organizationId.name
                      : 'Organization';
                  return (
                    <div
                      key={item._id}
                      className="p-3.5 rounded-xl border border-border bg-secondary/20 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-amber-400">{item.requestCode}</span>
                        <Badge className={STATUS_STYLES[item.status] || ''}>
                          {item.status.replace(/_/g, ' ').toUpperCase()}
                        </Badge>
                      </div>
                      <p className="text-sm font-bold">{item.title}</p>
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                        <span>{orgName}</span>
                        <span>•</span>
                        <span>{item.category.replace(/_/g, ' ')}</span>
                        <span>•</span>
                        <span>{formatDateDMY(item.createdAt)}</span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleOpenDetail(item)}
                        className="w-full h-9 text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                      >
                        Review &amp; Decide
                      </Button>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Code</th>
                      <th className="py-2.5 px-3 font-semibold">Organization / Branch</th>
                      <th className="py-2.5 px-3 font-semibold">Request</th>
                      <th className="py-2.5 px-3 font-semibold">Category</th>
                      <th className="py-2.5 px-3 font-semibold">Priority</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {requests.map((item) => {
                      const orgName =
                        typeof item.organizationId === 'object' && item.organizationId
                          ? item.organizationId.name
                          : 'Organization';
                      const branchName =
                        typeof item.hostelId === 'object' && item.hostelId
                          ? item.hostelId.name
                          : 'Org Default';
                      return (
                        <tr key={item._id} className="hover:bg-secondary/20">
                          <td className="py-3 px-3 font-mono font-bold text-amber-400">
                            {item.requestCode}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-foreground">{orgName}</p>
                            <p className="text-[11px] text-muted-foreground">{branchName}</p>
                          </td>
                          <td className="py-3 px-3 max-w-xs">
                            <p className="font-semibold truncate">{item.title}</p>
                            <p className="text-[11px] text-muted-foreground truncate">{item.description}</p>
                          </td>
                          <td className="py-3 px-3">
                            <Badge variant="outline" className="text-[10px]">
                              {item.category.replace(/_/g, ' ')}
                            </Badge>
                          </td>
                          <td className="py-3 px-3 uppercase font-medium">{item.priority}</td>
                          <td className="py-3 px-3">
                            <Badge className={STATUS_STYLES[item.status] || ''}>
                              {item.status.replace(/_/g, ' ').toUpperCase()}
                            </Badge>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleOpenDetail(item)}
                              className="h-8 text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                            >
                              Inspect &amp; Review
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Review & Governance Dialog */}
      <Dialog open={!!selectedReq} onOpenChange={(open) => !open && setSelectedReq(null)}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-3xl max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 flex-wrap">
              <span className="font-mono text-amber-400">{selectedReq?.requestCode}</span>
              <span>{selectedReq?.title}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Submitted{' '}
              {selectedReq?.submittedAt
                ? formatDateDMY(selectedReq.submittedAt)
                : formatDateDMY(selectedReq?.createdAt)}
              {' • '}Status: <strong>{selectedReq?.status?.toUpperCase()}</strong>
            </DialogDescription>
          </DialogHeader>

          {detailLoading || !selectedReq ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
            </div>
          ) : (
            <div className="space-y-4 py-2 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl border border-border bg-secondary/20">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Description</span>
                  <p className="mt-1 text-foreground whitespace-pre-wrap">{selectedReq.description}</p>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Business Justification</span>
                  <p className="mt-1 text-foreground whitespace-pre-wrap">{selectedReq.businessJustification}</p>
                </div>
              </div>

              {selectedReq.adminFollowUpResponse && (
                <div className="p-3 rounded-xl border border-blue-500/30 bg-blue-500/10">
                  <p className="font-bold text-blue-300 mb-1">Hostel Admin Clarification Response</p>
                  <p>{selectedReq.adminFollowUpResponse}</p>
                </div>
              )}

              {selectedReq.category === 'sensitive_data' && selectedReq.sensitiveDataDetails && (
                <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-300 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" /> Sensitive Data Privacy Questionnaire
                    </span>
                    <Badge variant={selectedReq.sensitiveDataDetails.securityPrivacyReviewed ? 'default' : 'outline'}>
                      {selectedReq.sensitiveDataDetails.securityPrivacyReviewed
                        ? 'Privacy Reviewed'
                        : 'Needs Privacy Sign-off'}
                    </Badge>
                  </div>
                  <p>
                    <strong>Purpose:</strong> {selectedReq.sensitiveDataDetails.businessPurpose}
                  </p>
                  <p>
                    <strong>Fields Collected:</strong> {selectedReq.sensitiveDataDetails.dataCollected}
                  </p>
                  <p>
                    <strong>Necessity:</strong> {selectedReq.sensitiveDataDetails.necessityReason}
                  </p>
                  <p>
                    <strong>Access Roles:</strong>{' '}
                    {(selectedReq.sensitiveDataDetails.authorizedAccessRoles || []).join(', ')}
                    {' • '}
                    <strong>Retention:</strong> {selectedReq.sensitiveDataDetails.retentionPeriodDays} days
                  </p>

                  <label className="flex items-center gap-2 pt-2 cursor-pointer font-semibold text-amber-200">
                    <Checkbox
                      checked={reviewForm.privacyReviewed}
                      onCheckedChange={(chk) =>
                        setReviewForm((prev) => ({ ...prev, privacyReviewed: chk === true }))
                      }
                    />
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Confirm Security &amp; Privacy Review Completed (Required before Approval)</span>
                  </label>
                </div>
              )}

              {selectedReq.implementationTaskRef?.taskId && (
                <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    Engineering Task: <span className="font-mono">{selectedReq.implementationTaskRef.taskId}</span>
                  </span>
                  <span className="text-muted-foreground">
                    {selectedReq.implementationTaskRef.targetRelease}
                  </span>
                </div>
              )}

              {/* Internal Notes (Super Admin Only) */}
              <div className="p-3 rounded-xl border border-border bg-secondary/20 space-y-2">
                <p className="font-bold flex items-center gap-1.5 text-muted-foreground">
                  <Lock className="w-3.5 h-3.5" /> Internal Governance Notes (Hidden from Hostel Admin)
                </p>
                {(selectedReq.internalNotes || []).length === 0 ? (
                  <p className="text-muted-foreground italic">No internal notes recorded yet.</p>
                ) : (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {(selectedReq.internalNotes || []).map((n, idx) => (
                      <div key={n._id || idx} className="p-2 rounded bg-background border border-border">
                        <span className="font-semibold">{n.authorName || 'Super Admin'}</span>{' '}
                        <span className="text-muted-foreground">({formatDateDMY(n.createdAt)}):</span>{' '}
                        <span>{n.note}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Decision & Action Form */}
              <div className="p-4 rounded-xl border border-border bg-card space-y-3">
                <p className="font-bold text-sm flex items-center gap-1.5">
                  <MessageSquare className="w-4 h-4 text-amber-400" /> Governance Action
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Transition Status To</Label>
                    <Select
                      value={reviewForm.nextStatus || '__none__'}
                      onValueChange={(val) =>
                        setReviewForm((prev) => ({
                          ...prev,
                          nextStatus: val === '__none__' ? '' : val,
                        }))
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Keep current status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Keep current ({selectedReq.status})</SelectItem>
                        {allowedTransitions.map((st) => (
                          <SelectItem key={st} value={st}>
                            {st.replace(/_/g, ' ').toUpperCase()}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Target Release (on approval)</Label>
                    <Input
                      value={reviewForm.targetRelease}
                      onChange={(e) => setReviewForm({ ...reviewForm, targetRelease: e.target.value })}
                      placeholder="e.g., Q1 2027 Sprint 2"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Tenant-Visible Comment / Rejection Reason / Clarification Needed</Label>
                  <Textarea
                    rows={2}
                    value={reviewForm.comment}
                    onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                    placeholder="Visible to the Hostel Admin in their timeline..."
                    className="text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Add Internal Note (Super Admin Only)</Label>
                  <Input
                    value={reviewForm.internalNote}
                    onChange={(e) => setReviewForm({ ...reviewForm, internalNote: e.target.value })}
                    placeholder="Private engineering / compliance assessment note..."
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {/* Review History */}
              {selectedReq.reviewHistory && selectedReq.reviewHistory.length > 0 && (
                <div className="space-y-1.5">
                  <span className="font-semibold text-muted-foreground uppercase text-[10px]">
                    Audit Trail
                  </span>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {selectedReq.reviewHistory.map((h, i) => (
                      <div key={i} className="flex items-start gap-2 text-[11px] text-muted-foreground">
                        <Clock className="w-3 h-3 mt-0.5 shrink-0" />
                        <span>
                          <strong>{h.action}</strong> ({h.toStatus}) — {h.comment || 'No comment'} [{h.actorName},{' '}
                          {formatDateDMY(h.timestamp)}]
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSelectedReq(null)} className="text-xs">
              Close
            </Button>
            <Button
              type="button"
              disabled={savingReview || detailLoading}
              onClick={handleSaveReview}
              className="text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
            >
              {savingReview && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              Save Review Update
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
