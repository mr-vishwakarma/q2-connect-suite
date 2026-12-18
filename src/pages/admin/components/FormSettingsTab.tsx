import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  GitBranch,
  History,
  Loader2,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  BuilderWorkspaceResponse,
  RegistrationFormDoc,
  RegistrationFormSettings,
  registrationFormService,
} from '@/services/api/registrationForm.service';
import { formatDateDMY } from '@/utils/dateUtils';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';

interface FormSettingsTabProps {
  workspace: BuilderWorkspaceResponse | null;
  formName: string;
  onChangeFormName: (nextName: string) => void;
  settings: RegistrationFormSettings;
  onChangeSettings: (next: RegistrationFormSettings) => void;
  isDirty: boolean;
  isSaving: boolean;
  branchOverrideLocked: boolean;
  onSaveDraft: () => Promise<void>;
  onSwitchToOrgDefault: () => void;
  onResetBranchOverride: () => Promise<void>;
  isResettingBranch: boolean;
}

export function FormSettingsTab({
  workspace,
  formName,
  onChangeFormName,
  settings,
  onChangeSettings,
  isDirty,
  isSaving,
  branchOverrideLocked,
  onSaveDraft,
  onSwitchToOrgDefault,
  onResetBranchOverride,
  isResettingBranch,
}: FormSettingsTabProps) {
  const [inspectingVersion, setInspectingVersion] = useState<RegistrationFormDoc | null>(null);
  const [loadingVersionId, setLoadingVersionId] = useState<string | null>(null);
  const [allVersionsOpen, setAllVersionsOpen] = useState(false);
  const [activityLogOpen, setActivityLogOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const ent = workspace?.entitlement;
  const usage = workspace?.usage;
  const versions = workspace?.versions || [];

  const fieldLimit = ent?.maxCustomFields ?? 10;
  const sectionLimit = ent?.maxCustomSections ?? 3;
  const fieldsUsed = usage?.customFieldsCount ?? 0;
  const sectionsUsed = usage?.customSectionsCount ?? 0;

  const activeUpdatedBy =
    (typeof workspace?.draftForm?.updatedBy === 'object' && workspace?.draftForm?.updatedBy?.name) ||
    (typeof workspace?.publishedForm?.updatedBy === 'object' && workspace?.publishedForm?.updatedBy?.name) ||
    (typeof workspace?.publishedForm?.publishedBy === 'object' && workspace?.publishedForm?.publishedBy?.name) ||
    'Hostel Admin';

  const lastModifiedAt =
    workspace?.draftForm?.updatedAt ||
    workspace?.publishedForm?.updatedAt ||
    workspace?.publishedForm?.publishedAt ||
    null;

  const handleInspectVersion = async (versionId: string) => {
    try {
      setLoadingVersionId(versionId);
      const doc = await registrationFormService.getVersionById(versionId);
      setInspectingVersion(doc);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to load form version'));
    } finally {
      setLoadingVersionId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Persistence Clarity Strip */}
      <div className="bg-card border border-border rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {isDirty ? (
            <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30">
              Unsaved Changes
            </Badge>
          ) : workspace?.draftForm ? (
            <Badge variant="secondary">Draft Saved</Badge>
          ) : (
            <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
              Published
            </Badge>
          )}
          <span className="text-muted-foreground">
            Saving settings stores your updates in the draft. Publish when ready to make changes live for new student registrations.
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={isSaving || branchOverrideLocked}
          onClick={onSaveDraft}
          className="h-8 text-xs gap-1.5 shrink-0"
        >
          {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          Save Settings to Draft
        </Button>
      </div>

      {/* Balanced 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Basic Form Settings, Branch Settings, Advanced Settings */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Basic Form Settings */}
          <Card className="bg-card border-border rounded-2xl shadow-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Settings className="w-4 h-4 text-primary" />
                Basic Form Settings
              </CardTitle>
              <CardDescription className="text-xs">
                Control the display title, guidance text, and guardian policy for resident admission.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="settings-form-title" className="text-xs font-semibold">
                  Form Title
                </Label>
                <Input
                  id="settings-form-title"
                  value={formName}
                  disabled={branchOverrideLocked}
                  onChange={(e) => onChangeFormName(e.target.value)}
                  placeholder="Student Registration Form"
                  className="h-9 text-xs bg-secondary/40"
                />
                <p className="text-[11px] text-muted-foreground">
                  Shown at the top of the registration screen and preview.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-form-desc" className="text-xs font-semibold">
                  Short Description
                </Label>
                <Textarea
                  id="settings-form-desc"
                  rows={2}
                  disabled={branchOverrideLocked}
                  value={settings.formDescription || ''}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, formDescription: e.target.value })
                  }
                  placeholder="Brief admission instructions shown to staff or applicants..."
                  className="text-xs bg-secondary/40"
                />
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
                <div>
                  <p className="text-xs font-semibold">Organization Default Form</p>
                  <p className="text-[11px] text-muted-foreground">
                    {workspace?.scope === 'ORGANIZATION'
                      ? 'This form is active as your Organization Default across all standard branches.'
                      : 'Currently viewing a branch-specific configuration.'}
                  </p>
                </div>
                {workspace?.scope === 'ORGANIZATION' ? (
                  <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 text-[10px] shrink-0">
                    Active Default
                  </Badge>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onSwitchToOrgDefault}
                    className="h-8 text-xs shrink-0"
                  >
                    Open Org Default
                  </Button>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
                <div>
                  <p className="text-xs font-semibold">Require Parent / Guardian Details</p>
                  <p className="text-[11px] text-muted-foreground">
                    Ensures guardian contact information is collected for every student admission.
                  </p>
                </div>
                <Switch
                  disabled={branchOverrideLocked}
                  checked={settings.requireGuardianInfo !== false}
                  onCheckedChange={(checked) =>
                    onChangeSettings({ ...settings, requireGuardianInfo: checked })
                  }
                />
              </div>
            </CardContent>
          </Card>

          {/* 1B. Student Profile Completion Settings (Stage 2) */}
          <Card className="bg-card border-border rounded-2xl shadow-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Student Profile Completion Settings
              </CardTitle>
              <CardDescription className="text-xs">
                Control how Stage 2 fields are collected from students after they log into their portal.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-3">
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
                <div>
                  <p className="text-xs font-semibold">Enable Student Profile Completion</p>
                  <p className="text-[11px] text-muted-foreground">
                    Activates the self-service profile completion form for fields tagged &ldquo;Student Profile Completion&rdquo;.
                  </p>
                </div>
                <Switch
                  disabled={branchOverrideLocked}
                  checked={settings.enableProfileCompletion !== false}
                  onCheckedChange={(checked) =>
                    onChangeSettings({ ...settings, enableProfileCompletion: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
                <div>
                  <p className="text-xs font-semibold">Require Student Profile Completion</p>
                  <p className="text-[11px] text-muted-foreground">
                    Restricts non-essential portal features (complaints, laundry, mess off) until required profile fields are submitted. Dashboard &amp; logout stay accessible.
                  </p>
                </div>
                <Switch
                  disabled={branchOverrideLocked || settings.enableProfileCompletion === false}
                  checked={Boolean(settings.requireProfileCompletion)}
                  onCheckedChange={(checked) =>
                    onChangeSettings({ ...settings, requireProfileCompletion: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
                <div>
                  <p className="text-xs font-semibold">Allow Save and Continue Later</p>
                  <p className="text-[11px] text-muted-foreground">
                    Lets students save partial drafts without completing every required field at once.
                  </p>
                </div>
                <Switch
                  disabled={branchOverrideLocked || settings.enableProfileCompletion === false}
                  checked={settings.allowSaveAndContinueLater !== false}
                  onCheckedChange={(checked) =>
                    onChangeSettings({ ...settings, allowSaveAndContinueLater: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
                <div>
                  <p className="text-xs font-semibold">Show Profile Completion Reminder</p>
                  <p className="text-[11px] text-muted-foreground">
                    Displays a clear progress banner and action button on the Student Dashboard until completed.
                  </p>
                </div>
                <Switch
                  disabled={branchOverrideLocked || settings.enableProfileCompletion === false}
                  checked={settings.showProfileCompletionReminder !== false}
                  onCheckedChange={(checked) =>
                    onChangeSettings({ ...settings, showProfileCompletionReminder: checked })
                  }
                />
              </div>
            </CardContent>
          </Card>

          {/* 2. Branch Settings */}
          <Card className="bg-card border-border rounded-2xl shadow-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-primary" />
                    Branch Settings
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Manage whether individual hostel branches inherit the organization form or customize their own.
                  </CardDescription>
                </div>
                <Badge variant={ent?.allowBranchOverrides ? 'default' : 'outline'} className="text-[10px] shrink-0">
                  {ent?.allowBranchOverrides ? 'Available' : 'Plan Upgrade'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
                <div>
                  <p className="text-xs font-semibold">Allow Branch Overrides</p>
                  <p className="text-[11px] text-muted-foreground">
                    When disabled, every branch automatically uses your Organization Default registration form.
                  </p>
                </div>
                <Switch
                  disabled={branchOverrideLocked || !ent?.allowBranchOverrides}
                  checked={settings.allowBranchOverrides !== false}
                  onCheckedChange={(checked) =>
                    onChangeSettings({ ...settings, allowBranchOverrides: checked })
                  }
                />
              </div>

              {!ent?.allowBranchOverrides && (
                <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-200">
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                    Branch-specific registration overrides require a higher plan tier ({ent?.planName || 'Current Plan'}).
                  </span>
                  <Button asChild size="sm" variant="outline" className="h-7 text-[11px] shrink-0">
                    <Link to="/admin/billing">Upgrade Plan</Link>
                  </Button>
                </div>
              )}

              {workspace?.scope === 'BRANCH' && workspace.branch && (
                <div className="p-3 rounded-xl border border-border bg-secondary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold">
                      Branch: {workspace.branch.name}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {workspace.publishedForm || workspace.draftForm
                        ? 'This branch currently uses a branch-specific custom form.'
                        : 'Inheriting Organization Default form.'}
                    </p>
                  </div>
                  {(workspace.publishedForm || workspace.draftForm) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isResettingBranch}
                      onClick={onResetBranchOverride}
                      className="h-8 text-xs gap-1.5 shrink-0"
                    >
                      {isResettingBranch ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      Reset to Org Default
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 3. Advanced Settings (Collapsed by default) */}
          <Card className="bg-card border-border rounded-2xl shadow-card overflow-hidden">
            <button
              type="button"
              onClick={() => setAdvancedOpen((prev) => !prev)}
              className="w-full p-4 sm:p-5 flex items-center justify-between text-left hover:bg-secondary/20 transition-colors"
              aria-expanded={advancedOpen}
            >
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  Advanced Settings
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Fee registration display options, legacy notes, and version distribution.
                </p>
              </div>
              {advancedOpen ? (
                <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
              )}
            </button>

            {advancedOpen && (
              <CardContent className="pt-0 pb-5 px-4 sm:px-5 space-y-4 border-t border-border/60">
                <div className="pt-4 flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
                  <div>
                    <p className="text-xs font-semibold">Show Fee Setup During Registration</p>
                    <p className="text-[11px] text-muted-foreground">
                      Displays initial fee &amp; security deposit controls inside student registration.
                    </p>
                  </div>
                  <Switch
                    disabled={branchOverrideLocked}
                    checked={settings.showFeeSectionAtRegistration !== false}
                    onCheckedChange={(checked) =>
                      onChangeSettings({ ...settings, showFeeSectionAtRegistration: checked })
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Legacy / Migration Compatibility Note</Label>
                  <Textarea
                    rows={2}
                    disabled={branchOverrideLocked}
                    value={settings.legacyStudentMigrationNote || ''}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, legacyStudentMigrationNote: e.target.value })
                    }
                    placeholder="Optional internal note documenting changes across admission cycles..."
                    className="text-xs bg-secondary/40"
                  />
                </div>

                <div className="space-y-2 pt-2 border-t border-border/60">
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />
                    Active Students by Registration Form Version
                  </p>
                  {!workspace?.legacyVersionBreakdown || workspace.legacyVersionBreakdown.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No active students recorded yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {workspace.legacyVersionBreakdown.map((item) => (
                        <div
                          key={item.version}
                          className="flex items-center justify-between px-3 py-2 rounded-lg border border-border bg-secondary/20 text-xs"
                        >
                          <span>{item.version}</span>
                          <Badge variant="secondary">{item.studentCount}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            )}
          </Card>
        </div>

        {/* RIGHT COLUMN: Plan & Usage, Published Form Versions, Activity History */}
        <div className="lg:col-span-5 space-y-5">
          {/* 1. Plan & Usage */}
          <Card className="bg-card border-border rounded-2xl shadow-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-primary" />
                    Plan &amp; Usage
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Current Plan: <strong className="text-foreground">{ent?.planName || 'Active Plan'}</strong>
                  </CardDescription>
                </div>
                <Button asChild size="sm" variant="outline" className="h-8 text-xs gap-1 shrink-0">
                  <Link to="/admin/billing">
                    <Sparkles className="w-3.5 h-3.5 text-primary" /> Upgrade
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span>Custom Fields Used</span>
                  <span className="font-mono font-semibold">
                    {fieldsUsed} / {fieldLimit === 0 ? 'Unlimited' : fieldLimit}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{
                      width:
                        fieldLimit === 0
                          ? '12%'
                          : `${Math.min(100, Math.round((fieldsUsed / Math.max(1, fieldLimit)) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span>Custom Sections Used</span>
                  <span className="font-mono font-semibold">
                    {sectionsUsed} / {sectionLimit === 0 ? 'Unlimited' : sectionLimit}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{
                      width:
                        sectionLimit === 0
                          ? '12%'
                          : `${Math.min(100, Math.round((sectionsUsed / Math.max(1, sectionLimit)) * 100))}%`,
                    }}
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                {[
                  { label: 'Form Builder', enabled: ent?.canUseBuilder },
                  { label: 'Branch Overrides', enabled: ent?.allowBranchOverrides },
                  { label: 'Advanced Validation', enabled: ent?.allowAdvancedValidation },
                  { label: 'Multi-File Uploads', enabled: ent?.allowMultiFileUpload },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between px-3 py-2 rounded-lg border border-border bg-secondary/15 text-xs"
                  >
                    <span>{item.label}</span>
                    <Badge variant={item.enabled ? 'default' : 'outline'} className="text-[10px]">
                      {item.enabled ? 'Included' : 'Plan Upgrade'}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* 2. Published Form Versions */}
          <Card className="bg-card border-border rounded-2xl shadow-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <History className="w-4 h-4 text-primary" />
                  Published Form Versions
                </CardTitle>
                {versions.length > 3 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setAllVersionsOpen(true)}
                    className="h-7 text-xs px-2 text-primary"
                  >
                    View All ({versions.length})
                  </Button>
                )}
              </div>
              <CardDescription className="text-xs">
                Existing student records always keep the form version they registered with.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4 space-y-2.5">
              {versions.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center">No published versions yet.</p>
              ) : (
                versions.slice(0, 3).map((ver) => (
                  <div
                    key={ver._id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl border border-border bg-secondary/20"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant={ver.status === 'PUBLISHED' ? 'default' : 'outline'} className="text-[10px]">
                          v{ver.version} • {ver.status}
                        </Badge>
                        <span className="text-xs font-semibold truncate">{ver.formName}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1 truncate">
                        {ver.publishedAt ? formatDateDMY(ver.publishedAt) : formatDateDMY(ver.updatedAt)}
                        {ver.publishedBy?.name ? ` • ${ver.publishedBy.name}` : ''}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={loadingVersionId === ver._id}
                      onClick={() => handleInspectVersion(ver._id)}
                      className="h-8 text-xs gap-1 shrink-0"
                    >
                      {loadingVersionId === ver._id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      Inspect
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* 3. Activity History (Concise summary + full log modal) */}
          <Card className="bg-card border-border rounded-2xl shadow-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Clock className="w-4 h-4 text-primary" />
                  Activity History
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setActivityLogOpen(true)}
                  className="h-7 text-xs px-2.5"
                >
                  View Activity Log
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Last Modified</span>
                <span className="font-medium">
                  {lastModifiedAt ? new Date(lastModifiedAt).toLocaleString() : 'Not modified yet'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Last Modified By</span>
                <span className="font-medium">{activeUpdatedBy}</span>
              </div>
              {workspace?.auditHistory && workspace.auditHistory.length > 0 && (
                <div className="pt-2 border-t border-border/60 flex items-start gap-2 text-[11px] text-muted-foreground">
                  <CheckCircle2 className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" />
                  <span className="truncate">
                    Latest: {workspace.auditHistory[0].description || workspace.auditHistory[0].action}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Inspect Version Modal */}
      <Dialog open={!!inspectingVersion} onOpenChange={(open) => !open && setInspectingVersion(null)}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl max-h-[88dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">
              {inspectingVersion?.formName} — Version v{inspectingVersion?.version}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Immutable snapshot ({inspectingVersion?.status})
              {inspectingVersion?.changeSummary ? ` • ${inspectingVersion.changeSummary}` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            {(inspectingVersion?.sections || [])
              .filter((s) => !s.archived)
              .sort((a, b) => a.order - b.order)
              .map((sec) => {
                const secFields = (inspectingVersion?.fields || [])
                  .filter((f) => f.sectionId === sec.sectionId && !f.archived)
                  .sort((a, b) => a.order - b.order);
                return (
                  <div key={sec.sectionId} className="p-3 rounded-xl border border-border bg-secondary/20 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">{sec.title}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {secFields.length} fields
                      </Badge>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {secFields.map((f) => (
                        <div key={f.fieldId} className="text-[11px] p-2 rounded bg-background border border-border flex items-center justify-between gap-2">
                          <span className="truncate font-medium">
                            {f.label}
                            {f.required ? ' *' : ''}
                          </span>
                          <span className="text-[10px] font-mono text-muted-foreground shrink-0">{f.type}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
          </div>
        </DialogContent>
      </Dialog>

      {/* All Versions Modal */}
      <Dialog open={allVersionsOpen} onOpenChange={setAllVersionsOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-xl max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">All Published Form Versions</DialogTitle>
            <DialogDescription className="text-xs">
              Historical versions are preserved intact for enrolled student records.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5 pt-1">
            {versions.map((ver) => (
              <div
                key={ver._id}
                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-border bg-secondary/20"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant={ver.status === 'PUBLISHED' ? 'default' : 'outline'} className="text-[10px]">
                      v{ver.version} • {ver.status}
                    </Badge>
                    <span className="text-xs font-semibold truncate">{ver.formName}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1 truncate">
                    {ver.changeSummary || 'Published snapshot'} •{' '}
                    {ver.publishedAt ? formatDateDMY(ver.publishedAt) : formatDateDMY(ver.updatedAt)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setAllVersionsOpen(false);
                    handleInspectVersion(ver._id);
                  }}
                  className="h-8 text-xs gap-1 shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" /> Inspect
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Full Activity Log Modal */}
      <Dialog open={activityLogOpen} onOpenChange={setActivityLogOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-xl max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">Registration Form Activity Log</DialogTitle>
            <DialogDescription className="text-xs">
              Recorded draft edits, publications, and customization request events.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 pt-1">
            {!workspace?.auditHistory || workspace.auditHistory.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-6">
                No recent builder audit events recorded yet.
              </p>
            ) : (
              workspace.auditHistory.map((evt) => (
                <div key={evt._id} className="text-xs p-3 rounded-xl border border-border bg-secondary/20 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="text-[10px]">
                      {evt.action}
                    </Badge>
                    <span className="text-[10px] text-muted-foreground">
                      {formatDateDMY(evt.timestamp || evt.createdAt)}
                    </span>
                  </div>
                  <p className="text-foreground">{evt.description}</p>
                  {evt.actorEmail && (
                    <p className="text-[11px] text-muted-foreground">By {evt.actorEmail}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
