import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlignLeft,
  Archive,
  ArrowDown,
  ArrowUp,
  Calendar as CalendarIcon,
  CheckSquare,
  ChevronDown,
  CircleDot,
  Copy,
  GraduationCap,
  GripVertical,
  Lock,
  MoreVertical,
  Plus,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
  FieldOption,
  RegistrationEntitlement,
  RegistrationField,
  RegistrationFieldType,
} from '@/services/api/registrationForm.service';
import {
  BuilderUiType,
  COMMON_COUNTRY_CODES,
  ShortAnswerSubType,
  mapFieldToUiType,
} from '@/components/registration/registrationValidationHelpers';

const UI_QUESTION_TYPES: Array<{
  value: BuilderUiType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'short_answer', label: 'Short Answer', icon: Type },
  { value: 'paragraph', label: 'Paragraph', icon: AlignLeft },
  { value: 'multiple_choice', label: 'Multiple Choice', icon: CircleDot },
  { value: 'checkboxes', label: 'Checkboxes', icon: CheckSquare },
  { value: 'dropdown', label: 'Dropdown', icon: ChevronDown },
  { value: 'date', label: 'Date', icon: CalendarIcon },
  { value: 'course', label: 'Course (Catalogue)', icon: GraduationCap },
  { value: 'file_upload', label: 'File Upload', icon: Upload },
];

const MIME_PRESETS = [
  { label: 'JPG', mime: 'image/jpeg' },
  { label: 'PNG', mime: 'image/png' },
  { label: 'WebP', mime: 'image/webp' },
  { label: 'PDF', mime: 'application/pdf' },
];

interface QuestionCardProps {
  index: number;
  field: RegistrationField;
  isSelected: boolean;
  isFirst: boolean;
  isLast: boolean;
  readOnly: boolean;
  autoFocusTitle?: boolean;
  entitlement: RegistrationEntitlement | null;
  onSelect: (fieldId: string) => void;
  onUpdate: (fieldId: string, updater: (prev: RegistrationField) => RegistrationField) => void;
  onDuplicate: (field: RegistrationField) => void;
  onDelete: (field: RegistrationField) => void;
  onMove: (field: RegistrationField, dir: -1 | 1) => void;
  onDragStart: (fieldId: string) => void;
  onDropOnField: (targetSectionId: string, targetFieldId: string) => void;
}

