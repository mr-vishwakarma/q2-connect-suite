const RegistrationForm = require('../models/RegistrationForm');
const MediaMetadata = require('../models/MediaMetadata');
const courseCatalogService = require('./courseCatalog.service');
const { PROTECTED_SYSTEM_FIELDS, SYSTEM_SECTIONS } = require('./registrationTemplate.service');

const SAFE_UPLOAD_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FIELD_ID_REGEX = /^[a-z][a-z0-9_]{1,63}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_COUNTRY_REGEX = /^\+[1-9][0-9]{0,3}$/;

function createValidationError(message, details = []) {
  const err = new Error(message);
  err.statusCode = 400;
  err.code = 'VALIDATION_ERROR';
  err.details = details;
  return err;
}

/**
 * Strip HTML tags & control characters safely without executing user-supplied markup.
 */
function sanitizePlainText(input, maxLen = 400) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeStableId(rawId, fallbackPrefix = 'fld') {
  const cleaned = String(rawId || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (cleaned && FIELD_ID_REGEX.test(cleaned) && !FORBIDDEN_KEYS.has(cleaned)) {
    return cleaned;
  }
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${fallbackPrefix}_${suffix}`;
}

/**
 * Validates and normalizes a RegistrationForm definition before saving Draft or Publishing.
 * Enforces:
 * - No duplicate sectionId / fieldId
 * - Protected system fields cannot be deleted, renamed in systemKey, or broken
 * - Fields containing historical responses cannot be destructively removed (must archive)
 * - Valid options for dropdown/multi_select
 * - Safe file upload MIME allowlists & caps (no executables/HTML/SVG)
 */
function validateAndNormalizeFormDefinition({
  sections = [],
  fields = [],
  existingForm = null,
}) {
  if (!Array.isArray(sections) || sections.length === 0) {
    throw createValidationError('Registration form must contain at least one section.');
  }
  if (!Array.isArray(fields) || fields.length === 0) {
    throw createValidationError('Registration form must contain at least one field.');
  }

  const seenSectionIds = new Set();
  const normalizedSections = [];

  for (let i = 0; i < sections.length; i++) {
    const rawSec = sections[i] || {};
    const sectionId = String(rawSec.sectionId || '').trim();
    if (!sectionId || FORBIDDEN_KEYS.has(sectionId) || !FIELD_ID_REGEX.test(sectionId)) {
      throw createValidationError(`Invalid sectionId '${sectionId}'. Use lowercase letters, numbers, and underscores.`);
    }
    if (seenSectionIds.has(sectionId)) {
      throw createValidationError(`Duplicate sectionId '${sectionId}' detected.`);
    }
    seenSectionIds.add(sectionId);

    const isSystemSection = SYSTEM_SECTIONS.some((ss) => ss.sectionId === sectionId);
    const title = sanitizePlainText(rawSec.title, 120);
    if (!title) {
      throw createValidationError(`Section '${sectionId}' must have a non-empty title.`);
    }

    const rawStage = String(rawSec.collectionStage || '').toUpperCase().trim();
    const sectionStage = isSystemSection
      ? 'REGISTRATION'
      : rawStage === 'PROFILE_COMPLETION'
      ? 'PROFILE_COMPLETION'
      : 'REGISTRATION';

    normalizedSections.push({
      sectionId,
      title,
      description: sanitizePlainText(rawSec.description || '', 500),
      order: Number.isFinite(Number(rawSec.order)) ? Number(rawSec.order) : i,
      enabled: isSystemSection ? true : rawSec.enabled !== false,
      archived: isSystemSection ? false : Boolean(rawSec.archived),
      isSystem: isSystemSection,
      isTemplate: Boolean(rawSec.isTemplate ?? isSystemSection),
      collectionStage: sectionStage,
    });
  }

  const sectionStageMap = new Map(normalizedSections.map((s) => [s.sectionId, s.collectionStage]));

  // Ensure all required system sections exist
  for (const sysSec of SYSTEM_SECTIONS) {
    if (!seenSectionIds.has(sysSec.sectionId)) {
      throw createValidationError(`Protected system section '${sysSec.title}' cannot be removed.`);
    }
  }

  const systemFieldMap = new Map(PROTECTED_SYSTEM_FIELDS.map((sf) => [sf.fieldId, sf]));
  const existingFieldMap = new Map(
    (existingForm?.fields || []).map((ef) => [ef.fieldId, typeof ef.toObject === 'function' ? ef.toObject() : ef])
  );

  const seenFieldIds = new Set();
  const seenSystemKeys = new Set();
  const normalizedFields = [];

  for (let i = 0; i < fields.length; i++) {
    const rawField = fields[i] || {};
    const fieldId = String(rawField.fieldId || '').trim();
    if (!fieldId || FORBIDDEN_KEYS.has(fieldId) || !FIELD_ID_REGEX.test(fieldId)) {
      throw createValidationError(`Invalid fieldId '${fieldId}'. Use lowercase letters, numbers, and underscores (2-64 chars).`);
    }
    if (seenFieldIds.has(fieldId)) {
      throw createValidationError(`Duplicate fieldId '${fieldId}' detected in form.`);
    }
    seenFieldIds.add(fieldId);

    const sysTemplate = systemFieldMap.get(fieldId);
    const existingField = existingFieldMap.get(fieldId);

    if (!seenSectionIds.has(rawField.sectionId)) {
      throw createValidationError(`Field '${fieldId}' references unknown section '${rawField.sectionId}'.`);
    }

    const type = sysTemplate ? sysTemplate.type : String(rawField.type || '').trim();
    if (!RegistrationForm.FIELD_TYPES.includes(type)) {
      throw createValidationError(`Unsupported field type '${type}' on field '${fieldId}'.`);
    }

    // Prevent destructively changing type of a field that already has stored student responses
    if (existingField && existingField.hasResponses && existingField.type !== type) {
      throw createValidationError(
        `Cannot change type of '${existingField.label}' because student responses already exist. Create a new field instead.`
      );
    }

    if (sysTemplate) {
      if (seenSystemKeys.has(sysTemplate.systemKey)) {
        throw createValidationError(`Duplicate systemKey '${sysTemplate.systemKey}' detected.`);
      }
      seenSystemKeys.add(sysTemplate.systemKey);
    }

    const label = sanitizePlainText(rawField.label || sysTemplate?.label, 140);
    if (!label) {
      throw createValidationError(`Field '${fieldId}' must have a non-empty label.`);
    }

    // Options sanitization for dropdown / multi_select
    let normalizedOptions = [];
    if (type === 'dropdown' || type === 'multi_select') {
      const rawOpts = sysTemplate?.systemKey === 'guardian.relationship'
        ? (Array.isArray(rawField.options) && rawField.options.length ? rawField.options : sysTemplate.options)
        : (Array.isArray(rawField.options) ? rawField.options : []);

      const seenValues = new Set();
      normalizedOptions = rawOpts.map((opt, idx) => {
        const optLabel = sanitizePlainText(opt?.label || opt?.value, 120);
        const optVal = sanitizePlainText(opt?.value || opt?.label, 120);
        if (!optLabel || !optVal) {
          throw createValidationError(`Option #${idx + 1} on '${label}' cannot be empty.`);
        }
        if (seenValues.has(optVal.toLowerCase()) && !opt?.archived) {
          throw createValidationError(`Duplicate option value '${optVal}' in '${label}'.`);
        }
        seenValues.add(optVal.toLowerCase());
        return {
          optionId: sanitizePlainText(opt?.optionId || `opt_${idx + 1}`, 60) || `opt_${idx + 1}`,
          label: optLabel,
          value: optVal,
          order: Number.isFinite(Number(opt?.order)) ? Number(opt.order) : idx,
          archived: Boolean(opt?.archived),
        };
      });

      // Active non-system dropdown/multi_select must have >= 1 active option
      const activeOpts = normalizedOptions.filter((o) => !o.archived);
      if (!sysTemplate && !rawField.archived && activeOpts.length === 0) {
        throw createValidationError(`Selection field '${label}' must have at least one active option.`);
      }
    }

    // Validation rules sanitization
    const rawVal = rawField.validation || {};
    const rawMimes = Array.isArray(rawVal.allowedMimeTypes) && rawVal.allowedMimeTypes.length
      ? rawVal.allowedMimeTypes.filter((m) => SAFE_UPLOAD_MIMES.has(String(m)))
      : ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

    if ((type === 'file_single' || type === 'file_multiple') && rawMimes.length === 0) {
      throw createValidationError(`File field '${label}' must allow at least one safe document/image type (PDF, JPEG, PNG, WebP).`);
    }

    const minLength = rawVal.minLength !== null && rawVal.minLength !== undefined && rawVal.minLength !== '' ? Number(rawVal.minLength) : null;
    const maxLength = rawVal.maxLength !== null && rawVal.maxLength !== undefined && rawVal.maxLength !== '' ? Number(rawVal.maxLength) : null;
    if (minLength !== null && maxLength !== null && minLength > maxLength) {
      throw createValidationError(`Min length (${minLength}) cannot exceed Max length (${maxLength}) on '${label}'.`);
    }

    const minNum = rawVal.min !== null && rawVal.min !== undefined && rawVal.min !== '' ? Number(rawVal.min) : null;
    const maxNum = rawVal.max !== null && rawVal.max !== undefined && rawVal.max !== '' ? Number(rawVal.max) : null;
    if (minNum !== null && maxNum !== null && minNum > maxNum) {
      throw createValidationError(`Minimum value (${minNum}) cannot exceed Maximum value (${maxNum}) on '${label}'.`);
    }
    const cleanDefaultCountry = String(rawVal.defaultCountryCode || '+91').trim();

    const mandatoryCoreSystem = sysTemplate && ['name', 'email', 'username'].includes(sysTemplate.systemKey);

    const rawFieldStage = String(rawField.collectionStage || '').toUpperCase().trim();
    const resolvedFieldStage = sysTemplate
      ? 'REGISTRATION'
      : rawFieldStage === 'PROFILE_COMPLETION' || rawFieldStage === 'REGISTRATION'
      ? rawFieldStage
      : (sectionStageMap.get(rawField.sectionId) || 'REGISTRATION');

    normalizedFields.push({
      fieldId,
      sectionId: sysTemplate ? sysTemplate.sectionId : rawField.sectionId,
      label,
      type,
      isSystem: Boolean(sysTemplate),
      locked: Boolean(sysTemplate),
      systemKey: sysTemplate ? sysTemplate.systemKey : null,
      placeholder: sanitizePlainText(rawField.placeholder ?? sysTemplate?.placeholder ?? '', 200),
      helpText: sanitizePlainText(rawField.helpText ?? sysTemplate?.helpText ?? '', 400),
      required: mandatoryCoreSystem ? true : Boolean(rawField.required),
      defaultValue: rawField.defaultValue ?? sysTemplate?.defaultValue ?? null,
      order: Number.isFinite(Number(rawField.order)) ? Number(rawField.order) : i,
      enabled: sysTemplate && mandatoryCoreSystem ? true : rawField.enabled !== false,
      archived: sysTemplate ? false : Boolean(rawField.archived),
      hasResponses: Boolean(existingField?.hasResponses || rawField.hasResponses),
      collectionStage: resolvedFieldStage,
      options: normalizedOptions,
      validation: {
        minLength,
        maxLength,
        pattern: ['none', 'alphanumeric', 'alpha', 'numeric_text'].includes(rawVal.pattern) ? rawVal.pattern : 'none',
        min: minNum,
        max: maxNum,
        numberKind: rawVal.numberKind === 'integer' ? 'integer' : 'decimal',
        defaultCountryCode: PHONE_COUNTRY_REGEX.test(cleanDefaultCountry)
          ? cleanDefaultCountry
          : '+91',
        allowedCountryCodes: Array.isArray(rawVal.allowedCountryCodes)
          ? rawVal.allowedCountryCodes.map((c) => String(c).trim()).filter((c) => PHONE_COUNTRY_REGEX.test(c))
          : ['+91'],
        minDate: rawVal.minDate ? String(rawVal.minDate).slice(0, 10) : null,
        maxDate: rawVal.maxDate ? String(rawVal.maxDate).slice(0, 10) : null,
        allowedMimeTypes: rawMimes,
        maxFileSizeMb: Math.min(10, Math.max(0.1, Number(rawVal.maxFileSizeMb || 5))),
        maxFiles: type === 'file_single' ? 1 : Math.min(5, Math.max(1, Number(rawVal.maxFiles || 3))),
      },
      uiVariant: ['default', 'radio', 'dropdown'].includes(rawField.uiVariant) ? rawField.uiVariant : 'default',
      sensitivityLevel: 'standard', // Confidential fields require Level 2 Super Admin approval workflow
    });
  }

  // Ensure every protected system field is still present
  for (const sf of PROTECTED_SYSTEM_FIELDS) {
    if (!seenFieldIds.has(sf.fieldId)) {
      throw createValidationError(`Protected system field '${sf.label}' (${sf.fieldId}) cannot be deleted.`);
    }
  }

  // Preserve historical fields that had responses even if admin attempted omission
  for (const [oldId, oldField] of existingFieldMap.entries()) {
    if (oldField.hasResponses && !seenFieldIds.has(oldId)) {
      normalizedFields.push({
        ...oldField,
        enabled: false,
        archived: true,
      });
    }
  }

  return { sections: normalizedSections, fields: normalizedFields };
}

