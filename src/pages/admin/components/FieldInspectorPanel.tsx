import {
  Archive,
  ArrowDown,
  ArrowUp,
  Info,
  Lock,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  FieldOption,
  RegistrationEntitlement,
  RegistrationField,
  RegistrationSection,
} from '@/services/api/registrationForm.service';
import { COMMON_COUNTRY_CODES } from '@/components/registration/registrationValidationHelpers';
import { Link } from 'react-router-dom';

interface FieldInspectorPanelProps {
  selectedField: RegistrationField | null;
  selectedSection: RegistrationSection | null;
  sections: RegistrationSection[];
  entitlement: RegistrationEntitlement | null;
  onUpdateField: (fieldId: string, updater: (prev: RegistrationField) => RegistrationField) => void;
  onUpdateSection: (sectionId: string, updater: (prev: RegistrationSection) => RegistrationSection) => void;
}

const MIME_PRESETS = [
  { label: 'JPG / JPEG', mime: 'image/jpeg' },
  { label: 'PNG', mime: 'image/png' },
  { label: 'WebP', mime: 'image/webp' },
  { label: 'PDF', mime: 'application/pdf' },
];

export function FieldInspectorPanel({
  selectedField,
  selectedSection,
  sections,
  entitlement,
  onUpdateField,
  onUpdateSection,
}: FieldInspectorPanelProps) {
  const hasAdvancedValidation = Boolean(entitlement?.allowAdvancedValidation);

  if (!selectedField && !selectedSection) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-6 text-xs text-muted-foreground space-y-2">
        <Info className="w-6 h-6 text-primary/60" />
        <p className="font-medium text-foreground">No Element Selected</p>
        <p>Click any section or field in the canvas to inspect and configure its properties or validation rules.</p>
      </div>
    );
  }

  if (!selectedField && selectedSection) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Section Inspector</p>
            <p className="text-[11px] font-mono text-muted-foreground">{selectedSection.sectionId}</p>
          </div>
          {selectedSection.isSystem && (
            <Badge variant="outline" className="text-[10px] gap-1">
              <Lock className="w-2.5 h-2.5" /> System
            </Badge>
          )}
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Section Title</Label>
          <Input
            value={selectedSection.title}
            disabled={selectedSection.isSystem}
            onChange={(e) =>
              onUpdateSection(selectedSection.sectionId, (prev) => ({
                ...prev,
                title: e.target.value,
              }))
            }
            className="h-9 text-xs"
          />
          {selectedSection.isSystem && (
            <p className="text-[11px] text-muted-foreground">
              Core system section identifiers and titles are locked to protect hostel billing & auth workflows.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Description</Label>
          <Textarea
            rows={3}
            value={selectedSection.description || ''}
            onChange={(e) =>
              onUpdateSection(selectedSection.sectionId, (prev) => ({
                ...prev,
                description: e.target.value,
              }))
            }
            placeholder="Brief guidance shown to admins registering students..."
            className="text-xs"
          />
        </div>

        <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-secondary/20">
          <div>
            <p className="text-xs font-medium">Section Enabled</p>
            <p className="text-[11px] text-muted-foreground">Hidden from registration when disabled</p>
          </div>
          <Switch
            disabled={selectedSection.isSystem}
            checked={selectedSection.enabled !== false}
            onCheckedChange={(checked) =>
              onUpdateSection(selectedSection.sectionId, (prev) => ({
                ...prev,
                enabled: checked,
              }))
            }
          />
        </div>
      </div>
    );
  }

  if (!selectedField) return null;

  const isLocked = Boolean(selectedField.isSystem || selectedField.locked);
  const v = selectedField.validation || {};

  const updateValidation = (patch: Partial<NonNullable<RegistrationField['validation']>>) => {
    onUpdateField(selectedField.fieldId, (prev) => ({
      ...prev,
      validation: { ...(prev.validation || {}), ...patch },
    }));
  };

  const handleAddOption = () => {
    const nextNum = (selectedField.options?.length || 0) + 1;
    const newOpt: FieldOption = {
      optionId: `opt_${Date.now()}_${nextNum}`,
      label: `Option ${nextNum}`,
      value: `option_${nextNum}`,
      order: nextNum - 1,
      archived: false,
    };
    onUpdateField(selectedField.fieldId, (prev) => ({
      ...prev,
      options: [...(prev.options || []), newOpt],
    }));
  };

  const handleMoveOption = (idx: number, dir: -1 | 1) => {
    const opts = [...(selectedField.options || [])];
    const target = idx + dir;
    if (target < 0 || target >= opts.length) return;
    const [moved] = opts.splice(idx, 1);
    opts.splice(target, 0, moved);
    onUpdateField(selectedField.fieldId, (prev) => ({
      ...prev,
      options: opts.map((o, i) => ({ ...o, order: i })),
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">Field Properties</p>
          <p className="text-[11px] font-mono text-muted-foreground truncate">
            {selectedField.fieldId} • {selectedField.type}
          </p>
        </div>
        {isLocked && (
          <Badge variant="outline" className="text-[10px] gap-1 shrink-0">
            <Lock className="w-2.5 h-2.5" /> Protected
          </Badge>
        )}
      </div>

      {isLocked && (
        <div className="p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-300">
          System field keys, types, and required rules are locked because Hosteliq authentication, fee generation, and ID cards depend on them.
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-xs">Field Label</Label>
        <Input
          value={selectedField.label}
          disabled={isLocked}
          onChange={(e) =>
            onUpdateField(selectedField.fieldId, (prev) => ({ ...prev, label: e.target.value }))
          }
          className="h-9 text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">Section Assignment</Label>
        <Select
          disabled={isLocked}
          value={selectedField.sectionId}
          onValueChange={(sectionId) =>
            onUpdateField(selectedField.fieldId, (prev) => ({ ...prev, sectionId }))
          }
        >
          <SelectTrigger className="h-9 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sections
              .filter((s) => !s.archived && !s.isSystem)
              .concat(isLocked ? sections.filter((s) => s.sectionId === selectedField.sectionId && s.isSystem) : [])
              .map((s) => (
                <SelectItem key={s.sectionId} value={s.sectionId}>
                  {s.title}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">Placeholder</Label>
        <Input
          value={selectedField.placeholder || ''}
          onChange={(e) =>
            onUpdateField(selectedField.fieldId, (prev) => ({ ...prev, placeholder: e.target.value }))
          }
          placeholder="Hint inside input..."
          className="h-9 text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs">Help Text</Label>
        <Input
          value={selectedField.helpText || ''}
          onChange={(e) =>
            onUpdateField(selectedField.fieldId, (prev) => ({ ...prev, helpText: e.target.value }))
          }
          placeholder="Shown below the field..."
          className="h-9 text-xs"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-secondary/20">
          <span className="text-xs font-medium">Required</span>
          <Switch
            disabled={isLocked}
            checked={Boolean(selectedField.required)}
            onCheckedChange={(checked) =>
              onUpdateField(selectedField.fieldId, (prev) => ({ ...prev, required: checked }))
            }
          />
        </div>
        <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-secondary/20">
          <span className="text-xs font-medium">Enabled</span>
          <Switch
            disabled={isLocked}
            checked={selectedField.enabled !== false}
            onCheckedChange={(checked) =>
              onUpdateField(selectedField.fieldId, (prev) => ({ ...prev, enabled: checked }))
            }
          />
        </div>
      </div>

      {!isLocked && (
        <div className="space-y-1.5">
          <Label className="text-xs">Sensitivity Level</Label>
          <Select
            value={selectedField.sensitivityLevel || 'standard'}
            onValueChange={(lvl: 'standard' | 'confidential') =>
              onUpdateField(selectedField.fieldId, (prev) => ({ ...prev, sensitivityLevel: lvl }))
            }
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="standard">Standard (Visible to Admin & Student Profile)</SelectItem>
              <SelectItem value="confidential">Confidential (Restricted / Redacted)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Selection Options Editor */}
      {!isLocked && (selectedField.type === 'dropdown' || selectedField.type === 'multi_select') && (
        <div className="space-y-2.5 pt-2 border-t border-border">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-bold">Selection Options</Label>
            <Button type="button" size="sm" variant="outline" onClick={handleAddOption} className="h-7 text-[11px] gap-1">
              <Plus className="w-3 h-3" /> Add Option
            </Button>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {(selectedField.options || []).map((opt, idx) => (
              <div
                key={opt.optionId}
                className="flex items-center gap-1.5 p-1.5 rounded-lg border border-border bg-secondary/20"
              >
                <Input
                  value={opt.label}
                  disabled={Boolean(opt.archived)}
                  onChange={(e) => {
                    const nextLabel = e.target.value;
                    onUpdateField(selectedField.fieldId, (prev) => ({
                      ...prev,
                      options: (prev.options || []).map((o) =>
                        o.optionId === opt.optionId
                          ? {
                              ...o,
                              label: nextLabel,
                              value: o.value || nextLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
                            }
                          : o
                      ),
                    }));
                  }}
                  className="h-7 text-xs flex-1"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  disabled={idx === 0}
                  onClick={() => handleMoveOption(idx, -1)}
                  title="Move Up"
                >
                  <ArrowUp className="w-3 h-3" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  disabled={idx === (selectedField.options?.length || 1) - 1}
                  onClick={() => handleMoveOption(idx, 1)}
                  title="Move Down"
                >
                  <ArrowDown className="w-3 h-3" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-muted-foreground hover:text-amber-400"
                  title={opt.archived ? 'Restore option' : 'Archive option'}
                  onClick={() =>
                    onUpdateField(selectedField.fieldId, (prev) => ({
                      ...prev,
                      options: (prev.options || []).map((o) =>
                        o.optionId === opt.optionId ? { ...o, archived: !o.archived } : o
                      ),
                    }))
                  }
                >
                  {opt.archived ? <RotateCcw className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Type-Specific Validation Rules */}
      {!isLocked && (selectedField.type === 'short_text' || selectedField.type === 'long_text') && (
        <div className="space-y-2.5 pt-2 border-t border-border">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-bold">Text Validation</Label>
            {!hasAdvancedValidation && (
              <Link to="/admin/billing" className="text-[10px] text-primary hover:underline flex items-center gap-0.5">
                <Sparkles className="w-2.5 h-2.5" /> Upgrade for rules
              </Link>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="text-[11px] text-muted-foreground">Min Length</span>
              <Input
                type="number"
                min={0}
                disabled={!hasAdvancedValidation}
                value={v.minLength ?? ''}
                onChange={(e) =>
                  updateValidation({ minLength: e.target.value === '' ? null : Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] text-muted-foreground">Max Length</span>
              <Input
                type="number"
                min={1}
                disabled={!hasAdvancedValidation}
                value={v.maxLength ?? ''}
                onChange={(e) =>
                  updateValidation({ maxLength: e.target.value === '' ? null : Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-[11px] text-muted-foreground">Character Rule</span>
            <Select
              disabled={!hasAdvancedValidation}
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
                <SelectItem value="alpha">Letters & Spaces Only</SelectItem>
                <SelectItem value="alphanumeric">Alphanumeric Only</SelectItem>
                <SelectItem value="numeric_text">Numeric Digits Only</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {!isLocked && selectedField.type === 'number' && (
        <div className="space-y-2.5 pt-2 border-t border-border">
          <Label className="text-xs font-bold block">Numeric Constraints</Label>
          <Select
            disabled={!hasAdvancedValidation}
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
              <span className="text-[11px] text-muted-foreground">Min Value</span>
              <Input
                type="number"
                disabled={!hasAdvancedValidation}
                value={v.min ?? ''}
                onChange={(e) =>
                  updateValidation({ min: e.target.value === '' ? null : Number(e.target.value) })
                }
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] text-muted-foreground">Max Value</span>
              <Input
                type="number"
                disabled={!hasAdvancedValidation}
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

      {!isLocked && selectedField.type === 'phone' && (
        <div className="space-y-2.5 pt-2 border-t border-border">
          <Label className="text-xs font-bold block">International Phone Config</Label>
          <div className="space-y-1">
            <span className="text-[11px] text-muted-foreground">Default Country Code</span>
            <Select
              value={v.defaultCountryCode || '+91'}
              onValueChange={(cc) => updateValidation({ defaultCountryCode: cc })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COMMON_COUNTRY_CODES.map((code) => (
                  <SelectItem key={code} value={code}>
                    {code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {!isLocked && selectedField.type === 'date' && (
        <div className="space-y-2.5 pt-2 border-t border-border">
          <Label className="text-xs font-bold block">Date Bounds</Label>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="text-[11px] text-muted-foreground">Min Date</span>
              <Input
                type="date"
                disabled={!hasAdvancedValidation}
                value={v.minDate || ''}
                onChange={(e) => updateValidation({ minDate: e.target.value || null })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <span className="text-[11px] text-muted-foreground">Max Date</span>
              <Input
                type="date"
                disabled={!hasAdvancedValidation}
                value={v.maxDate || ''}
                onChange={(e) => updateValidation({ maxDate: e.target.value || null })}
                className="h-8 text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {!isLocked && (selectedField.type === 'file_single' || selectedField.type === 'file_multiple') && (
        <div className="space-y-2.5 pt-2 border-t border-border">
          <Label className="text-xs font-bold block">File Upload Policy</Label>
          <div className="space-y-1.5">
            <span className="text-[11px] text-muted-foreground block">Allowed Formats</span>
            <div className="flex flex-wrap gap-1.5">
              {MIME_PRESETS.map((preset) => {
                const current = v.allowedMimeTypes?.length
                  ? v.allowedMimeTypes
                  : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
                const checked = current.includes(preset.mime);
                return (
                  <Button
                    key={preset.mime}
                    type="button"
                    size="sm"
                    variant={checked ? 'default' : 'outline'}
                    className="h-7 px-2 text-[11px]"
                    onClick={() => {
                      const next = checked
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
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="text-[11px] text-muted-foreground">Max Size (MB)</span>
              <Input
                type="number"
                min={0.5}
                max={10}
                step={0.5}
                value={v.maxFileSizeMb ?? 5}
                onChange={(e) =>
                  updateValidation({ maxFileSizeMb: Math.min(10, Math.max(0.5, Number(e.target.value) || 5)) })
                }
                className="h-8 text-xs"
              />
            </div>
            {selectedField.type === 'file_multiple' && (
              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Max Files (2–5)</span>
                <Input
                  type="number"
                  min={2}
                  max={5}
                  value={v.maxFiles ?? 3}
                  onChange={(e) =>
                    updateValidation({ maxFiles: Math.min(5, Math.max(1, Number(e.target.value) || 3)) })
                  }
                  className="h-8 text-xs"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
