import { useEffect, useState, useCallback } from 'react';
import {
  Search,
  Building2,
  AlertTriangle,
  RefreshCw,
  Eye,
  X,
  Ticket,
  IndianRupee,
  Clock,
  ArrowRightLeft,
  History,
  FileText,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  superAdminService,
  SaasSubscriptionRecord,
  SubscriptionInspectData,
  PopulatedOrganizationRef,
  PopulatedPlanRef,
  SaasPaymentRecord,
  SaasInvoiceRecord,
  SaasVoucherRedemptionRecord,
} from '@/services/api/superAdmin.service';
import { ScheduledPlanChange } from '@/types';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';
import { formatDateTimeSafe } from '@/utils/dateUtils';

import { useDebounce } from '@/hooks/useDebounce';

function getStatusBadgeClass(status: string) {
  switch (status) {
    case 'ACTIVE':
      return 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10';
    case 'TRIAL':
      return 'border-amber-500/30 text-amber-400 bg-amber-500/10';
    case 'PENDING_PAYMENT':
    case 'CREATED':
      return 'border-blue-500/30 text-blue-400 bg-blue-500/10';
    case 'PAYMENT_FAILED':
    case 'PAST_DUE':
    case 'SUSPENDED':
      return 'border-red-500/30 text-red-400 bg-red-500/10';
    case 'EXPIRED':
    case 'CANCELLED':
    default:
      return 'border-zinc-500/30 text-zinc-400 bg-zinc-500/10';
  }
}

function getActivationBadge(method?: string) {
  const m = String(method || 'PENDING').toUpperCase();
  switch (m) {
    case 'ONLINE_PAYMENT':
      return (
        <Badge variant="outline" className="text-[10px] border-indigo-500/30 text-indigo-400 bg-indigo-500/10">
          Online Payment
        </Badge>
      );
    case 'VOUCHER':
      return (
        <Badge variant="outline" className="text-[10px] border-purple-500/30 text-purple-400 bg-purple-500/10">
          Voucher
        </Badge>
      );
    case 'FREE_TRIAL':
      return (
        <Badge variant="outline" className="text-[10px] border-amber-500/30 text-amber-400 bg-amber-500/10">
          Free Trial
        </Badge>
      );
    case 'ADMIN_OVERRIDE':
      return (
        <Badge variant="outline" className="text-[10px] border-cyan-500/30 text-cyan-400 bg-cyan-500/10">
          Admin Activated
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10px] border-zinc-500/30 text-zinc-400">
          Pending Activation
        </Badge>
      );
  }
}