function getActiveFieldsForStage(formDoc, stage = 'REGISTRATION') {
  if (!formDoc) return [];
  const enabledSections = new Set(
    (formDoc.sections || []).filter((s) => s.enabled !== false && !s.archived).map((s) => s.sectionId)
  );
  return (formDoc.fields || []).filter((f) => {
    if (f.isSystem || f.archived || f.enabled === false) return false;
    if (!enabledSections.has(f.sectionId)) return false;
    if (stage === 'ALL') return true;
    const fieldStage = f.collectionStage === 'PROFILE_COMPLETION' ? 'PROFILE_COMPLETION' : 'REGISTRATION';
    return fieldStage === stage;
  });
}

function isCustomValuePopulated(field, val, fileAttachments = []) {
  if (field.type === 'file_single' || field.type === 'file_multiple') {
    return fileAttachments.some((f) => f && f.fieldId === field.fieldId && f.fileId);
  }
  if (field.type === 'checkbox') {
    return val === true || val === 'true';
  }
  if (field.type === 'yes_no') {
    return val === true || val === false || val === 'true' || val === 'false' || ['yes', 'no'].includes(String(val || '').toLowerCase());
  }
  if (field.type === 'course') {
    if (!val || typeof val !== 'object') return false;
    if (!val.courseId) return false;
    if (val.courseId === 'other_not_listed' || val.isOther) {
      return Boolean(String(val.customCourseName || val.otherCourseName || '').trim());
    }
    return true;
  }
  if (Array.isArray(val)) return val.length > 0;
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  return true;
}

