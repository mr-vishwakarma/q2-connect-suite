/**
 * Hosteliq — Two-Stage Student Registration, Dynamic Profile Completion & Course Catalogue Suite
 *
 * Isolated local MongoDB test runner (`mongodb://127.0.0.1:27017/hosteliq_twostage_test`).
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
const TEST_PORT = 5096;
process.env.PORT = String(TEST_PORT);
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_hosteliq_twostage_2026';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_refresh_secret_twostage_2026';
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
const MediaMetadata = require('../models/MediaMetadata');
const Fee = require('../models/Fee');
const RegistrationForm = require('../models/RegistrationForm');
const CourseCatalog = require('../models/CourseCatalog');
const { featureService } = require('../services/feature.service');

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
    const localUri = 'mongodb://127.0.0.1:27017/hosteliq_twostage_test';
    process.env.MONGODB_URI = localUri;
    await mongoose.connect(localUri, { serverSelectionTimeoutMS: 3000 });
    console.log('Connected to isolated local MongoDB:', localUri);

    const app = require('../app');
    await new Promise((resolve) => setTimeout(resolve, 500));
    await featureService.seedDefaultFeatures();

    const plan = await Plan.create({
      name: `TwoStage Pro ${runId}`,
      code: `TEST_TWOSTAGE_${runId.toUpperCase()}`,
      description: 'Test Pro Plan for Two-Stage suite',
      priceMonthly: 1000,
      priceYearly: 10000,
      limits: {
        maxStudents: 500,
        maxRooms: 100,
        maxHostels: 5,
        maxStaff: 20,
        storageGb: 20,
        maxRegistrationCustomFields: 30,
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
    createdPlanIds.push(plan._id);

    const org = await Organization.create({
      name: `TwoStage Org ${runId}`,
      slug: `twostage-${runId}`,
      contactEmail: `twostage_${runId}@example.com`,
      status: 'ACTIVE',
    });
    createdOrgIds.push(org._id);

    const hostel = await Hostel.create({
      organizationId: org._id,
      name: `Main Hostel ${runId}`,
      code: `M${runId.slice(-3).toUpperCase()}`,
      totalBeds: 50,
      isActive: true,
      status: 'ACTIVE',
    });

    await Subscription.create({
      organizationId: org._id,
      planId: plan._id,
      status: 'ACTIVE',
      billingCycle: 'MONTHLY',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
    });

    await Room.create({
      organizationId: org._id,
      hostelId: hostel._id,
      hostel: hostel.code,
      roomNumber: '201',
      floor: '2',
      capacity: 10,
      occupiedCount: 0,
      status: 'available',
    });

    const superAdmin = await User.create({
      name: 'Super Admin TwoStage',
      username: `sa_ts_${runId}`,
      email: `sa_ts_${runId}@example.com`,
      password: 'Password@123',
      role: 'super_admin',
      isSuperAdmin: true,
      isActive: true,
      registrationStatus: 'active',
    });
    createdUserIds.push(superAdmin._id);

    const adminUser = await User.create({
      name: 'Hostel Admin TwoStage',
      username: `admin_ts_${runId}`,
      email: `admin_ts_${runId}@example.com`,
      password: 'Password@123',
      role: 'admin',
      admin: true,
      isPrimaryAdmin: true,
      activeOrganizationId: org._id,
      activeHostelId: hostel._id,
      hostels: [hostel.code],
      isActive: true,
      registrationStatus: 'active',
    });
    createdUserIds.push(adminUser._id);

    await Membership.create({
      organizationId: org._id,
      hostelId: hostel._id,
      userId: adminUser._id,
      role: 'HOSTEL_ADMIN',
      status: 'ACTIVE',
      hostelAccess: ['all'],
    });

    // `require('../app')` already binds and listens on process.env.PORT
    console.log(`Server listening cleanly on ${BASE_URL}`);

    const superToken = signToken(superAdmin);
    const adminToken = signToken(adminUser);

    // -------------------------------------------------------------------------
    // TEST 1: Centralized Searchable Course Catalogue & Role Permissions
    // -------------------------------------------------------------------------
    console.log('\n[Test 1] Course Catalogue Seeding, Search & Super Admin Governance...');
    const listCoursesRes = await makeRequest('GET', '/api/course-catalog', null, {
      Authorization: `Bearer ${adminToken}`,
    });
    assert(listCoursesRes.status === 200 && Array.isArray(listCoursesRes.body?.data), 'GET /api/course-catalog succeeds');
    const allCourses = listCoursesRes.body?.data || [];
    assert(
      allCourses.some((c) => c.courseId === 'eng_btech') &&
        allCourses.some((c) => c.courseId === 'comp_bca') &&
        allCourses.some((c) => c.courseId === 'other_not_listed'),
      'Default Indian Course Catalogue contains B.Tech., BCA, and Other / Not Listed'
    );

    const searchCoursesRes = await makeRequest('GET', '/api/course-catalog?search=mbbs', null, {
      Authorization: `Bearer ${adminToken}`,
    });
    assert(
      searchCoursesRes.status === 200 && searchCoursesRes.body?.data?.some((c) => c.courseId === 'med_mbbs'),
      'Course search returns MBBS cleanly'
    );

    const adminCreateCourseRes = await makeRequest(
      'POST',
      '/api/course-catalog',
      { courseId: 'hack_course', courseName: 'Hack Course', category: 'Other' },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(adminCreateCourseRes.status === 403, 'Hostel Admin cannot overwrite shared system Course Catalogue (403)');

    const superCreateCourseRes = await makeRequest(
      'POST',
      '/api/course-catalog',
      {
        courseId: `bdes_${runId}`,
        courseName: `B.Des (Test ${runId})`,
        category: 'Arts and Humanities',
        abbreviation: 'B.Des',
        qualificationLevel: 'Undergraduate',
      },
      { Authorization: `Bearer ${superToken}` }
    );
    assert(superCreateCourseRes.status === 201, 'Super Admin can add a centralized system course');

    // -------------------------------------------------------------------------
    // TEST 2: Two-Stage Form Configuration (Stage 1 + Stage 2 + Settings)
    // -------------------------------------------------------------------------
    console.log('\n[Test 2] Two-Stage Form Builder Draft & Publish...');
    const wsRes = await makeRequest('GET', '/api/registration-forms/workspace', null, {
      Authorization: `Bearer ${adminToken}`,
    });
    assert(wsRes.status === 200, 'Admin loads Form Builder workspace');
    const baseForm = wsRes.body.data.publishedForm;

    // Attempt to tamper system field collectionStage -> backend must force 'REGISTRATION'
    const baseSections = [...(baseForm.sections || [])];
    const baseFields = (baseForm.fields || []).map((f) =>
      f.isSystem ? { ...f, collectionStage: 'PROFILE_COMPLETION' } : f
    );

    baseSections.push({
      sectionId: 'academic_details',
      title: 'Academic Details',
      description: 'College and course details completed after student login',
      collectionStage: 'PROFILE_COMPLETION',
      order: baseSections.length,
      enabled: true,
      isSystem: false,
    });

    baseFields.push(
      {
        fieldId: 'admission_remark',
        sectionId: 'additional_info',
        label: 'Admission Counter Remark',
        type: 'short_text',
        collectionStage: 'REGISTRATION',
        required: true,
        order: 0,
        enabled: true,
      },
      {
        fieldId: 'college_name',
        sectionId: 'academic_details',
        label: 'College / University Name',
        type: 'short_text',
        collectionStage: 'PROFILE_COMPLETION',
        required: true,
        order: 0,
        enabled: true,
      },
      {
        fieldId: 'course_name',
        sectionId: 'academic_details',
        label: 'Course / Program',
        type: 'course',
        collectionStage: 'PROFILE_COMPLETION',
        required: true,
        order: 1,
        enabled: true,
      },
      {
        fieldId: 'student_id_doc',
        sectionId: 'academic_details',
        label: 'College ID Card Document',
        type: 'file_single',
        collectionStage: 'PROFILE_COMPLETION',
        required: false,
        order: 2,
        enabled: true,
        validation: {
          allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png'],
          maxFileSizeMb: 5,
        },
      }
    );

    // Ensure additional_info section exists in baseSections
    if (!baseSections.some((s) => s.sectionId === 'additional_info')) {
      baseSections.push({
        sectionId: 'additional_info',
        title: 'Additional Information',
        description: 'Hostel notes',
        collectionStage: 'REGISTRATION',
        order: baseSections.length,
        enabled: true,
        isSystem: false,
      });
    }

    const publishRes = await makeRequest(
      'POST',
      '/api/registration-forms/publish',
      {
        formName: 'Two-Stage Hostel Form',
        sections: baseSections,
        fields: baseFields,
        settings: {
          enableProfileCompletion: true,
          requireProfileCompletion: true,
          allowSaveAndContinueLater: true,
          showProfileCompletionReminder: true,
        },
        changeSummary: 'Enabled Stage 2 Academic Profile Completion',
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(publishRes.status === 200 && publishRes.body.data?.version === 2, 'Published v2 form with Stage 1 & Stage 2 fields');
    const publishedV2 = publishRes.body.data;
    const sysFieldInV2 = (publishedV2.fields || []).find((f) => f.isSystem);
    assert(
      sysFieldInV2?.collectionStage === 'REGISTRATION',
      'Protected system field collectionStage remains forced to REGISTRATION'
    );

    // -------------------------------------------------------------------------
    // TEST 3: Stage 1 Student Registration (Does NOT require Stage 2 fields)
    // -------------------------------------------------------------------------
    console.log('\n[Test 3] Stage 1 Student Registration & Stage Separation...');
    const failStage1Res = await makeRequest(
      'POST',
      '/api/students',
      {
        name: 'Aarav Sharma',
        email: `aarav_${runId}@example.com`,
        username: `aarav_${runId}`,
        phone: '9876543210',
        parentPhone: '9876500000',
        guardian: { name: 'Rajesh Sharma', relationship: 'Father', primaryPhone: '9876500000' },
        roomNo: '201',
        hostel: hostel.code,
        fees: 7500,
        securityDeposit: 5000,
        // Intentionally omitting required Stage 1 'admission_remark'
        customFields: {},
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(failStage1Res.status === 400, 'Stage 1 rejects missing required REGISTRATION field');

    const regStudent1Res = await makeRequest(
      'POST',
      '/api/students',
      {
        name: 'Aarav Sharma',
        email: `aarav_${runId}@example.com`,
        username: `aarav_${runId}`,
        phone: '9876543210',
        parentPhone: '9876500000',
        guardian: { name: 'Rajesh Sharma', relationship: 'Father', primaryPhone: '9876500000' },
        roomNo: '201',
        hostel: hostel.code,
        fees: 7500,
        securityDeposit: 5000,
        // Omitting college_name and course_name (Stage 2) completely!
        customFields: { admission_remark: 'Verified at Gate 1' },
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(regStudent1Res.status === 201, 'Stage 1 succeeds without Stage 2 profile fields');
    const student1 = regStudent1Res.body.data.student;
    createdUserIds.push(student1.userId);
    assert(
      student1.profileCompletionStatus === 'PENDING' && student1.profileCompletionRequired === true,
      'Newly registered student initialized as profileCompletionStatus = PENDING & required = true'
    );

    // Register a second student who will stay PENDING
    const regStudent2Res = await makeRequest(
      'POST',
      '/api/students',
      {
        name: 'Priya Verma',
        email: `priya_${runId}@example.com`,
        username: `priya_${runId}`,
        phone: '9876543211',
        parentPhone: '9876500001',
        guardian: { name: 'Suresh Verma', relationship: 'Father', primaryPhone: '9876500001' },
        roomNo: '201',
        hostel: hostel.code,
        fees: 7500,
        securityDeposit: 5000,
        customFields: { admission_remark: 'Walk-in enrollment' },
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(regStudent2Res.status === 201, 'Second student registered successfully');
    const student2 = regStudent2Res.body.data.student;
    createdUserIds.push(student2.userId);

    const s1User = await User.findById(student1.userId);
    const s2User = await User.findById(student2.userId);
    const student1Token = signToken(s1User);
    const student2Token = signToken(s2User);

    // -------------------------------------------------------------------------
    // TEST 4: Student Stage 2 Profile Completion, File Security, Course Selection
    // -------------------------------------------------------------------------
    console.log('\n[Test 4] Stage 2 Profile Completion, Draft Save, Course & File Ownership...');
    const adminAccessStage2Res = await makeRequest('GET', '/api/students/profile-completion', null, {
      Authorization: `Bearer ${adminToken}`,
    });
    assert(adminAccessStage2Res.status === 403, 'Admin cannot impersonate Student Stage 2 GET endpoint (403)');

    const s1GetStage2Res = await makeRequest('GET', '/api/students/profile-completion', null, {
      Authorization: `Bearer ${student1Token}`,
    });
    assert(
      s1GetStage2Res.status === 200 &&
        s1GetStage2Res.body.data?.applicable === true &&
        s1GetStage2Res.body.data?.fields?.some((f) => f.fieldId === 'course_name') &&
        !s1GetStage2Res.body.data?.fields?.some((f) => f.fieldId === 'admission_remark'),
      'GET /api/students/profile-completion returns ONLY Stage 2 fields + courses'
    );

    // Test file ownership spoof protection: Student 2 uploads a file, Student 1 tries to attach it
    const s2Media = await MediaMetadata.create({
      organizationId: org._id,
      uploadedBy: s2User._id,
      fileId: `file_s2_${runId}`,
      url: `https://ik.imagekit.io/test/s2_${runId}.pdf`,
      fileName: 's2_secret.pdf',
      mimeType: 'application/pdf',
      size: 1024,
      category: 'STUDENT_REGISTRATION_DOC',
      status: 'CONFIRMED',
    });

    const spoofFileDraftRes = await makeRequest(
      'PUT',
      '/api/students/profile-completion/draft',
      {
        profileCustomFields: {
          college_name: 'IIT Delhi',
          student_id_doc: {
            fieldId: 'student_id_doc',
            fileId: s2Media.fileId,
            url: s2Media.url,
            name: 's2_secret.pdf',
            mimeType: 'application/pdf',
          },
        },
        customFieldFiles: [
          {
            fieldId: 'student_id_doc',
            fileId: s2Media.fileId,
            url: s2Media.url,
            name: 's2_secret.pdf',
            mimeType: 'application/pdf',
          },
        ],
      },
      { Authorization: `Bearer ${student1Token}` }
    );
    assert(
      spoofFileDraftRes.status === 400,
      'Student 1 cannot attach MediaMetadata uploaded by Student 2 (ownership check blocked)'
    );

    // Valid draft save (partial completion -> IN_PROGRESS, Stage 1 fields untouched)
    const draftRes = await makeRequest(
      'PUT',
      '/api/students/profile-completion/draft',
      {
        profileCustomFields: {
          college_name: 'NIT Surat',
          // Attempt to tamper Stage 1 key: should be filtered out cleanly
          admission_remark: 'TAMPERED_REMARK',
        },
        customFieldFiles: [],
      },
      { Authorization: `Bearer ${student1Token}` }
    );
    assert(
      draftRes.status === 200 &&
        draftRes.body.data?.profileCompletionStatus === 'IN_PROGRESS' &&
        draftRes.body.data?.profileCompletionPercentage === 50,
      'Draft save marks status = IN_PROGRESS and percentage = 50% (1 of 2 required)'
    );

    const dbStudent1AfterDraft = await Student.findById(student1._id).lean();
    assert(
      dbStudent1AfterDraft.customFields?.admission_remark === 'Verified at Gate 1' &&
        !dbStudent1AfterDraft.profileCustomFields?.admission_remark,
      'Stage 1 customFields untouched and Stage 2 rejects non-Stage-2 field injection'
    );

    // Test "Other / Not Listed" course validation without customCourseName
    const failOtherCourseRes = await makeRequest(
      'POST',
      '/api/students/profile-completion/submit',
      {
        profileCustomFields: {
          college_name: 'NIT Surat',
          course_name: {
            courseId: 'other_not_listed',
            courseName: 'Other / Not Listed',
            category: 'Other',
            isOther: true,
            customCourseName: '',
          },
        },
        customFieldFiles: [],
      },
      { Authorization: `Bearer ${student1Token}` }
    );
    assert(
      failOtherCourseRes.status === 400,
      '"Other / Not Listed" course without custom text rejected on submit'
    );

    // Create legitimate uploaded MediaMetadata owned by Student 1
    const s1Media = await MediaMetadata.create({
      organizationId: org._id,
      uploadedBy: s1User._id,
      fileId: `file_s1_${runId}`,
      url: `https://ik.imagekit.io/test/s1_${runId}.pdf`,
      fileName: 'aarav_id.pdf',
      mimeType: 'application/pdf',
      size: 2048,
      category: 'STUDENT_REGISTRATION_DOC',
      status: 'CONFIRMED',
    });

    // Final Submit with catalogue course B.Tech. + owned ID document
    const submitRes = await makeRequest(
      'POST',
      '/api/students/profile-completion/submit',
      {
        profileCustomFields: {
          college_name: 'NIT Surat',
          course_name: { courseId: 'eng_btech' },
          student_id_doc: {
            fieldId: 'student_id_doc',
            fileId: s1Media.fileId,
            url: s1Media.url,
            name: 'aarav_id.pdf',
            mimeType: 'application/pdf',
          },
        },
        customFieldFiles: [
          {
            fieldId: 'student_id_doc',
            fileId: s1Media.fileId,
            url: s1Media.url,
            name: 'aarav_id.pdf',
            mimeType: 'application/pdf',
          },
        ],
      },
      { Authorization: `Bearer ${student1Token}` }
    );
    assert(
      submitRes.status === 200 &&
        submitRes.body.data?.profileCompletionStatus === 'SUBMITTED' &&
        submitRes.body.data?.profileCompletionPercentage === 100 &&
        submitRes.body.data?.courseDetails?.courseId === 'eng_btech',
      'POST /api/students/profile-completion/submit succeeds with B.Tech. & 100% status'
    );

    // -------------------------------------------------------------------------
    // TEST 5: Student Dashboard Integration & Admin Student Filters
    // -------------------------------------------------------------------------
    console.log('\n[Test 5] Student Dashboard & Admin Filters / Separated Snapshots...');
    const dashRes = await makeRequest('GET', '/api/dashboard/student', null, {
      Authorization: `Bearer ${student1Token}`,
    });
    assert(
      dashRes.status === 200 &&
        dashRes.body.data?.profileCompletion?.status === 'SUBMITTED' &&
        dashRes.body.data?.profileCompletion?.percentage === 100,
      'Student Dashboard reflects SUBMITTED 100% profile completion'
    );

    const dashPendingRes = await makeRequest('GET', '/api/dashboard/student', null, {
      Authorization: `Bearer ${student2Token}`,
    });
    assert(
      dashPendingRes.status === 200 &&
        dashPendingRes.body.data?.profileCompletion?.status === 'PENDING' &&
        dashPendingRes.body.data?.profileCompletion?.remainingRequiredCount === 2,
      'Pending student Dashboard reports PENDING & 2 remaining required fields'
    );

    const filterCompletedRes = await makeRequest(
      'GET',
      '/api/students?profileStatus=COMPLETED',
      null,
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(
      filterCompletedRes.status === 200 &&
        filterCompletedRes.body.data?.length === 1 &&
        filterCompletedRes.body.data[0].name === 'Aarav Sharma',
      'GET /api/students?profileStatus=COMPLETED returns only Aarav Sharma'
    );

    const filterPendingRes = await makeRequest(
      'GET',
      '/api/students?profileStatus=PENDING',
      null,
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(
      filterPendingRes.status === 200 &&
        filterPendingRes.body.data?.length === 1 &&
        filterPendingRes.body.data[0].name === 'Priya Verma',
      'GET /api/students?profileStatus=PENDING returns only Priya Verma'
    );

    const s1DetailRes = await makeRequest('GET', `/api/students/${student1._id}`, null, {
      Authorization: `Bearer ${adminToken}`,
    });
    const s1Snaps = s1DetailRes.body?.data?.customFieldSnapshots || [];
    assert(
      s1Snaps.some((s) => s.fieldId === 'admission_remark' && s.collectionStage === 'REGISTRATION') &&
        s1Snaps.some((s) => s.fieldId === 'course_name' && s.collectionStage === 'PROFILE_COMPLETION'),
      'Admin Student Details separates Stage 1 & Stage 2 snapshots with course & files preserved'
    );

    // -------------------------------------------------------------------------
    // TEST 6: Safe Form Rollout Policies on Publishing v3
    // -------------------------------------------------------------------------
    console.log('\n[Test 6] Safe Form Versioning & Rollout Policy (NEW_AND_INCOMPLETE vs ALL_APPLICABLE)...');
    const v3Fields = [
      ...publishedV2.fields,
      {
        fieldId: 'semester_no',
        sectionId: 'academic_details',
        label: 'Current Semester',
        type: 'number',
        collectionStage: 'PROFILE_COMPLETION',
        required: true,
        order: 3,
        enabled: true,
        validation: { min: 1, max: 10, numberKind: 'integer' },
      },
    ];

    const pubNewOnlyRes = await makeRequest(
      'POST',
      '/api/registration-forms/publish',
      {
        formName: 'Two-Stage Hostel Form',
        sections: publishedV2.sections,
        fields: v3Fields,
        settings: publishedV2.settings,
        rolloutPolicy: 'NEW_AND_INCOMPLETE',
        changeSummary: 'Added Current Semester (New & Incomplete rollout)',
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(pubNewOnlyRes.status === 200 && pubNewOnlyRes.body.data?.version === 3, 'Published v3 with NEW_AND_INCOMPLETE');
    const s1AfterV3NewOnly = await Student.findById(student1._id).lean();
    assert(
      s1AfterV3NewOnly.profileCompletionStatus === 'SUBMITTED',
      'NEW_AND_INCOMPLETE leaves already SUBMITTED Student 1 as SUBMITTED'
    );

    const v4Fields = [
      ...pubNewOnlyRes.body.data.fields,
      {
        fieldId: 'academic_year',
        sectionId: 'academic_details',
        label: 'Academic Year',
        type: 'short_text',
        collectionStage: 'PROFILE_COMPLETION',
        required: true,
        order: 4,
        enabled: true,
      },
    ];
    const pubAllApplicableRes = await makeRequest(
      'POST',
      '/api/registration-forms/publish',
      {
        formName: 'Two-Stage Hostel Form',
        sections: pubNewOnlyRes.body.data.sections,
        fields: v4Fields,
        settings: pubNewOnlyRes.body.data.settings,
        rolloutPolicy: 'ALL_APPLICABLE',
        changeSummary: 'Required Academic Year for all active students',
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(pubAllApplicableRes.status === 200 && pubAllApplicableRes.body.data?.version === 4, 'Published v4 with ALL_APPLICABLE');

    const s1AfterV4All = await Student.findById(student1._id).lean();
    assert(
      s1AfterV4All.profileCompletionStatus === 'NEEDS_UPDATE' &&
        s1AfterV4All.profileCustomFields?.college_name === 'NIT Surat' &&
        s1AfterV4All.customFields?.admission_remark === 'Verified at Gate 1',
      'ALL_APPLICABLE marks missing-field SUBMITTED student as NEEDS_UPDATE while preserving all historical answers'
    );

    console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  } catch (err) {
    console.error('Suite crashed:', err);
    process.exitCode = 1;
  } finally {
    if (server) await new Promise((r) => server.close(r));
    try {
      await Student.deleteMany({ organizationId: { $in: createdOrgIds } });
      await Fee.deleteMany({ organizationId: { $in: createdOrgIds } });
      await Room.deleteMany({ organizationId: { $in: createdOrgIds } });
      await RegistrationForm.deleteMany({ organizationId: { $in: createdOrgIds } });
      await Membership.deleteMany({ organizationId: { $in: createdOrgIds } });
      await Subscription.deleteMany({ organizationId: { $in: createdOrgIds } });
      await MediaMetadata.deleteMany({ organizationId: { $in: createdOrgIds } });
      await AuditLog.deleteMany({ organizationId: { $in: createdOrgIds } });
      await Hostel.deleteMany({ organizationId: { $in: createdOrgIds } });
      await Organization.deleteMany({ _id: { $in: createdOrgIds } });
      await User.deleteMany({ _id: { $in: createdUserIds } });
      await Plan.deleteMany({ _id: { $in: createdPlanIds } });
      await CourseCatalog.deleteOne({ courseId: `bdes_${runId}` });
    } catch (cleanErr) {
      console.warn('Cleanup warning:', cleanErr.message);
    }
    await mongoose.disconnect();
    process.exit(process.exitCode || 0);
  }
}

runSuite();
