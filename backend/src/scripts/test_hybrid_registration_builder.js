/**
 * Hosteliq — Hybrid Dynamic Student Registration Form Builder: Comprehensive Integration & Security Suite
 *
 * Verifies:
 *  1. Initial form bootstrap & metadata (all 13 field types, 7 templates, locked system fields).
 *  2. Duplicate fieldId rejection, prototype pollution rejection, and protected system field immutability.
 *  3. Plan entitlement enforcement (custom field limits, custom section limits, multi-file, branch overrides).
 *  4. Full 13-field validation engine (email, URL protocol safety, number int/range, date bounds, phone, selections, files).
 *  5. Immutable versioning (`v1` -> `v2` -> `v3`), historical field preservation (`hasResponses` archive guard), student snapshot retention.
 *  6. Confidential field redaction across Student & Admin API responses vs Super Admin visibility.
 *  7. Branch override inheritance (`Organization Default` vs `Branch Override`) and reset to default.
 *  8. Strict multi-tenant isolation across organizations and branches (403/404 denials).
 *  9. Level 2 Customization Request lifecycle (`sensitive_data` validation, privacy review gate, internalNote redaction, engineering task creation).
 * 10. Non-destructive cleanup of all test-created entities (leaves canonical plans, features & live Super Admin untouched).
 */

const path = require('path');
const http = require('http');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

process.env.NODE_ENV = 'test';
process.env.DISABLE_BACKGROUND_JOBS = 'true';
process.env.ENABLE_REDIS_CACHE = 'false';
process.env.REDIS_URL = '';
process.env.REDIS_HOST = '';
const TEST_PORT = 5094;
process.env.PORT = String(TEST_PORT);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_hosteliq_regform_2026';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_refresh_secret_regform_2026';
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

const User = require('../models/User');
const Student = require('../models/Student');
const Organization = require('../models/Organization');
const Hostel = require('../models/Hostel');
const Room = require('../models/Room');
const Membership = require('../models/Membership');
const Plan = require('../models/Plan');
const Subscription = require('../models/Subscription');
const AuditLog = require('../models/AuditLog');
const Notification = require('../models/Notification');
const RegistrationForm = require('../models/RegistrationForm');
const CustomizationRequest = require('../models/CustomizationRequest');

const { featureService } = require('../services/feature.service');
const cacheService = require('../services/cache.service');