function computeProfileCompletionMetrics(formDoc, profileCustomFields = {}, profileFiles = []) {
  const enableProfile = formDoc?.settings?.enableProfileCompletion !== false;
  const profileFields = enableProfile ? getActiveFieldsForStage(formDoc, 'PROFILE_COMPLETION') : [];
  if (!enableProfile || profileFields.length === 0) {
    return {
      hasProfileFields: false,
      totalFields: 0,
      requiredFields: [],
      totalRequiredCount: 0,
      completedRequiredCount: 0,
      remainingRequiredCount: 0,
      missingRequiredFieldIds: [],
      percentage: 100,
    };
  }

  const requiredFields = profileFields.filter((f) => Boolean(f.required));
  const missingRequiredFieldIds = [];
  let completedRequiredCount = 0;

  for (const rf of requiredFields) {
    const val = profileCustomFields ? profileCustomFields[rf.fieldId] : undefined;
    if (isCustomValuePopulated(rf, val, profileFiles)) {
      completedRequiredCount += 1;
    } else {
      missingRequiredFieldIds.push(rf.fieldId);
    }
  }

  // If only optional fields exist, track percentage across populated optional fields (or 100 once submitted)
  let percentage = 100;
  if (requiredFields.length > 0) {
    percentage = Math.round((completedRequiredCount / requiredFields.length) * 100);
  } else {
    let populatedOptional = 0;
    for (const pf of profileFields) {
      if (isCustomValuePopulated(pf, profileCustomFields?.[pf.fieldId], profileFiles)) {
        populatedOptional += 1;
      }
    }
    percentage = profileFields.length > 0 ? Math.round((populatedOptional / profileFields.length) * 100) : 100;
  }

  return {
    hasProfileFields: true,
    totalFields: profileFields.length,
    requiredFields,
    totalRequiredCount: requiredFields.length,
    completedRequiredCount,
    remainingRequiredCount: missingRequiredFieldIds.length,
    missingRequiredFieldIds,
    percentage,
  };
}

