import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  Check,
  ExternalLink,
  FileText,
  Home,
  Info,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { uploadMedia } from '@/utils/uploadService';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';
import {
  CollectionStage,
  CustomFileAttachment,
  RegistrationField,
  RegistrationSection,
  registrationFormService,
} from '@/services/api/registrationForm.service';
import { CourseCatalogItem } from '@/services/api/courseCatalog.service';
import { CourseCatalogueSelect } from './CourseCatalogueSelect';

import {
  COMMON_COUNTRY_CODES,
  DynamicCustomFormValues,
  getEffectiveFieldStage,
} from './registrationValidationHelpers';

interface DynamicRegistrationRendererProps {
  sections: RegistrationSection[];
  fields: RegistrationField[];
  values: DynamicCustomFormValues;
  onChange: (fieldId: string, nextVal: unknown) => void;
  errors?: Record<string, string>;
  mode: 'preview' | 'registration';
  stageFilter?: CollectionStage | 'ALL';
  courses?: CourseCatalogItem[];
  showSystemSectionsInPreview?: boolean;
  forceSingleColumn?: boolean;
  readOnly?: boolean;
}

function SectionBadgeIcon({ sectionId, isSystem }: { sectionId: string; isSystem?: boolean }) {
  if (sectionId === 'personal_info') {
    return (
      <div className="w-8 h-8 rounded-lg bg-primary/15 border border-primary/30 flex items-center justify-center text-primary shrink-0">
        <User className="w-4 h-4" />
      </div>
    );
  }
  if (sectionId === 'guardian_details') {
    return (
      <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
        <Users className="w-4 h-4" />
      </div>
    );
  }
  if (sectionId === 'hostel_assignment') {
    return (
      <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
        <Home className="w-4 h-4" />
      </div>
    );
  }
  return (
    <div className="w-8 h-8 rounded-lg bg-secondary border border-border flex items-center justify-center text-primary shrink-0">
      {isSystem ? <Lock className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
    </div>
  );
}

export function DynamicRegistrationRenderer({
  sections,
  fields,
  values,
  onChange,
  errors = {},
  mode,
  stageFilter = 'ALL',
  courses,
  showSystemSectionsInPreview = false,
  forceSingleColumn = false,
  readOnly = false,
}: DynamicRegistrationRendererProps) {
  const [uploadingFieldId, setUploadingFieldId] = useState<string | null>(null);

  const doesFieldMatchFilter = (f: RegistrationField) => {
    if (f.archived || f.enabled === false) return false;
    if (!showSystemSectionsInPreview && f.isSystem) return false;
    if (stageFilter === 'ALL') return true;
    return getEffectiveFieldStage(f) === stageFilter;
  };

  const activeSections = [...sections]
    .filter((s) => s.enabled !== false && !s.archived)
    .filter((s) => {
      if (stageFilter === 'PROFILE_COMPLETION') {
        return !s.isSystem && fields.some((f) => f.sectionId === s.sectionId && doesFieldMatchFilter(f));
      }
      return (
        showSystemSectionsInPreview ||
        !s.isSystem ||
        fields.some((f) => f.sectionId === s.sectionId && doesFieldMatchFilter(f))
      );
    })
    .filter((s) => {
      if (stageFilter === 'REGISTRATION' && showSystemSectionsInPreview && s.isSystem) return true;
      if (stageFilter === 'ALL') return true;
      return fields.some((f) => f.sectionId === s.sectionId && doesFieldMatchFilter(f));
    })
    .sort((a, b) => a.order - b.order);

  const handleFilePick = async (field: RegistrationField, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const maxFiles = field.type === 'file_multiple' ? Math.min(5, Math.max(1, field.validation?.maxFiles || 5)) : 1;
    const existing = field.type === 'file_multiple' && Array.isArray(values[field.fieldId])
      ? (values[field.fieldId] as CustomFileAttachment[])
      : [];

    if (field.type === 'file_multiple' && existing.length + files.length > maxFiles) {
      toast.error(`You can upload up to ${maxFiles} files for ${field.label}.`);
      return;
    }

    const allowedMimes = field.validation?.allowedMimeTypes?.length
      ? field.validation.allowedMimeTypes
      : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    const maxBytes = (field.validation?.maxFileSizeMb || 5) * 1024 * 1024;

    for (const file of files) {
      if (!allowedMimes.includes(file.type)) {
        toast.error(`File type "${file.type || 'unknown'}" is not allowed for ${field.label}.`);
        return;
      }
      if (file.size > maxBytes) {
        toast.error(`${file.name} exceeds ${field.validation?.maxFileSizeMb || 5} MB limit.`);
        return;
      }
    }

    if (mode === 'preview') {
      const mocked: CustomFileAttachment[] = files.map((file, idx) => ({
        fieldId: field.fieldId,
        fileId: `preview_${Date.now()}_${idx}`,
        url: '#preview-only',
        name: file.name,
        mimeType: file.type,
        size: file.size,
      }));
      onChange(
        field.fieldId,
        field.type === 'file_multiple' ? [...existing, ...mocked] : mocked[0]
      );
      toast.info(`Preview selected ${files.length} file(s) locally (not uploaded).`);
      return;
    }

    try {
      setUploadingFieldId(field.fieldId);
      const uploaded: CustomFileAttachment[] = [];
      for (const file of files) {
        const res = await uploadMedia(file, {
          category: 'STUDENT_REGISTRATION_DOC',
          resourceId: field.fieldId,
        });
        uploaded.push({
          fieldId: field.fieldId,
          fileId: res.fileId,
          url: res.url,
          name: res.name || file.name,
          mimeType: file.type,
          size: res.size || file.size,
        });
      }
      onChange(
        field.fieldId,
        field.type === 'file_multiple' ? [...existing, ...uploaded] : uploaded[0]
      );
      toast.success(`Uploaded ${uploaded.length} document${uploaded.length > 1 ? 's' : ''}`);
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, `Failed to upload file for ${field.label}`));
    } finally {
      setUploadingFieldId(null);
    }
  };

  if (activeSections.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
        No active custom registration sections configured yet.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {activeSections.map((section) => {
        const sectionFields = [...fields]
          .filter((f) => f.sectionId === section.sectionId && doesFieldMatchFilter(f))
          .sort((a, b) => a.order - b.order);

        if (sectionFields.length === 0 && (!showSystemSectionsInPreview || stageFilter === 'PROFILE_COMPLETION')) return null;

        return (
          <div
            key={section.sectionId}
            className="bg-card border border-border rounded-2xl p-4 sm:p-5 space-y-4 shadow-card"
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-border/60">
              <div className="flex items-start gap-3 min-w-0">
                <SectionBadgeIcon sectionId={section.sectionId} isSystem={section.isSystem} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm sm:text-base font-bold text-foreground tracking-tight">
                      {section.title}
                    </h4>
                    {section.isSystem && (
                      <Badge variant="outline" className="text-[10px] gap-1 text-muted-foreground">
                        <Lock className="w-2.5 h-2.5" /> System Section
                      </Badge>
                    )}
                  </div>
                  {section.description && (
                    <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5">
                      {section.description}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {sectionFields.length === 0 ? (
              <p className="text-xs text-muted-foreground italic py-1">
                No fields assigned to this section yet.
              </p>
            ) : (
              <div className={cn('grid gap-4', forceSingleColumn ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2')}>
                {sectionFields.map((field) => {
                  const errMsg = errors[field.fieldId];
                  const val = values[field.fieldId];
                  const isWide =
                    !forceSingleColumn &&
                    (field.type === 'long_text' ||
                      field.type === 'multi_select' ||
                      (field.type === 'dropdown' && field.uiVariant === 'radio') ||
                      field.type === 'file_single' ||
                      field.type === 'file_multiple');

                  const activeOptions = [...(field.options || [])]
                    .filter((o) => !o.archived)
                    .sort((a, b) => a.order - b.order);

                  return (
                    <div
                      key={field.fieldId}
                      className={cn('space-y-1.5', isWide && 'md:col-span-2')}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <span>
                            {field.label}
                            {field.required && <span className="text-destructive ml-0.5">*</span>}
                          </span>
                          {field.locked && <Lock className="w-3 h-3 text-muted-foreground shrink-0" />}
                        </Label>
                        {field.sensitivityLevel === 'confidential' && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                            Confidential
                          </Badge>
                        )}
                      </div>

                      {field.isSystem && showSystemSectionsInPreview ? (
                        field.type === 'phone' ? (
                          <div className="flex gap-2">
                            <div className="h-9 px-3 rounded-md border border-border bg-secondary/40 flex items-center text-xs text-muted-foreground shrink-0">
                              {field.validation?.defaultCountryCode || '+91'}
                            </div>
                            <Input
                              disabled
                              placeholder={field.placeholder || 'Enter mobile number'}
                              className="h-9 text-xs bg-secondary/40 opacity-85"
                            />
                          </div>
                        ) : field.type === 'dropdown' ? (
                          <Input
                            disabled
                            placeholder={
                              activeOptions.length > 0
                                ? activeOptions[0].label
                                : field.placeholder || `Select ${field.label}`
                            }
                            className="h-9 text-xs bg-secondary/40 opacity-85"
                          />
                        ) : (
                          <Input
                            disabled
                            type={field.type === 'date' ? 'date' : 'text'}
                            placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
                            className="h-9 text-xs bg-secondary/40 opacity-85"
                          />
                        )
                      ) : field.type === 'short_text' ? (
                        <Input
                          value={String(val ?? '')}
                          disabled={readOnly}
                          placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
                          maxLength={field.validation?.maxLength || 500}
                          onChange={(e) => onChange(field.fieldId, e.target.value)}
                          className={cn('h-9 sm:h-10 text-xs sm:text-sm', errMsg && 'border-destructive')}
                        />
                      ) : field.type === 'long_text' ? (
                        <Textarea
                          rows={3}
                          value={String(val ?? '')}
                          disabled={readOnly}
                          placeholder={field.placeholder || `Enter ${field.label.toLowerCase()}`}
                          maxLength={field.validation?.maxLength || 2500}
                          onChange={(e) => onChange(field.fieldId, e.target.value)}
                          className={cn('text-xs sm:text-sm resize-y', errMsg && 'border-destructive')}
                        />
                      ) : field.type === 'number' ? (
                        <Input
                          type="number"
                          value={val === undefined || val === null ? '' : String(val)}
                          disabled={readOnly}
                          min={field.validation?.min ?? undefined}
                          max={field.validation?.max ?? undefined}
                          step={field.validation?.numberKind === 'integer' ? '1' : 'any'}
                          placeholder={field.placeholder || '0'}
                          onChange={(e) => onChange(field.fieldId, e.target.value)}
                          className={cn('h-9 sm:h-10 text-xs sm:text-sm', errMsg && 'border-destructive')}
                        />
                      ) : field.type === 'email' ? (
                        <Input
                          type="email"
                          value={String(val ?? '')}
                          disabled={readOnly}
                          placeholder={field.placeholder || 'name@example.com'}
                          onChange={(e) => onChange(field.fieldId, e.target.value)}
                          className={cn('h-9 sm:h-10 text-xs sm:text-sm', errMsg && 'border-destructive')}
                        />
                      ) : field.type === 'url' ? (
                        <Input
                          type="url"
                          value={String(val ?? '')}
                          disabled={readOnly}
                          placeholder={field.placeholder || 'https://...'}
                          onChange={(e) => onChange(field.fieldId, e.target.value)}
                          className={cn('h-9 sm:h-10 text-xs sm:text-sm', errMsg && 'border-destructive')}
                        />
                      ) : field.type === 'date' ? (
                        <Input
                          type="date"
                          value={String(val ?? '')}
                          disabled={readOnly}
                          min={field.validation?.minDate || undefined}
                          max={field.validation?.maxDate || undefined}
                          onChange={(e) => onChange(field.fieldId, e.target.value)}
                          className={cn('h-9 sm:h-10 text-xs sm:text-sm', errMsg && 'border-destructive')}
                        />
                      ) : field.type === 'phone' ? (
                        (() => {
                          const phoneObj =
                            typeof val === 'object' && val !== null
                              ? (val as { countryCode?: string; number?: string })
                              : {
                                  countryCode: field.validation?.defaultCountryCode || '+91',
                                  number: typeof val === 'string' ? val : '',
                                };
                          const codes = field.validation?.allowedCountryCodes?.length
                            ? field.validation.allowedCountryCodes
                            : COMMON_COUNTRY_CODES;

                          return (
                            <div className="flex gap-2">
                              <Select
                                disabled={readOnly}
                                value={phoneObj.countryCode || codes[0] || '+91'}
                                onValueChange={(cc) =>
                                  onChange(field.fieldId, { ...phoneObj, countryCode: cc })
                                }
                              >
                                <SelectTrigger className="w-24 h-9 sm:h-10 text-xs shrink-0">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {codes.map((c) => (
                                    <SelectItem key={c} value={c}>
                                      {c}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Input
                                type="tel"
                                disabled={readOnly}
                                value={phoneObj.number || ''}
                                placeholder={field.placeholder || 'Phone number'}
                                onChange={(e) =>
                                  onChange(field.fieldId, { ...phoneObj, number: e.target.value })
                                }
                                className={cn('h-9 sm:h-10 text-xs sm:text-sm flex-1', errMsg && 'border-destructive')}
                              />
                            </div>
                          );
                        })()
                      ) : field.type === 'dropdown' && field.uiVariant === 'radio' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {activeOptions.length === 0 ? (
                            <span className="text-xs text-muted-foreground">No options configured.</span>
                          ) : (
                            activeOptions.map((opt) => {
                              const selected = String(val ?? '') === opt.value;
                              return (
                                <button
                                  key={opt.optionId}
                                  type="button"
                                  disabled={readOnly}
                                  onClick={() => onChange(field.fieldId, opt.value)}
                                  className={cn(
                                    'flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors',
                                    selected
                                      ? 'bg-primary/15 border-primary text-primary'
                                      : 'bg-secondary/20 border-border text-muted-foreground hover:text-foreground'
                                  )}
                                >
                                  <span
                                    className={cn(
                                      'w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0',
                                      selected ? 'border-primary' : 'border-muted-foreground/60'
                                    )}
                                  >
                                    {selected && <span className="w-2 h-2 rounded-full bg-primary" />}
                                  </span>
                                  <span className="truncate">{opt.label}</span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      ) : field.type === 'dropdown' ? (
                        <Select
                          disabled={readOnly}
                          value={val ? String(val) : '__empty__'}
                          onValueChange={(next) =>
                            onChange(field.fieldId, next === '__empty__' ? '' : next)
                          }
                        >
                          <SelectTrigger className={cn('h-9 sm:h-10 text-xs sm:text-sm', errMsg && 'border-destructive')}>
                            <SelectValue placeholder={field.placeholder || `Select ${field.label}`} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__empty__">Select an option...</SelectItem>
                            {activeOptions.map((opt) => (
                              <SelectItem key={opt.optionId} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : field.type === 'multi_select' ? (
                        <div className="flex flex-wrap gap-2 p-2.5 rounded-lg border border-border bg-secondary/20">
                          {activeOptions.length === 0 ? (
                            <span className="text-xs text-muted-foreground">No options configured.</span>
                          ) : (
                            activeOptions.map((opt) => {
                              const selectedArr = Array.isArray(val) ? val.map(String) : [];
                              const checked = selectedArr.includes(opt.value);
                              return (
                                <button
                                  key={opt.optionId}
                                  type="button"
                                  disabled={readOnly}
                                  onClick={() => {
                                    const next = checked
                                      ? selectedArr.filter((v) => v !== opt.value)
                                      : [...selectedArr, opt.value];
                                    onChange(field.fieldId, next);
                                  }}
                                  className={cn(
                                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors',
                                    checked
                                      ? 'bg-primary/15 border-primary text-primary'
                                      : 'bg-background border-border text-muted-foreground hover:text-foreground'
                                  )}
                                >
                                  <Check className={cn('w-3 h-3', checked ? 'opacity-100' : 'opacity-25')} />
                                  {opt.label}
                                </button>
                              );
                            })
                          )}
                        </div>
                      ) : field.type === 'course' ? (
                        <CourseCatalogueSelect
                          value={val}
                          courses={courses}
                          disabled={readOnly}
                          hasError={Boolean(errMsg)}
                          placeholder={field.placeholder || 'Search & select your course...'}
                          onChange={(nextCourse) => onChange(field.fieldId, nextCourse)}
                        />
                      ) : field.type === 'checkbox' ? (
                        <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border bg-secondary/20 cursor-pointer">
                          <Checkbox
                            disabled={readOnly}
                            checked={val === true}
                            onCheckedChange={(checked) => onChange(field.fieldId, checked === true)}
                          />
                          <span className="text-xs text-foreground">
                            {field.placeholder || `Confirm ${field.label}`}
                          </span>
                        </label>
                      ) : field.type === 'yes_no' ? (
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            { label: 'Yes', value: true },
                            { label: 'No', value: false },
                          ].map((opt) => {
                            const active = val === opt.value || (opt.value ? val === 'yes' : val === 'no');
                            return (
                              <Button
                                key={opt.label}
                                type="button"
                                disabled={readOnly}
                                variant={active ? 'default' : 'outline'}
                                onClick={() => onChange(field.fieldId, opt.value)}
                                className="h-9 text-xs"
                              >
                                {opt.label}
                              </Button>
                            );
                          })}
                        </div>
                      ) : (field.type === 'file_single' || field.type === 'file_multiple') ? (
                        (() => {
                          const list: CustomFileAttachment[] = Array.isArray(val)
                            ? (val as CustomFileAttachment[])
                            : val && typeof val === 'object'
                              ? [val as CustomFileAttachment]
                              : [];
                          const isBusy = uploadingFieldId === field.fieldId;
                          return (
                            <div className="space-y-2 p-3 rounded-lg border border-dashed border-border bg-secondary/15">
                              {!readOnly && (
                                <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-md bg-secondary/50 hover:bg-secondary cursor-pointer text-xs font-medium text-foreground transition-colors">
                                  {isBusy ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                                  ) : (
                                    <Upload className="w-4 h-4 text-primary" />
                                  )}
                                  <span>
                                    {isBusy
                                      ? 'Uploading...'
                                      : field.type === 'file_multiple'
                                        ? `Upload Files (max ${field.validation?.maxFiles || 5}, up to ${field.validation?.maxFileSizeMb || 5} MB each)`
                                        : `Upload File (up to ${field.validation?.maxFileSizeMb || 5} MB)`}
                                  </span>
                                  <input
                                    type="file"
                                    className="hidden"
                                    multiple={field.type === 'file_multiple'}
                                    accept={(field.validation?.allowedMimeTypes || ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']).join(',')}
                                    disabled={isBusy}
                                    onChange={(e) => {
                                      handleFilePick(field, e.target.files);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              )}

                              {list.length > 0 && (
                                <div className="space-y-1.5">
                                  {list.map((file) => (
                                    <div
                                      key={file.fileId}
                                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-background border border-border text-xs"
                                    >
                                      <span className="flex items-center gap-1.5 truncate">
                                        <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                                        <span className="truncate font-medium">{file.name}</span>
                                      </span>
                                      {!readOnly && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (field.type === 'file_multiple') {
                                              onChange(
                                                field.fieldId,
                                                list.filter((item) => item.fileId !== file.fileId)
                                              );
                                            } else {
                                              onChange(field.fieldId, null);
                                            }
                                          }}
                                          className="text-muted-foreground hover:text-destructive shrink-0 p-1"
                                          aria-label={`Remove ${file.name}`}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()
                      ) : null}

                      {field.helpText && (
                        <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                          <Info className="w-3 h-3 shrink-0" />
                          <span>{field.helpText}</span>
                        </p>
                      )}
                      {errMsg && <p className="text-[11px] text-destructive font-medium">{errMsg}</p>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface CustomResponsesViewerFile {
  fieldId: string;
  fileId: string;
  url: string;
  fileName?: string;
  name?: string;
  mimeType?: string;
  size?: number;
  collectionStage?: CollectionStage;
}

interface CustomResponsesViewerProps {
  studentId: string;
  registrationFormVersion?: number | null;
  title?: string;
  subtitle?: string;
  statusBadge?: ReactNode;
  customFields?: Record<string, unknown>;
  profileCustomFields?: Record<string, unknown>;
  snapshots?: Array<{
    fieldId: string;
    label: string;
    type: string;
    sectionTitle?: string;
    collectionStage?: CollectionStage;
    value?: unknown;
    confidential?: boolean;
  }>;
  files?: CustomResponsesViewerFile[];
}

function humanizeFieldKey(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

export function StudentCustomResponsesViewer({
  studentId,
  registrationFormVersion,
  title = 'Additional Registration Information',
  subtitle,
  statusBadge,
  customFields,
  profileCustomFields,
  snapshots = [],
  files = [],
}: CustomResponsesViewerProps) {
  const [openingFileId, setOpeningFileId] = useState<string | null>(null);

  const stage1Map = customFields && typeof customFields === 'object' ? customFields : {};
  const stage2Map = profileCustomFields && typeof profileCustomFields === 'object' ? profileCustomFields : {};

  const seenFieldIds = new Set<string>();
  const resolvedSnapshots: Array<{
    fieldId: string;
    label: string;
    type: string;
    sectionTitle?: string;
    collectionStage?: CollectionStage;
    value?: unknown;
    confidential?: boolean;
  }> = [];

  for (const snap of snapshots || []) {
    if (!snap || !snap.fieldId) continue;
    seenFieldIds.add(snap.fieldId);
    const stage = snap.collectionStage === 'PROFILE_COMPLETION' ? 'PROFILE_COMPLETION' : 'REGISTRATION';
    const primaryMap = stage === 'PROFILE_COMPLETION' ? stage2Map : stage1Map;
    const secondaryMap = stage === 'PROFILE_COMPLETION' ? stage1Map : stage2Map;
    const resolvedVal =
      snap.value !== undefined
        ? snap.value
        : Object.prototype.hasOwnProperty.call(primaryMap, snap.fieldId)
          ? primaryMap[snap.fieldId]
          : Object.prototype.hasOwnProperty.call(secondaryMap, snap.fieldId)
            ? secondaryMap[snap.fieldId]
            : undefined;
    resolvedSnapshots.push({ ...snap, value: resolvedVal });
  }

  for (const [k, v] of Object.entries(stage1Map)) {
    if (seenFieldIds.has(k)) continue;
    seenFieldIds.add(k);
    resolvedSnapshots.push({
      fieldId: k,
      label: humanizeFieldKey(k),
      type: typeof v === 'boolean' ? 'yes_no' : 'short_text',
      collectionStage: 'REGISTRATION',
      value: v,
    });
  }

  for (const [k, v] of Object.entries(stage2Map)) {
    if (seenFieldIds.has(k)) continue;
    seenFieldIds.add(k);
    resolvedSnapshots.push({
      fieldId: k,
      label: humanizeFieldKey(k),
      type: typeof v === 'boolean' ? 'yes_no' : 'short_text',
      collectionStage: 'PROFILE_COMPLETION',
      value: v,
    });
  }

  if (resolvedSnapshots.length === 0 && (!files || files.length === 0)) {
    return null;
  }

  const handleOpenFile = async (fileId: string) => {
    try {
      setOpeningFileId(fileId);
      const res = await registrationFormService.getSignedFileUrl(studentId, fileId);
      if (res.url) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Unable to open document'));
    } finally {
      setOpeningFileId(null);
    }
  };

  const formatSnapshotValue = (val: unknown, type: string): string => {
    if (val === null || val === undefined || val === '') return '—';
    if (typeof val === 'boolean') return val ? 'Yes' : 'No';
    if (type === 'phone' && typeof val === 'object') {
      const p = val as { countryCode?: string; number?: string };
      return `${p.countryCode || ''} ${p.number || ''}`.trim() || '—';
    }
    if (type === 'course' && typeof val === 'object' && val !== null) {
      const c = val as { displayValue?: string; customCourseName?: string; courseName?: string; category?: string };
      const label = c.displayValue || c.customCourseName || c.courseName || '';
      return c.category && c.category !== 'Other' && label ? `${label} (${c.category})` : label || '—';
    }
    if (Array.isArray(val)) {
      return val
        .map((item) => {
          if (typeof item === 'object' && item !== null) {
            const obj = item as { fileName?: string; name?: string };
            return String(obj.fileName || obj.name || '');
          }
          return String(item);
        })
        .filter(Boolean)
        .join(', ');
    }
    if (typeof val === 'object') {
      const obj = val as { fileName?: string; name?: string };
      if (obj.fileName || obj.name) return String(obj.fileName || obj.name);
    }
    return String(val);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            {title}
          </span>
          {subtitle && <p className="text-[11px] text-muted-foreground mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {statusBadge}
          {registrationFormVersion ? (
            <Badge variant="outline" className="text-[10px]">
              Form v{registrationFormVersion}
            </Badge>
          ) : null}
        </div>
      </div>

      {resolvedSnapshots.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {resolvedSnapshots.map((snap) => (
            <div
              key={snap.fieldId}
              className="p-2.5 rounded-lg border border-border bg-secondary/20 space-y-0.5"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] text-muted-foreground">{snap.label}</span>
                {snap.sectionTitle && (
                  <span className="text-[10px] text-muted-foreground/80 truncate max-w-[120px]">
                    {snap.sectionTitle}
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-foreground break-words">
                {formatSnapshotValue(snap.value, snap.type)}
              </p>
            </div>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11px] font-medium text-muted-foreground">Uploaded Documents</span>
          <div className="flex flex-wrap gap-2">
            {files.map((f) => {
              const displayName = f.fileName || f.name || 'document';
              return (
                <Button
                  key={f.fileId}
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={openingFileId === f.fileId}
                  onClick={() => handleOpenFile(f.fileId)}
                  className="h-8 text-xs gap-1.5"
                >
                  {openingFileId === f.fileId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5 text-primary" />
                  )}
                  <span className="max-w-[180px] truncate">{displayName}</span>
                </Button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