function QuestionCardInner({
  index,
  field,
  isSelected,
  isFirst,
  isLast,
  readOnly,
  autoFocusTitle = false,
  entitlement,
  onSelect,
  onUpdate,
  onDuplicate,
  onDelete,
  onMove,
  onDragStart,
  onDropOnField,
}: QuestionCardProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const isLocked = Boolean(field.isSystem || field.locked);
  const uiType = mapFieldToUiType(field);
  const hasAdvancedValidation = Boolean(entitlement?.allowAdvancedValidation);
  const allowMultiFile = Boolean(entitlement?.allowMultiFileUpload);
  const v = field.validation || {};

  const updateValidation = (patch: Partial<NonNullable<RegistrationField['validation']>>) => {
    onUpdate(field.fieldId, (prev) => ({
      ...prev,
      validation: { ...(prev.validation || {}), ...patch },
    }));
  };

  const handleUiTypeChange = (nextUi: BuilderUiType) => {
    if (isLocked || readOnly) return;

    const ensureDefaultOptions = (opts?: FieldOption[]): FieldOption[] => {
      if (opts && opts.filter((o) => !o.archived).length > 0) return opts;
      return [
        { optionId: `opt_${Date.now()}_1`, label: 'Option 1', value: 'option_1', order: 0, archived: false },
        { optionId: `opt_${Date.now()}_2`, label: 'Option 2', value: 'option_2', order: 1, archived: false },
      ];
    };

    onUpdate(field.fieldId, (prev) => {
      if (nextUi === 'short_answer') {
        const subType: RegistrationFieldType = ['short_text', 'number', 'email', 'phone', 'url'].includes(prev.type)
          ? prev.type
          : 'short_text';
        return { ...prev, type: subType, uiVariant: 'default' };
      }
      if (nextUi === 'paragraph') {
        return { ...prev, type: 'long_text', uiVariant: 'default' };
      }
      if (nextUi === 'multiple_choice') {
        return {
          ...prev,
          type: 'dropdown',
          uiVariant: 'radio',
          options: ensureDefaultOptions(prev.options),
        };
      }
      if (nextUi === 'checkboxes') {
        return {
          ...prev,
          type: 'multi_select',
          uiVariant: 'default',
          options: ensureDefaultOptions(prev.options),
        };
      }
      if (nextUi === 'dropdown') {
        return {
          ...prev,
          type: 'dropdown',
          uiVariant: 'dropdown',
          options: ensureDefaultOptions(prev.options),
        };
      }
      if (nextUi === 'date') {
        return { ...prev, type: 'date', uiVariant: 'default' };
      }
      if (nextUi === 'course') {
        return {
          ...prev,
          type: 'course',
          uiVariant: 'default',
          placeholder: prev.placeholder || 'Search & select course...',
        };
      }
      return {
        ...prev,
        type: 'file_single',
        uiVariant: 'default',
        validation: {
          ...(prev.validation || {}),
          allowedMimeTypes: prev.validation?.allowedMimeTypes?.length
            ? prev.validation.allowedMimeTypes
            : ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
          maxFileSizeMb: prev.validation?.maxFileSizeMb || 5,
          maxFiles: 1,
        },
      };
    });
  };

  const handleShortSubTypeChange = (nextSub: ShortAnswerSubType) => {
    if (isLocked || readOnly) return;
    onUpdate(field.fieldId, (prev) => ({
      ...prev,
      type: nextSub,
      validation:
        nextSub === 'phone'
          ? {
              ...(prev.validation || {}),
              defaultCountryCode: prev.validation?.defaultCountryCode || '+91',
              allowedCountryCodes: prev.validation?.allowedCountryCodes?.length
                ? prev.validation.allowedCountryCodes
                : ['+91', '+1', '+44', '+971'],
            }
          : prev.validation,
    }));
  };

  const handleAddOption = () => {
    const nextNum = (field.options?.length || 0) + 1;
    const opt: FieldOption = {
      optionId: `opt_${Date.now()}_${nextNum}`,
      label: `Option ${nextNum}`,
      value: `option_${nextNum}`,
      order: nextNum - 1,
      archived: false,
    };
    onUpdate(field.fieldId, (prev) => ({
      ...prev,
      options: [...(prev.options || []), opt],
    }));
  };

  const handleMoveOption = (idx: number, dir: -1 | 1) => {
    const opts = [...(field.options || [])];
    const target = idx + dir;
    if (target < 0 || target >= opts.length) return;
    const [moved] = opts.splice(idx, 1);
    opts.splice(target, 0, moved);
    onUpdate(field.fieldId, (prev) => ({
      ...prev,
      options: opts.map((o, i) => ({ ...o, order: i })),
    }));
  };

  const handleRemoveOrArchiveOption = (optionId: string) => {
    const opts = field.options || [];
    const activeCount = opts.filter((o) => !o.archived).length;
    if (activeCount <= 1) return;
    if (field.hasResponses) {
      onUpdate(field.fieldId, (prev) => ({
        ...prev,
        options: (prev.options || []).map((o) =>
          o.optionId === optionId ? { ...o, archived: true } : o
        ),
      }));
    } else {
      onUpdate(field.fieldId, (prev) => ({
        ...prev,
        options: (prev.options || []).filter((o) => o.optionId !== optionId),
      }));
    }
  };

  const showOptionsEditor =
    (uiType === 'multiple_choice' || uiType === 'checkboxes' || uiType === 'dropdown') &&
    field.type !== 'checkbox';

  return (
    <>
      <div
        draggable={!readOnly && !isLocked}
        onDragStart={(e) => {
          e.stopPropagation();
          onDragStart(field.fieldId);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.stopPropagation();
          onDropOnField(field.sectionId, field.fieldId);
        }}
        onClick={() => onSelect(field.fieldId)}
        className={cn(
          'group rounded-xl border bg-secondary/20 transition-all p-3 sm:p-4 space-y-3',
          isSelected
            ? 'border-primary bg-primary/[0.04] ring-1 ring-primary/40 shadow-glow'
            : 'border-border hover:border-border/80'
        )}
      >
        {/* Row 1: Number + Drag + Question Title + Question Type */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Drag question"
              className={cn(
                'text-muted-foreground/60 hover:text-foreground shrink-0',
                !readOnly && !isLocked ? 'cursor-grab active:cursor-grabbing' : 'opacity-40 cursor-default'
              )}
            >
              <GripVertical className="w-4 h-4" />
            </button>

            <span className="w-6 h-6 rounded-md bg-secondary text-[11px] font-semibold text-muted-foreground flex items-center justify-center shrink-0">
              {index + 1}
            </span>

            <Input
              value={field.label}
              disabled={isLocked || readOnly}
              autoFocus={autoFocusTitle}
              aria-label={`Question ${index + 1} title`}
              onChange={(e) =>
                onUpdate(field.fieldId, (prev) => ({ ...prev, label: e.target.value }))
              }
              placeholder="Enter question title"
              className="h-9 text-sm font-medium bg-background/70 border-border/80 flex-1 min-w-0"
            />
          </div>

          <div className="flex items-center gap-2 pl-8 sm:pl-0 shrink-0">
            <Select
              disabled={isLocked || readOnly}
              value={uiType}
              onValueChange={(val) => handleUiTypeChange(val as BuilderUiType)}
            >
              <SelectTrigger
                aria-label="Question type"
                className="h-9 text-xs w-full sm:w-44 bg-background/70 border-border/80"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {UI_QUESTION_TYPES.map((t) => {
                  const Icon = t.icon;
                  return (
                    <SelectItem key={t.value} value={t.value} className="text-xs">
                      <span className="flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5 text-primary" />
                        <span>{t.label}</span>
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>

            {isLocked && (
              <Badge variant="outline" className="text-[10px] gap-1 shrink-0 h-7 px-2">
                <Lock className="w-2.5 h-2.5 text-primary" /> System
              </Badge>
            )}
          </div>
        </div>

        {/* Row 2: Optional Description + Contextual Answer / Options Config */}
        <div className="pl-0 sm:pl-8 space-y-2.5">
          {(isSelected || field.helpText) && (
            <Input
              value={field.helpText || ''}
              disabled={readOnly}
              onChange={(e) =>
                onUpdate(field.fieldId, (prev) => ({ ...prev, helpText: e.target.value }))
              }
              placeholder="Add description / helper text (optional)"
              className="h-8 text-xs bg-transparent border-dashed border-border/70 text-muted-foreground"
            />
          )}

          {/* Short Answer: Validation Mode Switcher & Subtle Preview */}
          {uiType === 'short_answer' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
              <div className="text-xs text-muted-foreground px-3 py-1.5 rounded-lg border border-dashed border-border/70 bg-background/30 truncate flex-1">
                {field.placeholder ||
                  (field.type === 'email'
                    ? 'example@student.college.edu'
                    : field.type === 'phone'
                      ? `${v.defaultCountryCode || '+91'} Phone number`
                      : field.type === 'number'
                        ? 'Numeric answer'
                        : field.type === 'url'
                          ? 'https://...'
                          : 'Short answer text')}
              </div>

              {!isLocked && !readOnly && (
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-muted-foreground mr-1">Validation:</span>
                  {(
                    [
                      { id: 'short_text', label: 'Text' },
                      { id: 'number', label: 'Number' },
                      { id: 'email', label: 'Email' },
                      { id: 'phone', label: 'Phone' },
                      { id: 'url', label: 'URL' },
                    ] as Array<{ id: ShortAnswerSubType; label: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleShortSubTypeChange(mode.id);
                      }}
                      className={cn(
                        'px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors',
                        field.type === mode.id
                          ? 'bg-primary/15 border-primary/50 text-primary'
                          : 'bg-background/40 border-border text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {uiType === 'paragraph' && (
            <div className="text-xs text-muted-foreground px-3 py-2 rounded-lg border border-dashed border-border/70 bg-background/30">
              {field.placeholder || 'Long paragraph response text'}
            </div>
          )}

          {uiType === 'date' && (
            <div className="text-xs text-muted-foreground px-3 py-1.5 rounded-lg border border-dashed border-border/70 bg-background/30 inline-flex items-center gap-2">
              <CalendarIcon className="w-3.5 h-3.5" />
              <span>DD / MM / YYYY</span>
            </div>
          )}

          {uiType === 'course' && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-primary/40 bg-primary/[0.04] text-xs text-muted-foreground">
              <GraduationCap className="w-4 h-4 text-primary shrink-0" />
              <span>
                Searchable Indian Course Catalogue (Engineering, Computer Applications, Management, Science, Commerce, Medical, Other)
              </span>
            </div>
          )}

          {field.type === 'yes_no' && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="outline">Yes</Badge>
              <Badge variant="outline">No</Badge>
              {!isLocked && !readOnly && (
                <button
                  type="button"
                  onClick={() => handleUiTypeChange('multiple_choice')}
                  className="text-[11px] text-primary hover:underline ml-1"
                >
                  Customize options
                </button>
              )}
            </div>
          )}

          {field.type === 'checkbox' && (
            <div className="text-xs text-muted-foreground px-3 py-1.5 rounded-lg border border-dashed border-border/70 bg-background/30 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <CheckSquare className="w-3.5 h-3.5" /> Single confirmation checkbox
              </span>
              {!isLocked && !readOnly && (
                <button
                  type="button"
                  onClick={() => handleUiTypeChange('checkboxes')}
                  className="text-[11px] text-primary hover:underline"
                >
                  Convert to multi-option list
                </button>
              )}
            </div>
          )}

          {/* Multiple Choice / Checkboxes / Dropdown Options Editor */}
          {showOptionsEditor && (
            <div className="space-y-1.5">
              {(field.options || []).map((opt, optIdx) => {
                if (opt.archived && !isSelected) return null;
                return (
                  <div
                    key={opt.optionId}
                    className={cn(
                      'flex items-center gap-2',
                      opt.archived && 'opacity-50'
                    )}
                  >
                    <span className="text-muted-foreground w-4 text-center text-[11px] shrink-0">
                      {uiType === 'multiple_choice' ? (
                        <span className="inline-block w-3.5 h-3.5 rounded-full border border-muted-foreground/60" />
                      ) : uiType === 'checkboxes' ? (
                        <span className="inline-block w-3.5 h-3.5 rounded border border-muted-foreground/60" />
                      ) : (
                        `${optIdx + 1}.`
                      )}
                    </span>

                    <Input
                      value={opt.label}
                      disabled={readOnly || Boolean(opt.archived)}
                      onChange={(e) => {
                        const nextLabel = e.target.value;
                        onUpdate(field.fieldId, (prev) => ({
                          ...prev,
                          options: (prev.options || []).map((o) =>
                            o.optionId === opt.optionId
                              ? {
                                  ...o,
                                  label: nextLabel,
                                  value:
                                    field.hasResponses
                                      ? o.value
                                      : nextLabel
                                          .toLowerCase()
                                          .replace(/[^a-z0-9]+/g, '_')
                                          .replace(/^_+|_+$/g, '') || o.optionId,
                                }
                              : o
                          ),
                        }));
                      }}
                      className="h-8 text-xs flex-1 bg-background/60"
                    />

                    {!readOnly && !isLocked && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={optIdx === 0}
                          onClick={() => handleMoveOption(optIdx, -1)}
                          aria-label="Move option up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          disabled={optIdx === (field.options?.length || 1) - 1}
                          onClick={() => handleMoveOption(optIdx, 1)}
                          aria-label="Move option down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </Button>
                        {opt.archived ? (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-primary"
                            onClick={() =>
                              onUpdate(field.fieldId, (prev) => ({
                                ...prev,
                                options: (prev.options || []).map((o) =>
                                  o.optionId === opt.optionId ? { ...o, archived: false } : o
                                ),
                              }))
                            }
                            aria-label="Restore option"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            disabled={(field.options || []).filter((o) => !o.archived).length <= 1}
                            onClick={() => handleRemoveOrArchiveOption(opt.optionId)}
                            aria-label={field.hasResponses ? 'Archive option' : 'Remove option'}
                          >
                            {field.hasResponses ? (
                              <Archive className="w-3 h-3" />
                            ) : (
                              <X className="w-3 h-3" />
                            )}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {!readOnly && !isLocked && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleAddOption}
                  className="h-7 px-2 text-xs text-primary hover:text-primary gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add option
                </Button>
              )}
            </div>
          )}

          {/* File Upload Summary + Multi-file Toggle */}
          {uiType === 'file_upload' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed border-border/70 bg-background/30 text-xs">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Upload className="w-3.5 h-3.5 text-primary" />
                <span>
                  Allowed:{' '}
                  {(v.allowedMimeTypes || ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
                    .map((m) => m.split('/')[1]?.toUpperCase() || m)
                    .join(', ')}{' '}
                  • Max {v.maxFileSizeMb || 5} MB
                </span>
              </div>
              {!isLocked && !readOnly && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted-foreground">Multiple files</span>
                  <Switch
                    checked={field.type === 'file_multiple'}
                    disabled={!allowMultiFile && field.type !== 'file_multiple'}
                    onCheckedChange={(checked) =>
                      onUpdate(field.fieldId, (prev) => ({
                        ...prev,
                        type: checked ? 'file_multiple' : 'file_single',
                        validation: {
                          ...(prev.validation || {}),
                          maxFiles: checked ? Math.max(2, prev.validation?.maxFiles || 3) : 1,
                        },
                      }))
                    }
                  />
                  {!allowMultiFile && (
                    <Link to="/admin/billing" className="text-[10px] text-primary hover:underline">
                      Upgrade
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Row 3: Compact Footer Controls */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border/60 pl-0 sm:pl-8"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            {!isLocked && (
              <div className="inline-flex items-center rounded-lg border border-border bg-background/50 p-0.5 mr-1">
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() =>
                    onUpdate(field.fieldId, (prev) => ({
                      ...prev,
                      collectionStage: 'REGISTRATION',
                    }))
                  }
                  title="Collected by Hostel Admin during Student Registration"
                  className={cn(
                    'px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors',
                    (field.collectionStage || 'REGISTRATION') === 'REGISTRATION'
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Admin Registration
                </button>
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() =>
                    onUpdate(field.fieldId, (prev) => ({
                      ...prev,
                      collectionStage: 'PROFILE_COMPLETION',
                    }))
                  }
                  title="Collected from Student after login via Profile Completion"
                  className={cn(
                    'px-2 py-0.5 rounded-md text-[10px] font-medium transition-colors',
                    field.collectionStage === 'PROFILE_COMPLETION'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Student Profile Completion
                </button>
              </div>
            )}
            {field.hasResponses && (
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                Has Student Data
              </Badge>
            )}
            {field.enabled === false && (
              <Badge variant="secondary" className="text-[10px]">
                Disabled
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 ml-auto flex-wrap">
            <div className="flex items-center gap-1.5 mr-1 sm:mr-2">
              <span className="text-[11px] font-medium text-muted-foreground">Required</span>
              <Switch
                disabled={isLocked || readOnly}
                checked={Boolean(field.required)}
                onCheckedChange={(checked) =>
                  onUpdate(field.fieldId, (prev) => ({ ...prev, required: checked }))
                }
                aria-label="Required toggle"
              />
            </div>

            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              disabled={isFirst || readOnly}
              onClick={() => onMove(field, -1)}
              aria-label="Move question up"
              title="Move Up"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              disabled={isLast || readOnly}
              onClick={() => onMove(field, 1)}
              aria-label="Move question down"
              title="Move Down"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </Button>

            {!isLocked && !readOnly && (
              <>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  onClick={() => onDuplicate(field)}
                  aria-label="Duplicate question"
                  title="Duplicate"
                >
                  <Copy className="w-3.5 h-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  onClick={() => onDelete(field)}
                  aria-label={field.hasResponses ? 'Archive question' : 'Delete question'}
                  title={field.hasResponses ? 'Archive' : 'Delete'}
                >
                  {field.hasResponses ? (
                    <Archive className="w-3.5 h-3.5" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                </Button>
              </>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  aria-label="More question options"
                  title="More Options"
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => setMoreOpen(true)} className="text-xs gap-2">
                  <Settings2 className="w-3.5 h-3.5" /> Advanced Validation &amp; Hint
                </DropdownMenuItem>
                {!isLocked && !readOnly && (
                  <DropdownMenuItem
                    onClick={() =>
                      onUpdate(field.fieldId, (prev) => ({
                        ...prev,
                        enabled: prev.enabled === false,
                      }))
                    }
                    className="text-xs"
                  >
                    {field.enabled === false ? 'Enable Question' : 'Hide Question Temporarily'}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Advanced Validation & Properties Modal (On-Demand Only) */}
      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-md max-h-[88dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">Question Options</DialogTitle>
            <DialogDescription className="text-xs font-mono">
              {field.label} ({field.fieldId})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs">Placeholder Text</Label>
              <Input
                value={field.placeholder || ''}
                disabled={readOnly}
                onChange={(e) =>
                  onUpdate(field.fieldId, (prev) => ({ ...prev, placeholder: e.target.value }))
                }
                placeholder="Input hint shown inside field..."
                className="h-9 text-xs"
              />
            </div>

            {!isLocked && (
              <div className="space-y-1.5 pt-2 border-t border-border">
                <Label className="text-xs font-semibold">Where should this information be collected?</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() =>
                      onUpdate(field.fieldId, (prev) => ({ ...prev, collectionStage: 'REGISTRATION' }))
                    }
                    className={cn(
                      'p-2.5 rounded-lg border text-left transition-colors',
                      (field.collectionStage || 'REGISTRATION') === 'REGISTRATION'
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border bg-secondary/20 text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <p className="text-xs font-semibold">During Student Registration</p>
                    <p className="text-[10px] opacity-80 mt-0.5">
                      Hostel Admin collects this while registering a student.
                    </p>
                  </button>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() =>
                      onUpdate(field.fieldId, (prev) => ({
                        ...prev,
                        collectionStage: 'PROFILE_COMPLETION',
                      }))
                    }
                    className={cn(
                      'p-2.5 rounded-lg border text-left transition-colors',
                      field.collectionStage === 'PROFILE_COMPLETION'
                        ? 'border-emerald-500/60 bg-emerald-500/10 text-foreground'
                        : 'border-border bg-secondary/20 text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <p className="text-xs font-semibold">Student Profile Completion</p>
                    <p className="text-[10px] opacity-80 mt-0.5">
                      Student provides this after logging into their account.
                    </p>
                  </button>
                </div>
              </div>
            )}

            {(field.type === 'short_text' || field.type === 'long_text') && (
              <div className="space-y-3 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Text Length &amp; Pattern</span>
                  {!hasAdvancedValidation && (
                    <Link to="/admin/billing" className="text-[11px] text-primary hover:underline inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> Upgrade Plan
                    </Link>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Min Length</span>
                    <Input
                      type="number"
                      min={0}
                      disabled={!hasAdvancedValidation || readOnly}
                      value={v.minLength ?? ''}
                      onChange={(e) =>
                        updateValidation({ minLength: e.target.value === '' ? null : Number(e.target.value) })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Max Length</span>
                    <Input
                      type="number"
                      min={1}
                      disabled={!hasAdvancedValidation || readOnly}
                      value={v.maxLength ?? ''}
                      onChange={(e) =>
                        updateValidation({ maxLength: e.target.value === '' ? null : Number(e.target.value) })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground">Allowed Characters</span>
                  <Select
                    disabled={!hasAdvancedValidation || readOnly}
                    value={v.pattern || 'none'}
                    onValueChange={(pattern: 'none' | 'alpha' | 'alphanumeric' | 'numeric_text') =>
                      updateValidation({ pattern })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Any Characters</SelectItem>
                      <SelectItem value="alpha">Letters &amp; Spaces Only</SelectItem>
                      <SelectItem value="alphanumeric">Alphanumeric Only</SelectItem>
                      <SelectItem value="numeric_text">Digits Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            {field.type === 'number' && (
              <div className="space-y-3 pt-2 border-t border-border">
                <span className="font-semibold block">Number Range</span>
                <Select
                  disabled={!hasAdvancedValidation || readOnly}
                  value={v.numberKind || 'decimal'}
                  onValueChange={(numberKind: 'decimal' | 'integer') => updateValidation({ numberKind })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="decimal">Decimal Allowed</SelectItem>
                    <SelectItem value="integer">Whole Integer Only</SelectItem>
                  </SelectContent>
                </Select>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Minimum</span>
                    <Input
                      type="number"
                      disabled={!hasAdvancedValidation || readOnly}
                      value={v.min ?? ''}
                      onChange={(e) =>
                        updateValidation({ min: e.target.value === '' ? null : Number(e.target.value) })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Maximum</span>
                    <Input
                      type="number"
                      disabled={!hasAdvancedValidation || readOnly}
                      value={v.max ?? ''}
                      onChange={(e) =>
                        updateValidation({ max: e.target.value === '' ? null : Number(e.target.value) })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {field.type === 'phone' && (
              <div className="space-y-2 pt-2 border-t border-border">
                <Label className="text-xs">Default Country Code</Label>
                <Select
                  disabled={readOnly}
                  value={v.defaultCountryCode || '+91'}
                  onValueChange={(cc) => updateValidation({ defaultCountryCode: cc })}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COMMON_COUNTRY_CODES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {field.type === 'date' && (
              <div className="space-y-2 pt-2 border-t border-border">
                <span className="font-semibold block">Date Constraints</span>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Min Date</span>
                    <Input
                      type="date"
                      disabled={!hasAdvancedValidation || readOnly}
                      value={v.minDate || ''}
                      onChange={(e) => updateValidation({ minDate: e.target.value || null })}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Max Date</span>
                    <Input
                      type="date"
                      disabled={!hasAdvancedValidation || readOnly}
                      value={v.maxDate || ''}
                      onChange={(e) => updateValidation({ maxDate: e.target.value || null })}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {(field.type === 'file_single' || field.type === 'file_multiple') && (
              <div className="space-y-3 pt-2 border-t border-border">
                <Label className="text-xs block">Allowed File Formats</Label>
                <div className="flex flex-wrap gap-1.5">
                  {MIME_PRESETS.map((preset) => {
                    const current = v.allowedMimeTypes?.length
                      ? v.allowedMimeTypes
                      : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
                    const active = current.includes(preset.mime);
                    return (
                      <Button
                        key={preset.mime}
                        type="button"
                        size="sm"
                        disabled={readOnly}
                        variant={active ? 'default' : 'outline'}
                        className="h-7 px-2.5 text-[11px]"
                        onClick={() => {
                          const next = active
                            ? current.filter((m) => m !== preset.mime)
                            : [...current, preset.mime];
                          if (next.length === 0) return;
                          updateValidation({ allowedMimeTypes: next });
                        }}
                      >
                        {preset.label}
                      </Button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <span className="text-muted-foreground">Max Size (MB)</span>
                    <Input
                      type="number"
                      min={0.5}
                      max={10}
                      step={0.5}
                      disabled={readOnly}
                      value={v.maxFileSizeMb ?? 5}
                      onChange={(e) =>
                        updateValidation({
                          maxFileSizeMb: Math.min(10, Math.max(0.5, Number(e.target.value) || 5)),
                        })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  {field.type === 'file_multiple' && (
                    <div className="space-y-1">
                      <span className="text-muted-foreground">Max Files (2–5)</span>
                      <Input
                        type="number"
                        min={2}
                        max={5}
                        disabled={readOnly}
                        value={v.maxFiles ?? 3}
                        onChange={(e) =>
                          updateValidation({
                            maxFiles: Math.min(5, Math.max(1, Number(e.target.value) || 3)),
                          })
                        }
                        className="h-8 text-xs"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" onClick={() => setMoreOpen(false)} className="text-xs">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export const QuestionCard = React.memo(QuestionCardInner);