/**
 * Validates and sanitizes custom field answers & uploaded files against the active published RegistrationForm.
 */
async function validateStudentCustomSubmission({
  organizationId,
  formDoc,
  rawCustomFields = {},
  rawCustomFieldFiles = [],
  stage = 'REGISTRATION',
  allowPartial = false,
  ownerUserId = null,
}) {
  if (!formDoc) {
    return { customFields: {}, customFieldSnapshots: [], customFieldFiles: [], courseDetails: null };
  }

  if (rawCustomFields && (typeof rawCustomFields !== 'object' || Array.isArray(rawCustomFields))) {
    throw createValidationError('customFields must be a key-value map.');
  }

  const sectionTitleMap = new Map((formDoc.sections || []).map((s) => [s.sectionId, s.title]));
  const activeCustomFields = getActiveFieldsForStage(formDoc, stage);

  const sanitizedValues = {};
  const snapshots = [];
  const validatedFiles = [];
  const errors = [];
  let extractedCourseDetails = null;

  const fileListByField = new Map();
  if (Array.isArray(rawCustomFieldFiles)) {
    for (const item of rawCustomFieldFiles) {
      if (!item || typeof item !== 'object' || !item.fieldId) continue;
      if (!fileListByField.has(item.fieldId)) fileListByField.set(item.fieldId, []);
      fileListByField.get(item.fieldId).push(item);
    }
  }

  // Batch MediaMetadata and CourseCatalog lookups into at most 2 $in queries
  const allFileIds = new Set();
  const allCourseIds = new Set();
  for (const field of activeCustomFields) {
    if (FORBIDDEN_KEYS.has(field.fieldId)) continue;
    if (field.type === 'file_single' || field.type === 'file_multiple') {
      const filesForField = fileListByField.get(field.fieldId) || [];
      for (const f of filesForField) {
        const fid = String(f?.fileId || '').trim();
        if (fid) allFileIds.add(fid);
      }
    } else if (field.type === 'course') {
      const rawVal = rawCustomFields ? rawCustomFields[field.fieldId] : undefined;
      const cid = typeof rawVal === 'object' && rawVal !== null
        ? sanitizePlainText(rawVal.courseId || '', 80)
        : sanitizePlainText(rawVal || '', 80);
      if (cid) allCourseIds.add(cid);
    }
  }

  const mediaQueryBase = allFileIds.size > 0
    ? {
        organizationId,
        fileId: { $in: Array.from(allFileIds) },
        status: { $ne: 'DELETED' },
        ...(ownerUserId ? { uploadedBy: ownerUserId } : {}),
      }
    : null;

  const [mediaRecords, courseMap] = await Promise.all([
    mediaQueryBase
      ? MediaMetadata.find(mediaQueryBase).select('fileId url filePath fileName mimeType size').lean()
      : Promise.resolve([]),
    allCourseIds.size > 0
      ? courseCatalogService.findCoursesByIds(Array.from(allCourseIds), organizationId)
      : Promise.resolve(new Map()),
  ]);
  const mediaMap = new Map(mediaRecords.map((m) => [m.fileId, m]));

  for (const field of activeCustomFields) {
    if (FORBIDDEN_KEYS.has(field.fieldId)) continue;
    const rawVal = rawCustomFields ? rawCustomFields[field.fieldId] : undefined;
    const v = field.validation || {};
    const fieldStage = field.collectionStage === 'PROFILE_COMPLETION' ? 'PROFILE_COMPLETION' : 'REGISTRATION';

    snapshots.push({
      fieldId: field.fieldId,
      label: field.label,
      type: field.type,
      sectionTitle: sectionTitleMap.get(field.sectionId) || 'Additional Information',
      collectionStage: fieldStage,
      sensitivityLevel: field.sensitivityLevel || 'standard',
    });

    if (field.type === 'file_single' || field.type === 'file_multiple') {
      const filesForField = fileListByField.get(field.fieldId) || [];
      if (!allowPartial && field.required && filesForField.length === 0) {
        errors.push(`${field.label} is required.`);
        continue;
      }
      if (filesForField.length === 0) continue;

      const maxAllowed = field.type === 'file_single' ? 1 : (v.maxFiles || 3);
      if (filesForField.length > maxAllowed) {
        errors.push(`${field.label} accepts at most ${maxAllowed} file(s).`);
        continue;
      }

      const allowedMimes = Array.isArray(v.allowedMimeTypes) && v.allowedMimeTypes.length
        ? v.allowedMimeTypes.filter((m) => SAFE_UPLOAD_MIMES.has(m))
        : Array.from(SAFE_UPLOAD_MIMES);
      const maxBytes = Math.round((v.maxFileSizeMb || 5) * 1024 * 1024);

      for (const fItem of filesForField) {
        const fid = String(fItem.fileId || '').trim();
        const mediaDoc = mediaMap.get(fid);
        if (!mediaDoc) {
          errors.push(`Uploaded file reference for ${field.label} is missing or unauthorized.`);
          continue;
        }
        if (!SAFE_UPLOAD_MIMES.has(mediaDoc.mimeType) || !allowedMimes.includes(mediaDoc.mimeType)) {
          errors.push(`File '${mediaDoc.fileName}' on ${field.label} has disallowed type (${mediaDoc.mimeType}).`);
          continue;
        }
        if ((mediaDoc.size || 0) > maxBytes) {
          errors.push(`File '${mediaDoc.fileName}' exceeds max size (${v.maxFileSizeMb || 5} MB).`);
          continue;
        }
        validatedFiles.push({
          fieldId: field.fieldId,
          fileId: mediaDoc.fileId,
          url: mediaDoc.url,
          filePath: mediaDoc.filePath || '',
          fileName: mediaDoc.fileName,
          mimeType: mediaDoc.mimeType,
          size: mediaDoc.size || 0,
          collectionStage: fieldStage,
        });
      }

      sanitizedValues[field.fieldId] = filesForField.map((f) => String(f.fileId));
      continue;
    }

    const isMissing =
      rawVal === undefined ||
      rawVal === null ||
      (typeof rawVal === 'string' && rawVal.trim() === '') ||
      (Array.isArray(rawVal) && rawVal.length === 0) ||
      (field.type === 'course' && typeof rawVal === 'object' && !String(rawVal.courseId || '').trim());

    if (field.type === 'checkbox') {
      const boolVal = rawVal === true || rawVal === 'true';
      if (!allowPartial && field.required && !boolVal) {
        errors.push(`${field.label} must be checked.`);
        continue;
      }
      if (rawVal !== undefined && rawVal !== null) {
        sanitizedValues[field.fieldId] = boolVal;
      }
      continue;
    }

    if (field.type === 'yes_no') {
      if (isMissing) {
        if (!allowPartial && field.required) errors.push(`${field.label} is required.`);
        continue;
      }
      if (rawVal === true || rawVal === 'true' || String(rawVal).toLowerCase() === 'yes') {
        sanitizedValues[field.fieldId] = true;
      } else if (rawVal === false || rawVal === 'false' || String(rawVal).toLowerCase() === 'no') {
        sanitizedValues[field.fieldId] = false;
      } else {
        errors.push(`${field.label} must be Yes or No.`);
      }
      continue;
    }

    if (isMissing) {
      if (!allowPartial && field.required) {
        errors.push(`${field.label} is required.`);
      }
      continue;
    }

    if (field.type === 'course') {
      let selectedCourseId = '';
      let customCourseName = '';
      if (typeof rawVal === 'object' && rawVal !== null) {
        selectedCourseId = sanitizePlainText(rawVal.courseId || '', 80);
        customCourseName = sanitizePlainText(rawVal.customCourseName || rawVal.otherCourseName || '', 140);
      } else {
        selectedCourseId = sanitizePlainText(rawVal, 80);
      }

      const catalogDoc = courseMap.get(selectedCourseId) || null;
      if (!catalogDoc) {
        errors.push(`${field.label} contains an invalid or inactive course selection.`);
        continue;
      }

      const isOther = catalogDoc.courseId === 'other_not_listed';
      if (isOther && !customCourseName) {
        if (!allowPartial) {
          errors.push(`Please specify your course name for ${field.label}.`);
        }
        if (allowPartial && !customCourseName) {
          sanitizedValues[field.fieldId] = {
            courseId: catalogDoc.courseId,
            courseName: catalogDoc.courseName,
            category: catalogDoc.category,
            isOther: true,
            customCourseName: '',
            displayValue: catalogDoc.courseName,
          };
        }
        continue;
      }

      const coursePayload = {
        courseId: catalogDoc.courseId,
        courseName: catalogDoc.courseName,
        category: catalogDoc.category,
        isOther,
        customCourseName: isOther ? customCourseName : '',
        displayValue: isOther ? customCourseName : catalogDoc.courseName,
      };
      sanitizedValues[field.fieldId] = coursePayload;
      extractedCourseDetails = coursePayload;
      continue;
    }

    if (field.type === 'short_text' || field.type === 'long_text') {
      const strVal = sanitizePlainText(rawVal, field.type === 'short_text' ? 400 : 4000);
      if (v.minLength !== null && v.minLength !== undefined && strVal.length < v.minLength) {
        errors.push(`${field.label} must be at least ${v.minLength} characters.`);
        continue;
      }
      if (v.maxLength !== null && v.maxLength !== undefined && strVal.length > v.maxLength) {
        errors.push(`${field.label} must be at most ${v.maxLength} characters.`);
        continue;
      }
      if (v.pattern === 'alpha' && !/^[A-Za-z\s.'-]+$/.test(strVal)) {
        errors.push(`${field.label} must contain letters only.`);
        continue;
      }
      if (v.pattern === 'alphanumeric' && !/^[A-Za-z0-9\s_.-]+$/.test(strVal)) {
        errors.push(`${field.label} must contain alphanumeric characters only.`);
        continue;
      }
      if (v.pattern === 'numeric_text' && !/^[0-9]+$/.test(strVal)) {
        errors.push(`${field.label} must contain digits only.`);
        continue;
      }
      sanitizedValues[field.fieldId] = strVal;
    } else if (field.type === 'number') {
      const num = Number(rawVal);
      if (!Number.isFinite(num)) {
        errors.push(`${field.label} must be a valid number.`);
        continue;
      }
      if (v.numberKind === 'integer' && !Number.isInteger(num)) {
        errors.push(`${field.label} must be a whole number (integer).`);
        continue;
      }
      if (v.min !== null && v.min !== undefined && num < v.min) {
        errors.push(`${field.label} must be at least ${v.min}.`);
        continue;
      }
      if (v.max !== null && v.max !== undefined && num > v.max) {
        errors.push(`${field.label} must be at most ${v.max}.`);
        continue;
      }
      sanitizedValues[field.fieldId] = num;
    } else if (field.type === 'email') {
      const emailStr = sanitizePlainText(rawVal, 160).toLowerCase();
      if (!EMAIL_REGEX.test(emailStr)) {
        errors.push(`${field.label} must be a valid email address.`);
        continue;
      }
      sanitizedValues[field.fieldId] = emailStr;
    } else if (field.type === 'phone') {
      let countryCode = v.defaultCountryCode || '+91';
      let nationalNumber = '';
      if (typeof rawVal === 'object' && rawVal !== null) {
        countryCode = String(rawVal.countryCode || countryCode).trim();
        nationalNumber = String(rawVal.number || '').replace(/[\s()-]/g, '').trim();
      } else {
        const cleaned = String(rawVal).replace(/[\s()-]/g, '').trim();
        if (cleaned.startsWith('+')) {
          const match = cleaned.match(/^(\+[1-9][0-9]{0,3})([0-9]{7,15})$/);
          if (match) {
            countryCode = match[1];
            nationalNumber = match[2];
          }
        } else {
          nationalNumber = cleaned;
        }
      }
      if (!PHONE_COUNTRY_REGEX.test(countryCode) || !/^[0-9]{7,15}$/.test(nationalNumber)) {
        errors.push(`${field.label} must include a valid country code and 7–15 digit phone number.`);
        continue;
      }
      if (Array.isArray(v.allowedCountryCodes) && v.allowedCountryCodes.length > 0 && !v.allowedCountryCodes.includes(countryCode)) {
        errors.push(`${field.label} country code '${countryCode}' is not permitted (${v.allowedCountryCodes.join(', ')}).`);
        continue;
      }
      sanitizedValues[field.fieldId] = `${countryCode} ${nationalNumber}`;
    } else if (field.type === 'date') {
      const dt = new Date(rawVal);
      if (Number.isNaN(dt.getTime())) {
        errors.push(`${field.label} must be a valid date.`);
        continue;
      }
      const isoDate = dt.toISOString().slice(0, 10);
      if (v.minDate && isoDate < v.minDate) {
        errors.push(`${field.label} cannot be earlier than ${v.minDate}.`);
        continue;
      }
      if (v.maxDate && isoDate > v.maxDate) {
        errors.push(`${field.label} cannot be later than ${v.maxDate}.`);
        continue;
      }
      sanitizedValues[field.fieldId] = isoDate;
    } else if (field.type === 'url') {
      const urlStr = String(rawVal).trim();
      let parsed;
      try {
        parsed = new URL(urlStr);
      } catch {
        parsed = null;
      }
      if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
        errors.push(`${field.label} must be a valid http:// or https:// URL.`);
        continue;
      }
      sanitizedValues[field.fieldId] = parsed.toString();
    } else if (field.type === 'dropdown') {
      const activeChoices = new Set((field.options || []).filter((o) => !o.archived).map((o) => o.value));
      const strChoice = String(rawVal).trim();
      if (!activeChoices.has(strChoice)) {
        errors.push(`${field.label} contains an invalid selection '${strChoice}'.`);
        continue;
      }
      sanitizedValues[field.fieldId] = strChoice;
    } else if (field.type === 'multi_select') {
      const activeChoices = new Set((field.options || []).filter((o) => !o.archived).map((o) => o.value));
      const arr = Array.isArray(rawVal) ? rawVal.map((x) => String(x).trim()) : [];
      const uniqueArr = [...new Set(arr)];
      const invalid = uniqueArr.filter((item) => !activeChoices.has(item));
      if (invalid.length > 0 || (field.required && uniqueArr.length === 0)) {
        errors.push(`${field.label} contains invalid or empty selections.`);
        continue;
      }
      sanitizedValues[field.fieldId] = uniqueArr;
    }
  }

  if (errors.length > 0) {
    throw createValidationError(errors[0], errors);
  }

  return {
    customFields: sanitizedValues,
    customFieldSnapshots: snapshots,
    customFieldFiles: validatedFiles,
    courseDetails: extractedCourseDetails,
  };
}

