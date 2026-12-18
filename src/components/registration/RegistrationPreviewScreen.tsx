import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Columns2,
  Eye,
  Lock,
  Monitor,
  ShieldCheck,
  Smartphone,
  UserCheck,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  CollectionStage,
  RegistrationField,
  RegistrationFormDoc,
  RegistrationSection,
} from '@/services/api/registrationForm.service';
import { DynamicRegistrationRenderer } from './DynamicRegistrationRenderer';
import { validateCustomFieldsSubmission } from './registrationValidationHelpers';
import { toast } from 'react-toastify';

interface RegistrationPreviewScreenProps {
  formName: string;
  formDescription?: string;
  hostelDisplayName: string;
  draftSections: RegistrationSection[];
  draftFields: RegistrationField[];
  hasUnsavedDraft: boolean;
  publishedForm: RegistrationFormDoc | null;
  draftVersionNumber?: number | null;
  values: Record<string, unknown>;
  errors: Record<string, string>;
  onChangeValue: (fieldId: string, nextVal: unknown) => void;
  onSetErrors: (errs: Record<string, string>) => void;
  onExitPreview: () => void;
}

export function RegistrationPreviewScreen({
  formName,
  formDescription,
  hostelDisplayName,
  draftSections,
  draftFields,
  hasUnsavedDraft,
  publishedForm,
  draftVersionNumber,
  values,
  errors,
  onChangeValue,
  onSetErrors,
  onExitPreview,
}: RegistrationPreviewScreenProps) {
  const [deviceMode, setDeviceMode] = useState<'desktop' | 'mobile' | 'compare'>('desktop');
  const [stageMode, setStageMode] = useState<CollectionStage>('REGISTRATION');
  const [sourceMode, setSourceMode] = useState<'draft' | 'published'>('draft');

  const activeSections = useMemo(
    () =>
      sourceMode === 'published' && publishedForm
        ? publishedForm.sections || []
        : draftSections,
    [sourceMode, publishedForm, draftSections]
  );

  const activeFields = useMemo(
    () =>
      sourceMode === 'published' && publishedForm
        ? publishedForm.fields || []
        : draftFields,
    [sourceMode, publishedForm, draftFields]
  );

  const activeTitle =
    sourceMode === 'published' && publishedForm ? publishedForm.formName : formName;
  const activeDesc =
    sourceMode === 'published' && publishedForm
      ? publishedForm.settings?.formDescription || ''
      : formDescription || '';

  const handleTestValidation = () => {
    const check = validateCustomFieldsSubmission(activeSections, activeFields, values, {
      stageFilter: stageMode,
    });
    onSetErrors(check.errors);
    if (check.valid) {
      toast.success(
        stageMode === 'PROFILE_COMPLETION'
          ? 'Profile Completion preview check passed!'
          : 'Registration preview check passed! Required fields are satisfied.'
      );
    } else {
      toast.error(check.firstError || 'Fix validation errors highlighted below.');
    }
  };

  const renderFormSurface = (isMobileSurface: boolean) => (
    <div className="space-y-4">
      <div className="border-b border-border/60 pb-3 space-y-1">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className={isMobileSurface ? 'text-base font-bold' : 'text-lg sm:text-xl font-bold'}>
            {hostelDisplayName} •{' '}
            {stageMode === 'PROFILE_COMPLETION' ? 'Student Profile Completion' : activeTitle}
          </h3>
          <Badge variant="outline" className="text-[10px]">
            {stageMode === 'PROFILE_COMPLETION'
              ? 'Stage 2 • Completed by Student After Login'
              : 'Stage 1 • Completed by Admin During Registration'}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {stageMode === 'PROFILE_COMPLETION'
            ? 'Shown to logged-in students on their Profile Completion screen. Fields marked * are required.'
            : activeDesc || 'Please review all sections carefully. Fields marked * are required.'}
        </p>
      </div>

      <DynamicRegistrationRenderer
        sections={activeSections}
        fields={activeFields}
        values={values}
        onChange={onChangeValue}
        errors={errors}
        mode="preview"
        stageFilter={stageMode}
        showSystemSectionsInPreview={stageMode === 'REGISTRATION'}
        forceSingleColumn={isMobileSurface}
      />

      <div className="pt-2 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
          Read-only preview. No student records, fees, or emails will be created.
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <Button type="button" size="sm" variant="outline" onClick={handleTestValidation} className="h-9 text-xs gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Test Validation
          </Button>
          <Button type="button" size="sm" disabled className="h-9 text-xs gap-1.5 opacity-70 cursor-not-allowed">
            <Lock className="w-3.5 h-3.5" /> Submit (Preview Only)
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Screen 2 Preview Header Toolbar */}
      <div className="bg-card border border-border rounded-2xl p-3.5 sm:p-4 shadow-card flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onExitPreview}
            className="h-8 text-xs gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Form Builder
          </Button>

          <Badge variant="outline" className="text-xs gap-1.5 border-primary/50 text-primary bg-primary/10 px-2.5 py-1">
            <Eye className="w-3.5 h-3.5" /> PREVIEW MODE • Student View
          </Badge>

          {sourceMode === 'published' && publishedForm ? (
            <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 text-[11px]">
              Published v{publishedForm.version}
            </Badge>
          ) : (
            <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 text-[11px]">
              {hasUnsavedDraft ? 'Current Draft (Unsaved)' : `Draft v${draftVersionNumber || (publishedForm ? publishedForm.version : 1)}`}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Stage Switcher: Stage 1 Admin Registration vs Stage 2 Student Profile Completion */}
          <div className="inline-flex rounded-lg border border-border p-0.5 bg-secondary/30">
            <Button
              type="button"
              size="sm"
              variant={stageMode === 'REGISTRATION' ? 'default' : 'ghost'}
              onClick={() => setStageMode('REGISTRATION')}
              className="h-7 px-2.5 text-xs gap-1"
            >
              <BadgeCheck className="w-3.5 h-3.5" /> Registration
            </Button>
            <Button
              type="button"
              size="sm"
              variant={stageMode === 'PROFILE_COMPLETION' ? 'default' : 'ghost'}
              onClick={() => setStageMode('PROFILE_COMPLETION')}
              className="h-7 px-2.5 text-xs gap-1"
            >
              <UserCheck className="w-3.5 h-3.5" /> Profile Completion
            </Button>
          </div>

          {/* Source Switcher: Draft vs Published */}
          {publishedForm && (
            <div className="inline-flex rounded-lg border border-border p-0.5 bg-secondary/30">
              <Button
                type="button"
                size="sm"
                variant={sourceMode === 'draft' ? 'default' : 'ghost'}
                onClick={() => setSourceMode('draft')}
                className="h-7 px-2.5 text-xs"
              >
                Current Draft
              </Button>
              <Button
                type="button"
                size="sm"
                variant={sourceMode === 'published' ? 'default' : 'ghost'}
                onClick={() => setSourceMode('published')}
                className="h-7 px-2.5 text-xs"
              >
                Published v{publishedForm.version}
              </Button>
            </div>
          )}

          {/* Device Viewport Selector */}
          <div className="inline-flex rounded-lg border border-border p-0.5 bg-secondary/30">
            <Button
              type="button"
              size="sm"
              variant={deviceMode === 'desktop' ? 'default' : 'ghost'}
              onClick={() => setDeviceMode('desktop')}
              className="h-7 px-2.5 text-xs gap-1"
            >
              <Monitor className="w-3.5 h-3.5" /> Desktop
            </Button>
            <Button
              type="button"
              size="sm"
              variant={deviceMode === 'mobile' ? 'default' : 'ghost'}
              onClick={() => setDeviceMode('mobile')}
              className="h-7 px-2.5 text-xs gap-1"
            >
              <Smartphone className="w-3.5 h-3.5" /> Mobile
            </Button>
            <Button
              type="button"
              size="sm"
              variant={deviceMode === 'compare' ? 'default' : 'ghost'}
              onClick={() => setDeviceMode('compare')}
              className="hidden xl:inline-flex h-7 px-2.5 text-xs gap-1"
            >
              <Columns2 className="w-3.5 h-3.5" /> Compare
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onExitPreview}
            className="h-8 text-xs gap-1 text-muted-foreground hover:text-foreground"
          >
            <X className="w-3.5 h-3.5" /> Exit Preview
          </Button>
        </div>
      </div>

      {/* Responsive Preview Viewport Canvas */}
      {deviceMode === 'compare' ? (
        <>
          {/* Compare side-by-side ONLY on xl wide screens; graceful single preview below xl */}
          <div className="hidden xl:grid xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-8 bg-background border border-border rounded-2xl p-5 shadow-card">
              {renderFormSurface(false)}
            </div>
            <div className="xl:col-span-4 flex flex-col items-center">
              <div className="text-[11px] font-medium text-muted-foreground mb-2">
                Mobile Preview (375px)
              </div>
              <div className="w-full max-w-[375px] border-[5px] border-secondary rounded-[2rem] p-3.5 bg-background shadow-elevated max-h-[82vh] overflow-y-auto">
                {renderFormSurface(true)}
              </div>
            </div>
          </div>

          <div className="xl:hidden max-w-4xl mx-auto bg-background border border-border rounded-2xl p-4 sm:p-6 shadow-card">
            {renderFormSurface(false)}
          </div>
        </>
      ) : deviceMode === 'mobile' ? (
        <div className="w-full max-w-[375px] mx-auto border-[5px] border-secondary rounded-[2rem] p-3.5 bg-background shadow-elevated">
          {renderFormSurface(true)}
        </div>
      ) : (
        <div className="max-w-4xl mx-auto bg-background border border-border rounded-2xl p-4 sm:p-6 shadow-card">
          {renderFormSurface(false)}
        </div>
      )}
    </div>
  );
}
