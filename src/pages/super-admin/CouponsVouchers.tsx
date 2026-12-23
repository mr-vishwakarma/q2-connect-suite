import React, { useState, useEffect, useCallback } from 'react';
import {
  voucherService,
  Voucher,
  VoucherType,
  CreateVoucherPayload,
  CreateVoucherResponse,
  VoucherRedemptionItem,
} from '@/services/api/voucher.service';
import { billingService, SaaSPlan } from '@/services/api/billing.service';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import {
  Ticket,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Clock,
  ShieldAlert,
  Copy,
  Download,
  Eye,
  PauseCircle,
  PlayCircle,
  XCircle,
  IndianRupee,
  Calendar,
  Building2,
  Loader2,
  Lock,
  Key,
  ShieldCheck,
  RefreshCw,
  FileText,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'react-toastify';
import { api } from '@/lib/api';
import { useDebounce } from '@/hooks/useDebounce';
import { getErrorMessage } from '@/utils/errorHandling';

function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { name?: string; code?: string };
  return err.name === 'CanceledError' || err.name === 'AbortError' || err.code === 'ERR_CANCELED';
}

export default function CouponsVouchers() {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [plans, setPlans] = useState<SaaSPlan[]>([]);
  const [organizations, setOrganizations] = useState<{ _id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [activeTab, setActiveTab] = useState('vouchers');

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [voucherTypeFilter, setVoucherTypeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [page, setPage] = useState(1);

  // Redemptions Report State
  const [redemptions, setRedemptions] = useState<VoucherRedemptionItem[]>([]);
  const [redemptionsLoading, setRedemptionsLoading] = useState(false);
  const [redemptionsError, setRedemptionsError] = useState<string | null>(null);
  const [redemptionsTotal, setRedemptionsTotal] = useState(0);

  // Create Voucher Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);
  const [formData, setFormData] = useState<CreateVoucherPayload>({
    name: '',
    description: '',
    voucherType: 'DISCOUNT',
    discountAmountRupees: 2000,
    activationDurationDays: null,
    trialDaysGranted: 14,
    eligiblePlans: [],
    eligibleBillingIntervals: ['MONTHLY', 'YEARLY'],
    validFrom: new Date().toISOString().slice(0, 16),
    expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 16),
    globalRedemptionLimit: 1,
    maxRedemptionsPerOrg: 1,
    scope: 'GLOBAL',
    restrictedToOrgIds: [],
    subscriptionEligibility: 'ALL',
    discountDurationCycles: 1,
    minSubscriptionAmountRupees: 0,
    internalNotes: '',
  });

  // One-Time Credentials Modal State
  const [credentialsModal, setCredentialsModal] = useState<CreateVoucherResponse | null>(null);

  // View Details Modal State
  const [selectedVoucherDetails, setSelectedVoucherDetails] = useState<(Voucher & { redemptions: VoucherRedemptionItem[] }) | null>(null);
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);

  // Fetch Vouchers List
  const fetchVouchers = useCallback(async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      setLoadError(null);
      const params: {
        page: number;
        limit: number;
        status?: string;
        voucherType?: string;
        search?: string;
      } = { page, limit: 20 };
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (voucherTypeFilter !== 'ALL') params.voucherType = voucherTypeFilter;
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();

      const res = await api.get<{
        data?: Voucher[];
        pagination?: { total?: number };
      }>('/super-admin/vouchers', { params, signal });
      if (signal?.aborted) return;
      const response = res.data;
      setVouchers(response?.data || []);
      setTotalCount(response?.pagination?.total || 0);
    } catch (err: unknown) {
      if (isAbortError(err) || signal?.aborted) return;
      console.error('Error fetching vouchers:', err);
      const message = getErrorMessage(err, 'Failed to load vouchers');
      setLoadError(message);
      toast.error(message);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [page, statusFilter, voucherTypeFilter, debouncedSearch]);

  // Fetch Redemptions Report
  const fetchRedemptions = useCallback(async (signal?: AbortSignal) => {
    try {
      setRedemptionsLoading(true);
      setRedemptionsError(null);
      const res = await api.get<{
        data?: VoucherRedemptionItem[];
        pagination?: { total?: number };
      }>('/super-admin/vouchers/reports/redemptions', {
        params: { limit: 50 },
        signal,
      });
      if (signal?.aborted) return;
      const response = res.data;
      setRedemptions(response?.data || []);
      setRedemptionsTotal(response?.pagination?.total || 0);
    } catch (err: unknown) {
      if (isAbortError(err) || signal?.aborted) return;
      console.error('Error fetching redemptions report:', err);
      const message = getErrorMessage(err, 'Failed to load redemptions report');
      setRedemptionsError(message);
      toast.error(message);
    } finally {
      if (!signal?.aborted) {
        setRedemptionsLoading(false);
      }
    }
  }, []);

  // Fetch Plans & Orgs for Form Selectors
  useEffect(() => {
    const controller = new AbortController();
    const fetchMetadata = async () => {
      try {
        const [plansRes, orgsRes] = await Promise.all([
          api.get('/super-admin/plans', { signal: controller.signal }).catch((err) => {
            if (isAbortError(err)) throw err;
            return { data: { data: [] } };
          }),
          api.get('/super-admin/organizations?limit=100', { signal: controller.signal }).catch((err) => {
            if (isAbortError(err)) throw err;
            return { data: { data: [] } };
          }),
        ]);
        if (controller.signal.aborted) return;
        const plansList = Array.isArray(plansRes.data?.data) ? plansRes.data.data : await billingService.getPlans().catch(() => []);
        if (controller.signal.aborted) return;
        const rawOrgs = orgsRes.data?.data;
        const orgsList = Array.isArray(rawOrgs)
          ? rawOrgs
          : Array.isArray(rawOrgs?.organizations)
          ? rawOrgs.organizations
          : [];
        setPlans(plansList);
        setOrganizations(orgsList);
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted) return;
        console.warn('Metadata fetch notice:', err);
      }
    };
    void fetchMetadata();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter, voucherTypeFilter]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchVouchers(controller.signal);
    return () => controller.abort();
  }, [fetchVouchers]);

  useEffect(() => {
    if (activeTab !== 'redemptions') return;
    const controller = new AbortController();
    void fetchRedemptions(controller.signal);
    return () => controller.abort();
  }, [activeTab, fetchRedemptions]);

  // Handle Create Voucher Submission
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Please enter a voucher name');
      return;
    }
    const vType = formData.voucherType || 'DISCOUNT';
    if (vType === 'DISCOUNT' && Number(formData.discountAmountRupees) <= 0) {
      toast.error('Discount amount must be greater than ₹0');
      return;
    }
    if (vType === 'TRIAL' && (!formData.trialDaysGranted || Number(formData.trialDaysGranted) < 1)) {
      toast.error('Trial days granted must be at least 1 day');
      return;
    }
    if (new Date(formData.expiresAt) <= new Date(formData.validFrom || Date.now())) {
      toast.error('Expiry date must be after validity start date');
      return;
    }

    const payload: CreateVoucherPayload = {
      ...formData,
      voucherType: vType,
      discountAmountRupees: vType === 'DISCOUNT' ? Number(formData.discountAmountRupees) : 0,
      activationDurationDays:
        vType === 'ACTIVATION' && formData.activationDurationDays
          ? Number(formData.activationDurationDays)
          : null,
      trialDaysGranted: vType === 'TRIAL' ? Number(formData.trialDaysGranted || 14) : null,
    };

    try {
      setIsSubmittingCreate(true);
      const result = await voucherService.createVoucher(payload);
      setIsCreateOpen(false);
      setCredentialsModal(result);
      toast.success('Voucher created successfully! Secure credentials now.');
      fetchVouchers();
    } catch (err: unknown) {
      console.error('Create voucher error:', err);
      toast.error(getErrorMessage(err, 'Failed to create voucher'));
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  // Status Change (Activate, Suspend, Revoke)
  const handleStatusChange = async (voucherId: string, targetStatus: 'ACTIVE' | 'SUSPENDED' | 'REVOKED') => {
    const confirmMsg =
      targetStatus === 'REVOKED'
        ? 'Are you sure you want to PERMANENTLY REVOKE this voucher? It cannot be redeemed again.'
        : `Change voucher status to ${targetStatus}?`;

    if (!window.confirm(confirmMsg)) return;

    try {
      await voucherService.updateVoucherStatus(voucherId, targetStatus);
      toast.success(`Voucher status updated to ${targetStatus}`);
      fetchVouchers();
      if (selectedVoucherDetails?._id === voucherId) {
        setSelectedVoucherDetails((prev) => (prev ? { ...prev, status: targetStatus } : null));
      }
    } catch (err: unknown) {
      console.error('Status change error:', err);
      toast.error(getErrorMessage(err, 'Failed to update voucher status'));
    }
  };

  // View Voucher Details
  const handleViewDetails = async (id: string) => {
    try {
      setIsDetailsLoading(true);
      const details = await voucherService.getVoucherById(id);
      setSelectedVoucherDetails(details);
    } catch (err: unknown) {
      console.error('Fetch details error:', err);
      toast.error('Failed to load voucher details');
    } finally {
      setIsDetailsLoading(false);
    }
  };

  // Copy to clipboard helper
  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard!`);
  };

  // Download Credentials as Safe File
  const downloadCredentials = () => {
    if (!credentialsModal) return;
    const vType = credentialsModal.voucher.voucherType || 'DISCOUNT';
    const benefitText =
      vType === 'ACTIVATION'
        ? credentialsModal.voucher.activationDurationDays
          ? `Direct Activation (${credentialsModal.voucher.activationDurationDays} days)`
          : `Direct Plan Activation`
        : vType === 'TRIAL'
        ? `${credentialsModal.voucher.trialDaysGranted || 14}-Day Trial Grant`
        : `₹${credentialsModal.voucher.discountAmountRupees.toLocaleString('en-IN')} Discount`;

    const content = `================================================
HOSTELIQ — SECURE VOUCHER CREDENTIALS
================================================
Voucher Name: ${credentialsModal.voucher.name}
Reference ID: ${credentialsModal.voucher.reference}
Voucher Type: ${vType}
Benefit:      ${benefitText}
Expiry Date:  ${new Date(credentialsModal.voucher.expiresAt).toLocaleString('en-IN')}

VOUCHER CODE: ${credentialsModal.credentials.code}
SECRET PIN:   ${credentialsModal.credentials.pin}

IMPORTANT NOTICE:
This is the ONLY time these credentials will be shown.
The secret PIN is hashed on the server and CANNOT be recovered.
Distribute directly to the authorized organization administrator.
================================================`;

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${credentialsModal.voucher.reference}_credentials.txt`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Credentials downloaded securely');
  };

  const getStatusBadge = (status: string, effectiveStatus?: string) => {
    const active = effectiveStatus || status;
    switch (active) {
      case 'ACTIVE':
        return <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30">Active</Badge>;
      case 'DRAFT':
        return <Badge className="bg-zinc-500/20 text-zinc-400 border-zinc-500/30">Draft</Badge>;
      case 'SUSPENDED':
        return <Badge className="bg-amber-500/20 text-amber-400 border-amber-500/30">Suspended</Badge>;
      case 'EXPIRED':
        return <Badge className="bg-orange-500/20 text-orange-400 border-orange-500/30">Expired</Badge>;
      case 'EXHAUSTED':
        return <Badge className="bg-purple-500/20 text-purple-400 border-purple-500/30">Exhausted</Badge>;
      case 'REVOKED':
        return <Badge variant="destructive">Revoked</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getVoucherTypeBadge = (voucherType?: VoucherType | string) => {
    const type = voucherType || 'DISCOUNT';
    return (
      <Badge
        variant="outline"
        className={`text-[10px] font-mono ${
          type === 'ACTIVATION'
            ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
            : type === 'TRIAL'
            ? 'border-blue-500/40 text-blue-400 bg-blue-500/10'
            : 'border-amber-500/40 text-amber-400 bg-amber-500/10'
        }`}
      >
        {type}
      </Badge>
    );
  };

  const formatVoucherBenefit = (voucher: {
    voucherType?: VoucherType | string;
    discountAmountRupees?: number;
    activationDurationDays?: number | null;
    trialDaysGranted?: number | null;
  }) => {
    if (voucher.voucherType === 'ACTIVATION') {
      return voucher.activationDurationDays
        ? `${voucher.activationDurationDays}d Direct Activation`
        : 'Full Plan Activation';
    }
    if (voucher.voucherType === 'TRIAL') {
      return `${voucher.trialDaysGranted || 14}-Day Trial Grant`;
    }
    return `₹${(voucher.discountAmountRupees || 0).toLocaleString('en-IN')} Off`;
  };

  // Metrics computation
  const activeCount = vouchers.filter((v) => (v.effectiveStatus || v.status) === 'ACTIVE').length;
  const totalRedeemedCount = vouchers.reduce((acc, v) => acc + (v.currentRedemptionCount || 0), 0);
  const totalDiscountGranted = vouchers.reduce(
    (acc, v) => acc + (v.currentRedemptionCount || 0) * (v.discountAmountRupees || 0),
    0
  );

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Ticket className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Coupons & Subscription Vouchers
              </h1>
              <p className="text-sm text-muted-foreground">
                Issue, configure, audit, and monitor SaaS subscription discounts with separate secret PIN verification.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full sm:w-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchVouchers()}
            disabled={loading}
            className="flex-1 sm:flex-none min-h-[42px] sm:min-h-0 sm:h-10"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          <Button
            onClick={() => setIsCreateOpen(true)}
            className="flex-1 sm:flex-none min-h-[42px] sm:min-h-0 sm:h-10 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-md"
          >
            <Plus className="w-4 h-4 mr-2" />
            Create Voucher
          </Button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Total Campaigns
              </p>
              <h3 className="text-2xl font-bold text-foreground mt-1">{totalCount}</h3>
              <p className="text-xs text-muted-foreground mt-1">Configured voucher records</p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-blue-500/10 text-blue-500 border border-blue-500/20 flex items-center justify-center">
              <Ticket className="w-6 h-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Active Vouchers
              </p>
              <h3 className="text-2xl font-bold text-emerald-500 mt-1">{activeCount}</h3>
              <p className="text-xs text-muted-foreground mt-1">Currently eligible for checkout</p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center">
              <PlayCircle className="w-6 h-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Total Redemptions
              </p>
              <h3 className="text-2xl font-bold text-purple-500 mt-1">{totalRedeemedCount}</h3>
              <p className="text-xs text-muted-foreground mt-1">Successful tenant activations</p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-purple-500/10 text-purple-500 border border-purple-500/20 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card border-border shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Total Discount Granted
              </p>
              <h3 className="text-2xl font-bold text-primary mt-1 flex items-center">
                <IndianRupee className="w-5 h-5 mr-0.5 inline" />
                {totalDiscountGranted.toLocaleString('en-IN')}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">Direct SaaS fee savings</p>
            </div>
            <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Tabs: Vouchers List vs Redemptions Report */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <TabsList className="bg-muted/60 p-1 rounded-xl w-full sm:w-auto grid grid-cols-2 sm:inline-flex h-auto">
            <TabsTrigger value="vouchers" className="rounded-lg data-[state=active]:bg-card py-2 text-xs sm:text-sm">
              <Ticket className="w-4 h-4 mr-1.5 shrink-0" />
              <span className="truncate">Campaigns ({totalCount})</span>
            </TabsTrigger>
            <TabsTrigger value="redemptions" className="rounded-lg data-[state=active]:bg-card py-2 text-xs sm:text-sm">
              <FileText className="w-4 h-4 mr-1.5 shrink-0" />
              <span className="truncate">Redemptions ({redemptionsTotal})</span>
            </TabsTrigger>
          </TabsList>

          {activeTab === 'vouchers' && (
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
              <div className="relative col-span-2 sm:w-64">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search name, code, ref..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-10 sm:h-9 text-xs w-full"
                />
              </div>

              <select
                aria-label="Filter vouchers by type"
                value={voucherTypeFilter}
                onChange={(e) => setVoucherTypeFilter(e.target.value)}
                className="w-full sm:w-auto h-10 sm:h-9 px-3 text-xs rounded-lg border border-input bg-card text-foreground"
              >
                <option value="ALL">All Types</option>
                <option value="DISCOUNT">Discount Coupon</option>
                <option value="ACTIVATION">Plan Activation</option>
                <option value="TRIAL">Trial Grant</option>
              </select>

              <select
                aria-label="Filter vouchers by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full sm:w-auto h-10 sm:h-9 px-3 text-xs rounded-lg border border-input bg-card text-foreground"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="EXPIRED">Expired</option>
                <option value="EXHAUSTED">Exhausted</option>
                <option value="REVOKED">Revoked</option>
              </select>
            </div>
          )}
        </div>

        {/* Tab 1: Vouchers Table */}
        <TabsContent value="vouchers" className="space-y-4 m-0">
          <Card className="bg-card border-border shadow-sm">
            <CardContent className="p-0">
              {loading ? (
                <div className="flex items-center justify-center min-h-[300px]">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              ) : loadError ? (
                <div className="text-center py-12 px-4 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-destructive/10 mx-auto flex items-center justify-center text-destructive">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <h4 className="text-base font-semibold text-foreground">Unable to Load Vouchers</h4>
                  <p className="text-sm text-muted-foreground max-w-sm mx-auto">{loadError}</p>
                  <Button onClick={() => fetchVouchers()} variant="outline" size="sm">
                    <RefreshCw className="w-4 h-4 mr-1.5" /> Retry
                  </Button>
                </div>
              ) : vouchers.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-muted/40 mx-auto flex items-center justify-center text-muted-foreground">
                    <Ticket className="w-6 h-6" />
                  </div>
                  <h4 className="text-base font-semibold text-foreground">No Vouchers Found</h4>
                  <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                    {searchQuery || statusFilter !== 'ALL'
                      ? 'No vouchers match your filter criteria. Try resetting filters.'
                      : 'Create your first subscription coupon or promotional voucher to get started.'}
                  </p>
                  <Button onClick={() => setIsCreateOpen(true)} size="sm">
                    <Plus className="w-4 h-4 mr-1.5" /> Create Voucher
                  </Button>
                </div>
              ) : (
                <>
                  {/* Mobile & Tablet Card View */}
                  <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-4 md:p-4 divide-border/60">
                    {vouchers.map((v) => {
                      const effectiveStatus = v.effectiveStatus || v.status;
                      return (
                        <div key={v._id} className="p-4 md:rounded-xl md:border md:border-border/60 md:bg-secondary/10 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground text-sm break-words">{v.name}</p>
                              <span className="font-mono text-[11px] text-muted-foreground block break-all">
                                {v.reference}
                              </span>
                            </div>
                            <div className="shrink-0">
                              {getStatusBadge(v.status, effectiveStatus)}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-muted/50 border border-border">
                              {v.codeMasked}
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Badge
                                variant="outline"
                                className={`text-[10px] font-mono ${
                                  v.voucherType === 'ACTIVATION'
                                    ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
                                    : v.voucherType === 'TRIAL'
                                    ? 'border-blue-500/40 text-blue-400 bg-blue-500/10'
                                    : 'border-amber-500/40 text-amber-400 bg-amber-500/10'
                                }`}
                              >
                                {v.voucherType || 'DISCOUNT'}
                              </Badge>
                              <Badge variant="outline" className="text-[10px] font-normal">
                                {v.scope === 'GLOBAL' ? 'Global' : 'Restricted'}
                              </Badge>
                            </div>
                          </div>

                          <div className="text-xs space-y-1">
                            <div className="font-bold text-foreground">
                              {v.voucherType === 'ACTIVATION'
                                ? v.activationDurationDays
                                  ? `${v.activationDurationDays}d Direct Activation`
                                  : 'Full Plan Activation'
                                : v.voucherType === 'TRIAL'
                                ? `${v.trialDaysGranted || 14}-Day Trial Grant`
                                : `₹${(v.discountAmountRupees || 0).toLocaleString('en-IN')} Off`}
                            </div>
                            <p className="text-muted-foreground break-words">
                              Plans:{' '}
                              <span className="text-foreground font-medium">
                                {v.eligiblePlans && v.eligiblePlans.length > 0
                                  ? v.eligiblePlans.map((p) => p.name).join(', ')
                                  : 'All Active Plans'}
                              </span>
                            </p>
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {v.eligibleBillingIntervals?.length ? (
                                v.eligibleBillingIntervals.map((interval) => (
                                  <Badge key={interval} variant="outline" className="text-[10px] py-0 px-1.5">
                                    {interval}
                                  </Badge>
                                ))
                              ) : (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                  ALL CYCLES
                                </Badge>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-border/40">
                            <div>
                              <span className="text-[11px] text-muted-foreground block">Validity</span>
                              <span className="text-foreground font-medium">
                                {format(parseISO(v.validFrom), 'dd MMM')} – {format(parseISO(v.expiresAt), 'dd MMM yyyy')}
                              </span>
                            </div>
                            <div>
                              <span className="text-[11px] text-muted-foreground block">
                                Redemptions ({v.currentRedemptionCount}/{v.globalRedemptionLimit})
                              </span>
                              <div className="w-full bg-muted/50 h-1.5 rounded-full overflow-hidden mt-1.5">
                                <div
                                  className="bg-primary h-full rounded-full"
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      (v.currentRedemptionCount / v.globalRedemptionLimit) * 100
                                    )}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="flex-1 min-h-[38px]"
                              onClick={() => handleViewDetails(v._id)}
                            >
                              <Eye className="w-3.5 h-3.5 mr-1.5" /> Details
                            </Button>
                            {effectiveStatus === 'SUSPENDED' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="min-h-[38px] text-emerald-400 border-emerald-500/30"
                                onClick={() => handleStatusChange(v._id, 'ACTIVE')}
                              >
                                <PlayCircle className="w-3.5 h-3.5 mr-1" /> Activate
                              </Button>
                            )}
                            {effectiveStatus === 'ACTIVE' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="min-h-[38px] text-amber-400 border-amber-500/30"
                                onClick={() => handleStatusChange(v._id, 'SUSPENDED')}
                              >
                                <PauseCircle className="w-3.5 h-3.5 mr-1" /> Suspend
                              </Button>
                            )}
                            {effectiveStatus !== 'REVOKED' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="min-h-[38px] text-rose-500 border-rose-500/30"
                                onClick={() => handleStatusChange(v._id, 'REVOKED')}
                              >
                                <XCircle className="w-3.5 h-3.5 mr-1" /> Revoke
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table View */}
                  <div className="hidden lg:block overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-border hover:bg-transparent">
                          <TableHead className="font-semibold text-foreground">Voucher & Ref</TableHead>
                        <TableHead className="font-semibold text-foreground">Masked Code</TableHead>
                        <TableHead className="font-semibold text-foreground">Type & Benefit</TableHead>
                        <TableHead className="font-semibold text-foreground">Plans & Intervals</TableHead>
                        <TableHead className="font-semibold text-foreground">Validity Period</TableHead>
                        <TableHead className="font-semibold text-foreground">Redemptions</TableHead>
                        <TableHead className="font-semibold text-foreground">Scope</TableHead>
                        <TableHead className="font-semibold text-foreground">Status</TableHead>
                        <TableHead className="text-right font-semibold text-foreground">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {vouchers.map((v) => {
                        const effectiveStatus = v.effectiveStatus || v.status;
                        return (
                          <TableRow key={v._id} className="border-border hover:bg-muted/30">
                            <TableCell>
                              <div>
                                <p className="font-semibold text-foreground text-sm">{v.name}</p>
                                <span className="font-mono text-[11px] text-muted-foreground">
                                  {v.reference}
                                </span>
                              </div>
                            </TableCell>

                            <TableCell>
                              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-muted/50 border border-border">
                                {v.codeMasked}
                              </span>
                            </TableCell>

                            <TableCell>
                              <div className="space-y-1">
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] font-mono ${
                                    v.voucherType === 'ACTIVATION'
                                      ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
                                      : v.voucherType === 'TRIAL'
                                      ? 'border-blue-500/40 text-blue-400 bg-blue-500/10'
                                      : 'border-amber-500/40 text-amber-400 bg-amber-500/10'
                                  }`}
                                >
                                  {v.voucherType || 'DISCOUNT'}
                                </Badge>
                                <div className="font-bold text-foreground text-xs">
                                  {v.voucherType === 'ACTIVATION'
                                    ? v.activationDurationDays
                                      ? `${v.activationDurationDays}d Direct Activation`
                                      : 'Full Plan Activation'
                                    : v.voucherType === 'TRIAL'
                                    ? `${v.trialDaysGranted || 14}-Day Trial Grant`
                                    : `₹${(v.discountAmountRupees || 0).toLocaleString('en-IN')} Off`}
                                </div>
                              </div>
                            </TableCell>

                            <TableCell>
                              <div className="space-y-1">
                                <p className="text-xs text-foreground font-medium">
                                  {v.eligiblePlans && v.eligiblePlans.length > 0
                                    ? v.eligiblePlans.map((p) => p.name).join(', ')
                                    : 'All Active Plans'}
                                </p>
                                <div className="flex gap-1">
                                  {v.eligibleBillingIntervals?.length ? (
                                    v.eligibleBillingIntervals.map((interval) => (
                                      <Badge key={interval} variant="outline" className="text-[10px] py-0 px-1.5">
                                        {interval}
                                      </Badge>
                                    ))
                                  ) : (
                                    <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                      ALL CYCLES
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </TableCell>

                            <TableCell>
                              <div className="text-xs space-y-0.5">
                                <p className="text-muted-foreground">
                                  Until {format(parseISO(v.expiresAt), 'dd MMM yyyy')}
                                </p>
                                <span className="text-[10px] text-muted-foreground/80">
                                  From {format(parseISO(v.validFrom), 'dd MMM yyyy')}
                                </span>
                              </div>
                            </TableCell>

                            <TableCell>
                              <div className="space-y-1">
                                <span className="text-xs font-semibold text-foreground">
                                  {v.currentRedemptionCount} / {v.globalRedemptionLimit}
                                </span>
                                <div className="w-20 bg-muted/50 h-1.5 rounded-full overflow-hidden">
                                  <div
                                    className="bg-primary h-full rounded-full"
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        (v.currentRedemptionCount / v.globalRedemptionLimit) * 100
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            </TableCell>

                            <TableCell>
                              <Badge variant="outline" className="text-[11px] font-normal">
                                {v.scope === 'GLOBAL' ? 'Global' : 'Restricted'}
                              </Badge>
                            </TableCell>

                            <TableCell>
                              {getStatusBadge(v.status, effectiveStatus)}
                            </TableCell>

                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8 w-8 p-0"
                                  title="View Details & Redemptions"
                                  onClick={() => handleViewDetails(v._id)}
                                >
                                  <Eye className="w-4 h-4 text-muted-foreground hover:text-foreground" />
                                </Button>

                                {effectiveStatus === 'SUSPENDED' && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 w-8 p-0 text-emerald-400 hover:text-emerald-300"
                                    title="Reactivate Voucher"
                                    onClick={() => handleStatusChange(v._id, 'ACTIVE')}
                                  >
                                    <PlayCircle className="w-4 h-4" />
                                  </Button>
                                )}

                                {effectiveStatus === 'ACTIVE' && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 w-8 p-0 text-amber-400 hover:text-amber-300"
                                    title="Suspend Voucher"
                                    onClick={() => handleStatusChange(v._id, 'SUSPENDED')}
                                  >
                                    <PauseCircle className="w-4 h-4" />
                                  </Button>
                                )}

                                {effectiveStatus !== 'REVOKED' && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 w-8 p-0 text-rose-500 hover:text-rose-400"
                                    title="Revoke Voucher Permanently"
                                    onClick={() => handleStatusChange(v._id, 'REVOKED')}
                                  >
                                    <XCircle className="w-4 h-4" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Redemptions Report Table */}
        <TabsContent value="redemptions" className="space-y-4 m-0">
          <Card className="bg-card border-border shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-bold">Historical Voucher Redemptions</CardTitle>
              <CardDescription>
                Authoritative record of all successful coupon activations and discount settlements.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {redemptionsLoading ? (
                <div className="flex items-center justify-center min-h-[250px]">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              ) : redemptionsError ? (
                <div className="text-center py-12 px-4 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-destructive/10 mx-auto flex items-center justify-center text-destructive">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <h4 className="text-base font-semibold text-foreground">Unable to Load Redemptions</h4>
                  <p className="text-sm text-muted-foreground max-w-sm mx-auto">{redemptionsError}</p>
                  <Button onClick={() => fetchRedemptions()} variant="outline" size="sm">
                    <RefreshCw className="w-4 h-4 mr-1.5" /> Retry
                  </Button>
                </div>
              ) : redemptions.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground text-sm">
                  No redemptions recorded yet.
                </div>
              ) : (
                <>
                  {/* Mobile & Tablet Card View */}
                  <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-4 md:p-4 divide-border/60">
                    {redemptions.map((r) => (
                      <div key={r._id} className="p-4 md:rounded-xl md:border md:border-border/60 md:bg-secondary/10 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground break-words">{r.voucherId?.name}</p>
                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                              <span className="font-mono text-[10px] text-muted-foreground">
                                {r.voucherId?.reference}
                              </span>
                              {getVoucherTypeBadge(r.voucherId?.voucherType)}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            {r.finalPayableRupees === 0 ? (
                              <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 text-[10px]">
                                ₹0 ({r.voucherId?.voucherType === 'TRIAL' ? 'Trial' : 'Activated'})
                              </Badge>
                            ) : (
                              <span className="font-bold text-foreground">
                                ₹{(r.finalPayableRupees ?? 0).toLocaleString('en-IN')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="font-medium text-foreground">
                          {r.organizationId?.name || 'Organization'} &bull;{' '}
                          <span className="text-muted-foreground">
                            {r.planId?.name || 'Assigned Plan'} ({r.billingCycle})
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span>Orig: ₹{(r.originalAmountRupees ?? 0).toLocaleString('en-IN')}</span>
                          <span className="font-semibold text-emerald-400">
                            {r.voucherId?.voucherType === 'TRIAL'
                              ? `${r.voucherId?.trialDaysGranted || 14}d Trial`
                              : r.voucherId?.voucherType === 'ACTIVATION'
                              ? '100% Activation'
                              : `-₹${(r.discountAmountRupees ?? 0).toLocaleString('en-IN')}`}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/40 text-[11px] text-muted-foreground">
                          <span className="font-mono">{r.invoiceId?.invoiceNumber || '—'}</span>
                          <span>
                            {r.redeemedAt ? format(parseISO(r.redeemedAt), 'dd MMM yyyy HH:mm') : '—'} •{' '}
                            {r.redeemedBy?.name || r.redeemedBy?.email || 'Admin'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table View */}
                  <div className="hidden lg:block overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="border-border hover:bg-transparent">
                          <TableHead className="font-semibold text-foreground">Voucher</TableHead>
                        <TableHead className="font-semibold text-foreground">Organization</TableHead>
                        <TableHead className="font-semibold text-foreground">Plan & Interval</TableHead>
                        <TableHead className="font-semibold text-foreground">Original Price</TableHead>
                        <TableHead className="font-semibold text-foreground">Discount</TableHead>
                        <TableHead className="font-semibold text-foreground">Final Payable</TableHead>
                        <TableHead className="font-semibold text-foreground">Invoice #</TableHead>
                        <TableHead className="font-semibold text-foreground">Redeemed At</TableHead>
                        <TableHead className="font-semibold text-foreground">Redeemed By</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {redemptions.map((r) => (
                        <TableRow key={r._id} className="border-border hover:bg-muted/30">
                          <TableCell>
                            <div>
                              <p className="font-semibold text-foreground text-xs">{r.voucherId?.name}</p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="font-mono text-[10px] text-muted-foreground">
                                  {r.voucherId?.reference}
                                </span>
                                {getVoucherTypeBadge(r.voucherId?.voucherType)}
                              </div>
                            </div>
                          </TableCell>

                          <TableCell>
                            <span className="font-medium text-foreground text-xs">
                              {r.organizationId?.name || 'Organization'}
                            </span>
                          </TableCell>

                          <TableCell>
                            <span className="text-xs text-foreground font-medium">
                              {r.planId?.name || 'Assigned Plan'} ({r.billingCycle})
                            </span>
                          </TableCell>

                          <TableCell>
                            <span className="text-xs text-muted-foreground">
                              ₹{(r.originalAmountRupees ?? 0).toLocaleString('en-IN')}
                            </span>
                          </TableCell>

                          <TableCell>
                            <span className="text-xs font-semibold text-emerald-400">
                              {r.voucherId?.voucherType === 'TRIAL'
                                ? `${r.voucherId?.trialDaysGranted || 14}d Trial`
                                : r.voucherId?.voucherType === 'ACTIVATION'
                                ? '100% Activation'
                                : `-₹${(r.discountAmountRupees ?? 0).toLocaleString('en-IN')}`}
                            </span>
                          </TableCell>

                          <TableCell>
                            <span className="text-xs font-bold text-foreground">
                              {r.finalPayableRupees === 0 ? (
                                <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 text-[10px]">
                                  ₹0 ({r.voucherId?.voucherType === 'TRIAL' ? 'Trial' : 'Activated'})
                                </Badge>
                              ) : (
                                `₹${(r.finalPayableRupees ?? 0).toLocaleString('en-IN')}`
                              )}
                            </span>
                          </TableCell>

                          <TableCell>
                            <span className="font-mono text-xs text-muted-foreground">
                              {r.invoiceId?.invoiceNumber || '—'}
                            </span>
                          </TableCell>

                          <TableCell>
                            <span className="text-xs text-muted-foreground">
                              {r.redeemedAt ? format(parseISO(r.redeemedAt), 'dd MMM yyyy HH:mm') : '—'}
                            </span>
                          </TableCell>

                          <TableCell>
                            <span className="text-xs text-muted-foreground">
                              {r.redeemedBy?.name || r.redeemedBy?.email || 'Admin'}
                            </span>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* MODAL 1: Create Voucher Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:w-full sm:max-w-[650px] max-h-[90dvh] overflow-y-auto bg-card border-border rounded-2xl p-4 sm:p-6 shadow-2xl animate-fade-in">
          <DialogHeader>
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mb-1">
              <Ticket className="w-5 h-5" />
            </div>
            <DialogTitle className="text-lg sm:text-xl font-bold text-foreground">Create Subscription Voucher</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Configure a secure voucher granting a fixed INR discount, direct plan activation, or free trial extension.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold">Voucher Type *</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { value: 'DISCOUNT', label: 'INR Discount', desc: 'Deduct ₹ off plan price' },
                    { value: 'ACTIVATION', label: 'Direct Activation', desc: '100% covered activation' },
                    { value: 'TRIAL', label: 'Trial Grant', desc: 'Activate N-day free trial' },
                  ].map((opt) => {
                    const active = (formData.voucherType || 'DISCOUNT') === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setFormData({ ...formData, voucherType: opt.value as VoucherType })}
                        className={`text-left p-2.5 rounded-xl border text-xs transition-colors ${
                          active
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        <div className="font-semibold">{opt.label}</div>
                        <div className="text-[10px] opacity-80 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold">Voucher / Campaign Name *</Label>
                <Input
                  required
                  placeholder={
                    formData.voucherType === 'ACTIVATION'
                      ? 'e.g. Partner 1-Year Complimentary Activation'
                      : formData.voucherType === 'TRIAL'
                      ? 'e.g. Extended 30-Day Launch Trial'
                      : 'e.g. Hosteliq Launch Special ₹2,000'
                  }
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold">Internal Description</Label>
                <Textarea
                  rows={2}
                  placeholder="Administrative purpose or promotional campaign notes"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="text-xs"
                />
              </div>

              {(formData.voucherType || 'DISCOUNT') === 'DISCOUNT' && (
                <>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Fixed Discount Amount (₹) *</Label>
                    <Input
                      type="number"
                      required
                      min="1"
                      step="1"
                      value={formData.discountAmountRupees}
                      onChange={(e) => setFormData({ ...formData, discountAmountRupees: Number(e.target.value) })}
                      className="h-9 text-xs font-mono font-bold"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Discount Duration (Billing Cycles)</Label>
                    <Input
                      type="number"
                      min="1"
                      step="1"
                      value={formData.discountDurationCycles}
                      onChange={(e) => setFormData({ ...formData, discountDurationCycles: Number(e.target.value) })}
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                </>
              )}

              {formData.voucherType === 'ACTIVATION' && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-semibold">
                    Custom Activation Duration (Days — leave blank to use selected billing cycle)
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    placeholder="Optional (e.g. 30 for 30 days, or blank for full monthly/yearly cycle)"
                    value={formData.activationDurationDays ?? ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        activationDurationDays: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="h-9 text-xs font-mono"
                  />
                </div>
              )}

              {formData.voucherType === 'TRIAL' && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-semibold">Trial Days Granted *</Label>
                  <Input
                    type="number"
                    required
                    min="1"
                    max="365"
                    step="1"
                    value={formData.trialDaysGranted ?? 14}
                    onChange={(e) => setFormData({ ...formData, trialDaysGranted: Number(e.target.value) })}
                    className="h-9 text-xs font-mono font-bold"
                  />
                  <span className="text-[10px] text-muted-foreground">
                    Activates tenant subscription in TRIAL status without creating a paid invoice
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Valid From *</Label>
                <Input
                  type="datetime-local"
                  required
                  value={formData.validFrom}
                  onChange={(e) => setFormData({ ...formData, validFrom: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Expires At *</Label>
                <Input
                  type="datetime-local"
                  required
                  value={formData.expiresAt}
                  onChange={(e) => setFormData({ ...formData, expiresAt: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Global Redemption Limit *</Label>
                <Input
                  type="number"
                  required
                  min="1"
                  step="1"
                  value={formData.globalRedemptionLimit}
                  onChange={(e) => setFormData({ ...formData, globalRedemptionLimit: Number(e.target.value) })}
                  className="h-9 text-xs font-mono"
                />
                <span className="text-[10px] text-muted-foreground">Total permitted across all hostels</span>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Max Uses Per Organization *</Label>
                <Input
                  type="number"
                  required
                  min="1"
                  step="1"
                  value={formData.maxRedemptionsPerOrg}
                  onChange={(e) => setFormData({ ...formData, maxRedemptionsPerOrg: Number(e.target.value) })}
                  className="h-9 text-xs font-mono"
                />
                <span className="text-[10px] text-muted-foreground">Default 1 per organization</span>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Eligible Billing Interval</Label>
                <select
                  aria-label="Eligible Billing Interval"
                  value={
                    formData.eligibleBillingIntervals?.length === 1
                      ? formData.eligibleBillingIntervals[0]
                      : 'BOTH'
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormData({
                      ...formData,
                      eligibleBillingIntervals:
                        val === 'BOTH' ? ['MONTHLY', 'YEARLY'] : [val as 'MONTHLY' | 'YEARLY'],
                    });
                  }}
                  className="w-full h-9 px-3 text-xs rounded-lg border border-input bg-card text-foreground"
                >
                  <option value="BOTH">Both Monthly & Yearly</option>
                  <option value="MONTHLY">Monthly Only</option>
                  <option value="YEARLY">Yearly Only</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Organization Targeting Scope</Label>
                <select
                  aria-label="Organization Targeting Scope"
                  value={formData.scope}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      scope: e.target.value as CreateVoucherPayload['scope'],
                    })
                  }
                  className="w-full h-9 px-3 text-xs rounded-lg border border-input bg-card text-foreground"
                >
                  <option value="GLOBAL">Global (Any Eligible Organization)</option>
                  <option value="SELECTED_ORGANIZATIONS">Restricted to Selected Organizations</option>
                </select>
              </div>

              {formData.scope === 'SELECTED_ORGANIZATIONS' && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-semibold">Restricted Organizations</Label>
                  <select
                    aria-label="Restricted Organizations"
                    multiple
                    value={formData.restrictedToOrgIds}
                    onChange={(e) => {
                      const selected = Array.from(e.target.selectedOptions, (option) => option.value);
                      setFormData({ ...formData, restrictedToOrgIds: selected });
                    }}
                    className="w-full h-24 p-2 text-xs rounded-lg border border-input bg-card text-foreground"
                  >
                    {organizations.map((org) => (
                      <option key={org._id} value={org._id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                  <span className="text-[10px] text-muted-foreground">Hold Ctrl / Cmd to select multiple organizations</span>
                </div>
              )}

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold">Eligible Plans (Leave empty to allow all plans)</Label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2 rounded-lg border border-border bg-muted/20">
                  {plans.map((p) => {
                    const isChecked = formData.eligiblePlans?.includes(p._id);
                    return (
                      <label key={p._id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            const newPlans = e.target.checked
                              ? [...(formData.eligiblePlans || []), p._id]
                              : (formData.eligiblePlans || []).filter((id) => id !== p._id);
                            setFormData({ ...formData, eligiblePlans: newPlans });
                          }}
                          className="rounded border-border text-primary focus:ring-primary h-3.5 w-3.5"
                        />
                        <span className="font-medium">{p.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <DialogFooter className="pt-4 border-t border-border flex-col-reverse sm:flex-row gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmittingCreate}
                onClick={() => setIsCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmittingCreate} className="font-semibold">
                {isSubmittingCreate ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Generating Cryptographic Voucher...
                  </>
                ) : (
                  <>
                    <Key className="w-4 h-4 mr-2" />
                    Generate & Secure Voucher
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: One-Time Credential Reveal Dialog */}
      {credentialsModal && (
        <Dialog open={Boolean(credentialsModal)} onOpenChange={() => setCredentialsModal(null)}>
          <DialogContent className="w-[calc(100vw-1rem)] sm:w-full sm:max-w-[500px] max-h-[90dvh] overflow-y-auto bg-card border-border rounded-2xl p-4 sm:p-6 shadow-2xl animate-fade-in">
            <DialogHeader className="text-center space-y-2">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-8 h-8" />
              </div>
              <DialogTitle className="text-xl font-bold text-foreground">
                Voucher Credentials Generated
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Copy and store these credentials now. The secret PIN will{' '}
                <strong className="text-foreground">NEVER</strong> be displayed again.
              </DialogDescription>
            </DialogHeader>

            <div className="bg-destructive/10 border border-destructive/20 text-destructive rounded-xl p-3 text-xs flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                <strong>Warning:</strong> The raw PIN is securely hashed using scrypt. Once you close this modal, the original PIN cannot be recovered.
              </span>
            </div>

            <div className="bg-muted/40 border border-border/80 rounded-xl p-4 space-y-4 my-2">
              {/* Voucher Code */}
              <div>
                <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  16-Character Voucher Code
                </Label>
                <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                  <span className="font-mono text-base sm:text-lg font-extrabold tracking-wider text-primary select-all break-all">
                    {credentialsModal.credentials.code}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs font-medium shrink-0"
                    onClick={() => copyToClipboard(credentialsModal.credentials.code, 'Voucher Code')}
                  >
                    <Copy className="w-3.5 h-3.5 mr-1" /> Copy
                  </Button>
                </div>
              </div>

              {/* Secret PIN */}
              <div className="border-t border-border/80 pt-3">
                <Label className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  6-Digit Secret PIN
                </Label>
                <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                  <span className="font-mono text-xl sm:text-2xl font-black tracking-widest text-emerald-400 select-all">
                    {credentialsModal.credentials.pin}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs font-medium shrink-0"
                    onClick={() => copyToClipboard(credentialsModal.credentials.pin, 'PIN')}
                  >
                    <Copy className="w-3.5 h-3.5 mr-1" /> Copy PIN
                  </Button>
                </div>
              </div>

              {/* Campaign summary */}
              <div className="border-t border-border/80 pt-3 text-xs space-y-1 text-muted-foreground">
                <div className="flex justify-between">
                  <span>Campaign:</span>
                  <span className="font-semibold text-foreground">{credentialsModal.voucher.name}</span>
                </div>
                <div className="flex justify-between">
                  <span>Reference ID:</span>
                  <span className="font-mono text-foreground">{credentialsModal.voucher.reference}</span>
                </div>
                <div className="flex justify-between">
                  <span>Voucher Type:</span>
                  <span>{getVoucherTypeBadge(credentialsModal.voucher.voucherType)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Benefit:</span>
                  <span className="font-bold text-foreground">
                    {formatVoucherBenefit(credentialsModal.voucher)}
                  </span>
                </div>
              </div>
            </div>

            <DialogFooter className="flex flex-col sm:flex-row gap-2">
              <Button
                variant="outline"
                className="w-full sm:w-auto"
                onClick={downloadCredentials}
              >
                <Download className="w-4 h-4 mr-2" /> Download Credentials TXT
              </Button>
              <Button
                className="w-full sm:w-auto bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
                onClick={() => setCredentialsModal(null)}
              >
                I Have Saved The Credentials
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 3: Voucher Details & Specific Redemptions Dialog */}
      {selectedVoucherDetails && (
        <Dialog open={Boolean(selectedVoucherDetails)} onOpenChange={() => setSelectedVoucherDetails(null)}>
          <DialogContent className="w-[calc(100vw-1rem)] sm:w-full sm:max-w-[700px] max-h-[88dvh] overflow-y-auto bg-card border-border rounded-2xl p-4 sm:p-6 shadow-2xl animate-fade-in">
            <DialogHeader>
              <div className="flex flex-wrap items-start justify-between gap-2 pr-6">
                <div className="min-w-0">
                  <DialogTitle className="text-lg sm:text-xl font-bold text-foreground break-words">
                    {selectedVoucherDetails.name}
                  </DialogTitle>
                  <span className="font-mono text-xs text-muted-foreground break-all">
                    Reference: {selectedVoucherDetails.reference}
                  </span>
                </div>
                {getStatusBadge(selectedVoucherDetails.status, selectedVoucherDetails.effectiveStatus)}
              </div>
            </DialogHeader>

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-3 my-4 p-3.5 sm:p-4 rounded-xl bg-muted/30 border border-border text-xs">
              <div>
                <span className="text-muted-foreground">Masked Code</span>
                <p className="font-mono font-bold text-foreground mt-0.5">{selectedVoucherDetails.codeMasked}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Type &amp; Benefit</span>
                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  {getVoucherTypeBadge(selectedVoucherDetails.voucherType)}
                  <span className="font-bold text-foreground">
                    {formatVoucherBenefit(selectedVoucherDetails)}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-muted-foreground">Redemptions</span>
                <p className="font-bold text-foreground mt-0.5">
                  {selectedVoucherDetails.currentRedemptionCount} / {selectedVoucherDetails.globalRedemptionLimit}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Max Per Org</span>
                <p className="font-bold text-foreground mt-0.5">{selectedVoucherDetails.maxRedemptionsPerOrg}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Valid From</span>
                <p className="text-foreground mt-0.5">
                  {format(parseISO(selectedVoucherDetails.validFrom), 'dd MMM yyyy')}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Expires At</span>
                <p className="text-foreground mt-0.5">
                  {format(parseISO(selectedVoucherDetails.expiresAt), 'dd MMM yyyy')}
                </p>
              </div>
            </div>

            {/* Redemptions for this voucher */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-foreground">Redemption History for this Voucher</h4>
              {selectedVoucherDetails.redemptions?.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">
                  No organizations have redeemed this voucher yet.
                </p>
              ) : (
                <div className="border border-border rounded-xl overflow-x-auto max-h-60 overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-border hover:bg-transparent text-[11px]">
                        <TableHead>Organization</TableHead>
                        <TableHead>Plan</TableHead>
                        <TableHead>Payable</TableHead>
                        <TableHead>Date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedVoucherDetails.redemptions.map((r) => (
                        <TableRow key={r._id} className="border-border text-xs">
                          <TableCell className="font-medium text-foreground">{r.organizationId?.name}</TableCell>
                          <TableCell>{r.planId?.name || 'Assigned Plan'} ({r.billingCycle})</TableCell>
                          <TableCell className="font-bold">
                            {r.finalPayableRupees === 0
                              ? selectedVoucherDetails.voucherType === 'TRIAL'
                                ? '₹0 (Trial)'
                                : '₹0 (Activated)'
                              : `₹${(r.finalPayableRupees ?? 0).toLocaleString('en-IN')}`}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {format(parseISO(r.redeemedAt), 'dd MMM yyyy')}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            <DialogFooter className="pt-4 border-t border-border flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {selectedVoucherDetails.status === 'ACTIVE' && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-amber-400 border-amber-500/30"
                    onClick={() => handleStatusChange(selectedVoucherDetails._id, 'SUSPENDED')}
                  >
                    <PauseCircle className="w-4 h-4 mr-1.5" /> Suspend
                  </Button>
                )}
                {selectedVoucherDetails.status === 'SUSPENDED' && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-emerald-400 border-emerald-500/30"
                    onClick={() => handleStatusChange(selectedVoucherDetails._id, 'ACTIVE')}
                  >
                    <PlayCircle className="w-4 h-4 mr-1.5" /> Reactivate
                  </Button>
                )}
                {selectedVoucherDetails.status !== 'REVOKED' && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleStatusChange(selectedVoucherDetails._id, 'REVOKED')}
                  >
                    <XCircle className="w-4 h-4 mr-1.5" /> Revoke
                  </Button>
                )}
              </div>
              <Button variant="outline" onClick={() => setSelectedVoucherDetails(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
