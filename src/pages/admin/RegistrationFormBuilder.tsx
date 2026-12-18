import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  FileText,
  GitBranch,
  GripVertical,
  Layers,
  Loader2,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Rocket,
  Save,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useHostel } from '@/contexts/HostelContext';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';
import {
  BuilderWorkspaceResponse,
  CollectionStage,
  FormMetadataResponse,
  PublishRolloutPolicy,
  RegistrationField,
  RegistrationFormSettings,
  RegistrationSection,
  StandardSectionTemplate,
  registrationFormService,
} from '@/services/api/registrationForm.service';
import { RegistrationPreviewScreen } from '@/components/registration/RegistrationPreviewScreen';
import {
  buildInitialCustomValues,
} from '@/components/registration/registrationValidationHelpers';
import { QuestionCard } from './components/QuestionCard';
import { SectionEditDialog } from './components/SectionEditDialog';
import { FormSettingsTab } from './components/FormSettingsTab';
import { CustomizationRequestsTab } from './components/CustomizationRequestsTab';

function makeSlug(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 34) || 'field'
  );
}

export default function RegistrationFormBuilder() {
  const { branches, currentBranch, selectedHostel } = useHostel();
  const [selectedScope, setSelectedScope] = useState<string>('org');
  const [activeTab, setActiveTab] = useState<'builder' | 'preview' | 'settings' | 'requests'>('builder');

  const [metadata, setMetadata] = useState<FormMetadataResponse | null>(null);
  const [workspace, setWorkspace] = useState<BuilderWorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [resettingBranch, setResettingBranch] = useState(false);

  // Form definition state
  const [formName, setFormName] = useState('Student Registration Form');
  const [sections, setSections] = useState<RegistrationSection[]>([]);
  const [fields, setFields] = useState<RegistrationField[]>([]);
  const [settings, setSettings] = useState<RegistrationFormSettings>({
    formDescription: '',
    allowBranchOverrides: true,
    requireGuardianInfo: true,
    showFeeSectionAtRegistration: true,
    legacyStudentMigrationNote: '',
    enableProfileCompletion: true,
    requireProfileCompletion: false,
    allowSaveAndContinueLater: true,
    showProfileCompletionReminder: true,
  });

  // Builder UI interaction state
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [newlyAddedFieldId, setNewlyAddedFieldId] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [isDirty, setIsDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Drag & drop state
  const [draggedFieldId, setDraggedFieldId] = useState<string | null>(null);
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);

  // Dialogs
  const [publishOpen, setPublishOpen] = useState(false);
  const [changeSummary, setChangeSummary] = useState('');
  const [rolloutPolicy, setRolloutPolicy] = useState<PublishRolloutPolicy>('NEW_AND_INCOMPLETE');
  const [sectionDialog, setSectionDialog] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    section?: RegistrationSection | null;
  }>({ open: false, mode: 'create', section: null });
  const [pendingDeleteField, setPendingDeleteField] = useState<RegistrationField | null>(null);
  const [pendingDeleteSection, setPendingDeleteSection] = useState<RegistrationSection | null>(null);

  // Preview state
  const [previewValues, setPreviewValues] = useState<Record<string, unknown>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});

  const targetHostelId = selectedScope === 'org' ? null : selectedScope;

  const hydrateFromWorkspace = useCallback((ws: BuilderWorkspaceResponse) => {
    const activeDoc = ws.draftForm || ws.publishedForm || ws.inheritedOrgForm;
    if (activeDoc) {
      setFormName(activeDoc.formName || 'Student Registration Form');
      setSections(activeDoc.sections || []);
      setFields(activeDoc.fields || []);
      setSettings({
        formDescription: activeDoc.settings?.formDescription || '',
        allowBranchOverrides: activeDoc.settings?.allowBranchOverrides !== false,
        requireGuardianInfo: activeDoc.settings?.requireGuardianInfo !== false,
        showFeeSectionAtRegistration: activeDoc.settings?.showFeeSectionAtRegistration !== false,
        legacyStudentMigrationNote: activeDoc.settings?.legacyStudentMigrationNote || '',
        enableProfileCompletion: activeDoc.settings?.enableProfileCompletion !== false,
        requireProfileCompletion: Boolean(activeDoc.settings?.requireProfileCompletion),
        allowSaveAndContinueLater: activeDoc.settings?.allowSaveAndContinueLater !== false,
        showProfileCompletionReminder: activeDoc.settings?.showProfileCompletionReminder !== false,
      });
      setLastSavedAt(activeDoc.updatedAt || null);
      setSelectedFieldId(null);
      setNewlyAddedFieldId(null);
      setCollapsedSections({});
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

  const visibleSections = useMemo(
    () => [...sections].filter((s) => !s.archived).sort((a, b) => a.order - b.order),
    [sections]
  );

  const visibleQuestionCount = useMemo(
    () => fields.filter((f) => !f.archived).length,
    [fields]
  );

  const allCollapsed = useMemo(
    () =>
      visibleSections.length > 0 &&
      visibleSections.every((s) => collapsedSections[s.sectionId]),
    [visibleSections, collapsedSections]
  );

  const toggleExpandAll = () => {
    if (allCollapsed) {
      setCollapsedSections({});
    } else {
      const next: Record<string, boolean> = {};
      visibleSections.forEach((s) => {
        next[s.sectionId] = true;
      });
      setCollapsedSections(next);
    }
  };

  const handleScopeChange = (nextScope: string) => {
    if (isDirty && !window.confirm('You have unsaved draft changes. Switch scope and discard unsaved edits?')) {
      return;
    }
    setSelectedScope(nextScope);
  };

  // --- Section Actions ---
  const handleAddTemplateSection = (tpl: StandardSectionTemplate) => {
    if (branchOverrideLocked) return;

    const existing = sections.find((s) => s.sectionId === tpl.sectionId);
    if (existing) {
      if (existing.archived) {
        setSections((prev) =>
          prev.map((s) =>
            s.sectionId === tpl.sectionId ? { ...s, archived: false, enabled: true } : s
          )
        );
        setCollapsedSections((prev) => ({ ...prev, [tpl.sectionId]: false }));
        setIsDirty(true);
        toast.success(`Restored "${tpl.title}" section.`);
      } else {
        setCollapsedSections((prev) => ({ ...prev, [tpl.sectionId]: false }));
        toast.info(`"${tpl.title}" is already included in this form.`);
      }
      return;
    }

    const nextOrder = visibleSections.length;
    const defaultSectionStage: CollectionStage =
      !tpl.isSystem && tpl.collectionStage === 'PROFILE_COMPLETION' ? 'PROFILE_COMPLETION' : 'REGISTRATION';
    const newSec: RegistrationSection = {
      sectionId: tpl.sectionId,
      title: tpl.title,
      description: tpl.description,
      collectionStage: defaultSectionStage,
      order: nextOrder,
      enabled: true,
      archived: false,
      isSystem: Boolean(tpl.isSystem),
      isTemplate: true,
    };

    const existingFieldIds = new Set(fields.map((f) => f.fieldId));
    const insertedFields: RegistrationField[] = (tpl.suggestedFields || [])
      .filter((sf) => !existingFieldIds.has(sf.fieldId))
      .map((sf, idx) => ({
        fieldId: sf.fieldId,
        sectionId: tpl.sectionId,
        label: sf.label,
        type: sf.type,
        collectionStage: sf.collectionStage || defaultSectionStage,
        isSystem: false,
        locked: false,
        placeholder: sf.placeholder || '',
        helpText: sf.helpText || '',
        required: Boolean(sf.required),
        order: idx,
        enabled: true,
        archived: false,
        hasResponses: false,
        options: sf.options || [],
        validation: sf.validation || {},
        uiVariant: 'default',
        sensitivityLevel: 'standard',
      }));

    setSections((prev) => [...prev, newSec]);
    if (insertedFields.length > 0) {
      setFields((prev) => [...prev, ...insertedFields]);
      setSelectedFieldId(insertedFields[0].fieldId);
    }
    setCollapsedSections((prev) => ({ ...prev, [tpl.sectionId]: false }));
    setIsDirty(true);
    toast.success(
      insertedFields.length > 0
        ? `Added "${tpl.title}" with ${insertedFields.length} predefined questions.`
        : `Added "${tpl.title}".`
    );
  };

  const handleSaveSectionDialog = (data: {
    title: string;
    description: string;
    enabled: boolean;
    collectionStage: CollectionStage;
  }) => {
    if (sectionDialog.mode === 'create') {
      const secId = `sec_${makeSlug(data.title)}_${Date.now().toString(36).slice(-4)}`;
      const newSec: RegistrationSection = {
        sectionId: secId,
        title: data.title,
        description: data.description,
        collectionStage: data.collectionStage,
        order: visibleSections.length,
        enabled: data.enabled,
        archived: false,
        isSystem: false,
        isTemplate: false,
      };
      setSections((prev) => [...prev, newSec]);
      setCollapsedSections((prev) => ({ ...prev, [secId]: false }));
      setSectionDialog({ open: false, mode: 'create', section: null });
      setIsDirty(true);
      toast.success(`Added section "${data.title}".`);
      return;
    }

    if (sectionDialog.section) {
      const targetId = sectionDialog.section.sectionId;
      setSections((prev) =>
        prev.map((s) =>
          s.sectionId === targetId
            ? {
                ...s,
                title: s.isSystem ? s.title : data.title,
                description: data.description,
                enabled: s.isSystem ? true : data.enabled,
                collectionStage: s.isSystem ? 'REGISTRATION' : data.collectionStage,
              }
            : s
        )
      );
      setSectionDialog({ open: false, mode: 'edit', section: null });
      setIsDirty(true);
    }
  };

  const handleDuplicateSection = (section: RegistrationSection) => {
    if (section.isSystem || branchOverrideLocked) return;
    const suffix = Date.now().toString(36).slice(-4);
    const newSecId = `sec_${makeSlug(section.title)}_${suffix}`;
    const newSec: RegistrationSection = {
      ...section,
      sectionId: newSecId,
      title: `${section.title} (Copy)`,
      order: visibleSections.length,
      isSystem: false,
      isTemplate: false,
    };

    const sourceFields = fields
      .filter((f) => f.sectionId === section.sectionId && !f.archived && !f.isSystem)
      .sort((a, b) => a.order - b.order);

    const clonedFields: RegistrationField[] = sourceFields.map((f, idx) => ({
      ...JSON.parse(JSON.stringify(f)),
      fieldId: `${f.fieldId}_${suffix}`,
      sectionId: newSecId,
      hasResponses: false,
      order: idx,
    }));

    setSections((prev) => [...prev, newSec]);
    if (clonedFields.length > 0) {
      setFields((prev) => [...prev, ...clonedFields]);
    }
    setCollapsedSections((prev) => ({ ...prev, [newSecId]: false }));
    setIsDirty(true);
    toast.success(`Duplicated "${section.title}".`);
  };

  const handleMoveSection = (sectionId: string, dir: -1 | 1) => {
    const visible = [...visibleSections];
    const idx = visible.findIndex((s) => s.sectionId === sectionId);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= visible.length) return;
    const [moved] = visible.splice(idx, 1);
    visible.splice(targetIdx, 0, moved);
    const orderMap = new Map(visible.map((s, i) => [s.sectionId, i]));
    setSections((prev) =>
      prev.map((s) => (orderMap.has(s.sectionId) ? { ...s, order: orderMap.get(s.sectionId)! } : s))
    );
    setIsDirty(true);
  };

  const handleDropSection = (targetSectionId: string) => {
    if (!draggedSectionId || draggedSectionId === targetSectionId) {
      setDraggedSectionId(null);
      return;
    }
    const visible = [...visibleSections];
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
    setIsDirty(true);
  };

  const confirmRemoveSection = (section: RegistrationSection) => {
    const secFields = fields.filter((f) => f.sectionId === section.sectionId && !f.archived);
    if (secFields.some((f) => f.hasResponses)) {
      setPendingDeleteSection(section);
      return;
    }
    executeArchiveSection(section);
  };

  const executeArchiveSection = (section: RegistrationSection) => {
    if (section.isSystem) return;
    setSections((prev) =>
      prev.map((s) =>
        s.sectionId === section.sectionId ? { ...s, archived: true, enabled: false } : s
      )
    );
    setFields((prev) =>
      prev.map((f) =>
        f.sectionId === section.sectionId && !f.isSystem
          ? { ...f, archived: true, enabled: false }
          : f
      )
    );
    setPendingDeleteSection(null);
    setIsDirty(true);
    toast.info(`Removed section "${section.title}". Historical student answers remain preserved.`);
  };

  // --- Question Actions ---
  const resolveTargetSectionForNewQuestion = (preferredSectionId?: string): string => {
    if (preferredSectionId) return preferredSectionId;
    if (selectedFieldId) {
      const sel = fields.find((f) => f.fieldId === selectedFieldId && !f.archived);
      if (sel) return sel.sectionId;
    }
    const lastCustom = [...visibleSections].reverse().find((s) => !s.isSystem);
    if (lastCustom) return lastCustom.sectionId;

    const existingAdditional = sections.find((s) => s.sectionId === 'additional_info');
    if (existingAdditional) {
      setSections((prev) =>
        prev.map((s) =>
          s.sectionId === 'additional_info' ? { ...s, archived: false, enabled: true } : s
        )
      );
      return 'additional_info';
    }

    const newSec: RegistrationSection = {
      sectionId: 'additional_info',
      title: 'Additional Information',
      description: 'Hostel-specific questions.',
      order: visibleSections.length,
      enabled: true,
      archived: false,
      isSystem: false,
      isTemplate: true,
    };
    setSections((prev) => [...prev, newSec]);
    return 'additional_info';
  };

  const handleAddQuestion = (preferredSectionId?: string) => {
    if (branchOverrideLocked) return;
    const secId = resolveTargetSectionForNewQuestion(preferredSectionId);
    const targetSec = sections.find((s) => s.sectionId === secId);
    const inheritedStage: CollectionStage =
      targetSec && !targetSec.isSystem && targetSec.collectionStage === 'PROFILE_COMPLETION'
        ? 'PROFILE_COMPLETION'
        : 'REGISTRATION';
    const suffix = Date.now().toString(36).slice(-5);
    const fieldId = `custom_question_${suffix}`;
    const existingCount = fields.filter((f) => f.sectionId === secId && !f.archived).length;

    const newField: RegistrationField = {
      fieldId,
      sectionId: secId,
      label: 'Untitled Question',
      type: 'short_text',
      collectionStage: inheritedStage,
      uiVariant: 'default',
      isSystem: false,
      locked: false,
      placeholder: '',
      helpText: '',
      required: false,
      order: existingCount,
      enabled: true,
      archived: false,
      hasResponses: false,
      options: [],
      validation: {},
      sensitivityLevel: 'standard',
    };

    setFields((prev) => [...prev, newField]);
    setCollapsedSections((prev) => ({ ...prev, [secId]: false }));
    setSelectedFieldId(fieldId);
    setNewlyAddedFieldId(fieldId);
    setIsDirty(true);
  };

  const handleUpdateField = useCallback(
    (fieldId: string, updater: (prev: RegistrationField) => RegistrationField) => {
      setFields((prev) => prev.map((f) => (f.fieldId === fieldId ? updater(f) : f)));
      setIsDirty(true);
    },
    []
  );

  const handleDuplicateField = useCallback(
    (field: RegistrationField) => {
      if (field.isSystem || field.locked || branchOverrideLocked) return;
      const suffix = Date.now().toString(36).slice(-4);
      const copyId = `${makeSlug(field.fieldId)}_${suffix}`;
      const clone: RegistrationField = {
        ...JSON.parse(JSON.stringify(field)),
        fieldId: copyId,
        label: `${field.label} (Copy)`,
        hasResponses: false,
        order: field.order + 1,
      };
      setFields((prev) => [...prev, clone]);
      setSelectedFieldId(copyId);
      setNewlyAddedFieldId(copyId);
      setIsDirty(true);
    },
    [branchOverrideLocked]
  );

  const requestDeleteField = useCallback((field: RegistrationField) => {
    if (field.isSystem || field.locked) return;
    if (field.hasResponses) {
      setPendingDeleteField(field);
      return;
    }
    setFields((prev) => prev.filter((f) => f.fieldId !== field.fieldId));
    setSelectedFieldId((cur) => (cur === field.fieldId ? null : cur));
    setIsDirty(true);
  }, []);

  const executeArchiveField = (field: RegistrationField) => {
    setFields((prev) =>
      prev.map((f) =>
        f.fieldId === field.fieldId ? { ...f, archived: true, enabled: false } : f
      )
    );
    setSelectedFieldId((cur) => (cur === field.fieldId ? null : cur));
    setPendingDeleteField(null);
    setIsDirty(true);
    toast.info(`Archived "${field.label}" cleanly so historical student answers are preserved.`);
  };

  const handleMoveField = useCallback((field: RegistrationField, dir: -1 | 1) => {
    setFields((prev) => {
      const siblings = prev
        .filter((f) => f.sectionId === field.sectionId && !f.archived)
        .sort((a, b) => a.order - b.order);
      const idx = siblings.findIndex((f) => f.fieldId === field.fieldId);
      const targetIdx = idx + dir;
      if (idx === -1 || targetIdx < 0 || targetIdx >= siblings.length) return prev;
      const [moved] = siblings.splice(idx, 1);
      siblings.splice(targetIdx, 0, moved);
      const orderMap = new Map(siblings.map((f, i) => [f.fieldId, i]));
      return prev.map((f) =>
        orderMap.has(f.fieldId) ? { ...f, order: orderMap.get(f.fieldId)! } : f
      );
    });
    setIsDirty(true);
  }, []);

  const handleDropField = useCallback(
    (targetSectionId: string, targetFieldId?: string) => {
      if (!draggedFieldId) return;
      setFields((prev) => {
        const moving = prev.find((f) => f.fieldId === draggedFieldId);
        if (!moving || moving.isSystem || moving.locked) return prev;
        const targetSec = sections.find((s) => s.sectionId === targetSectionId);
        if (!targetSec || targetSec.archived) return prev;

        const updated = prev.map((f) =>
          f.fieldId === draggedFieldId ? { ...f, sectionId: targetSectionId } : f
        );
        const siblings = updated
          .filter((f) => f.sectionId === targetSectionId && !f.archived)
          .sort((a, b) => a.order - b.order);
        const fromIdx = siblings.findIndex((f) => f.fieldId === draggedFieldId);
        let toIdx = targetFieldId
          ? siblings.findIndex((f) => f.fieldId === targetFieldId)
          : siblings.length - 1;
        if (toIdx < 0) toIdx = siblings.length - 1;
        if (fromIdx !== -1 && toIdx !== -1) {
          const [item] = siblings.splice(fromIdx, 1);
          siblings.splice(toIdx, 0, item);
        }
        const orderMap = new Map(siblings.map((f, i) => [f.fieldId, i]));
        return updated.map((f) =>
          orderMap.has(f.fieldId) ? { ...f, order: orderMap.get(f.fieldId)! } : f
        );
      });
      setDraggedFieldId(null);
      setIsDirty(true);
    },
    [draggedFieldId, sections]
  );

  // --- Persistence ---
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
        rolloutPolicy,
      });
      setIsDirty(false);
      setPublishOpen(false);
      setChangeSummary('');
      setLastSavedAt(published.publishedAt || new Date().toISOString());
      toast.success(`Published Version ${published.version} successfully!`);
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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 text-muted-foreground">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-xs font-medium">Loading Student Registration Form Builder...</p>
      </div>
    );
  }

  const AddSectionMenuContent = () => (
    <DropdownMenuContent align="center" className="w-64">
      <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Standard Sections
      </div>
      {(metadata?.standardSectionTemplates || []).map((tpl) => {
        const alreadyActive = visibleSections.some((s) => s.sectionId === tpl.sectionId);
        return (
          <DropdownMenuItem
            key={tpl.sectionId}
            onClick={() => handleAddTemplateSection(tpl)}
            className="text-xs flex items-center justify-between gap-2"
          >
            <span className="truncate">{tpl.title}</span>
            {alreadyActive ? (
              <Badge variant="outline" className="text-[9px] shrink-0">Added</Badge>
            ) : (
              <Plus className="w-3 h-3 text-primary shrink-0" />
            )}
          </DropdownMenuItem>
        );
      })}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onClick={() => setSectionDialog({ open: true, mode: 'create', section: null })}
        className="text-xs font-semibold text-primary gap-1.5"
      >
        <Plus className="w-3.5 h-3.5" /> Create Custom Section
      </DropdownMenuItem>
    </DropdownMenuContent>
  );

  return (
    <div className="space-y-5 pb-24 sm:pb-12 max-w-6xl mx-auto">
      {/* TOP TOOLBAR */}
      <div className="bg-card border border-border rounded-2xl p-3.5 sm:p-4 shadow-card space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Form Name, Status Pills & Scope */}
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-[11px] border-primary/40 text-primary">
                {workspace?.scope === 'BRANCH'
                  ? `Branch: ${workspace.branch?.name || 'Branch'}`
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

              {isDirty ? (
                <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 text-[11px]">
                  Unsaved Changes
                </Badge>
              ) : workspace?.draftForm ? (
                <Badge variant="secondary" className="text-[11px]">
                  Draft Saved (v{workspace.draftForm.version})
                </Badge>
              ) : null}

              {lastSavedAt && (
                <span className="text-[11px] text-muted-foreground">
                  Last saved {new Date(lastSavedAt).toLocaleString()}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <Input
                value={formName}
                disabled={branchOverrideLocked}
                onChange={(e) => {
                  setFormName(e.target.value);
                  setIsDirty(true);
                }}
                aria-label="Registration Form Name"
                className="h-9 text-sm font-bold max-w-md bg-secondary/40"
              />
              {branches && branches.length > 0 && (
                <Select value={selectedScope} onValueChange={handleScopeChange}>
                  <SelectTrigger className="h-9 text-xs w-full sm:w-60">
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

          {/* Right: Meta Counts + Primary Actions */}
          <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row sm:items-center lg:items-end xl:items-center gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {visibleQuestionCount} Questions • {visibleSections.length} Sections
              </span>
              {activeTab === 'builder' && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={toggleExpandAll}
                    className="h-7 px-2 text-xs"
                  >
                    {allCollapsed ? 'Expand All' : 'Collapse All'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setActiveTab('settings')}
                    className="h-7 px-2 text-xs gap-1"
                  >
                    <Settings2 className="w-3.5 h-3.5" /> Form Settings
                  </Button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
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
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="space-y-5">
        <TabsList className="flex flex-wrap sm:inline-flex w-full sm:w-auto h-auto p-1 bg-card border border-border rounded-xl gap-1">
          <TabsTrigger value="builder" className="flex-1 sm:flex-initial text-xs gap-1.5 py-2 px-3">
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" /> Form Builder
          </TabsTrigger>
          <TabsTrigger
            value="preview"
            onClick={() => {
              setPreviewValues(buildInitialCustomValues(fields));
              setPreviewErrors({});
            }}
            className="flex-1 sm:flex-initial text-xs gap-1.5 py-2 px-3"
          >
            <Eye className="w-3.5 h-3.5 shrink-0" /> Preview
          </TabsTrigger>
          <TabsTrigger value="settings" className="flex-1 sm:flex-initial text-xs gap-1.5 py-2 px-3">
            <Settings2 className="w-3.5 h-3.5 shrink-0" /> Form Settings
          </TabsTrigger>
          <TabsTrigger value="requests" className="flex-1 sm:flex-initial text-xs gap-1.5 py-2 px-3">
            <FileText className="w-3.5 h-3.5 shrink-0" /> Customization Requests
          </TabsTrigger>
        </TabsList>

        {/* SCREEN 1: CENTERED VERTICAL GOOGLE-FORMS-INSPIRED BUILDER */}
        <TabsContent value="builder" className="mt-0">
          <div className="max-w-4xl mx-auto space-y-4">
            {visibleSections.length === 0 ? (
              <Card className="border-dashed border-border">
                <CardContent className="py-12 text-center space-y-3">
                  <Layers className="w-8 h-8 text-muted-foreground mx-auto" />
                  <p className="text-sm font-medium">No visible sections yet</p>
                  <p className="text-xs text-muted-foreground">
                    Use Add Section below to add a standard hostel section or create a custom group.
                  </p>
                </CardContent>
              </Card>
            ) : (
              visibleSections.map((sec, secIdx) => {
                const secFields = fields
                  .filter((f) => f.sectionId === sec.sectionId && !f.archived)
                  .sort((a, b) => a.order - b.order);
                const isCollapsed = Boolean(collapsedSections[sec.sectionId]);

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
                    className="bg-card border-border rounded-2xl shadow-card overflow-hidden"
                  >
                    {/* Section Card Header */}
                    <CardHeader className="p-3.5 sm:p-5 border-b border-border/60 space-y-0">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-label="Drag section"
                            className="mt-1 text-muted-foreground/60 hover:text-foreground cursor-grab active:cursor-grabbing shrink-0"
                          >
                            <GripVertical className="w-4 h-4" />
                          </button>

                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              {sec.isSystem ? (
                                <Badge variant="outline" className="text-[10px] gap-1 border-primary/30 text-primary">
                                  <Lock className="w-2.5 h-2.5" /> System Section
                                </Badge>
                              ) : (
                                <>
                                  <Badge variant="secondary" className="text-[10px]">
                                    Custom Section
                                  </Badge>
                                  <Badge
                                    variant="outline"
                                    className={
                                      sec.collectionStage === 'PROFILE_COMPLETION'
                                        ? 'text-[10px] border-emerald-500/40 text-emerald-300 bg-emerald-500/10'
                                        : 'text-[10px] text-muted-foreground'
                                    }
                                  >
                                    {sec.collectionStage === 'PROFILE_COMPLETION'
                                      ? 'Default: Student Profile Completion'
                                      : 'Default: Admin Registration'}
                                  </Badge>
                                </>
                              )}
                              {sec.enabled === false && (
                                <Badge variant="outline" className="text-[10px] text-amber-300 border-amber-500/40">
                                  Hidden
                                </Badge>
                              )}
                              <span className="text-[11px] text-muted-foreground">
                                {secFields.length} {secFields.length === 1 ? 'question' : 'questions'}
                              </span>
                            </div>

                            <h3 className="text-base font-bold text-foreground truncate">
                              {secIdx + 1}. {sec.title}
                            </h3>
                            {sec.description && (
                              <p className="text-xs text-muted-foreground">{sec.description}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1 self-stretch sm:self-center shrink-0">
                          {!branchOverrideLocked && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleAddQuestion(sec.sectionId)}
                              className="h-8 text-xs gap-1 mr-1"
                            >
                              <Plus className="w-3.5 h-3.5 text-primary" /> Add Question
                            </Button>
                          )}

                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={secIdx === 0 || branchOverrideLocked}
                            onClick={() => handleMoveSection(sec.sectionId, -1)}
                            aria-label="Move section up"
                            title="Move Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={secIdx === visibleSections.length - 1 || branchOverrideLocked}
                            onClick={() => handleMoveSection(sec.sectionId, 1)}
                            aria-label="Move section down"
                            title="Move Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </Button>

                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            onClick={() =>
                              setCollapsedSections((prev) => ({
                                ...prev,
                                [sec.sectionId]: !prev[sec.sectionId],
                              }))
                            }
                            aria-label={isCollapsed ? 'Expand section' : 'Collapse section'}
                            title={isCollapsed ? 'Expand' : 'Collapse'}
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </Button>

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                aria-label="Section actions"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem
                                disabled={branchOverrideLocked}
                                onClick={() =>
                                  setSectionDialog({ open: true, mode: 'edit', section: sec })
                                }
                                className="text-xs gap-2"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                {sec.isSystem ? 'Edit Instructions' : 'Edit Section'}
                              </DropdownMenuItem>
                              {!sec.isSystem && (
                                <DropdownMenuItem
                                  disabled={branchOverrideLocked}
                                  onClick={() => handleDuplicateSection(sec)}
                                  className="text-xs gap-2"
                                >
                                  <Copy className="w-3.5 h-3.5" /> Duplicate Section
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem
                                disabled={secIdx === 0 || branchOverrideLocked}
                                onClick={() => handleMoveSection(sec.sectionId, -1)}
                                className="text-xs gap-2"
                              >
                                <ArrowUp className="w-3.5 h-3.5" /> Move Up
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={secIdx === visibleSections.length - 1 || branchOverrideLocked}
                                onClick={() => handleMoveSection(sec.sectionId, 1)}
                                className="text-xs gap-2"
                              >
                                <ArrowDown className="w-3.5 h-3.5" /> Move Down
                              </DropdownMenuItem>
                              {!sec.isSystem && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    disabled={branchOverrideLocked}
                                    onClick={() => confirmRemoveSection(sec)}
                                    className="text-xs gap-2 text-destructive focus:text-destructive"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" /> Remove Section
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </CardHeader>

                    {/* Section Questions List */}
                    {!isCollapsed && (
                      <CardContent className="p-3.5 sm:p-5 space-y-3">
                        {secFields.length === 0 ? (
                          <div
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => handleDropField(sec.sectionId)}
                            className="py-6 px-4 rounded-xl border border-dashed border-border text-center space-y-2"
                          >
                            <p className="text-xs text-muted-foreground">
                              No questions inside this section yet.
                            </p>
                            {!branchOverrideLocked && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleAddQuestion(sec.sectionId)}
                                className="h-8 text-xs gap-1.5"
                              >
                                <Plus className="w-3.5 h-3.5 text-primary" /> Add First Question
                              </Button>
                            )}
                          </div>
                        ) : (
                          secFields.map((field, fIdx) => (
                            <QuestionCard
                              key={field.fieldId}
                              index={fIdx}
                              field={field}
                              isSelected={selectedFieldId === field.fieldId}
                              isFirst={fIdx === 0}
                              isLast={fIdx === secFields.length - 1}
                              readOnly={branchOverrideLocked}
                              autoFocusTitle={newlyAddedFieldId === field.fieldId}
                              entitlement={workspace?.entitlement || metadata?.entitlement || null}
                              onSelect={setSelectedFieldId}
                              onUpdate={handleUpdateField}
                              onDuplicate={handleDuplicateField}
                              onDelete={requestDeleteField}
                              onMove={handleMoveField}
                              onDragStart={setDraggedFieldId}
                              onDropOnField={handleDropField}
                            />
                          ))
                        )}
                      </CardContent>
                    )}
                  </Card>
                );
              })
            )}

            {/* Desktop Bottom Centered Action Bar */}
            {!branchOverrideLocked && (
              <div className="hidden sm:flex items-center justify-center gap-3 pt-2">
                <Button
                  type="button"
                  onClick={() => handleAddQuestion()}
                  className="h-10 px-5 text-xs font-semibold gap-1.5 shadow-glow"
                >
                  <Plus className="w-4 h-4" /> Add Question
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" className="h-10 px-5 text-xs font-semibold gap-1.5">
                      <Layers className="w-4 h-4 text-primary" /> Add Section <ChevronDown className="w-3.5 h-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <AddSectionMenuContent />
                </DropdownMenu>
              </div>
            )}
          </div>

          {/* Mobile Sticky Bottom Action Bar (with safe padding via pb-24 on root) */}
          {!branchOverrideLocked && (
            <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-card/95 backdrop-blur border-t border-border p-2.5 flex items-center gap-2 shadow-elevated">
              <Button
                type="button"
                onClick={() => handleAddQuestion()}
                className="flex-1 h-10 text-xs font-semibold gap-1.5"
              >
                <Plus className="w-4 h-4" /> Add Question
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" className="flex-1 h-10 text-xs font-semibold gap-1.5">
                    <Layers className="w-4 h-4 text-primary" /> Add Section
                  </Button>
                </DropdownMenuTrigger>
                <AddSectionMenuContent />
              </DropdownMenu>
            </div>
          )}
        </TabsContent>

        {/* SCREEN 2: STUDENT REGISTRATION PREVIEW */}
        <TabsContent value="preview" className="mt-0">
          <RegistrationPreviewScreen
            formName={formName}
            formDescription={settings.formDescription}
            hostelDisplayName={
              workspace?.branch?.name ||
              currentBranch?.name ||
              selectedHostel ||
              'Hostel Registration'
            }
            draftSections={sections}
            draftFields={fields}
            hasUnsavedDraft={isDirty}
            publishedForm={workspace?.publishedForm || null}
            draftVersionNumber={workspace?.draftForm?.version}
            values={previewValues}
            errors={previewErrors}
            onChangeValue={(fieldId, nextVal) => {
              setPreviewValues((prev) => ({ ...prev, [fieldId]: nextVal }));
              if (previewErrors[fieldId]) {
                setPreviewErrors((prev) => {
                  const copy = { ...prev };
                  delete copy[fieldId];
                  return copy;
                });
              }
            }}
            onSetErrors={setPreviewErrors}
            onExitPreview={() => setActiveTab('builder')}
          />
        </TabsContent>

        {/* SCREEN 3: FORM SETTINGS */}
        <TabsContent value="settings" className="mt-0">
          <FormSettingsTab
            workspace={workspace}
            formName={formName}
            onChangeFormName={(nextName) => {
              setFormName(nextName);
              setIsDirty(true);
            }}
            settings={settings}
            onChangeSettings={(next) => {
              setSettings(next);
              setIsDirty(true);
            }}
            isDirty={isDirty}
            isSaving={saving}
            branchOverrideLocked={branchOverrideLocked}
            onSaveDraft={handleSaveDraft}
            onSwitchToOrgDefault={() => handleScopeChange('org')}
            onResetBranchOverride={handleResetBranch}
            isResettingBranch={resettingBranch}
          />
        </TabsContent>

        {/* SCREEN 4: LEVEL 2 CUSTOMIZATION REQUESTS */}
        <TabsContent value="requests" className="mt-0">
          <CustomizationRequestsTab
            activeHostelId={targetHostelId}
            registrationFormId={workspace?.publishedForm?._id || workspace?.draftForm?._id || null}
          />
        </TabsContent>
      </Tabs>

      {/* Section Create / Edit Dialog */}
      <SectionEditDialog
        open={sectionDialog.open}
        mode={sectionDialog.mode}
        section={sectionDialog.section}
        onOpenChange={(open) => setSectionDialog((prev) => ({ ...prev, open }))}
        onSave={handleSaveSectionDialog}
      />

      {/* Historical Question Archive Confirmation */}
      <AlertDialog
        open={Boolean(pendingDeleteField)}
        onOpenChange={(open) => !open && setPendingDeleteField(null)}
      >
        <AlertDialogContent className="w-[calc(100vw-1rem)] max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Archive Question With Existing Responses?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              <strong>&ldquo;{pendingDeleteField?.label}&rdquo;</strong> has already been answered by enrolled students. Removing it from future registrations will archive the question safely while preserving all historical student data.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => pendingDeleteField && executeArchiveField(pendingDeleteField)}
              className="text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Archive Question
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Historical Section Archive Confirmation */}
      <AlertDialog
        open={Boolean(pendingDeleteSection)}
        onOpenChange={(open) => !open && setPendingDeleteSection(null)}
      >
        <AlertDialogContent className="w-[calc(100vw-1rem)] max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Section With Student History?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              <strong>&ldquo;{pendingDeleteSection?.title}&rdquo;</strong> contains questions that already have student responses. Removing it hides it from new registrations while keeping existing student records intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => pendingDeleteSection && executeArchiveSection(pendingDeleteSection)}
              className="text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Archive Section
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Publish Confirmation Dialog */}
      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Rocket className="w-4 h-4 text-primary" /> Publish Form Version
            </DialogTitle>
            <DialogDescription className="text-xs">
              Publishing creates a new immutable snapshot for upcoming student registrations. Previously enrolled students will retain their historical version and answers.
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
              <Label className="text-xs">Existing Students Rollout Policy</Label>
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setRolloutPolicy('NEW_AND_INCOMPLETE')}
                  className={`w-full p-2.5 rounded-lg border text-left transition-colors ${
                    rolloutPolicy === 'NEW_AND_INCOMPLETE'
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-secondary/20'
                  }`}
                >
                  <p className="text-xs font-semibold">New &amp; Incomplete Students Only (Recommended)</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Applies to newly registered students and those still completing their profile. Existing submitted answers remain unchanged.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setRolloutPolicy('ALL_APPLICABLE')}
                  className={`w-full p-2.5 rounded-lg border text-left transition-colors ${
                    rolloutPolicy === 'ALL_APPLICABLE'
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-secondary/20'
                  }`}
                >
                  <p className="text-xs font-semibold">Update Existing Active Students Where Fields Are Missing</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Marks active students missing newly required profile fields as &ldquo;Needs Update&rdquo; without deleting existing answers.
                  </p>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Change Summary (optional)</Label>
              <Textarea
                rows={3}
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="e.g., Added Academic Details section for 2027 intake..."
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