/**
 * Resolves the active published RegistrationForm for (organizationId, hostelId),
 * validates any submitted customFields/customFieldFiles for the REGISTRATION stage,
 * and computes initial profileCompletion state for Stage 2.
 */
async function resolveAndValidateStudentCustomSubmission({
  organizationId,
  hostelId = null,
  requestedFormVersion = null,
  rawCustomFields = {},
  rawCustomFieldFiles = [],
  actorUserId = null,
}) {
  if (!organizationId) {
    return {
      registrationFormId: null,
      registrationFormVersion: null,
      registrationBranchId: null,
      customFields: {},
      customFieldSnapshots: [],
      customFieldFiles: [],
      submittedFieldIds: [],
      courseDetails: null,
      profileCompletionStatus: 'NOT_REQUIRED',
      profileCompletionPercentage: 100,
      profileCompletionRequired: false,
      profileCompletionFormVersionId: null,
    };
  }

  let effectiveForm = null;
  if (hostelId) {
    effectiveForm = await RegistrationForm.findOne({
      organizationId,
      hostelId,
      status: 'PUBLISHED',
    }).lean();
  }
  if (!effectiveForm) {
    effectiveForm = await RegistrationForm.findOne({
      organizationId,
      hostelId: null,
      status: 'PUBLISHED',
    }).lean();
  }
  if (!effectiveForm) {
    const { ensureInitialPublishedForm } = require('./registrationTemplate.service');
    const created = await ensureInitialPublishedForm(organizationId, null, actorUserId);
    effectiveForm = typeof created?.toObject === 'function' ? created.toObject() : created;
  }

  if (
    requestedFormVersion !== undefined &&
    requestedFormVersion !== null &&
    effectiveForm &&
    Number(requestedFormVersion) !== Number(effectiveForm.version)
  ) {
    const err = new Error(
      `Registration form version v${requestedFormVersion} is no longer the active published version (current: v${effectiveForm.version}). Please refresh the form and review any new required fields.`
    );
    err.statusCode = 409;
    err.code = 'FORM_VERSION_STALE';
    throw err;
  }

  const validated = await validateStudentCustomSubmission({
    organizationId,
    formDoc: effectiveForm,
    rawCustomFields,
    rawCustomFieldFiles,
    stage: 'REGISTRATION',
    allowPartial: false,
  });

  const submittedFieldIds = Object.keys(validated.customFields || {});
  const profileMetrics = computeProfileCompletionMetrics(effectiveForm, {}, []);
  const profileRequired = profileMetrics.hasProfileFields;

  return {
    registrationFormId: effectiveForm?._id || null,
    registrationFormVersion: effectiveForm?.version || 1,
    registrationBranchId: effectiveForm?.hostelId || null,
    customFields: validated.customFields,
    customFieldSnapshots: validated.customFieldSnapshots,
    customFieldFiles: validated.customFieldFiles,
    submittedFieldIds,
    courseDetails: validated.courseDetails,
    profileCompletionStatus: profileRequired ? 'PENDING' : 'NOT_REQUIRED',
    profileCompletionPercentage: profileRequired ? 0 : 100,
    profileCompletionRequired: profileRequired,
    profileCompletionFormVersionId: profileRequired ? (effectiveForm?._id || null) : null,
  };
}

