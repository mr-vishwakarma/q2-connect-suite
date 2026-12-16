import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  GitBranch,
  GripVertical,
  Layers,
  Loader2,
  Lock,
  Monitor,
  Plus,
  Rocket,
  Save,
  Settings2,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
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
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useHostel } from '@/contexts/HostelContext';
import { cn } from '@/lib/utils';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';
import {
  BuilderWorkspaceResponse,
  FieldLibraryDefinition,
  FormMetadataResponse,
  RegistrationField,
  RegistrationFormSettings,
  RegistrationSection,
  StandardSectionTemplate,
  registrationFormService,
} from '@/services/api/registrationForm.service';
import {
  DynamicRegistrationRenderer,
} from '@/components/registration/DynamicRegistrationRenderer';
import {
  buildInitialCustomValues,
  validateCustomFieldsSubmission,
} from '@/components/registration/registrationValidationHelpers';
import { FieldInspectorPanel } from './components/FieldInspectorPanel';
import { FormSettingsTab } from './components/FormSettingsTab';
import { CustomizationRequestsTab } from './components/CustomizationRequestsTab';

function makeSlug(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36) || 'field'
  );
}

export default function RegistrationFormBuilder() {
  const { branches } = useHostel();
  const [selectedScope, setSelectedScope] = useState<string>('org');
  const [activeTab, setActiveTab] = useState<'builder' | 'preview' | 'settings' | 'requests'>('builder');
  const [mobilePanel, setMobilePanel] = useState<'canvas' | 'library' | 'inspector'>('canvas');

  const [metadata, setMetadata] = useState<FormMetadataResponse | null>(null);
  const [workspace, setWorkspace] = useState<BuilderWorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [resettingBranch, setResettingBranch] = useState(false);

  // Editable form state
  const [formName, setFormName] = useState('Student Registration Form');
  const [sections, setSections] = useState<RegistrationSection[]>([]);
  const [fields, setFields] = useState<RegistrationField[]>([]);
  const [settings, setSettings] = useState<RegistrationFormSettings>({
    allowBranchOverrides: true,
    requireGuardianInfo: true,
    showFeeSectionAtRegistration: true,
    legacyStudentMigrationNote: '',
  });

  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Publish modal
  const [publishOpen, setPublishOpen] = useState(false);
  const [changeSummary, setChangeSummary] = useState('');
  const [customSectionTitle, setCustomSectionTitle] = useState('');
  const [addSectionDialogOpen, setAddSectionDialogOpen] = useState(false);

  // Drag & drop state
  const [draggedFieldId, setDraggedFieldId] = useState<string | null>(null);
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);

  // Preview state (never persisted)
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewValues, setPreviewValues] = useState<Record<string, unknown>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});

  const targetHostelId = selectedScope === 'org' ? null : selectedScope;

  const hydrateFromWorkspace = useCallback((ws: BuilderWorkspaceResponse) => {
    const activeDoc = ws.draftForm || ws.publishedForm || ws.inheritedOrgForm;
    if (activeDoc) {
      setFormName(activeDoc.formName || 'Student Registration Form');
      setSections(activeDoc.sections || []);
      setFields(activeDoc.fields || []);
      setSettings(
        activeDoc.settings || {
          allowBranchOverrides: true,
          requireGuardianInfo: true,
          showFeeSectionAtRegistration: true,
          legacyStudentMigrationNote: '',
        }
      );
      setLastSavedAt(activeDoc.updatedAt || null);
      const firstCustomSec = (activeDoc.sections || []).find((s) => !s.archived && !s.isSystem) || activeDoc.sections?.[0];
      setSelectedSectionId(firstCustomSec?.sectionId || null);
      setSelectedFieldId(null);
      setPreviewValues(buildInitialCustomValues(activeDoc.fields || []));
      setPreviewErrors({});
    }
    setIsDirty(false);
  }, []);

  const loadWorkspace = useCallback(async () => {
    try {
      setLoading(true);
      const [metaRes, wsRes] = await Promise.all([
        metadata ? Promise.resolve(metadata) : registrationFormService.getMetadata(),
        registrationFormService.getWorkspace(targetHostelId),
      ]);
      setMetadata(metaRes);
      setWorkspace(wsRes);
      hydrateFromWorkspace(wsRes);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to load Registration Form Builder'));
    } finally {
      setLoading(false);
    }
  }, [targetHostelId, metadata, hydrateFromWorkspace]);

  useEffect(() => {
    loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedScope]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const branchOverrideLocked =
    Boolean(targetHostelId) &&
    !workspace?.entitlement?.allowBranchOverrides;

  const selectedField = useMemo(
    () => fields.find((f) => f.fieldId === selectedFieldId) || null,
    [fields, selectedFieldId]
  );

  const selectedSection = useMemo(
    () => sections.find((s) => s.sectionId === selectedSectionId) || null,
    [sections, selectedSectionId]
  );

  const markDirty = () => setIsDirty(true);

  const handleScopeChange = (nextScope: string) => {
    if (isDirty && !window.confirm('You have unsaved draft changes. Switch scope and discard unsaved edits?')) {
      return;
    }
    setSelectedScope(nextScope);
  };

  // --- Section operations ---
  const handleAddTemplateSection = (tpl: StandardSectionTemplate) => {
    const existing = sections.find((s) => s.sectionId === tpl.sectionId);
    if (existing) {
      if (existing.archived) {
        setSections((prev) =>
          prev.map((s) =>
            s.sectionId === tpl.sectionId ? { ...s, archived: false, enabled: true } : s
          )
        );
        setSelectedSectionId(tpl.sectionId);
        setSelectedFieldId(null);
        markDirty();
        toast.success(`Restored section "${tpl.title}"`);
        return;
      }
      setSelectedSectionId(tpl.sectionId);
      setSelectedFieldId(null);
      toast.info(`"${tpl.title}" is already in this form.`);
      return;
    }

    const nextOrder = sections.filter((s) => !s.archived).length;
    const newSec: RegistrationSection = {
      sectionId: tpl.sectionId,
      title: tpl.title,
      description: tpl.description,
      order: nextOrder,
      enabled: true,
      archived: false,
      isSystem: Boolean(tpl.isSystem),
      isTemplate: true,
    };
    setSections((prev) => [...prev, newSec]);
    setSelectedSectionId(newSec.sectionId);
    setSelectedFieldId(null);
    markDirty();
    setMobilePanel('canvas');
  };

  const handleCreateCustomSection = () => {
    const clean = customSectionTitle.trim();
    if (!clean) {
      toast.error('Enter a section title');
      return;
    }
    const secId = `sec_${makeSlug(clean)}_${Date.now().toString(36).slice(-4)}`;
    const newSec: RegistrationSection = {
      sectionId: secId,
      title: clean,
      description: '',
      order: sections.filter((s) => !s.archived).length,
      enabled: true,
      archived: false,
      isSystem: false,
      isTemplate: false,
    };
    setSections((prev) => [...prev, newSec]);
    setSelectedSectionId(secId);
    setSelectedFieldId(null);
    setCustomSectionTitle('');
    setAddSectionDialogOpen(false);
    markDirty();
  };

  const handleMoveSection = (sectionId: string, dir: -1 | 1) => {
    const visible = [...sections].filter((s) => !s.archived).sort((a, b) => a.order - b.order);
    const idx = visible.findIndex((s) => s.sectionId === sectionId);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= visible.length) return;
    const [moved] = visible.splice(idx, 1);
    visible.splice(targetIdx, 0, moved);
    const orderMap = new Map(visible.map((s, i) => [s.sectionId, i]));
    setSections((prev) =>
      prev.map((s) => (orderMap.has(s.sectionId) ? { ...s, order: orderMap.get(s.sectionId)! } : s))
    );
    markDirty();
  };

  const handleDropSection = (targetSectionId: string) => {
    if (!draggedSectionId || draggedSectionId === targetSectionId) return;
    const visible = [...sections].filter((s) => !s.archived).sort((a, b) => a.order - b.order);
    const fromIdx = visible.findIndex((s) => s.sectionId === draggedSectionId);
    const toIdx = visible.findIndex((s) => s.sectionId === targetSectionId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = visible.splice(fromIdx, 1);
    visible.splice(toIdx, 0, moved);
    const orderMap = new Map(visible.map((s, i) => [s.sectionId, i]));
    setSections((prev) =>
      prev.map((s) => (orderMap.has(s.sectionId) ? { ...s, order: orderMap.get(s.sectionId)! } : s))
    );
    setDraggedSectionId(null);
    markDirty();
  };

  const handleArchiveSection = (section: RegistrationSection) => {
    if (section.isSystem) {
      toast.error('System sections cannot be archived.');
      return;
    }
    const sectionFields = fields.filter((f) => f.sectionId === section.sectionId && !f.archived);
    if (sectionFields.some((f) => f.hasResponses)) {
      setSections((prev) =>
        prev.map((s) => (s.sectionId === section.sectionId ? { ...s, archived: true, enabled: false } : s))
      );
      toast.info(`Archived "${section.title}". Existing student answers remain preserved.`);
    } else {
      setSections((prev) =>
        prev.map((s) => (s.sectionId === section.sectionId ? { ...s, archived: true, enabled: false } : s))
      );
      setFields((prev) =>
        prev.map((f) =>
          f.sectionId === section.sectionId && !f.isSystem ? { ...f, archived: true, enabled: false } : f
        )
      );
    }
    markDirty();
  };

  // --- Field operations ---
  const ensureTargetCustomSectionId = (): string => {
    if (selectedSectionId) {
      const sec = sections.find((s) => s.sectionId === selectedSectionId && !s.archived && !s.isSystem);
      if (sec) return sec.sectionId;
    }
    const existingCustom = sections.find((s) => !s.archived && !s.isSystem);
    if (existingCustom) return existingCustom.sectionId;

    const createdId = 'sec_additional_info';
    const nextSec: RegistrationSection = {
      sectionId: createdId,
      title: 'Additional Information',
      description: 'Custom organization-specific admission details.',
      order: sections.filter((s) => !s.archived).length,
      enabled: true,
      archived: false,
      isSystem: false,
      isTemplate: true,
    };
    setSections((prev) => [...prev, nextSec]);
    return createdId;
  };

  const handleAddField = (def: FieldLibraryDefinition, overrideSectionId?: string) => {
    if (def.type === 'file_multiple' && !workspace?.entitlement?.allowMultiFileUpload) {
      toast.info('Multi-file uploads require a plan upgrade. Saved layouts are still protected.');
    }

    const secId = overrideSectionId || ensureTargetCustomSectionId();
    const uniqueSuffix = Date.now().toString(36).slice(-4);
    const fieldId = `custom_${makeSlug(def.label)}_${uniqueSuffix}`;
    const existingInSec = fields.filter((f) => f.sectionId === secId && !f.archived);

    const newField: RegistrationField = {
      fieldId,
      sectionId: secId,
      label: def.label,
      type: def.type,
      isSystem: false,
      locked: false,
      placeholder: '',
      helpText: '',
      required: false,
      order: existingInSec.length,
      enabled: true,
      archived: false,
      hasResponses: false,
      sensitivityLevel: 'standard',
      options:
        def.type === 'dropdown' || def.type === 'multi_select'
          ? [
              { optionId: `opt_${Date.now()}_1`, label: 'Option 1', value: 'option_1', order: 0, archived: false },
              { optionId: `opt_${Date.now()}_2`, label: 'Option 2', value: 'option_2', order: 1, archived: false },
            ]
          : [],
      validation:
        def.type === 'phone'
          ? { defaultCountryCode: '+91', allowedCountryCodes: ['+91', '+1', '+44', '+971', '+65'] }
          : def.type === 'file_single' || def.type === 'file_multiple'
            ? {
                allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
                maxFileSizeMb: 5,
                maxFiles: def.type === 'file_multiple' ? 3 : 1,
              }
            : {},
    };

    setFields((prev) => [...prev, newField]);
    setSelectedSectionId(secId);
    setSelectedFieldId(fieldId);
    markDirty();
    setMobilePanel('inspector');
  };

  const handleDuplicateField = (field: RegistrationField) => {
    if (field.isSystem || field.locked) return;
    const copyId = `${field.fieldId}_copy_${Date.now().toString(36).slice(-3)}`;
    const clone: RegistrationField = {
      ...JSON.parse(JSON.stringify(field)),
      fieldId: copyId,
      label: `${field.label} (Copy)`,
      hasResponses: false,
      order: fields.filter((f) => f.sectionId === field.sectionId && !f.archived).length,
    };
    setFields((prev) => [...prev, clone]);
    setSelectedFieldId(copyId);
    markDirty();
  };

  const handleDeleteOrArchiveField = (field: RegistrationField) => {
    if (field.isSystem || field.locked) {
      toast.error('System-managed fields cannot be deleted.');
      return;
    }
    if (field.hasResponses) {
      setFields((prev) =>
        prev.map((f) => (f.fieldId === field.fieldId ? { ...f, archived: true, enabled: false } : f))
      );
      toast.info(`Archived "${field.label}" to preserve historical student records.`);
    } else {
      setFields((prev) => prev.filter((f) => f.fieldId !== field.fieldId));
    }
    if (selectedFieldId === field.fieldId) setSelectedFieldId(null);
    markDirty();
  };

  const handleMoveField = (field: RegistrationField, dir: -1 | 1) => {
    const siblings = fields
      .filter((f) => f.sectionId === field.sectionId && !f.archived)
      .sort((a, b) => a.order - b.order);
    const idx = siblings.findIndex((f) => f.fieldId === field.fieldId);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= siblings.length) return;
    const [moved] = siblings.splice(idx, 1);
    siblings.splice(targetIdx, 0, moved);
    const orderMap = new Map(siblings.map((f, i) => [f.fieldId, i]));
    setFields((prev) =>
      prev.map((f) => (orderMap.has(f.fieldId) ? { ...f, order: orderMap.get(f.fieldId)! } : f))
    );
    markDirty();
  };

  const handleDropField = (targetSectionId: string, targetFieldId?: string) => {
    if (!draggedFieldId) return;
    const moving = fields.find((f) => f.fieldId === draggedFieldId);
    if (!moving || moving.isSystem || moving.locked) {
      setDraggedFieldId(null);
      return;
    }

    const updated = fields.map((f) =>
      f.fieldId === draggedFieldId ? { ...f, sectionId: targetSectionId } : f
    );
    const siblings = updated
      .filter((f) => f.sectionId === targetSectionId && !f.archived)
      .sort((a, b) => a.order - b.order);

    const fromIdx = siblings.findIndex((f) => f.fieldId === draggedFieldId);
    let toIdx = targetFieldId ? siblings.findIndex((f) => f.fieldId === targetFieldId) : siblings.length - 1;
    if (toIdx < 0) toIdx = siblings.length - 1;

    if (fromIdx !== -1 && toIdx !== -1) {
      const [item] = siblings.splice(fromIdx, 1);
      siblings.splice(toIdx, 0, item);
    }

    const orderMap = new Map(siblings.map((f, i) => [f.fieldId, i]));
    setFields(
      updated.map((f) => (orderMap.has(f.fieldId) ? { ...f, order: orderMap.get(f.fieldId)! } : f))
    );
    setDraggedFieldId(null);
    markDirty();
  };

  // --- Save Draft & Publish ---
  const handleSaveDraft = async () => {
    try {
      setSaving(true);
      const saved = await registrationFormService.saveDraft({
        hostelId: targetHostelId,
        formName,
        sections,
        fields,
        settings,
      });
      setIsDirty(false);
      setLastSavedAt(saved.updatedAt || new Date().toISOString());
      toast.success('Draft registration form saved.');
      const ws = await registrationFormService.getWorkspace(targetHostelId);
      setWorkspace(ws);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to save draft'));
    } finally {
      setSaving(false);
    }
  };

  const handlePublishConfirm = async () => {
    try {
      setPublishing(true);
      const published = await registrationFormService.publishForm({
        hostelId: targetHostelId,
        formName,
        sections,
        fields,
        settings,
        changeSummary: changeSummary.trim(),
      });
      setIsDirty(false);
      setPublishOpen(false);
      setChangeSummary('');
      setLastSavedAt(published.publishedAt || new Date().toISOString());
      toast.success(`Published v${published.version} successfully!`);
      await loadWorkspace();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to publish form'));
    } finally {
      setPublishing(false);
    }
  };

  const handleResetBranch = async () => {
    if (!targetHostelId) return;
    if (!window.confirm('Reset this branch form to inherit the Organization Default?')) return;
    try {
      setResettingBranch(true);
      const res = await registrationFormService.resetBranchOverride(targetHostelId);
      toast.success(res.message);
      await loadWorkspace();
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to reset branch override'));
    } finally {
      setResettingBranch(false);
    }
  };

  const visibleSections = useMemo(
    () => [...sections].filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [sections]
  );

  const groupedLibrary = useMemo(() => {
    const lib = metadata?.fieldLibrary || [];
    return {
      basic: lib.filter((f) => f.category === 'basic'),
      selection: lib.filter((f) => f.category === 'selection'),
      file: lib.filter((f) => f.category === 'file'),
    };
  }, [metadata]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 text-muted-foreground">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-xs font-medium">Loading Student Registration Form Builder...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-12 max-w-[1600px] mx-auto">
      {/* TOP TOOLBAR */}
      <div className="bg-card border border-border rounded-2xl p-4 shadow-sm space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-2 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-[11px] font-semibold border-primary/40 text-primary">
                {workspace?.scope === 'BRANCH'
                  ? `Branch: ${workspace.branch?.name || 'Selected'}`
                  : 'Organization Default'}
              </Badge>
              {workspace?.publishedForm ? (
                <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 text-[11px]">
                  Published v{workspace.publishedForm.version}
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-[11px]">
                  Inheriting Org v{workspace?.inheritedOrgForm?.version || 1}
                </Badge>
              )}
              {(workspace?.draftForm || isDirty) && (
                <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 text-[11px]">
                  {isDirty ? 'Unsaved Changes' : `Draft v${workspace?.draftForm?.version}`}
                </Badge>
              )}
              {lastSavedAt && (
                <span className="text-[11px] text-muted-foreground">
                  Last saved {new Date(lastSavedAt).toLocaleString()}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <Input
                value={formName}
                disabled={branchOverrideLocked}
                onChange={(e) => {
                  setFormName(e.target.value);
                  markDirty();
                }}
                aria-label="Registration Form Name"
                className="h-9 text-sm font-bold max-w-md bg-secondary/40"
              />
              {branches && branches.length > 0 && (
                <Select value={selectedScope} onValueChange={handleScopeChange}>
                  <SelectTrigger className="h-9 text-xs w-full sm:w-64">
                    <GitBranch className="w-3.5 h-3.5 mr-1.5 text-primary shrink-0" />
                    <SelectValue placeholder="Select Form Scope" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="org">Organization Default (All Branches)</SelectItem>
                    {branches.map((b) => (
                      <SelectItem key={b._id} value={b._id}>
                        Branch Override: {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPreviewValues(buildInitialCustomValues(fields));
                setPreviewErrors({});
                setActiveTab('preview');
              }}
              className="h-9 text-xs gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" /> Preview
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving || branchOverrideLocked}
              onClick={handleSaveDraft}
              className="h-9 text-xs gap-1.5"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Draft
            </Button>

            <Button
              type="button"
              size="sm"
              disabled={publishing || branchOverrideLocked}
              onClick={() => setPublishOpen(true)}
              className="h-9 text-xs gap-1.5 font-semibold"
            >
              {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Rocket className="w-3.5 h-3.5" />}
              Publish Changes
            </Button>
          </div>
        </div>

        {branchOverrideLocked && (
          <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-200">
            <span className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0 text-amber-400" />
              Branch-specific form overrides are not enabled on your current plan ({workspace?.entitlement?.planName}). This branch currently inherits the Organization Default form.
            </span>
            <Button asChild size="sm" variant="outline" className="h-7 text-[11px] shrink-0">
              <Link to="/admin/billing">Upgrade Plan</Link>
            </Button>
          </div>
        )}
      </div>

      {/* 4 MAIN TABS */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="space-y-4">
        <TabsList className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex h-auto p-1 bg-card border border-border rounded-xl gap-1">
          <TabsTrigger value="builder" className="text-xs gap-1.5 py-2">
            <SlidersHorizontal className="w-3.5 h-3.5" /> Form Builder
          </TabsTrigger>
          <TabsTrigger
            value="preview"
            onClick={() => {
              setPreviewValues(buildInitialCustomValues(fields));
              setPreviewErrors({});
            }}
            className="text-xs gap-1.5 py-2"
          >
            <Eye className="w-3.5 h-3.5" /> Preview
          </TabsTrigger>
          <TabsTrigger value="settings" className="text-xs gap-1.5 py-2">
            <Settings2 className="w-3.5 h-3.5" /> Form Settings
          </TabsTrigger>
          <TabsTrigger value="requests" className="text-xs gap-1.5 py-2">
            <FileText className="w-3.5 h-3.5" /> Customization Requests
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: FORM BUILDER */}
        <TabsContent value="builder" className="space-y-4 mt-0">
          {/* Mobile Sub-panel Switcher */}
          <div className="grid grid-cols-3 gap-1.5 lg:hidden bg-card p-1 rounded-xl border border-border">
            {[
              { id: 'library', label: 'Field Library' },
              { id: 'canvas', label: 'Form Canvas' },
              { id: 'inspector', label: 'Properties' },
            ].map((pane) => (
              <Button
                key={pane.id}
                type="button"
                size="sm"
                variant={mobilePanel === pane.id ? 'default' : 'ghost'}
                onClick={() => setMobilePanel(pane.id as typeof mobilePanel)}
                className="h-8 text-xs"
              >
                {pane.label}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT PANEL: Field Library & Standard Sections */}
            <div className={cn('lg:col-span-3 space-y-4', mobilePanel !== 'library' && 'hidden lg:block')}>
              <Card className="border-border">
                <CardHeader className="py-3 px-4 border-b border-border/60">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-primary" /> Field Library
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-3 space-y-4">
                  {[
                    { title: 'Basic Fields', items: groupedLibrary.basic },
                    { title: 'Selection Fields', items: groupedLibrary.selection },
                    { title: 'File Uploads', items: groupedLibrary.file },
                  ].map((group) => (
                    <div key={group.title} className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider px-1">
                        {group.title}
                      </p>
                      <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
                        {group.items.map((def) => {
                          const multiBlocked =
                            def.requiresMultiFileEntitlement &&
                            !workspace?.entitlement?.allowMultiFileUpload;
                          return (
                            <button
                              key={def.type}
                              type="button"
                              disabled={branchOverrideLocked || multiBlocked}
                              onClick={() => handleAddField(def)}
                              className={cn(
                                'w-full text-left px-2.5 py-2 rounded-lg border border-border bg-secondary/25 hover:bg-secondary/60 hover:border-primary/40 transition-colors flex items-center justify-between gap-2 text-xs',
                                (branchOverrideLocked || multiBlocked) && 'opacity-50 cursor-not-allowed'
                              )}
                            >
                              <span className="truncate font-medium">{def.label}</span>
                              {multiBlocked ? (
                                <Badge variant="outline" className="text-[9px] shrink-0">Upgrade</Badge>
                              ) : (
                                <Plus className="w-3.5 h-3.5 text-primary shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card className="border-border">
                <CardHeader className="py-3 px-4 border-b border-border/60 flex flex-row items-center justify-between">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-primary" /> Standard Sections
                  </CardTitle>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={branchOverrideLocked}
                    onClick={() => setAddSectionDialogOpen(true)}
                    className="h-7 px-2 text-[11px] gap-1"
                  >
                    <Plus className="w-3 h-3" /> Custom
                  </Button>
                </CardHeader>
                <CardContent className="p-3 space-y-1.5">
                  {(metadata?.standardSectionTemplates || []).map((tpl) => (
                    <button
                      key={tpl.sectionId}
                      type="button"
                      disabled={branchOverrideLocked}
                      onClick={() => handleAddTemplateSection(tpl)}
                      className="w-full text-left px-2.5 py-2 rounded-lg border border-border bg-secondary/20 hover:bg-secondary/50 transition-colors flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate font-medium">{tpl.title}</span>
                      <Plus className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    </button>
                  ))}
                </CardContent>
              </Card>
            </div>

            {/* CENTER PANEL: Current Registration Form Canvas */}
            <div className={cn('lg:col-span-5 space-y-3', mobilePanel !== 'canvas' && 'hidden lg:block')}>
              {visibleSections.length === 0 ? (
                <Card className="border-dashed border-border">
                  <CardContent className="py-12 text-center text-xs text-muted-foreground">
                    Add a section from the panel to start building your registration form.
                  </CardContent>
                </Card>
              ) : (
                visibleSections.map((sec, secIdx) => {
                  const secFields = fields
                    .filter((f) => f.sectionId === sec.sectionId && !f.archived)
                    .sort((a, b) => a.order - b.order);
                  const isSecSelected = selectedSectionId === sec.sectionId && !selectedFieldId;

                  return (
                    <Card
                      key={sec.sectionId}
                      draggable={!branchOverrideLocked}
                      onDragStart={() => setDraggedSectionId(sec.sectionId)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (draggedFieldId) {
                          handleDropField(sec.sectionId);
                        } else if (draggedSectionId) {
                          handleDropSection(sec.sectionId);
                        }
                      }}
                      className={cn(
                        'border transition-colors',
                        isSecSelected ? 'border-primary shadow-sm' : 'border-border'
                      )}
                    >
                      <CardHeader
                        onClick={() => {
                          setSelectedSectionId(sec.sectionId);
                          setSelectedFieldId(null);
                          setMobilePanel('inspector');
                        }}
                        className="py-3 px-4 border-b border-border/60 cursor-pointer flex flex-row items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold truncate">{sec.title}</span>
                              {sec.isSystem && (
                                <Badge variant="outline" className="text-[10px] gap-1 shrink-0">
                                  <Lock className="w-2.5 h-2.5" /> System
                                </Badge>
                              )}
                              {sec.enabled === false && (
                                <Badge variant="secondary" className="text-[10px]">Disabled</Badge>
                              )}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={secIdx === 0 || branchOverrideLocked}
                            onClick={() => handleMoveSection(sec.sectionId, -1)}
                            className="h-7 w-7"
                            title="Move Section Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={secIdx === visibleSections.length - 1 || branchOverrideLocked}
                            onClick={() => handleMoveSection(sec.sectionId, 1)}
                            className="h-7 w-7"
                            title="Move Section Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </Button>
                          {!sec.isSystem && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={branchOverrideLocked}
                              onClick={() => handleArchiveSection(sec)}
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              title="Archive Section"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </CardHeader>

                      <CardContent className="p-3 space-y-2">
                        {secFields.length === 0 ? (
                          <div
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => handleDropField(sec.sectionId)}
                            className="py-5 text-center rounded-lg border border-dashed border-border text-[11px] text-muted-foreground"
                          >
                            Drop a field here or click a field type from the library.
                          </div>
                        ) : (
                          secFields.map((field, fIdx) => {
                            const isSelected = selectedFieldId === field.fieldId;
                            const isLocked = Boolean(field.isSystem || field.locked);
                            return (
                              <div
                                key={field.fieldId}
                                draggable={!branchOverrideLocked && !isLocked}
                                onDragStart={(e) => {
                                  e.stopPropagation();
                                  setDraggedFieldId(field.fieldId);
                                }}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => {
                                  e.stopPropagation();
                                  handleDropField(sec.sectionId, field.fieldId);
                                }}
                                onClick={() => {
                                  setSelectedSectionId(sec.sectionId);
                                  setSelectedFieldId(field.fieldId);
                                  setMobilePanel('inspector');
                                }}
                                className={cn(
                                  'flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors',
                                  isSelected
                                    ? 'bg-primary/10 border-primary'
                                    : 'bg-secondary/20 border-border hover:border-border/80'
                                )}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <GripVertical className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs font-semibold truncate">
                                        {field.label}
                                      </span>
                                      {field.required && <span className="text-destructive text-xs">*</span>}
                                      {isLocked && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                                      {field.hasResponses && (
                                        <Badge variant="outline" className="text-[9px] px-1 py-0">
                                          In Use
                                        </Badge>
                                      )}
                                      {field.enabled === false && (
                                        <Badge variant="secondary" className="text-[9px] px-1 py-0">
                                          Hidden
                                        </Badge>
                                      )}
                                    </div>
                                    <p className="text-[10px] font-mono text-muted-foreground truncate">
                                      {field.type} • {field.fieldId}
                                    </p>
                                  </div>
                                </div>

                                <div
                                  className="flex items-center gap-0.5 shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={fIdx === 0 || branchOverrideLocked}
                                    onClick={() => handleMoveField(field, -1)}
                                    className="h-7 w-7"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={fIdx === secFields.length - 1 || branchOverrideLocked}
                                    onClick={() => handleMoveField(field, 1)}
                                    className="h-7 w-7"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </Button>
                                  {!isLocked && (
                                    <>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        disabled={branchOverrideLocked}
                                        onClick={() => handleDuplicateField(field)}
                                        className="h-7 w-7"
                                        title="Duplicate Field"
                                      >
                                        <Copy className="w-3 h-3" />
                                      </Button>
                                      <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        disabled={branchOverrideLocked}
                                        onClick={() => handleDeleteOrArchiveField(field)}
                                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                        title={field.hasResponses ? 'Archive Field' : 'Remove Field'}
                                      >
                                        {field.hasResponses ? (
                                          <Archive className="w-3 h-3" />
                                        ) : (
                                          <Trash2 className="w-3 h-3" />
                                        )}
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}

                        {!sec.isSystem && !branchOverrideLocked && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleAddField(
                                groupedLibrary.basic[0] || {
                                  type: 'short_text',
                                  label: 'Short Text',
                                  category: 'basic',
                                  description: '',
                                },
                                sec.sectionId
                              )
                            }
                            className="w-full h-8 text-xs border-dashed gap-1.5 mt-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add Field to {sec.title}
                          </Button>
                        )}
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>

            {/* RIGHT PANEL: Properties Inspector */}
            <div className={cn('lg:col-span-4', mobilePanel !== 'inspector' && 'hidden lg:block')}>
              <Card className="border-border lg:sticky lg:top-4">
                <CardContent className="p-4 max-h-[80vh] overflow-y-auto">
                  <FieldInspectorPanel
                    selectedField={selectedField}
                    selectedSection={selectedSection}
                    sections={sections}
                    entitlement={workspace?.entitlement || metadata?.entitlement || null}
                    onUpdateField={(fieldId, updater) => {
                      setFields((prev) => prev.map((f) => (f.fieldId === fieldId ? updater(f) : f)));
                      markDirty();
                    }}
                    onUpdateSection={(sectionId, updater) => {
                      setSections((prev) =>
                        prev.map((s) => (s.sectionId === sectionId ? updater(s) : s))
                      );
                      markDirty();
                    }}
                  />
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: INTERACTIVE PREVIEW */}
        <TabsContent value="preview" className="space-y-4 mt-0">
          <div className="bg-card border border-border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-bold flex items-center gap-2">
                <Eye className="w-4 h-4 text-primary" /> Live Registration Preview ({formName})
              </p>
              <p className="text-xs text-muted-foreground">
                Test validations and layout responsiveness. Preview submissions are never saved to student records.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-border p-0.5 bg-secondary/30">
                <Button
                  type="button"
                  size="sm"
                  variant={previewViewport === 'desktop' ? 'default' : 'ghost'}
                  onClick={() => setPreviewViewport('desktop')}
                  className="h-7 px-2.5 text-xs gap-1"
                >
                  <Monitor className="w-3.5 h-3.5" /> Desktop
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={previewViewport === 'mobile' ? 'default' : 'ghost'}
                  onClick={() => setPreviewViewport('mobile')}
                  className="h-7 px-2.5 text-xs gap-1"
                >
                  <Smartphone className="w-3.5 h-3.5" /> Mobile
                </Button>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const check = validateCustomFieldsSubmission(sections, fields, previewValues);
                  setPreviewErrors(check.errors);
                  if (check.valid) {
                    toast.success('Preview validation passed! All custom fields are valid.');
                  } else {
                    toast.error(check.firstError || 'Fix validation errors highlighted below.');
                  }
                }}
                className="h-8 text-xs gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Test Validation
              </Button>
            </div>
          </div>

          <div
            className={cn(
              'mx-auto transition-all',
              previewViewport === 'mobile'
                ? 'max-w-[375px] border-4 border-zinc-800 rounded-3xl p-3 bg-background shadow-2xl'
                : 'max-w-4xl'
            )}
          >
            <DynamicRegistrationRenderer
              sections={sections}
              fields={fields}
              values={previewValues}
              onChange={(fieldId, nextVal) => {
                setPreviewValues((prev) => ({ ...prev, [fieldId]: nextVal }));
                if (previewErrors[fieldId]) {
                  setPreviewErrors((prev) => {
                    const copy = { ...prev };
                    delete copy[fieldId];
                    return copy;
                  });
                }
              }}
              errors={previewErrors}
              mode="preview"
              showSystemSectionsInPreview
            />
          </div>
        </TabsContent>

        {/* TAB 3: FORM SETTINGS */}
        <TabsContent value="settings" className="mt-0">
          <FormSettingsTab
            workspace={workspace}
            settings={settings}
            onChangeSettings={(next) => {
              setSettings(next);
              markDirty();
            }}
            onResetBranchOverride={handleResetBranch}
            isResettingBranch={resettingBranch}
          />
        </TabsContent>

        {/* TAB 4: LEVEL 2 CUSTOMIZATION REQUESTS */}
        <TabsContent value="requests" className="mt-0">
          <CustomizationRequestsTab
            activeHostelId={targetHostelId}
            registrationFormId={workspace?.publishedForm?._id || workspace?.draftForm?._id || null}
          />
        </TabsContent>
      </Tabs>

      {/* Add Custom Section Dialog */}
      <Dialog open={addSectionDialogOpen} onOpenChange={setAddSectionDialogOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Add Custom Section</DialogTitle>
            <DialogDescription className="text-xs">
              Create a new registration group (for example: Employment Details, Scholarship, or Alumni Info).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">Section Title</Label>
            <Input
              value={customSectionTitle}
              onChange={(e) => setCustomSectionTitle(e.target.value)}
              placeholder="e.g., Employment / Internship Details"
              className="h-9 text-xs"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAddSectionDialogOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="button" onClick={handleCreateCustomSection} className="text-xs">
              Add Section
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Publish Confirmation Dialog */}
      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Rocket className="w-4 h-4 text-primary" /> Publish Form Version
            </DialogTitle>
            <DialogDescription className="text-xs">
              Publishing creates a new immutable snapshot for upcoming student registrations. Previously enrolled students will keep their recorded version and answers.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>
                Target Scope: <strong>{workspace?.scope === 'BRANCH' ? workspace.branch?.name : 'Organization Default'}</strong>
              </span>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Change Summary (optional)</Label>
              <Textarea
                rows={3}
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="e.g., Added college name and ID upload fields for 2027 intake..."
                className="text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPublishOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="button" disabled={publishing} onClick={handlePublishConfirm} className="text-xs gap-1.5">
              {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Rocket className="w-3.5 h-3.5" />}
              Confirm &amp; Publish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
