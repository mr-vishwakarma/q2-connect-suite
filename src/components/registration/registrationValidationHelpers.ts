import {
  CollectionStage,
  CustomFileAttachment,
  RegistrationField,
  RegistrationSection,
} from '@/services/api/registrationForm.service';

export const COMMON_COUNTRY_CODES = ['+91', '+1', '+44', '+971', '+65', '+61', '+49', '+81'];

export interface DynamicCustomFormValues {
  [fieldId: string]: unknown;
}

export function isValueEmpty(val: unknown): boolean {
  if (val === undefined || val === null || val === '') return true;
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('number' in obj) return !String(obj.number || '').trim();
    if ('courseId' in obj || 'courseName' in obj || 'displayValue' in obj) {
      const courseId = String(obj.courseId || '').trim();
      const courseName = String(obj.courseName || obj.displayValue || '').trim();
      if (!courseId && !courseName) return true;
      if (obj.isOther || courseId === 'other_not_listed') {
        return !String(obj.customCourseName || '').trim();
      }
      return false;
    }
    return Object.keys(obj).length === 0;
  }
  return false;
}

export function buildInitialCustomValues(
  fields: RegistrationField[],
  existingValues: Record<string, unknown> = {}
): DynamicCustomFormValues {
  const next: DynamicCustomFormValues = { ...existingValues };
  for (const field of fields) {
    if (field.isSystem || field.archived || field.enabled === false) continue;
    if (next[field.fieldId] !== undefined) continue;
    if (field.defaultValue !== undefined && field.defaultValue !== null) {
      next[field.fieldId] = field.defaultValue;
      continue;
    }
    if (field.type === 'phone') {
      next[field.fieldId] = {
        countryCode: field.validation?.defaultCountryCode || '+91',
        number: '',
      };
    } else if (field.type === 'multi_select' || field.type === 'file_multiple') {
      next[field.fieldId] = [];
    } else if (field.type === 'checkbox') {
      next[field.fieldId] = false;
    }
  }
  return next;
}

export function getEffectiveFieldStage(field: RegistrationField): CollectionStage {
  if (field.isSystem || field.locked) return 'REGISTRATION';
  return field.collectionStage === 'PROFILE_COMPLETION' ? 'PROFILE_COMPLETION' : 'REGISTRATION';
}

