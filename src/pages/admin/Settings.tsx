import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'react-toastify';
import {
  Settings as SettingsIcon,
  Save,
  Clock,
  IndianRupee,
  ShieldCheck,
  Moon,
  Shirt,
  Building2,
  AlertCircle,
  RefreshCw,
  FileText,
  Sliders,
  Users,
  CreditCard,
  Lock,
  ArrowUpRight,
  CheckCircle2,
  Sparkles,
  Phone,
  Mail,
  MapPin,
  Globe,
} from 'lucide-react';
import { useHostel } from '@/contexts/HostelContext';
import { useAuth } from '@/hooks/useAuth';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminPolicyManagement } from '@/components/admin/policies/AdminPolicyManagement';
import { api } from '@/lib/api';
import { settingsService } from '@/services/api';
import { getErrorMessage } from '@/utils/errorHandling';
import { MASKED_FINANCIAL_VALUE, isWardenOnlyRole } from '@/utils/financialMask';
import { useNavigate } from 'react-router-dom';

export default function AdminSettings() {
  const { selectedHostel, selectedHostelId, currentBranch, branches, refetchBranches, isLoading: hostelLoading } = useHostel();
  const { user, isAdmin, isWarden } = useAuth();
  const isWardenOnly = isWardenOnlyRole(user, isAdmin, isWarden);
  const navigate = useNavigate();

  // Branch Profile State
  const [branchName, setBranchName] = useState('');
  const [branchContactPhone, setBranchContactPhone] = useState('');
  const [branchContactEmail, setBranchContactEmail] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchCity, setBranchCity] = useState('');
  const [branchState, setBranchState] = useState('');
  const [branchPincode, setBranchPincode] = useState('');
  const [branchGenderType, setBranchGenderType] = useState('COED');
  const [savingBranch, setSavingBranch] = useState(false);

  // Operational Rules State
  const [lateFeePerDay, setLateFeePerDay] = useState<number>(20);
  const [gracePeriodDays, setGracePeriodDays] = useState<number>(5);
  const [securityDeposit, setSecurityDeposit] = useState<number>(5000);
  const [curfewTime, setCurfewTime] = useState<string>('21:30');
  const [weeklyLaundrySlots, setWeeklyLaundrySlots] = useState<number>(2);
  const [monthlyRentDueDay, setMonthlyRentDueDay] = useState<number>(5);
  const [savingOperations, setSavingOperations] = useState(false);

  // SaaS Subscription & Entitlements State
  const [subscriptionData, setSubscriptionData] = useState<{
    planName?: string;
    billingCycle?: string;
    status?: string;
    maxBranches?: number;
    maxBeds?: number;
  }>({});

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const usedBranches = Array.isArray(branches) ? branches.length : 0;
  const usedBeds = currentBranch?.capacity || 0;

  // Initialize Branch Form from currentBranch
  useEffect(() => {
    if (currentBranch) {
      setBranchName(currentBranch.name || '');
      setBranchContactPhone(currentBranch.contactPhone || '');
      setBranchContactEmail(currentBranch.contactEmail || '');
      setBranchAddress(currentBranch.address || '');
      setBranchCity(currentBranch.city || '');
      setBranchState(currentBranch.state || '');
      setBranchPincode(currentBranch.pincode || '');
      setBranchGenderType(currentBranch.genderType || 'COED');
    }
  }, [currentBranch]);

  // Fetch Operational Settings & Subscription status
  const fetchSettings = useCallback(async () => {
    const targetBranch = selectedHostelId || selectedHostel;
    if (!targetBranch) {
      if (!hostelLoading) setLoading(false);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setLoading(true);
      setLoadError(null);

      const [settingsRes, subRes] = await Promise.allSettled([
        api.get(`/settings/${targetBranch}`, { signal: controller.signal }),
        isWardenOnly
          ? Promise.resolve({ data: { success: false, data: null } })
          : api.get('/billing/subscription', { signal: controller.signal }),
      ]);

      if (controller.signal.aborted) return;

      if (settingsRes.status === 'rejected' && !axios.isCancel(settingsRes.reason)) {
        setLoadError('Failed to load operational settings for this hostel branch.');
      }

      if (settingsRes.status === 'fulfilled' && settingsRes.value.data?.success && settingsRes.value.data.data) {
        const d = settingsRes.value.data.data;
        setLateFeePerDay(typeof d.lateFeePerDay === 'number' ? d.lateFeePerDay : 0);
        setGracePeriodDays(d.gracePeriodDays ?? 5);
        setSecurityDeposit(typeof d.securityDeposit === 'number' ? d.securityDeposit : 0);
        setCurfewTime(d.curfewTime || '21:30');
        setWeeklyLaundrySlots(d.weeklyLaundrySlots ?? d.laundrySlotsPerWeek ?? 2);
        setMonthlyRentDueDay(d.monthlyRentDueDay ?? 5);
      }

      if (!isWardenOnly && subRes.status === 'fulfilled' && subRes.value.data?.success && subRes.value.data.data) {
        const s = subRes.value.data.data;
        const limits = s.pricingSnapshot?.limits || s.planId?.limits || s.planSnapshot?.limits || s.plan?.limits || {};
        setSubscriptionData({
          planName: s.pricingSnapshot?.planName || s.planId?.name || s.planSnapshot?.planName || s.plan?.name || 'Standard Tier',
          billingCycle: s.billingCycle || 'MONTHLY',
          status: s.status || 'ACTIVE',
          maxBranches: limits.maxBranches ?? limits.maxHostels ?? 1,
          maxBeds: limits.maxBeds ?? 0,
        });
      }
    } catch (error) {
      if (axios.isCancel(error) || controller.signal.aborted) return;
      console.error('Failed to load hostel settings:', error);
      setLoadError('Failed to load operational settings for this hostel branch.');
      toast.error('Failed to load operational settings for this hostel branch', { toastId: 'settings-load-error' });
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [selectedHostel, selectedHostelId, hostelLoading, isWardenOnly]);

  useEffect(() => {
    fetchSettings();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchSettings]);

  // 1. Save Branch Profile (Name, Contact, Address) -> calls refetchBranches()
  const handleSaveBranchProfile = async () => {
    if (!branchName.trim()) {
      toast.error('Branch name is required');
      return;
    }

    const branchId = currentBranch?._id || selectedHostelId;
    if (!branchId) {
      toast.error('Please select an active hostel branch first');
      return;
    }

    try {
      setSavingBranch(true);
      const res = await api.put(`/hostels/${branchId}`, {
        name: branchName.trim(),
        contactPhone: branchContactPhone.trim(),
        contactEmail: branchContactEmail.trim(),
        address: branchAddress.trim(),
        city: branchCity.trim(),
        state: branchState.trim(),
        pincode: branchPincode.trim(),
        genderType: branchGenderType,
      });

      if (res.data?.success) {
        toast.success(`Branch profile updated to '${branchName.trim()}'! Header updated.`);
        await refetchBranches();
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to update branch profile'));
    } finally {
      setSavingBranch(false);
    }
  };

  // 2. Save Operational Policies
  const handleSaveOperations = async () => {
    if (gracePeriodDays < 0 || !Number.isInteger(Number(gracePeriodDays)) || Number(gracePeriodDays) > 60) {
      toast.error('Grace period must be an integer between 0 and 60 days');
      return;
    }
    if (lateFeePerDay < 0 || isNaN(Number(lateFeePerDay)) || Number(lateFeePerDay) > 10000) {
      toast.error('Late fee penalty must be a valid amount between ₹0 and ₹10,000');
      return;
    }
    if (securityDeposit < 0 || isNaN(Number(securityDeposit)) || Number(securityDeposit) > 500000) {
      toast.error('Security deposit must be a valid amount between ₹0 and ₹5,00,000');
      return;
    }
    if (!curfewTime || !curfewTime.trim()) {
      toast.error('Please specify a valid night curfew timing (e.g. 21:30)');
      return;
    }
    if (weeklyLaundrySlots < 0 || !Number.isInteger(Number(weeklyLaundrySlots)) || Number(weeklyLaundrySlots) > 50) {
      toast.error('Weekly laundry slots must be an integer between 0 and 50');
      return;
    }

    const targetBranch = selectedHostelId || selectedHostel;
    if (!targetBranch) {
      toast.error('Please select a hostel branch first.');
      return;
    }

    try {
      setSavingOperations(true);
      await api.put(`/settings/${targetBranch}`, {
        lateFeePerDay: Number(lateFeePerDay),
        gracePeriodDays: Number(gracePeriodDays),
        securityDeposit: Number(securityDeposit),
        curfewTime: curfewTime.trim(),
        weeklyLaundrySlots: Number(weeklyLaundrySlots),
        laundrySlotsPerWeek: Number(weeklyLaundrySlots),
        monthlyRentDueDay: Number(monthlyRentDueDay),
      });
      settingsService.clearCache();
      toast.success(`Operational policies for branch '${currentBranch?.name || selectedHostel}' saved!`);
    } catch (error: unknown) {
      console.error('Failed to save settings:', error);
      toast.error(getErrorMessage(error, 'Failed to update settings'));
    } finally {
      setSavingOperations(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-muted-foreground animate-pulse space-y-3">
        <SettingsIcon className="w-8 h-8 animate-spin mx-auto text-primary opacity-60" />
        <p className="text-sm">Loading hostel configuration &amp; settings...</p>
      </div>
    );
  }

  const branchDisplay = currentBranch?.name || selectedHostel || 'Current Hostel';

  return (
    <div className="space-y-6 animate-fade-in max-w-5xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <SettingsIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Hostel Settings &amp; Administration</h1>
            <p className="text-xs text-muted-foreground">
              {isWardenOnly
                ? 'View branch details, living rules, laundry setup, and hostel policies.'
                : 'Manage branch name, living rules, fee policies, laundry schedules, and plan entitlements.'}
            </p>
          </div>
        </div>
        <Badge variant="outline" className="border-amber-500/40 text-amber-300 bg-amber-500/10 px-3 py-1.5 text-xs w-fit flex items-center gap-1.5 font-semibold">
          <Building2 className="w-3.5 h-3.5" />
          Active Branch: {branchDisplay}
        </Badge>
      </div>

      {/* Error Banner */}
      {loadError && (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-4 flex items-center justify-between gap-3 text-xs text-destructive">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={fetchSettings} className="h-7 px-2.5 text-xs shrink-0 gap-1">
              <RefreshCw className="w-3 h-3" />
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Categorized Settings Tabs (SaaS Billing & Admin-only Policy Management hidden for Warden) */}
      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList className={`bg-secondary/40 border border-border p-1 grid grid-cols-2 sm:grid-cols-3 ${isWardenOnly ? 'lg:grid-cols-5' : 'lg:grid-cols-7'} gap-1 h-auto`}>
          <TabsTrigger value="profile" className="text-xs font-semibold gap-1.5 py-2 data-[state=active]:bg-amber-500 data-[state=active]:text-black">
            <Building2 className="w-3.5 h-3.5" />
            Branch Profile
          </TabsTrigger>
          <TabsTrigger value="operations" className="text-xs font-semibold gap-1.5 py-2 data-[state=active]:bg-amber-500 data-[state=active]:text-black">
            <Sliders className="w-3.5 h-3.5" />
            Operations &amp; Fees
          </TabsTrigger>
          <TabsTrigger value="laundry" className="text-xs font-semibold gap-1.5 py-2 data-[state=active]:bg-amber-500 data-[state=active]:text-black">
            <Shirt className="w-3.5 h-3.5" />
            Laundry Setup
          </TabsTrigger>
          <TabsTrigger value="students" className="text-xs font-semibold gap-1.5 py-2 data-[state=active]:bg-amber-500 data-[state=active]:text-black">
            <Users className="w-3.5 h-3.5" />
            Registration
          </TabsTrigger>
          {!isWardenOnly && (
            <TabsTrigger value="billing" className="text-xs font-semibold gap-1.5 py-2 data-[state=active]:bg-amber-500 data-[state=active]:text-black">
              <CreditCard className="w-3.5 h-3.5" />
              Plan &amp; Capacity
            </TabsTrigger>
          )}
          {!isWardenOnly && (
            <TabsTrigger value="policies" className="text-xs font-semibold gap-1.5 py-2 data-[state=active]:bg-amber-500 data-[state=active]:text-black">
              <FileText className="w-3.5 h-3.5" />
              Documents &amp; Policies
            </TabsTrigger>
          )}
          <TabsTrigger value="security" className="text-xs font-semibold gap-1.5 py-2 data-[state=active]:bg-amber-500 data-[state=active]:text-black">
            <Lock className="w-3.5 h-3.5" />
            Security &amp; Roles
          </TabsTrigger>
        </TabsList>

        {/* 1. HOSTEL & BRANCH PROFILE */}
        <TabsContent value="profile" className="space-y-6 mt-4">
          {!isWardenOnly && (
            <Card className="border-primary/30 bg-primary/5">
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-lg bg-primary/15 text-purple-300 flex items-center justify-center shrink-0">
                    <Globe className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Public Hostel Identity Page
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Complete your logo, cover photo, description, amenities, gallery, and shareable QR link for students.
                    </p>
                  </div>
                </div>
                <Button asChild size="sm" className="bg-primary hover:bg-primary/90 shrink-0 gap-1.5">
                  <Link to="/admin/hostel-profile">
                    <span>Complete Hostel Profile</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          )}

          <Card className="border-border">
            <CardHeader className="border-b border-border/60 pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-primary" />
                    Hostel Branch Name &amp; Contact Details
                  </CardTitle>
                  <CardDescription className="text-xs mt-1">
                    {isWardenOnly
                      ? 'Read-only branch profile and contact details for your assigned hostel.'
                      : 'Hostel Owners can update their branch display name and contact information. Parent Organization identity remains protected. Changes immediately update across the dashboard header.'}
                  </CardDescription>
                </div>
                {!isWardenOnly && (
                  <Button
                    onClick={handleSaveBranchProfile}
                    disabled={savingBranch}
                    className="gap-1.5 h-9 text-xs font-semibold"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingBranch ? 'Saving...' : 'Save Branch Name'}</span>
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Branch Display Name */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-primary" />
                    Branch Display Name <span className="text-red-400">*</span>
                  </Label>
                  <Input
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    disabled={isWardenOnly}
                    placeholder="e.g., North Campus Residency"
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    This name appears on the dashboard header, receipts, and student portals.
                  </p>
                </div>

                {/* Branch Code (Immutable) */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground">
                    Branch Identifier Code
                  </Label>
                  <Input
                    value={currentBranch?.code || selectedHostel || 'MAIN'}
                    disabled
                    className="h-9 text-xs font-mono bg-muted/40 cursor-not-allowed"
                  />
                  <p className="text-[11px] text-muted-foreground">Unique internal branch identifier for multi-tenant isolation.</p>
                </div>

                {/* Contact Phone */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-primary" />
                    Branch Contact Phone
                  </Label>
                  <Input
                    value={branchContactPhone}
                    onChange={(e) => setBranchContactPhone(e.target.value)}
                    disabled={isWardenOnly}
                    placeholder="+91 98765 43210"
                    className="h-9 text-xs font-mono"
                  />
                </div>

                {/* Contact Email */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-primary" />
                    Branch Official Email
                  </Label>
                  <Input
                    type="email"
                    value={branchContactEmail}
                    onChange={(e) => setBranchContactEmail(e.target.value)}
                    disabled={isWardenOnly}
                    placeholder="office@hostelcampus.in"
                    className="h-9 text-xs"
                  />
                </div>

                {/* Address */}
                <div className="space-y-1.5 md:col-span-2">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-primary" />
                    Street Address &amp; Location
                  </Label>
                  <Input
                    value={branchAddress}
                    onChange={(e) => setBranchAddress(e.target.value)}
                    disabled={isWardenOnly}
                    placeholder="Plot 42, Student Living Zone"
                    className="h-9 text-xs"
                  />
                </div>

                {/* City */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground">City</Label>
                  <Input
                    value={branchCity}
                    onChange={(e) => setBranchCity(e.target.value)}
                    disabled={isWardenOnly}
                    placeholder="Kota"
                    className="h-9 text-xs"
                  />
                </div>

                {/* State & Pincode */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">State</Label>
                    <Input
                      value={branchState}
                      onChange={(e) => setBranchState(e.target.value)}
                      disabled={isWardenOnly}
                      placeholder="Rajasthan"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Pincode</Label>
                    <Input
                      value={branchPincode}
                      onChange={(e) => setBranchPincode(e.target.value)}
                      disabled={isWardenOnly}
                      placeholder="324005"
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>

              {!isWardenOnly && (
                <div className="pt-4 border-t border-border flex justify-end">
                  <Button
                    onClick={handleSaveBranchProfile}
                    disabled={savingBranch}
                    className="gap-2 font-semibold text-xs h-9 px-5 shadow-sm"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingBranch ? 'Updating...' : 'Save Branch Details'}</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. OPERATIONS & FEES */}
        <TabsContent value="operations" className="space-y-6 mt-4">
          <Card className="border-border">
            <CardHeader className="border-b border-border/60 pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    Fee Policies &amp; Living Rules
                  </CardTitle>
                  <CardDescription className="text-xs mt-1">
                    {isWardenOnly
                      ? <>Read-only rules for <strong>{branchDisplay}</strong>. Fee policy amounts are restricted to Hostel Admin.</>
                      : <>Policy settings for <strong>{branchDisplay}</strong>. Isolated strictly to this branch.</>}
                  </CardDescription>
                </div>
                {!isWardenOnly && (
                  <Button
                    onClick={handleSaveOperations}
                    disabled={savingOperations}
                    className="gap-1.5 h-9 text-xs font-semibold"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingOperations ? 'Saving...' : 'Save Policies'}</span>
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Grace Period */}
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    Grace Period (Days)
                  </Label>
                  <Input
                    type="number"
                    min="0"
                    max="60"
                    value={gracePeriodDays}
                    onChange={(e) => setGracePeriodDays(Math.max(0, parseInt(e.target.value) || 0))}
                    disabled={isWardenOnly}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">Days after monthly anchor due date before late fees start.</p>
                </div>

                {/* Late Fee Penalty */}
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <IndianRupee className="w-3.5 h-3.5 text-amber-400" />
                    Late Fee / Day (₹)
                  </Label>
                  <Input
                    type={isWardenOnly ? 'text' : 'number'}
                    min="0"
                    max="10000"
                    value={isWardenOnly ? MASKED_FINANCIAL_VALUE : lateFeePerDay}
                    onChange={(e) => setLateFeePerDay(Math.max(0, parseFloat(e.target.value) || 0))}
                    disabled={isWardenOnly}
                    readOnly={isWardenOnly}
                    className={`h-9 text-xs ${isWardenOnly ? 'font-mono tracking-widest' : ''}`}
                  />
                  <p className="text-[11px] text-muted-foreground">Daily overdue penalty applied to unpaid dues.</p>
                </div>

                {/* Default Security Deposit */}
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Default Security Deposit (₹)
                  </Label>
                  <Input
                    type={isWardenOnly ? 'text' : 'number'}
                    min="0"
                    max="500000"
                    value={isWardenOnly ? MASKED_FINANCIAL_VALUE : securityDeposit}
                    onChange={(e) => setSecurityDeposit(Math.max(0, parseFloat(e.target.value) || 0))}
                    disabled={isWardenOnly}
                    readOnly={isWardenOnly}
                    className={`h-9 text-xs ${isWardenOnly ? 'font-mono tracking-widest' : ''}`}
                  />
                  <p className="text-[11px] text-muted-foreground">Prefilled refundable deposit for new admissions.</p>
                </div>

                {/* Curfew Time */}
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Moon className="w-3.5 h-3.5 text-purple-400" />
                    Night Curfew Timing
                  </Label>
                  <Input
                    type="time"
                    value={curfewTime}
                    onChange={(e) => setCurfewTime(e.target.value)}
                    disabled={isWardenOnly}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">Hostel night entry closing time.</p>
                </div>

                {/* Rent Due Anchor Day */}
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    Monthly Due Day Anchor
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    max="31"
                    value={monthlyRentDueDay}
                    onChange={(e) => setMonthlyRentDueDay(Math.max(1, Math.min(31, parseInt(e.target.value) || 1)))}
                    disabled={isWardenOnly}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">Day of month (1-31) when fee cycle invoices fall due.</p>
                </div>
              </div>

              {!isWardenOnly && (
                <div className="pt-4 border-t border-border flex justify-end">
                  <Button
                    onClick={handleSaveOperations}
                    disabled={savingOperations}
                    className="gap-2 font-semibold text-xs h-9 px-5 shadow-sm"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingOperations ? 'Updating...' : 'Save Policies'}</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. LAUNDRY SETUP */}
        <TabsContent value="laundry" className="space-y-6 mt-4">
          <Card className="border-border">
            <CardHeader className="pb-4 border-b border-border/60">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <Shirt className="w-4 h-4 text-purple-400" />
                    Hostel Owner Configurable Laundry System
                  </CardTitle>
                  <CardDescription className="text-xs mt-1">
                    Configure machine count, slot capacity, operating days, and reservation rules.
                  </CardDescription>
                </div>
                <Button
                  onClick={() => navigate('/admin/laundry')}
                  className="gap-1.5 h-8 text-xs font-semibold"
                >
                  <span>Open Full Laundry Center</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-border/80 bg-secondary/20">
                  <div className="text-xs text-muted-foreground font-semibold uppercase">Weekly Resident Allowance</div>
                  <div className="text-xl font-bold text-foreground mt-1">{weeklyLaundrySlots} Slots / Week</div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Fair reservation quota</p>
                </div>

                <div className="p-4 rounded-xl border border-border/80 bg-secondary/20">
                  <div className="text-xs text-muted-foreground font-semibold uppercase">Daily Resident Limit</div>
                  <div className="text-xl font-bold text-foreground mt-1">1 Slot / Day</div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Single wash cycle per resident/day</p>
                </div>

                <div className="p-4 rounded-xl border border-border/80 bg-secondary/20">
                  <div className="text-xs text-muted-foreground font-semibold uppercase">Laundry Console</div>
                  <div className="text-xl font-bold text-emerald-400 mt-1">Active &amp; Running</div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">Custom machine allocation enabled</p>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 flex items-center justify-between">
                <div className="text-xs text-muted-foreground">
                  Need to change operating hours, machine counts, or block maintenance slots?
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/admin/laundry')}
                  className="text-xs font-semibold gap-1.5"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Configure Machines &amp; Hours</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. STUDENTS & REGISTRATION */}
        <TabsContent value="students" className="space-y-6 mt-4">
          <Card className="border-border">
            <CardHeader className="pb-4 border-b border-border/60">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Student Admission &amp; Registration Defaults
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                Admission policies, parent/guardian requirements, and credential generation rules.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              <div className="space-y-3">
                <div className="p-4 rounded-xl border border-border/70 bg-secondary/20 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="text-xs space-y-1">
                    <span className="font-bold text-foreground">Mandatory Guardian Contact: </span>
                    <span className="text-muted-foreground">
                      Student registration requires valid Parent or Guardian mobile number and relationship. Primary guardian mobile is automatically synchronized with emergency alerts.
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-border/70 bg-secondary/20 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="text-xs space-y-1">
                    <span className="font-bold text-foreground">Automatic Login Credential Generation: </span>
                    <span className="text-muted-foreground">
                      Upon registration, an active resident user profile is created with an auto-generated User ID and password. First month fee receipts and security deposit statements can be issued immediately.
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-border/70 bg-secondary/20 flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="text-xs space-y-1">
                    <span className="font-bold text-foreground">Continuous Monthly Billing: </span>
                    <span className="text-muted-foreground">
                      Student tenancy is continuous and anchored to their joining date. End dates are not required at registration.
                    </span>
                  </div>
                </div>
              </div>

              {!isWardenOnly && (
                <div className="p-4 rounded-xl border border-primary/30 bg-primary/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-foreground">Dynamic Student Registration Form Builder</p>
                    <p className="text-muted-foreground">
                      Customize registration sections, custom admission fields, branch overrides, and Level 2 requests.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => navigate('/admin/registration-form')}
                    className="gap-1.5 h-8 text-xs font-semibold shrink-0"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Open Form Builder</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 5. BILLING & SUBSCRIPTION (Admin Only — never exposed to Warden) */}
        {!isWardenOnly && (
          <TabsContent value="billing" className="space-y-6 mt-4">
            <Card className="border-border">
              <CardHeader className="pb-4 border-b border-border/60">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-primary" />
                      Hosteliq SaaS Subscription &amp; Branch Entitlements
                    </CardTitle>
                    <CardDescription className="text-xs mt-1">
                      Your active SaaS subscription tier dictates the maximum number of branches and total bed capacity.
                    </CardDescription>
                  </div>
                  <Button
                    onClick={() => navigate('/admin/billing')}
                    className="gap-1.5 h-8 text-xs font-semibold"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Upgrade Plan</span>
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="pt-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl border border-border/80 bg-secondary/20">
                    <div className="text-xs text-muted-foreground font-semibold uppercase">Active Plan</div>
                    <div className="text-xl font-bold text-foreground mt-1">{subscriptionData.planName}</div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Cycle: {subscriptionData.billingCycle}</p>
                  </div>

                  <div className="p-4 rounded-xl border border-border/80 bg-secondary/20">
                    <div className="text-xs text-muted-foreground font-semibold uppercase">Branch Entitlement</div>
                    <div className="text-xl font-bold text-primary mt-1">
                      {usedBranches} / {subscriptionData.maxBranches || '1'}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {subscriptionData.maxBranches && usedBranches >= subscriptionData.maxBranches
                        ? 'Branch capacity limit reached'
                        : 'Slots available'}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl border border-border/80 bg-secondary/20">
                    <div className="text-xs text-muted-foreground font-semibold uppercase">Bed Capacity</div>
                    <div className="text-xl font-bold text-emerald-400 mt-1">
                      {usedBeds} / {subscriptionData.maxBeds ? subscriptionData.maxBeds : 'Unlimited'}
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Total resident capacity</p>
                  </div>
                </div>

                {subscriptionData.maxBranches && usedBranches >= subscriptionData.maxBranches && (
                  <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 flex items-center justify-between">
                    <div className="text-xs text-amber-300">
                      <strong>Capacity Notice: </strong> You have used all {subscriptionData.maxBranches} branches included in your current plan. To add more hostel properties, please upgrade your subscription.
                    </div>
                    <Button
                      size="sm"
                      onClick={() => navigate('/admin/billing')}
                      className="text-xs font-semibold gap-1.5 shrink-0 ml-4"
                    >
                      <span>View Upgrade Plans</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* 6. POLICIES & DOCUMENTS (Admin Only) */}
        {!isWardenOnly && (
          <TabsContent value="policies" className="space-y-6 mt-4">
            <AdminPolicyManagement
              selectedHostel={selectedHostel}
              selectedHostelId={selectedHostelId}
              branchName={branchDisplay}
            />
          </TabsContent>
        )}

        {/* 7. SECURITY & ACCESS */}
        <TabsContent value="security" className="space-y-6 mt-4">
          <Card className="border-border">
            <CardHeader className="pb-4 border-b border-border/60">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-400" />
                Security, Roles &amp; Multi-Tenant Boundaries
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                Access control enforcement and compliance policies.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              <div className="space-y-3">
                <div className="p-4 rounded-xl border border-border/70 bg-secondary/20 flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="text-xs space-y-1">
                    <span className="font-bold text-foreground">Multi-Tenant Branch Isolation: </span>
                    <span className="text-muted-foreground">
                      Each hostel branch's data (students, rooms, payments, laundry slots, and policies) is strictly isolated using organizationId and hostelId boundaries. Cross-tenant queries are blocked at the middleware layer.
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-border/70 bg-secondary/20 flex items-start gap-3">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="text-xs space-y-1">
                    <span className="font-bold text-foreground">Immutable Audit Logging: </span>
                    <span className="text-muted-foreground">
                      Branch modifications, fee payments, student registrations, and laundry configurations trigger automated audit log entries with ISO timestamps and user actor details.
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