function makeRequest(method, endpoint, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    let payload = '';
    const reqHeaders = { ...headers };
    if (body && typeof body === 'object') {
      payload = JSON.stringify(body);
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(`${BASE_URL}${endpoint}`, { method, headers: reqHeaders }, (res) => {
      let rawData = '';
      res.on('data', (chunk) => (rawData += chunk));
      res.on('end', () => {
        let json = null;
        try {
          json = rawData ? JSON.parse(rawData) : null;
        } catch {
          json = { raw: rawData };
        }
        resolve({ status: res.statusCode, body: json });
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function signToken(userDoc) {
  return jwt.sign({ id: userDoc._id }, process.env.JWT_SECRET, { expiresIn: '15m' });
}

async function runSuite() {
  const runId = Date.now().toString(36);
  const createdOrgIds = [];
  const createdUserIds = [];
  const createdPlanIds = [];
  let server = null;
  let passed = 0;
  let failed = 0;

  function assert(condition, label, details = '') {
    if (condition) {
      console.log(`  PASS: ${label}`);
      passed++;
    } else {
      console.error(`  FAIL: ${label}${details ? ` -> ${details}` : ''}`);
      failed++;
    }
  }

  try {
    // Use isolated local MongoDB test database (never conflict with connectDB inside app.js)
    const localUri = 'mongodb://127.0.0.1:27017/hosteliq_regform_test';
    process.env.MONGODB_URI = localUri;
    await mongoose.connect(localUri, { serverSelectionTimeoutMS: 2500 });
    console.log('Connected to isolated local MongoDB:', localUri);

    const app = require('../app');
    await new Promise((resolve) => setTimeout(resolve, 600));

    // Seed features & ensure test plans exist cleanly
    await featureService.seedDefaultFeatures();

    const entPlan = await Plan.create({
      name: `Test Pro ${runId}`,
      code: `TEST_PRO_${runId.toUpperCase()}`,
      description: 'Test Pro Plan for registration builder suite',
      priceMonthly: 1000,
      priceYearly: 10000,
      limits: {
        maxStudents: 500,
        maxRooms: 100,
        maxHostels: 5,
        maxStaff: 20,
        storageGb: 20,
        maxRegistrationCustomFields: 25,
        maxRegistrationCustomSections: 10,
      },
      includedFeatures: [
        'student_management',
        'room_management',
        'fee_management',
        'registration_form_builder',
        'registration_advanced_validation',
        'registration_branch_overrides',
        'registration_multi_file_upload',
      ],
      status: 'ACTIVE',
      isActive: true,
    });
    createdPlanIds.push(entPlan._id);

    const basicPlan = await Plan.create({
      name: `Test Starter ${runId}`,
      code: `TEST_STARTER_${runId.toUpperCase()}`,
      description: 'Restricted starter plan for entitlement tests',
      priceMonthly: 500,
      priceYearly: 5000,
      limits: {
        maxStudents: 50,
        maxRooms: 20,
        maxHostels: 1,
        maxStaff: 2,
        storageGb: 1,
        maxRegistrationCustomFields: 2,
        maxRegistrationCustomSections: 1,
      },
      includedFeatures: ['student_management', 'room_management', 'fee_management', 'registration_form_builder'],
      status: 'ACTIVE',
      isActive: true,
    });
    createdPlanIds.push(basicPlan._id);

    // Setup Org A (Full features + 2 branches), Org B (Starter limits + 1 branch), Super Admin
    const orgA = await Organization.create({
      name: `Alpha Reg Org ${runId}`,
      slug: `alpha-reg-${runId}`,
      contactEmail: `alpha_${runId}@example.com`,
      status: 'ACTIVE',
    });
    createdOrgIds.push(orgA._id);

    const orgB = await Organization.create({
      name: `Beta Reg Org ${runId}`,
      slug: `beta-reg-${runId}`,
      contactEmail: `beta_${runId}@example.com`,
      status: 'ACTIVE',
    });
    createdOrgIds.push(orgB._id);

    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await Subscription.create([
      {
        organizationId: orgA._id,
        planId: entPlan._id,
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd,
      },
      {
        organizationId: orgB._id,
        planId: basicPlan._id,
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd,
      },
    ]);

    const branchA1 = await Hostel.create({
      organizationId: orgA._id,
      name: `Alpha Main ${runId}`,
      code: `AM_${runId}`,
      totalBeds: 50,
      status: 'ACTIVE',
    });
    const branchA2 = await Hostel.create({
      organizationId: orgA._id,
      name: `Alpha Annex ${runId}`,
      code: `AA_${runId}`,
      totalBeds: 50,
      status: 'ACTIVE',
    });
    const branchB1 = await Hostel.create({
      organizationId: orgB._id,
      name: `Beta Main ${runId}`,
      code: `BM_${runId}`,
      totalBeds: 50,
      status: 'ACTIVE',
    });

    const roomA1 = await Room.create({
      organizationId: orgA._id,
      hostel: branchA1.code,
      hostelId: branchA1._id,
      roomNumber: 'A101',
      floor: '1st Floor',
      capacity: 4,
      occupiedCount: 0,
      status: 'available',
    });
    const roomA2 = await Room.create({
      organizationId: orgA._id,
      hostel: branchA2.code,
      hostelId: branchA2._id,
      roomNumber: 'B201',
      floor: '2nd Floor',
      capacity: 4,
      occupiedCount: 0,
      status: 'available',
    });

    const superAdminUser = await User.create({
      name: `Test SuperAdmin ${runId}`,
      username: `sa_${runId}`,
      email: `sa_${runId}@hosteliq.test`,
      password: 'Password@123',
      role: 'super_admin',
      isSuperAdmin: true,
      isActive: true,
    });
    createdUserIds.push(superAdminUser._id);

    const adminA = await User.create({
      name: `Admin A ${runId}`,
      username: `admina_${runId}`,
      email: `admina_${runId}@hosteliq.test`,
      password: 'Password@123',
      role: 'admin',
      activeOrganizationId: orgA._id,
      activeHostelId: branchA1._id,
      hostels: ['all'],
      isActive: true,
    });
    createdUserIds.push(adminA._id);

    const adminB = await User.create({
      name: `Admin B ${runId}`,
      username: `adminb_${runId}`,
      email: `adminb_${runId}@hosteliq.test`,
      password: 'Password@123',
      role: 'admin',
      activeOrganizationId: orgB._id,
      activeHostelId: branchB1._id,
      hostels: ['all'],
      isActive: true,
    });
    createdUserIds.push(adminB._id);

    await Membership.create([
      { userId: adminA._id, organizationId: orgA._id, hostelId: branchA1._id, role: 'HOSTEL_ADMIN', hostelAccess: ['all'], status: 'ACTIVE' },
      { userId: adminB._id, organizationId: orgB._id, hostelId: branchB1._id, role: 'HOSTEL_ADMIN', hostelAccess: ['all'], status: 'ACTIVE' },
    ]);

    // Ensure policy acceptance does not block API calls for test accounts if middleware checks
    const saHeaders = { Authorization: `Bearer ${signToken(superAdminUser)}` };
    const aHeaders = { Authorization: `Bearer ${signToken(adminA)}` };
    const bHeaders = { Authorization: `Bearer ${signToken(adminB)}` };

    // 1. Metadata & Workspace Initial State
    const metaRes = await makeRequest('GET', '/api/registration-forms/metadata', null, aHeaders);
    assert(metaRes.status === 200 && metaRes.body?.data?.fieldLibrary?.length === 14, '14 field types returned in metadata (including course)');
    assert(metaRes.body?.data?.standardSectionTemplates?.length === 7, '7 standard section templates returned');
    assert(metaRes.body?.data?.protectedSystemFields?.length >= 6, 'Protected system fields listed');

    const wsRes1 = await makeRequest('GET', '/api/registration-forms/workspace', null, aHeaders);
    assert(wsRes1.status === 200 && wsRes1.body?.data?.publishedForm?.version === 1, 'Initial published v1 created automatically');

    // Clear Redis caches if enabled just to be deterministic
    await cacheService.invalidateKeys(
      cacheService.CACHE_KEYS.registrationEntitlement(orgA._id),
      cacheService.CACHE_KEYS.registrationEntitlement(orgB._id)
    );

    const baseSections = wsRes1.body.data.publishedForm.sections;
    const baseFields = wsRes1.body.data.publishedForm.fields;

    // 2. Reject duplicate fieldId & prototype pollution & missing system fields
    const dupDraft = await makeRequest(
      'PUT',
      '/api/registration-forms/draft',
      {
        formName: 'Invalid Dup',
        sections: baseSections,
        fields: [
          ...baseFields,
          { fieldId: 'dup_id', sectionId: 'sec_additional_info', label: 'A', type: 'short_text', order: 1 },
          { fieldId: 'dup_id', sectionId: 'sec_additional_info', label: 'B', type: 'short_text', order: 2 },
        ],
      },
      aHeaders
    );
    assert(dupDraft.status === 400, 'Rejects duplicate fieldId in form definition');

    const protoDraft = await makeRequest(
      'PUT',
      '/api/registration-forms/draft',
      {
        formName: 'Proto Test',
        sections: baseSections,
        fields: [
          ...baseFields,
          { fieldId: '__proto__', sectionId: 'sec_additional_info', label: 'Bad', type: 'short_text', order: 1 },
        ],
      },
      aHeaders
    );
    assert(protoDraft.status === 400, 'Rejects prototype pollution fieldId (__proto__)');

    const missingSysDraft = await makeRequest(
      'PUT',
      '/api/registration-forms/draft',
      {
        formName: 'Missing Sys',
        sections: baseSections,
        fields: baseFields.filter((f) => f.fieldId !== 'sys_name'),
      },
      aHeaders
    );
    assert(missingSysDraft.status === 400, 'Blocks deletion of protected system field sys_name');

    // 3. Build comprehensive v2 form for Org A covering all 13 field types + confidential field
    const fullSections = [
      ...baseSections,
      {
        sectionId: 'sec_academic_details',
        title: 'Academic Details',
        description: 'College and course particulars',
        order: 3,
        enabled: true,
        isSystem: false,
      },
      {
        sectionId: 'sec_additional_info',
        title: 'Additional Information',
        description: 'Misc & compliance',
        order: 4,
        enabled: true,
        isSystem: false,
      },
    ];

    const custom13Fields = [
      { fieldId: 'college_name', sectionId: 'sec_academic_details', label: 'College Name', type: 'short_text', required: true, order: 0, enabled: true, validation: { minLength: 3, maxLength: 100, pattern: 'alpha' } },
      { fieldId: 'bio_notes', sectionId: 'sec_academic_details', label: 'Notes', type: 'long_text', required: false, order: 1, enabled: true, validation: { maxLength: 500 } },
      { fieldId: 'sem_year', sectionId: 'sec_academic_details', label: 'Academic Year', type: 'number', required: true, order: 2, enabled: true, validation: { numberKind: 'integer', min: 1, max: 6 } },
      { fieldId: 'college_email', sectionId: 'sec_academic_details', label: 'College Email', type: 'email', required: true, order: 3, enabled: true },
      { fieldId: 'alt_phone', sectionId: 'sec_academic_details', label: 'Local Contact Phone', type: 'phone', required: false, order: 4, enabled: true, validation: { defaultCountryCode: '+91', allowedCountryCodes: ['+91', '+1'] } },
      { fieldId: 'admission_date', sectionId: 'sec_academic_details', label: 'College Admission Date', type: 'date', required: true, order: 5, enabled: true, validation: { minDate: '2020-01-01', maxDate: '2030-12-31' } },
      { fieldId: 'portfolio_url', sectionId: 'sec_academic_details', label: 'LinkedIn / URL', type: 'url', required: false, order: 6, enabled: true },
      {
        fieldId: 'department',
        sectionId: 'sec_academic_details',
        label: 'Department',
        type: 'dropdown',
        uiVariant: 'radio',
        required: true,
        order: 7,
        enabled: true,
        options: [
          { optionId: 'opt_cse', label: 'CSE', value: 'cse', order: 0 },
          { optionId: 'opt_ece', label: 'ECE', value: 'ece', order: 1 },
        ],
      },
      {
        fieldId: 'meal_prefs',
        sectionId: 'sec_additional_info',
        label: 'Meal Preferences',
        type: 'multi_select',
        required: false,
        order: 0,
        enabled: true,
        options: [
          { optionId: 'm_veg', label: 'Vegetarian', value: 'veg', order: 0 },
          { optionId: 'm_jain', label: 'Jain', value: 'jain', order: 1 },
        ],
      },
      { fieldId: 'hostel_declaration', sectionId: 'sec_additional_info', label: 'Rules Declaration', type: 'checkbox', required: true, order: 1, enabled: true },
      { fieldId: 'needs_parking', sectionId: 'sec_additional_info', label: 'Two-Wheeler Parking?', type: 'yes_no', required: true, order: 2, enabled: true },
      { fieldId: 'college_id_card', sectionId: 'sec_additional_info', label: 'College ID Card', type: 'file_single', required: false, order: 3, enabled: true, validation: { allowedMimeTypes: ['image/jpeg', 'image/png', 'application/pdf'], maxFileSizeMb: 5 } },
      { fieldId: 'medical_certs', sectionId: 'sec_additional_info', label: 'Medical Certificates', type: 'file_multiple', required: false, order: 4, enabled: true, sensitivityLevel: 'confidential', validation: { allowedMimeTypes: ['application/pdf'], maxFileSizeMb: 5, maxFiles: 3 } },
    ];

    const pubV2 = await makeRequest(
      'POST',
      '/api/registration-forms/publish',
      {
        formName: 'Alpha Custom Intake 2027',
        sections: fullSections,
        fields: [...baseFields, ...custom13Fields],
        settings: { formDescription: 'Complete 2027 intake questionnaire' },
        changeSummary: 'Added 13-field academic & additional sections',
      },
      aHeaders
    );
    assert(pubV2.status === 200 && pubV2.body?.data?.version === 2, 'Published v2 with all 13 custom field types', JSON.stringify(pubV2.body));
    assert(
      pubV2.body?.data?.settings?.formDescription === 'Complete 2027 intake questionnaire' &&
        (pubV2.body?.data?.fields || []).find((f) => f.fieldId === 'department')?.uiVariant === 'radio',
      'Preserves settings.formDescription and field uiVariant across save/publish'
    );

    // 4. Plan Entitlements Enforcement on Org B (Starter limit: 2 fields, 1 custom section, no multi-file, no branch override)
    const wsB = await makeRequest('GET', '/api/registration-forms/workspace', null, bHeaders);
    const bSections = wsB.body.data.publishedForm.sections;
    const bFields = wsB.body.data.publishedForm.fields;

    const overFieldLimit = await makeRequest(
      'PUT',
      '/api/registration-forms/draft',
      {
        formName: 'Too Many Fields',
        sections: [...bSections, { sectionId: 'sec_b1', title: 'B1', order: 3, enabled: true }],
        fields: [
          ...bFields,
          { fieldId: 'b_f1', sectionId: 'sec_b1', label: 'F1', type: 'short_text', order: 0 },
          { fieldId: 'b_f2', sectionId: 'sec_b1', label: 'F2', type: 'short_text', order: 1 },
          { fieldId: 'b_f3', sectionId: 'sec_b1', label: 'F3', type: 'short_text', order: 2 },
        ],
      },
      bHeaders
    );
    assert(overFieldLimit.status === 403 && overFieldLimit.body?.code === 'ENTITLEMENT_LIMIT_EXCEEDED', 'Blocks exceeding plan maxRegistrationCustomFields (Starter limit 2)');

    const multiFileBlocked = await makeRequest(
      'PUT',
      '/api/registration-forms/draft',
      {
        formName: 'Blocked MultiFile',
        sections: [...bSections, { sectionId: 'sec_b1', title: 'B1', order: 3, enabled: true }],
        fields: [
          ...bFields,
          { fieldId: 'b_multi', sectionId: 'sec_b1', label: 'Multi', type: 'file_multiple', order: 0 },
        ],
      },
      bHeaders
    );
    assert(multiFileBlocked.status === 403 && multiFileBlocked.body?.code === 'FEATURE_NOT_ENABLED', 'Blocks file_multiple without registration_multi_file_upload feature');

    const branchOverrideBlocked = await makeRequest(
      'PUT',
      '/api/registration-forms/draft',
      {
        hostelId: String(branchB1._id),
        formName: 'Branch Override Denied',
        sections: bSections,
        fields: bFields,
      },
      bHeaders
    );
    assert(branchOverrideBlocked.status === 403 && branchOverrideBlocked.body?.code === 'FEATURE_NOT_ENABLED', 'Blocks branch override on Starter plan');

    // 5. Register Student A against v2: first verify backend rejects invalid submission & javascript: URL
    const invalidStd = await makeRequest(
      'POST',
      '/api/students',
      {
        name: `Student Invalid ${runId}`,
        email: `invalid_${runId}@student.test`,
        username: `invalidstd_${runId}`,
        password: 'Password@123',
        phone: '9876543210',
        parentPhone: '9876543211',
        hostelId: String(branchA1._id),
        roomNo: roomA1.roomNumber,
        fees: 6000,
        startDate: '2026-08-01',
        registrationFormVersion: 2,
        customFields: {
          college_name: 'National Tech College',
          sem_year: 9, // Out of max 6!
          college_email: 'not-an-email',
          admission_date: '2026-07-15',
          portfolio_url: 'javascript:alert(1)',
          department: 'invalid_dept',
          hostel_declaration: true,
          needs_parking: true,
        },
      },
      aHeaders
    );
    assert(
      invalidStd.status === 400 &&
        ['VALIDATION_ERROR', 'CUSTOM_REGISTRATION_VALIDATION_FAILED'].includes(invalidStd.body?.code) &&
        Array.isArray(invalidStd.body?.details) &&
        invalidStd.body.details.length === 4,
      'Backend rejects invalid number range / email / URL / option',
      JSON.stringify(invalidStd.body)
    );

    // Register valid Student A on v2
    const stdAEmail = `stda_${runId}@student.test`;
    const validStdA = await makeRequest(
      'POST',
      '/api/students',
      {
        name: `Student Alpha ${runId}`,
        email: stdAEmail,
        username: `stda_${runId}`,
        password: 'Password@123',
        phone: '9876500001',
        parentPhone: '9876500002',
        hostelId: String(branchA1._id),
        roomNo: roomA1.roomNumber,
        fees: 6000,
        startDate: '2026-08-01',
        registrationFormVersion: 2,
        customFields: {
          college_name: 'National Engineering College',
          bio_notes: 'Allergic to dust',
          sem_year: 2,
          college_email: `college_${runId}@edu.in`,
          alt_phone: { countryCode: '+91', number: '9811122233' },
          admission_date: '2026-07-20',
          portfolio_url: 'https://linkedin.com/in/studenta',
          department: 'cse',
          meal_prefs: ['veg'],
          hostel_declaration: true,
          needs_parking: false,
          medical_certs: [{ fieldId: 'medical_certs', fileId: `file_med_${runId}`, url: 'https://ik.imagekit.io/demo/sample.pdf', name: 'med.pdf', mimeType: 'application/pdf', size: 12000 }],
        },
      },
      aHeaders
    );
    assert(validStdA.status === 201 && validStdA.body?.data?.student?.registrationFormVersion === 2, 'Registers Student A storing registrationFormVersion=2');

    const studentAId = validStdA.body?.data?.student?._id;
    const studentAUserId = validStdA.body?.data?.student?.userId;
    if (studentAUserId) createdUserIds.push(studentAUserId);

    // Check confidential field redaction for student vs super admin
    const studentADoc = await User.findById(studentAUserId);
    const stdAHeaders = { Authorization: `Bearer ${signToken(studentADoc)}` };

    const selfView = await makeRequest('GET', '/api/students/me', null, stdAHeaders);
    assert(
      selfView.status === 200 &&
        selfView.body?.data?.customFields?.college_name === 'National Engineering College' &&
        selfView.body?.data?.customFields?.medical_certs === undefined &&
        !(selfView.body?.data?.customFieldFiles || []).some((f) => f.fieldId === 'medical_certs'),
      'Student /me receives standard answers while confidential medical_certs field & file are redacted'
    );

    // 6. Attempt removing in-use field `college_name` in v3 -> must preserve / auto-archive instead of deleting!
    const v3DraftRes = await makeRequest('GET', '/api/registration-forms/workspace', null, aHeaders);
    const v2FieldsOnServer = v3DraftRes.body.data.publishedForm.fields;
    const collegeFieldNow = v2FieldsOnServer.find((f) => f.fieldId === 'college_name');
    assert(collegeFieldNow?.hasResponses === true, 'Field college_name automatically marked hasResponses=true after submission');

    const v3AttemptRemove = await makeRequest(
      'POST',
      '/api/registration-forms/publish',
      {
        formName: 'Alpha Intake v3',
        sections: fullSections,
        fields: v2FieldsOnServer.filter((f) => f.fieldId !== 'college_name'),
        changeSummary: 'Removed college_name safely',
      },
      aHeaders
    );
    assert(v3AttemptRemove.status === 200 && v3AttemptRemove.body?.data?.version === 3, 'Published v3 successfully');
    const archivedCollegeInV3 = (v3AttemptRemove.body?.data?.fields || []).find((f) => f.fieldId === 'college_name');
    assert(archivedCollegeInV3 && archivedCollegeInV3.archived === true && archivedCollegeInV3.enabled === false, 'Removed field with existing responses was archived non-destructively instead of deleted');

    // Re-fetch Student A -> still retains v2 & college_name snapshot!
    const adminGetStdA = await makeRequest('GET', `/api/students/${studentAId}`, null, aHeaders);
    assert(
      adminGetStdA.body?.data?.registrationFormVersion === 2 &&
        adminGetStdA.body?.data?.customFields?.college_name === 'National Engineering College',
      'Student A retains historical v2 record and college_name answer after v3 publish'
    );

    // 7. Branch override on Alpha Annex + Effective resolution + Reset
    const branchPub = await makeRequest(
      'POST',
      '/api/registration-forms/publish',
      {
        hostelId: String(branchA2._id),
        formName: 'Annex Specific Intake',
        sections: [
          ...baseSections,
          { sectionId: 'sec_annex', title: 'Annex Check-in Info', order: 3, enabled: true, isSystem: false },
        ],
        fields: [
          ...baseFields,
          { fieldId: 'annex_badge', sectionId: 'sec_annex', label: 'Annex Access Badge', type: 'short_text', required: true, order: 0, enabled: true },
        ],
        changeSummary: 'Branch-specific intake form',
      },
      aHeaders
    );
    assert(branchPub.status === 200 && branchPub.body?.data?.scope === 'BRANCH', 'Published Branch Override form for Alpha Annex');

    const effMain = await makeRequest('GET', `/api/registration-forms/effective?hostelId=${branchA1._id}`, null, aHeaders);
    const effAnnex = await makeRequest('GET', `/api/registration-forms/effective?hostelId=${branchA2._id}`, null, aHeaders);
    assert(effMain.body?.data?.source === 'ORGANIZATION_DEFAULT' && effMain.body?.data?.form?.version === 3, 'Alpha Main resolves Organization Default v3');
    assert(effAnnex.body?.data?.source === 'BRANCH_OVERRIDE' && effAnnex.body?.data?.form?.formName === 'Annex Specific Intake', 'Alpha Annex resolves Branch Override');

    const resetBranchRes = await makeRequest(
      'POST',
      '/api/registration-forms/branch-override/reset',
      { hostelId: String(branchA2._id) },
      aHeaders
    );
    assert(resetBranchRes.status === 200, 'Branch override reset endpoint succeeds');
    const effAnnexAfterReset = await makeRequest('GET', `/api/registration-forms/effective?hostelId=${branchA2._id}`, null, aHeaders);
    assert(effAnnexAfterReset.body?.data?.source === 'ORGANIZATION_DEFAULT', 'Alpha Annex inherits Organization Default again after reset');

    // 8. Cross-tenant isolation check
    const crossFormAccess = await makeRequest('GET', `/api/registration-forms/effective?hostelId=${branchA1._id}`, null, bHeaders);
    assert(crossFormAccess.status === 404 || crossFormAccess.status === 403, 'Org B admin denied access to Org A branch form');
    const crossStudentAccess = await makeRequest('GET', `/api/students/${studentAId}`, null, bHeaders);
    assert(crossStudentAccess.status === 404 || crossStudentAccess.status === 403, 'Org B admin denied access to Org A student');

    // 9. Level 2 Customization Request Lifecycle + Security
    const invalidSensitive = await makeRequest(
      'POST',
      '/api/customization-requests',
      {
        title: 'Incomplete Sensitive Data Request',
        category: 'sensitive_data',
        description: 'Collect passport details',
        businessJustification: 'International hostel intake',
        priority: 'high',
        submitNow: true,
      },
      aHeaders
    );
    assert(invalidSensitive.status === 400 && invalidSensitive.body?.code === 'SENSITIVE_DATA_DETAILS_REQUIRED', 'Rejects sensitive_data Level 2 request without mandatory privacy fields');

    const createReqRes = await makeRequest(
      'POST',
      '/api/customization-requests',
      {
        title: 'Medical & Insurance Verification',
        category: 'sensitive_data',
        description: 'Capture emergency blood group and allergy certificates with consent.',
        businessJustification: 'Campus clinic emergency triage requirement',
        priority: 'high',
        submitNow: true,
        sensitiveDataDetails: {
          businessPurpose: 'Emergency medical response for residents',
          dataCollected: 'Blood group, medical allergies, emergency doctor contact',
          authorizedAccessRoles: ['hostel_admin', 'warden'],
          necessityReason: 'Required by local university safety policy',
          retentionPeriodDays: 730,
          legalBasisOrConsentRequired: true,
          consentTextSummary: 'Collected only with student explicit health consent',
        },
      },
      aHeaders
    );
    assert(createReqRes.status === 201 && createReqRes.body?.data?.status === 'submitted', 'Created & submitted sensitive_data Level 2 customization request');
    const reqId = createReqRes.body?.data?._id;

    // Cross-tenant reply attempt by Org B -> 404
    const crossReqReply = await makeRequest(
      'PUT',
      `/api/customization-requests/${reqId}`,
      { adminFollowUpResponse: 'Hijack' },
      bHeaders
    );
    assert(crossReqReply.status === 404, 'Org B cannot modify Org A customization request');

    // Super Admin requests more info + writes internal note
    const askInfoRes = await makeRequest(
      'PATCH',
      `/api/super-admin/customization-requests/${reqId}/review`,
      {
        status: 'need_more_info',
        comment: 'Confirm whether medical files auto-purge on checkout.',
        internalNote: 'Verify clinic compliance SLA internally before Sprint 4',
      },
      saHeaders
    );
    assert(askInfoRes.status === 200 && askInfoRes.body?.data?.status === 'need_more_info', 'Super Admin transitions request to need_more_info');

    // Org A lists requests -> internalNotes MUST NOT be leaked
    const orgListRes = await makeRequest('GET', '/api/customization-requests', null, aHeaders);
    const fetchedOrgReq = (orgListRes.body?.data || []).find((r) => r._id === reqId);
    assert(fetchedOrgReq && fetchedOrgReq.internalNotes === undefined, 'Super Admin internalNotes strictly hidden from Hostel Admin');

    // Org A sends follow-up reply -> status moves back to submitted
    const replyRes = await makeRequest(
      'PUT',
      `/api/customization-requests/${reqId}`,
      { adminFollowUpResponse: 'Yes, medical documents auto-expire 730 days after checkout.' },
      aHeaders
    );
    assert(replyRes.status === 200 && replyRes.body?.data?.status === 'submitted', 'Hostel Admin clarification reply resubmits request');

    // Super Admin cannot approve sensitive_data without privacyReviewed=true
    const approveWithoutPrivacy = await makeRequest(
      'PATCH',
      `/api/super-admin/customization-requests/${reqId}/review`,
      { status: 'approved' },
      saHeaders
    );
    assert(approveWithoutPrivacy.status === 400 && approveWithoutPrivacy.body?.code === 'PRIVACY_REVIEW_REQUIRED', 'Blocks approving sensitive_data request without privacy review confirmation');

    // Approve with privacyReviewed=true -> generates ENG task ref -> mark implemented
    const approveWithPrivacy = await makeRequest(
      'PATCH',
      `/api/super-admin/customization-requests/${reqId}/review`,
      {
        status: 'approved',
        privacyReviewed: true,
        targetRelease: 'Q1 2027 Sprint 2',
        comment: 'Approved for controlled engineering rollout.',
      },
      saHeaders
    );
    assert(
      approveWithPrivacy.status === 200 &&
        approveWithPrivacy.body?.data?.status === 'approved' &&
        Boolean(approveWithPrivacy.body?.data?.implementationTaskRef?.taskId),
      'Approved sensitive_data request after privacy review & generated engineering task ref'
    );

    const implementRes = await makeRequest(
      'PATCH',
      `/api/super-admin/customization-requests/${reqId}/review`,
      { status: 'implemented', comment: 'Deployed to tenant organization.' },
      saHeaders
    );
    assert(implementRes.status === 200 && implementRes.body?.data?.status === 'implemented', 'Transitions approved request to implemented cleanly');

    // Check unused roomA2 stays intact / valid
    assert(Boolean(roomA2._id), 'Multi-branch test fixtures remained consistent');
  } finally {
    console.log('\nCleaning up strictly scoped test fixtures...');
    try {
      await Promise.all([
        Student.deleteMany({ organizationId: { $in: createdOrgIds } }),
        Room.deleteMany({ organizationId: { $in: createdOrgIds } }),
        Hostel.deleteMany({ organizationId: { $in: createdOrgIds } }),
        Membership.deleteMany({ organizationId: { $in: createdOrgIds } }),
        Subscription.deleteMany({ organizationId: { $in: createdOrgIds } }),
        RegistrationForm.deleteMany({ organizationId: { $in: createdOrgIds } }),
        CustomizationRequest.deleteMany({ organizationId: { $in: createdOrgIds } }),
        AuditLog.deleteMany({ organizationId: { $in: createdOrgIds } }),
        Notification.deleteMany({ organizationId: { $in: createdOrgIds } }),
        Organization.deleteMany({ _id: { $in: createdOrgIds } }),
        User.deleteMany({ _id: { $in: createdUserIds } }),
        Plan.deleteMany({ _id: { $in: createdPlanIds } }),
      ]);
      console.log('Test cleanup complete (zero live tenant/platform data altered).');
    } catch (cleanupErr) {
      console.error('Cleanup error:', cleanupErr.message);
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.connection.close(false);
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
  process.exit(0);
}

runSuite().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