export function validateCustomFieldsSubmission(
  sections: RegistrationSection[],
  fields: RegistrationField[],
  values: DynamicCustomFormValues,
  options?: { stageFilter?: CollectionStage | 'ALL' }
): { valid: boolean; errors: Record<string, string>; firstError?: string } {
  const errors: Record<string, string> = {};
  const stageFilter = options?.stageFilter || 'ALL';
  const enabledSectionIds = new Set(
    sections.filter((s) => s.enabled !== false && !s.archived).map((s) => s.sectionId)
  );

  for (const field of fields) {
    if (field.isSystem || field.archived || field.enabled === false) continue;
    if (!enabledSectionIds.has(field.sectionId)) continue;
    if (stageFilter !== 'ALL' && getEffectiveFieldStage(field) !== stageFilter) continue;

    const val = values[field.fieldId];
    const v = field.validation || {};

    if (field.required) {
      if (field.type === 'checkbox') {
        if (val !== true) {
          errors[field.fieldId] = `${field.label} must be checked.`;
          continue;
        }
      } else if (field.type === 'yes_no') {
        if (val !== true && val !== false && val !== 'yes' && val !== 'no') {
          errors[field.fieldId] = `${field.label} requires a Yes or No selection.`;
          continue;
        }
      } else if (field.type === 'course') {
        const obj = typeof val === 'object' && val !== null ? (val as Record<string, unknown>) : null;
        if (obj && (obj.isOther || obj.courseId === 'other_not_listed') && !String(obj.customCourseName || '').trim()) {
          errors[field.fieldId] = 'Please specify your custom course name.';
          continue;
        }
        if (isValueEmpty(val)) {
          errors[field.fieldId] = `${field.label} is required.`;
          continue;
        }
      } else if (isValueEmpty(val)) {
        errors[field.fieldId] = `${field.label} is required.`;
        continue;
      }
    }

    if (field.type === 'course' && typeof val === 'object' && val !== null) {
      const obj = val as Record<string, unknown>;
      if ((obj.isOther || obj.courseId === 'other_not_listed') && !String(obj.customCourseName || '').trim()) {
        errors[field.fieldId] = 'Please specify your custom course name.';
        continue;
      }
    }

    if (isValueEmpty(val)) continue;

    if (field.type === 'short_text' || field.type === 'long_text') {
      const str = String(val).trim();
      if (v.minLength && str.length < v.minLength) {
        errors[field.fieldId] = `Minimum ${v.minLength} characters required.`;
      } else if (v.maxLength && str.length > v.maxLength) {
        errors[field.fieldId] = `Maximum ${v.maxLength} characters allowed.`;
      } else if (v.pattern === 'alpha' && !/^[a-zA-Z\s.'-]+$/.test(str)) {
        errors[field.fieldId] = 'Only letters and spaces are allowed.';
      } else if (v.pattern === 'alphanumeric' && !/^[a-zA-Z0-9\s._-]+$/.test(str)) {
        errors[field.fieldId] = 'Only letters and numbers are allowed.';
      } else if (v.pattern === 'numeric_text' && !/^[0-9\s-]+$/.test(str)) {
        errors[field.fieldId] = 'Only digits are allowed.';
      }
    } else if (field.type === 'number') {
      const num = Number(val);
      if (!Number.isFinite(num)) {
        errors[field.fieldId] = 'Enter a valid number.';
      } else if (v.numberKind === 'integer' && !Number.isInteger(num)) {
        errors[field.fieldId] = 'Enter a whole number.';
      } else if (v.min !== null && v.min !== undefined && num < v.min) {
        errors[field.fieldId] = `Must be at least ${v.min}.`;
      } else if (v.max !== null && v.max !== undefined && num > v.max) {
        errors[field.fieldId] = `Cannot exceed ${v.max}.`;
      }
    } else if (field.type === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val).trim())) {
        errors[field.fieldId] = 'Enter a valid email address.';
      }
    } else if (field.type === 'phone') {
      const digits =
        typeof val === 'object' && val !== null
          ? String((val as { number?: string }).number || '').replace(/\D/g, '')
          : String(val).replace(/\D/g, '');
      if (digits.length < 6 || digits.length > 15) {
        errors[field.fieldId] = 'Enter a valid phone number (6–15 digits).';
      }
    } else if (field.type === 'url') {
      try {
        const parsed = new URL(String(val).trim());
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          errors[field.fieldId] = 'URL must begin with http:// or https://';
        }
      } catch {
        errors[field.fieldId] = 'Enter a valid website URL (e.g. https://...).';
      }
    } else if (field.type === 'date') {
      const d = String(val).trim();
      if (v.minDate && d < v.minDate) errors[field.fieldId] = `Date cannot be earlier than ${v.minDate}.`;
      else if (v.maxDate && d > v.maxDate) errors[field.fieldId] = `Date cannot be later than ${v.maxDate}.`;
    } else if (field.type === 'file_multiple') {
      const arr = Array.isArray(val) ? val : [];
      const maxFiles = Math.min(5, Math.max(1, v.maxFiles || 5));
      if (arr.length > maxFiles) {
        errors[field.fieldId] = `Maximum ${maxFiles} files allowed.`;
      }
    }
  }

  const firstKey = Object.keys(errors)[0];
  return {
    valid: Object.keys(errors).length === 0,
    errors,
    firstError: firstKey ? errors[firstKey] : undefined,
  };
}

export function extractCustomFileAttachments(
  fields: RegistrationField[],
  values: DynamicCustomFormValues
): CustomFileAttachment[] {
  const attachments: CustomFileAttachment[] = [];
  for (const field of fields) {
    if (field.type !== 'file_single' && field.type !== 'file_multiple') continue;
    const val = values[field.fieldId];
    if (!val) continue;
    const list = Array.isArray(val) ? val : [val];
    for (const item of list) {
      if (item && typeof item === 'object' && 'fileId' in item && 'url' in item) {
        const f = item as CustomFileAttachment;
        attachments.push({
          fieldId: field.fieldId,
          fileId: f.fileId,
          url: f.url,
          name: f.name || 'document',
          mimeType: f.mimeType,
          size: f.size,
        });
      }
    }
  }
  return attachments;
}

export type BuilderUiType =
  | 'short_answer'
  | 'paragraph'
  | 'multiple_choice'
  | 'checkboxes'
  | 'dropdown'
  | 'date'
  | 'course'
  | 'file_upload';

export type ShortAnswerSubType = 'short_text' | 'number' | 'email' | 'phone' | 'url';

export function mapFieldToUiType(field: RegistrationField): BuilderUiType {
  switch (field.type) {
    case 'short_text':
    case 'number':
    case 'email':
    case 'phone':
    case 'url':
      return 'short_answer';
    case 'long_text':
      return 'paragraph';
    case 'multi_select':
    case 'checkbox':
      return 'checkboxes';
    case 'yes_no':
      return 'multiple_choice';
    case 'dropdown':
      return field.uiVariant === 'radio' ? 'multiple_choice' : 'dropdown';
    case 'course':
      return 'course';
    case 'date':
      return 'date';
    case 'file_single':
    case 'file_multiple':
      return 'file_upload';
    default:
      return 'short_answer';
  }
}