export default function SubscriptionManagement() {
  const [subscriptions, setSubscriptions] = useState<SaasSubscriptionRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 300);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [activationMethodFilter, setActivationMethodFilter] = useState('ALL');
  const [hasScheduledChangeOnly, setHasScheduledChangeOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, limit: 20 });
  const [extendingSub, setExtendingSub] = useState<SaasSubscriptionRecord | null>(null);
  const [extendDays, setExtendDays] = useState(14);

  // Inspect details modal state
  const [inspectOpen, setInspectOpen] = useState(false);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectData, setInspectData] = useState<SubscriptionInspectData | null>(null);

  const fetchSubscriptions = useCallback(async (page = 1, signal?: AbortSignal) => {
    try {
      setIsLoading(true);
      const params: Parameters<typeof superAdminService.getSubscriptions>[0] = { page, limit: 20 };
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (activationMethodFilter !== 'ALL') params.activationMethod = activationMethodFilter;
      if (hasScheduledChangeOnly) params.hasScheduledChange = 'true';
      if (debouncedSearch) params.search = debouncedSearch;

      const res = await superAdminService.getSubscriptions(params, { signal });
      if (res.success && res.data) {
        setSubscriptions(res.data.subscriptions || []);
        if (res.data.pagination) {
          setPagination(res.data.pagination);
        }
      }
    } catch (error: unknown) {
      const isCanceled =
        typeof error === 'object' &&
        error !== null &&
        ((error as { name?: string }).name === 'CanceledError' ||
          (error as { code?: string }).code === 'ERR_CANCELED');
      if (isCanceled) return;
      console.error('Failed to load subscriptions:', error);
      toast.error('Failed to load subscriptions');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, activationMethodFilter, hasScheduledChangeOnly, debouncedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    fetchSubscriptions(currentPage, controller.signal);
    return () => {
      controller.abort();
    };
  }, [currentPage, fetchSubscriptions]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
  };

  const handleInspectSubscription = async (subId: string) => {
    try {
      setInspectOpen(true);
      setInspectLoading(true);
      const res = await superAdminService.getSubscriptionById(subId);
      if (res.success && res.data) {
        setInspectData(res.data);
      } else {
        toast.error('Failed to load subscription details');
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to load subscription details'));
    } finally {
      setInspectLoading(false);
    }
  };

  const handleExtendTrial = async () => {
    if (!extendingSub) return;
    try {
      const res = await superAdminService.extendSubscriptionTrial(extendingSub._id, extendDays);
      if (res.success) {
        toast.success(`Trial extended by ${extendDays} days`);
        setExtendingSub(null);
        fetchSubscriptions(currentPage);
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to extend trial'));
    }
  };

  const handleUpdateStatus = async (subId: string, newStatus: string) => {
    if (!confirm(`Update subscription status to ${newStatus}?`)) return;
    try {
      const res = await superAdminService.updateSubscription(subId, { status: newStatus });
      if (res.success) {
        toast.success(`Subscription marked as ${newStatus}`);
        fetchSubscriptions(currentPage);
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update status'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Subscriptions &amp; Billing</h1>
          <p className="text-sm text-muted-foreground">
            Monitor tenant plan assignments, agreed price snapshots, activation methods, near-expiry alerts, and scheduled downgrades.
          </p>
        </div>
        <Button onClick={() => fetchSubscriptions(currentPage)} variant="outline" size="sm">
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:flex lg:flex-wrap lg:items-center gap-3">
        <form onSubmit={handleSearchSubmit} className="relative min-[480px]:col-span-2 lg:flex-1 lg:min-w-[240px]">
          <Search className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
          <Input
            placeholder="Search by organization, plan, or voucher ref..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="pl-9 bg-card"
          />
        </form>

        <select
          aria-label="Filter by subscription status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="w-full lg:w-auto h-10 px-3 rounded-md bg-card border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="TRIAL">Trial</option>
          <option value="NEAR_EXPIRY">Near Expiry</option>
          <option value="PENDING_PAYMENT">Pending Payment</option>
          <option value="PAYMENT_FAILED">Payment Failed</option>
          <option value="PAST_DUE">Past Due</option>
          <option value="EXPIRED">Expired</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="SUSPENDED">Suspended</option>
        </select>

        <select
          aria-label="Filter by activation method"
          value={activationMethodFilter}
          onChange={(e) => {
            setActivationMethodFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="w-full lg:w-auto h-10 px-3 rounded-md bg-card border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="ALL">All Activation Methods</option>
          <option value="ONLINE_PAYMENT">Online Payment</option>
          <option value="VOUCHER">Voucher</option>
          <option value="FREE_TRIAL">Free Trial</option>
          <option value="ADMIN_OVERRIDE">Admin Override</option>
          <option value="PENDING">Pending</option>
        </select>

        <label className="min-[480px]:col-span-2 lg:col-span-1 inline-flex items-center gap-2 min-h-[40px] px-3 py-2 rounded-md bg-card border border-border text-xs font-medium text-foreground cursor-pointer select-none">
          <input
            type="checkbox"
            checked={hasScheduledChangeOnly}
            onChange={(e) => {
              setHasScheduledChangeOnly(e.target.checked);
              setCurrentPage(1);
            }}
            className="rounded border-border text-primary focus:ring-primary"
          />
          Scheduled Plan Change Only
        </label>
      </div>

      {/* Table & Mobile Cards */}
      <Card className="bg-card border-border overflow-hidden">
        {/* Mobile & Tablet Card View */}
        <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-4 md:p-4 divide-border/60">
          {isLoading ? (
            <div className="px-4 py-10 text-center text-muted-foreground">
              <div className="inline-flex items-center gap-2 text-sm">
                <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                Loading subscriptions...
              </div>
            </div>
          ) : subscriptions.length === 0 ? (
            <div className="px-4 py-10 text-center text-muted-foreground text-sm">
              <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto mb-2 opacity-60" />
              No subscriptions match your filter criteria.
            </div>
          ) : (
            subscriptions.map((sub) => {
              const snap = sub.pricingSnapshot;
              const planObj =
                sub.planId && typeof sub.planId === 'object' ? (sub.planId as PopulatedPlanRef) : null;
              const orgObj =
                sub.organizationId && typeof sub.organizationId === 'object'
                  ? (sub.organizationId as PopulatedOrganizationRef)
                  : null;
              const planName = snap?.planName || planObj?.name || 'Not Assigned';
              const cycle = snap?.billingCycle || sub.billingCycle || 'MONTHLY';
              const isYearly = String(cycle).toUpperCase() === 'YEARLY';
              const agreedPrice =
                snap?.agreedPriceRupees ??
                sub.agreedPriceRupees ??
                (isYearly ? planObj?.priceYearly : planObj?.priceMonthly);

              return (
                <div key={sub._id} className="p-4 md:rounded-xl md:border md:border-border/60 md:bg-secondary/10 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-foreground flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                        <span className="break-words">{orgObj?.name || 'Unknown Organization'}</span>
                      </div>
                      {orgObj?.contactEmail && (
                        <div className="text-xs text-muted-foreground break-all mt-0.5 pl-6">
                          {orgObj.contactEmail}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <Badge variant="outline" className={getStatusBadgeClass(sub.status)}>
                        {sub.status}
                      </Badge>
                      {sub.nearExpiry?.isNearExpiry && (
                        <Badge variant="destructive" className="text-[10px]">
                          <Clock className="w-3 h-3 mr-1" />
                          {sub.nearExpiry.daysRemaining}d left
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 text-xs">
                    <div>
                      <div className="font-semibold text-foreground">{planName}</div>
                      <div className="text-muted-foreground font-mono">
                        {agreedPrice !== undefined && agreedPrice !== null
                          ? `₹${Number(agreedPrice).toLocaleString('en-IN')} / ${isYearly ? 'yr' : 'mo'}`
                          : 'No price snapshot'}
                      </div>
                      {sub.scheduledPlanChange?.status === 'SCHEDULED' && (
                        <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                          <ArrowRightLeft className="w-3 h-3 shrink-0" />
                          Next: {sub.scheduledPlanChange.targetPlanName}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-start min-[380px]:justify-end gap-1.5">
                      <Badge variant="outline" className="border-border text-foreground text-[11px]">
                        {cycle}
                      </Badge>
                      {getActivationBadge(sub.activationMethod)}
                      {sub.lastVoucherReference && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-muted-foreground">
                          <Ticket className="w-3 h-3" /> {sub.lastVoucherReference}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-muted-foreground space-y-0.5 pt-1 border-t border-border/40">
                    {sub.status === 'TRIAL' ? (
                      <>
                        <div>Trial Start: {formatDateTimeSafe(sub.trialStartsAt || sub.currentPeriodStart)}</div>
                        <div className="text-amber-400 font-medium">
                          Trial End: {formatDateTimeSafe(sub.trialEndsAt || sub.currentPeriodEnd)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div>Start: {formatDateTimeSafe(sub.currentPeriodStart)}</div>
                        <div>End: {formatDateTimeSafe(sub.currentPeriodEnd)}</div>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1 min-h-[40px]"
                      onClick={() => handleInspectSubscription(sub._id)}
                    >
                      <Eye className="w-3.5 h-3.5 mr-1" />
                      Inspect
                    </Button>
                    {sub.status === 'TRIAL' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 min-h-[40px] border-amber-500/40 text-amber-400 hover:bg-amber-500/10"
                        onClick={() => setExtendingSub(sub)}
                      >
                        + Extend
                      </Button>
                    )}
                    {sub.status !== 'ACTIVE' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 min-h-[40px] text-emerald-400 hover:bg-emerald-500/10"
                        onClick={() => handleUpdateStatus(sub._id, 'ACTIVE')}
                      >
                        Activate
                      </Button>
                    )}
                    {sub.status === 'ACTIVE' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1 min-h-[40px] text-red-400 hover:bg-red-500/10"
                        onClick={() => handleUpdateStatus(sub._id, 'PAST_DUE')}
                      >
                        Mark Past Due
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-secondary/40 border-b border-border text-xs uppercase text-muted-foreground font-semibold">
              <tr>
                <th className="px-5 py-3.5">Tenant Organization</th>
                <th className="px-5 py-3.5">Assigned Plan &amp; Snapshot</th>
                <th className="px-5 py-3.5">Cycle &amp; Activation</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Period / Trial Dates</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">
                    <div className="inline-flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                      Loading subscriptions...
                    </div>
                  </td>
                </tr>
              ) : subscriptions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">
                    <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto mb-2 opacity-60" />
                    No subscriptions match your filter criteria.
                  </td>
                </tr>
              ) : (
                subscriptions.map((sub) => {
                  const snap = sub.pricingSnapshot;
                  const planObj =
                    sub.planId && typeof sub.planId === 'object' ? (sub.planId as PopulatedPlanRef) : null;
                  const orgObj =
                    sub.organizationId && typeof sub.organizationId === 'object'
                      ? (sub.organizationId as PopulatedOrganizationRef)
                      : null;
                  const planName = snap?.planName || planObj?.name || 'Not Assigned';
                  const cycle = snap?.billingCycle || sub.billingCycle || 'MONTHLY';
                  const isYearly = String(cycle).toUpperCase() === 'YEARLY';
                  const agreedPrice =
                    snap?.agreedPriceRupees ??
                    sub.agreedPriceRupees ??
                    (isYearly ? planObj?.priceYearly : planObj?.priceMonthly);

                  return (
                    <tr key={sub._id} className="hover:bg-secondary/20 transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-semibold text-foreground flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-muted-foreground shrink-0" />
                          <span>{orgObj?.name || 'Unknown Organization'}</span>
                        </div>
                        <div className="text-xs text-muted-foreground">{orgObj?.contactEmail}</div>
                      </td>

                      <td className="px-5 py-4">
                        <div className="font-semibold text-foreground">{planName}</div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {agreedPrice !== undefined && agreedPrice !== null
                            ? `₹${Number(agreedPrice).toLocaleString('en-IN')} / ${isYearly ? 'yr' : 'mo'}`
                            : 'No price snapshot'}
                        </div>
                        {sub.scheduledPlanChange?.status === 'SCHEDULED' && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            <ArrowRightLeft className="w-3 h-3" />
                            Next: {sub.scheduledPlanChange.targetPlanName}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex flex-col gap-1 items-start">
                          <Badge variant="outline" className="border-border text-foreground text-[11px]">
                            {cycle}
                          </Badge>
                          {getActivationBadge(sub.activationMethod)}
                          {sub.lastVoucherReference && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-muted-foreground">
                              <Ticket className="w-3 h-3" /> {sub.lastVoucherReference}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant="outline" className={getStatusBadgeClass(sub.status)}>
                            {sub.status}
                          </Badge>
                          {sub.nearExpiry?.isNearExpiry && (
                            <Badge variant="destructive" className="text-[10px]">
                              <Clock className="w-3 h-3 mr-1" />
                              {sub.nearExpiry.daysRemaining}d left
                            </Badge>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-xs text-muted-foreground">
                        {sub.status === 'TRIAL' ? (
                          <>
                            <div>
                              Trial Start:{' '}
                              {formatDateTimeSafe(sub.trialStartsAt || sub.currentPeriodStart)}
                            </div>
                            <div className="text-amber-400 font-medium">
                              Trial End:{' '}
                              {formatDateTimeSafe(sub.trialEndsAt || sub.currentPeriodEnd)}
                            </div>
                          </>
                        ) : (
                          <>
                            <div>
                              Start: {formatDateTimeSafe(sub.currentPeriodStart)}
                            </div>
                            <div>
                              End: {formatDateTimeSafe(sub.currentPeriodEnd)}
                            </div>
                          </>
                        )}
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8"
                            onClick={() => handleInspectSubscription(sub._id)}
                          >
                            <Eye className="w-3.5 h-3.5 mr-1" />
                            Inspect
                          </Button>
                          {sub.status === 'TRIAL' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 border-amber-500/40 text-amber-400 hover:bg-amber-500/10"
                              onClick={() => setExtendingSub(sub)}
                            >
                              + Extend
                            </Button>
                          )}
                          {sub.status !== 'ACTIVE' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-emerald-400 hover:bg-emerald-500/10"
                              onClick={() => handleUpdateStatus(sub._id, 'ACTIVE')}
                            >
                              Activate
                            </Button>
                          )}
                          {sub.status === 'ACTIVE' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-red-400 hover:bg-red-500/10"
                              onClick={() => handleUpdateStatus(sub._id, 'PAST_DUE')}
                            >
                              Mark Past Due
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {pagination.totalPages > 1 && (
          <div className="px-4 sm:px-5 py-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground text-center sm:text-left">
              Showing Page {currentPage} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="min-h-[38px] sm:min-h-0"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="min-h-[38px] sm:min-h-0"
                disabled={currentPage >= pagination.totalPages}
                onClick={() => setCurrentPage((prev) => Math.min(pagination.totalPages, prev + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Extend Trial Modal */}
      {extendingSub && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-xl p-4 sm:p-6 max-w-sm w-full space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <h3 className="font-bold text-lg text-foreground">Extend Trial Period</h3>
            <p className="text-sm text-muted-foreground">
              Extend trial for{' '}
              <strong className="text-foreground">
                {typeof extendingSub.organizationId === 'object' && extendingSub.organizationId !== null
                  ? extendingSub.organizationId.name
                  : ''}
              </strong>.
            </p>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Extension Days</label>
              <select
                value={extendDays}
                onChange={(e) => setExtendDays(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-md bg-secondary border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value={7}>+7 Days (1 Week)</option>
                <option value={14}>+14 Days (2 Weeks)</option>
                <option value={30}>+30 Days (1 Month)</option>
                <option value={60}>+60 Days (2 Months)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setExtendingSub(null)}>
                Cancel
              </Button>
              <Button onClick={handleExtendTrial} className="bg-primary text-primary-foreground">
                Confirm Extension
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Inspect Subscription Detail Modal */}
      {inspectOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-card border border-border rounded-2xl max-w-3xl w-full max-h-[92dvh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2 break-words">
                  <Building2 className="w-5 h-5 text-amber-400 shrink-0" />
                  <span className="break-words">
                    {typeof inspectData?.subscription?.organizationId === 'object' &&
                    inspectData.subscription.organizationId !== null
                      ? inspectData.subscription.organizationId.name || 'Subscription Audit Inspection'
                      : 'Subscription Audit Inspection'}
                  </span>
                </h3>
                <p className="text-xs text-muted-foreground font-mono mt-0.5 break-all">
                  {typeof inspectData?.subscription?.organizationId === 'object' &&
                  inspectData.subscription.organizationId !== null
                    ? inspectData.subscription.organizationId.contactEmail
                    : ''}
                  {inspectData?.subscription?._id ? ` • Sub ID: ${inspectData.subscription._id}` : ''}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="min-w-[40px] min-h-[40px] shrink-0"
                onClick={() => {
                  setInspectOpen(false);
                  setInspectData(null);
                }}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {inspectLoading || !inspectData ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
                <span className="text-xs">Loading authoritative subscription details...</span>
              </div>
            ) : (
              (() => {
                const sub = inspectData.subscription;
                const snap = sub.pricingSnapshot;
                const subPlanObj =
                  sub.planId && typeof sub.planId === 'object' ? (sub.planId as PopulatedPlanRef) : null;
                const limits = snap?.limits || subPlanObj?.limits;
                const maxStudents = limits?.maxStudents ?? 0;
                const maxHostels = limits?.maxHostels ?? 0;
                const maxRooms = limits?.maxRooms ?? 0;
                const usage = sub.usage || {};

                return (
                  <div className="space-y-5 text-xs">
                    {/* Snapshot & Status Overview */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3.5 rounded-xl bg-secondary/30 border border-border">
                        <span className="text-muted-foreground block mb-1">Pricing Snapshot</span>
                        <div className="text-sm font-bold text-foreground">
                          {snap?.planName || subPlanObj?.name || 'Not Assigned'}
                        </div>
                        <div className="font-mono text-emerald-400 font-semibold mt-0.5">
                          ₹{Number(snap?.agreedPriceRupees ?? sub.agreedPriceRupees ?? 0).toLocaleString('en-IN')} /{' '}
                          {(snap?.billingCycle || sub.billingCycle) === 'YEARLY' ? 'yr' : 'mo'}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-1">
                          Source: {snap?.source || 'ONBOARDING'}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-secondary/30 border border-border">
                        <span className="text-muted-foreground block mb-1">Lifecycle &amp; Activation</span>
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          <Badge variant="outline" className={getStatusBadgeClass(sub.status)}>
                            {sub.status}
                          </Badge>
                          {getActivationBadge(sub.activationMethod)}
                        </div>
                        {sub.lastVoucherReference && (
                          <div className="font-mono text-muted-foreground">Voucher: {sub.lastVoucherReference}</div>
                        )}
                        <div className="text-muted-foreground mt-1">
                          Period End:{' '}
                          {formatDateTimeSafe(sub.currentPeriodEnd)}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-secondary/30 border border-border">
                        <span className="text-muted-foreground block mb-1">Live Tenant Usage vs Limits</span>
                        <div>
                          Students: <strong>{usage.studentCount ?? 0}</strong> /{' '}
                          {maxStudents > 0 ? maxStudents : 'Unlimited'}
                        </div>
                        <div>
                          Hostels: <strong>{usage.hostelCount ?? 0}</strong> /{' '}
                          {maxHostels > 0 ? maxHostels : 'Unlimited'}
                        </div>
                        <div>
                          Rooms: <strong>{usage.roomCount ?? 0}</strong> /{' '}
                          {maxRooms > 0 ? maxRooms : 'Unlimited'}
                        </div>
                      </div>
                    </div>

                    {/* Scheduled Plan Change */}
                    {sub.scheduledPlanChange?.status === 'SCHEDULED' && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <strong>Scheduled Plan Change:</strong> Switching to{' '}
                          <strong>{sub.scheduledPlanChange.targetPlanName}</strong> (
                          {sub.scheduledPlanChange.targetBillingCycle ||
                            (sub.scheduledPlanChange as ScheduledPlanChange & { billingCycle?: string }).billingCycle}
                          ) at ₹{Number(sub.scheduledPlanChange.targetPriceRupees || 0).toLocaleString('en-IN')}
                        </div>
                        <span className="font-mono shrink-0">
                          Effective:{' '}
                          {formatDateTimeSafe(sub.scheduledPlanChange.effectiveDate)}
                        </span>
                      </div>
                    )}

                    {/* Payments */}
                    <div className="space-y-2">
                      <h4 className="font-bold text-foreground flex items-center gap-1.5">
                        <IndianRupee className="w-3.5 h-3.5 text-emerald-400" />
                        SaaS Payment Attempts ({inspectData.payments?.length || 0})
                      </h4>
                      {inspectData.payments?.length ? (
                        <div className="border border-border rounded-xl overflow-hidden">
                          {/* Mobile Payment Cards */}
                          <div className="sm:hidden divide-y divide-border/60">
                            {inspectData.payments.map((p: SaasPaymentRecord) => (
                              <div key={p._id} className="p-3 space-y-1.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-foreground">{p.planId?.name || 'Plan'}</span>
                                  <Badge variant="outline" className="text-[10px]">{p.status}</Badge>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono font-semibold text-foreground">
                                    ₹{Number(p.amount || 0).toLocaleString('en-IN')}
                                  </span>
                                  <span className="text-muted-foreground">{formatDateTimeSafe(p.createdAt)}</span>
                                </div>
                                <div className="text-muted-foreground font-mono text-[11px] break-all">
                                  {p.razorpayPaymentId || p.failureReason || p.orderId || '—'}
                                </div>
                              </div>
                            ))}
                          </div>
                          {/* Desktop Table */}
                          <div className="hidden sm:block overflow-x-auto">
                            <table className="w-full text-left">
                              <thead className="bg-secondary/30 text-[11px] uppercase text-muted-foreground">
                                <tr>
                                  <th className="px-3 py-2">Date</th>
                                  <th className="px-3 py-2">Plan</th>
                                  <th className="px-3 py-2">Amount</th>
                                  <th className="px-3 py-2">Status</th>
                                  <th className="px-3 py-2">Gateway / Notes</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                {inspectData.payments.map((p: SaasPaymentRecord) => (
                                  <tr key={p._id}>
                                    <td className="px-3 py-2">{formatDateTimeSafe(p.createdAt)}</td>
                                    <td className="px-3 py-2">{p.planId?.name || 'Plan'}</td>
                                    <td className="px-3 py-2 font-mono font-semibold">
                                      ₹{Number(p.amount || 0).toLocaleString('en-IN')}
                                    </td>
                                    <td className="px-3 py-2">
                                      <Badge variant="outline" className="text-[10px]">
                                        {p.status}
                                      </Badge>
                                    </td>
                                    <td className="px-3 py-2 text-muted-foreground">
                                      {p.razorpayPaymentId || p.failureReason || p.orderId || '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : (
                        <p className="text-muted-foreground">No gateway payment records recorded.</p>
                      )}
                    </div>

                    {/* Invoices & Vouchers */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <h4 className="font-bold text-foreground flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-blue-400" />
                          SaaS Invoices ({inspectData.invoices?.length || 0})
                        </h4>
                        {inspectData.invoices?.length ? (
                          <div className="space-y-1.5 max-h-40 overflow-y-auto">
                            {inspectData.invoices.map((inv: SaasInvoiceRecord) => (
                              <div
                                key={inv._id}
                                className="p-2.5 rounded-lg bg-secondary/20 border border-border flex items-center justify-between"
                              >
                                <div>
                                  <div className="font-mono font-semibold text-foreground">{inv.invoiceNumber}</div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {inv.planName} • {formatDateTimeSafe(inv.createdAt)}
                                  </div>
                                </div>
                                <div className="text-right font-mono font-bold text-emerald-400">
                                  ₹{Number(inv.amountPaidRupees ?? 0).toLocaleString('en-IN')}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-muted-foreground">No SaaS invoices generated.</p>
                        )}
                      </div>

                      <div className="space-y-2">
                        <h4 className="font-bold text-foreground flex items-center gap-1.5">
                          <Ticket className="w-3.5 h-3.5 text-purple-400" />
                          Voucher Redemptions ({inspectData.voucherRedemptions?.length || 0})
                        </h4>
                        {inspectData.voucherRedemptions?.length ? (
                          <div className="space-y-1.5 max-h-40 overflow-y-auto">
                            {inspectData.voucherRedemptions.map((vr: SaasVoucherRedemptionRecord) => (
                              <div
                                key={vr._id}
                                className="p-2.5 rounded-lg bg-secondary/20 border border-border flex items-center justify-between"
                              >
                                <div>
                                  <div className="font-semibold text-foreground">
                                    {vr.voucherId?.name || 'Voucher'} ({vr.voucherId?.reference})
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {vr.planId?.name} ({vr.billingCycle})
                                  </div>
                                </div>
                                <div className="font-mono font-semibold text-foreground">
                                  ₹{Number(vr.finalPayableRupees ?? 0).toLocaleString('en-IN')}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-muted-foreground">No voucher redemptions recorded.</p>
                        )}
                      </div>
                    </div>

                    {/* Lifecycle History */}
                    {((sub.history?.length ?? 0) > 0 || (sub.subscriptionHistory?.length ?? 0) > 0) && (
                      <div className="space-y-2">
                        <h4 className="font-bold text-foreground flex items-center gap-1.5">
                          <History className="w-3.5 h-3.5 text-amber-400" />
                          Subscription Lifecycle Audit Trail
                        </h4>
                        <div className="space-y-1.5 max-h-44 overflow-y-auto border border-border rounded-xl p-2.5 bg-secondary/10">
                          {[...(sub.history || sub.subscriptionHistory || [])].reverse().map((h, idx: number) => (
                            <div key={idx} className="flex items-start justify-between gap-2 pb-1.5 border-b border-border/40 last:border-b-0 last:pb-0">
                              <div>
                                <span className="font-semibold text-foreground">{h.eventType || h.action}</span>
                                <span className="text-muted-foreground ml-1.5">
                                  ({h.toPlanName || h.fromPlanName || 'Plan'} • {h.toStatus})
                                </span>
                                {(h.notes || h.reason) && (
                                  <div className="text-[11px] text-muted-foreground">{h.notes || h.reason}</div>
                                )}
                              </div>
                              <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                                {formatDateTimeSafe(h.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}
    </div>
  );
}