/**
 * Flags fields that have received student responses so admins can archive (never destroy) historical fields.
 */
async function markSubmittedCustomFieldsUsed(organizationId, submittedFieldIds = []) {
  if (!organizationId || !Array.isArray(submittedFieldIds) || submittedFieldIds.length === 0) return;
  try {
    await RegistrationForm.updateMany(
      {
        organizationId,
        status: { $in: ['PUBLISHED', 'DRAFT'] },
        'fields.fieldId': { $in: submittedFieldIds },
      },
      { $set: { 'fields.$[elem].hasResponses': true } },
      { arrayFilters: [{ 'elem.fieldId': { $in: submittedFieldIds } }] }
    );
  } catch (err) {
    console.warn('[registrationValidation] Could not mark hasResponses on form fields:', err.message);
  }
}

/**
 * Redacts confidential custom responses in BOTH Stage 1 (customFields) and Stage 2 (profileCustomFields)
 * unless caller is primary admin, super admin, admin, or the owning student.
 */
function redactConfidentialStudentFields(student, reqUser) {
  if (!student || (!student.customFields && !student.profileCustomFields)) return student;
  const isPrivileged =
    reqUser?.isSuperAdmin ||
    reqUser?.role === 'super_admin' ||
    reqUser?.role === 'admin' ||
    reqUser?.isPrimaryAdmin ||
    (reqUser?.role === 'student' && String(student.userId?._id || student.userId) === String(reqUser._id));

  if (isPrivileged) return student;

  const confidentialIds = new Set(
    (student.customFieldSnapshots || [])
      .filter((s) => s && s.sensitivityLevel === 'confidential')
      .map((s) => s.fieldId)
  );
  if (confidentialIds.size === 0) return student;

  const next = { ...student };
  if (student.customFields && typeof student.customFields === 'object') {
    const filteredCustom = {};
    for (const [k, v] of Object.entries(student.customFields)) {
      filteredCustom[k] = confidentialIds.has(k) ? '[Restricted Confidential Field]' : v;
    }
    next.customFields = filteredCustom;
  }
  if (student.profileCustomFields && typeof student.profileCustomFields === 'object') {
    const filteredProfileCustom = {};
    for (const [k, v] of Object.entries(student.profileCustomFields)) {
      filteredProfileCustom[k] = confidentialIds.has(k) ? '[Restricted Confidential Field]' : v;
    }
    next.profileCustomFields = filteredProfileCustom;
  }
  return next;
}

module.exports = {
  SAFE_UPLOAD_MIMES,
  sanitizePlainText,
  normalizeStableId,
  getActiveFieldsForStage,
  isCustomValuePopulated,
  computeProfileCompletionMetrics,
  validateAndNormalizeFormDefinition,
  validateStudentCustomSubmission,
  resolveAndValidateStudentCustomSubmission,
  markSubmittedCustomFieldsUsed,
  redactConfidentialStudentFields,
};
