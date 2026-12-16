import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Clock,
  Eye,
  GitBranch,
  History,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
  settings: RegistrationFormSettings;
  onChangeSettings: (next: RegistrationFormSettings) => void;
  onResetBranchOverride: () => Promise<void>;
  isResettingBranch: boolean;
}

export function FormSettingsTab({
  workspace,
  settings,
  onChangeSettings,
  onResetBranchOverride,
  isResettingBranch,
}: FormSettingsTabProps) {
  const [inspectingVersion, setInspectingVersion] = useState<RegistrationFormDoc | null>(null);
  const [loadingVersionId, setLoadingVersionId] = useState<string | null>(null);

  const ent = workspace?.entitlement;
  const usage = workspace?.usage;

  const fieldLimit = ent?.maxCustomFields ?? 10;
  const sectionLimit = ent?.maxCustomSections ?? 3;
  const fieldsUsed = usage?.customFieldsCount ?? 0;
  const sectionsUsed = usage?.customSectionsCount ?? 0;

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
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Form Behavior Settings */}
        <Card className="border-border">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-primary" />
              Registration Form Behavior
            </CardTitle>
            <CardDescription className="text-xs">
              Configure branch inheritance and legacy migration notes for this form.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
              <div>
                <p className="text-xs font-semibold">Allow Branch Overrides</p>
                <p className="text-[11px] text-muted-foreground">
                  Permit branches to maintain custom variants (subject to subscription entitlement).
                </p>
              </div>
              <Switch
                checked={settings.allowBranchOverrides !== false}
                onCheckedChange={(checked) =>
                  onChangeSettings({ ...settings, allowBranchOverrides: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-secondary/20">
              <div>
                <p className="text-xs font-semibold">Require Parent / Guardian Details</p>
                <p className="text-[11px] text-muted-foreground">
                  Recommended for emergency contact compliance during student registration.
                </p>
              </div>
              <Switch
                checked={settings.requireGuardianInfo !== false}
                onCheckedChange={(checked) =>
                  onChangeSettings({ ...settings, requireGuardianInfo: checked })
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Legacy / Migration Compatibility Note</Label>
              <Textarea
                rows={2}
                value={settings.legacyStudentMigrationNote || ''}
                onChange={(e) =>
                  onChangeSettings({ ...settings, legacyStudentMigrationNote: e.target.value })
                }
                placeholder="Optional note explaining transition from older registration versions..."
                className="text-xs"
              />
            </div>

            {workspace?.scope === 'BRANCH' && workspace.branch && (
              <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5" /> Branch Scope: {workspace.branch.name}
                  </p>
                  <p className="text-[11px] text-amber-300/80">
                    {workspace.publishedForm || workspace.draftForm
                      ? 'This branch uses its own custom form override.'
                      : 'Currently inheriting Organization Default form.'}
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

        {/* Plan Entitlements & Capacity Quotas */}
        <Card className="border-border">
          <CardHeader className="pb-3 border-b border-border/60">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-primary" />
                  Plan Entitlements &amp; Limits
                </CardTitle>
                <CardDescription className="text-xs">
                  Active Plan: <strong className="text-foreground">{ent?.planName || 'Current Plan'}</strong>
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline" className="h-8 text-xs gap-1.5">
                <Link to="/admin/billing">
                  <Sparkles className="w-3.5 h-3.5 text-primary" /> Upgrade Plan
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="space-y-2">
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
                        ? '15%'
                        : `${Math.min(100, Math.round((fieldsUsed / Math.max(1, fieldLimit)) * 100))}%`,
                  }}
                />
              </div>
            </div>

            <div className="space-y-2">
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
                        ? '15%'
                        : `${Math.min(100, Math.round((sectionsUsed / Math.max(1, sectionLimit)) * 100))}%`,
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {[
                { label: 'Form Builder', enabled: ent?.canUseBuilder },
                { label: 'Advanced Field Validation', enabled: ent?.allowAdvancedValidation },
                { label: 'Branch Form Overrides', enabled: ent?.allowBranchOverrides },
                { label: 'Multi-File Upload', enabled: ent?.allowMultiFileUpload },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-secondary/15 text-xs"
                >
                  <span className="truncate">{item.label}</span>
                  <Badge variant={item.enabled ? 'default' : 'outline'} className="text-[10px] shrink-0">
                    {item.enabled ? 'Included' : 'Plan Upgrade'}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Published Version History & Legacy Student Compatibility */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-border">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <History className="w-4 h-4 text-primary" />
              Published Form Versions
            </CardTitle>
            <CardDescription className="text-xs">
              Existing students retain their recorded version; only new registrations use the latest published version.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {!workspace?.versions || workspace.versions.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">No published versions yet.</p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {workspace.versions.map((ver) => (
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
                        {ver.changeSummary || 'Published snapshot'}
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {ver.publishedAt ? formatDateDMY(ver.publishedAt) : formatDateDMY(ver.updatedAt)}
                        {ver.publishedBy?.name ? ` • by ${ver.publishedBy.name}` : ''}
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
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="border-border">
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Enrolled Student Version Distribution
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              {!workspace?.legacyVersionBreakdown || workspace.legacyVersionBreakdown.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-3">
                  No active students enrolled yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {workspace.legacyVersionBreakdown.map((item) => (
                    <div
                      key={item.version}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-border bg-secondary/20 text-xs"
                    >
                      <span className="font-medium">{item.version}</span>
                      <Badge variant="secondary">{item.studentCount} students</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border">
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-primary" />
                Recent Builder Audit History
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              {!workspace?.auditHistory || workspace.auditHistory.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-3">No recent builder audit events.</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {workspace.auditHistory.slice(0, 12).map((evt) => (
                    <div key={evt._id} className="text-xs p-2.5 rounded-lg border border-border/70 bg-secondary/15">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="text-[10px]">
                          {evt.action}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground">
                          {formatDateDMY(evt.timestamp || evt.createdAt)}
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-1">{evt.description}</p>
                    </div>
                  ))}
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
    </div>
  );
}
