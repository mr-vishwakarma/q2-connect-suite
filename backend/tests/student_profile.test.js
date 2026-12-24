const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Student = require('../src/models/Student');
const User = require('../src/models/User');
const SecurityDeposit = require('../src/models/SecurityDeposit');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function stubMethod(target, prop, replacement) {
  const hadOwn = Object.prototype.hasOwnProperty.call(target, prop);
  const original = target[prop];
  target[prop] = replacement;
  return () => {
    if (hadOwn) target[prop] = original;
    else delete target[prop];
  };
}

function createChainableQuery(resolver) {
  const state = { populates: [], selects: [] };
  const q = {
    session() {
      return q;
    },
    populate(field, select) {
      state.populates.push({ field, select });
      return q;
    },
    select(sel) {
      state.selects.push(sel);
      return q;
    },
    sort() {
      return q;
    },
    skip() {
      return q;
    },
    limit() {
      return q;
    },
    lean() {
      return q;
    },
    exec() {
      return Promise.resolve(typeof resolver === 'function' ? resolver(state) : resolver);
    },
    then(onFulfilled, onRejected) {
      return q.exec().then(onFulfilled, onRejected);
    },
  };
  return q;
}

describe('Student Profile, Redaction & Branch Access (Failing-First TDD)', () => {
  test('getStudent: invalid ObjectId returns 400 (not 500 CastError)', async () => {
    const orgA = new mongoose.Types.ObjectId();
    const studentsCtrl = require('../src/controllers/students.controller');
    const handler = studentsCtrl.getStudent || studentsCtrl.getStudentDetail;
    const res = createMockRes();

    await handler(
      {
        params: { id: 'not-a-valid-objectid' },
        organizationId: orgA,
        tenant: { organizationId: orgA, isSuperAdmin: false },
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin' },
      },
      res
    );

    assert.equal(res.statusCode, 400, `Expected 400 for invalid ObjectId, got ${res.statusCode}`);
  });

  test('getStudent: cross-tenant lookup returns 404 or 403', async () => {
    const orgA = new mongoose.Types.ObjectId();
    const orgB = new mongoose.Types.ObjectId();
    const studentBId = new mongoose.Types.ObjectId();
    const restorers = [];

    try {
      restorers.push(
        stubMethod(Student, 'findOne', (filter) => {
          if (filter && String(filter.organizationId || '') === String(orgA)) {
            return createChainableQuery(null);
          }
          return createChainableQuery({ _id: studentBId, organizationId: orgB, hostel: 'B1' });
        })
      );

      const { getStudent } = require('../src/controllers/students.controller');
      const res = createMockRes();
      await getStudent(
        {
          params: { id: studentBId.toString() },
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
          user: { _id: new mongoose.Types.ObjectId(), role: 'admin' },
        },
        res
      );

      assert.ok(
        res.statusCode === 404 || res.statusCode === 403,
        `Expected 404/403 for cross-tenant getStudent, got ${res.statusCode}`
      );
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('getAllStudents: $lookup projects away sensitive user fields while preserving escaped regex match path', async () => {
    const restorers = [];
    const orgA = new mongoose.Types.ObjectId();
    let capturedPipeline = null;

    try {
      restorers.push(
        stubMethod(Student, 'aggregate', async (pipeline) => {
          capturedPipeline = pipeline;
          return [{ metadata: [{ total: 0 }], data: [] }];
        })
      );

      const { getAllStudents } = require('../src/controllers/students.controller');
      const res = createMockRes();
      await getAllStudents(
        {
          query: { search: 'alice.*+?()[]' },
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
          user: { _id: new mongoose.Types.ObjectId(), role: 'admin' },
        },
        res
      );

      assert.equal(res.statusCode, 200);
      assert.ok(capturedPipeline?.[0]?.$match?.$or?.[0]?.name?.$regex, 'Must preserve pipeline[0].$match.$or[0].name.$regex');

      const lookupStage = capturedPipeline.find((s) => s.$lookup && s.$lookup.from === 'users');
      assert.ok(lookupStage, 'Expected $lookup on users collection');

      const lookupProject = lookupStage.$lookup.pipeline?.find((s) => s.$project)?.$project;
      const topProject = capturedPipeline.find((s) => s.$project)?.$project;
      const proj = lookupProject || topProject;
      assert.ok(proj, 'getAllStudents $lookup MUST include a $project stage omitting sensitive User fields');

      for (const secretField of ['password', 'refreshTokens', 'activationToken', 'resetPasswordToken']) {
        const prefix = lookupProject ? '' : 'user.';
        const excluded =
          proj[`${prefix}${secretField}`] === 0 ||
          (Object.values(proj).some((v) => v === 1) && !proj[`${prefix}${secretField}`]);
        assert.equal(excluded, true, `getAllStudents $lookup projection MUST omit ${secretField}`);
      }
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('assertHostelAccess enforced on updateStudent, deleteStudent, approveRegistration, rejectRegistration, approveAndRegisterStudent', async () => {
    const orgA = new mongoose.Types.ObjectId();
    const targetId = new mongoose.Types.ObjectId();
    const restorers = [];

    const foreignStudent = {
      _id: targetId,
      userId: new mongoose.Types.ObjectId(),
      organizationId: orgA,
      hostel: 'FOREIGN_BRANCH',
      hostelId: new mongoose.Types.ObjectId(),
      name: 'Foreign Branch Student',
    };
    const foreignUser = {
      _id: targetId,
      activeOrganizationId: orgA,
      activeHostelId: new mongoose.Types.ObjectId(),
      hostels: ['FOREIGN_BRANCH'],
      registrationDetails: { hostel: 'FOREIGN_BRANCH' },
      name: 'Foreign Applicant',
      email: 'foreign@example.com',
      async save() {
        return this;
      },
    };

    const scopedAdminReq = {
      params: { id: targetId.toString() },
      body: { name: 'Updated', reason: 'test' },
      organizationId: orgA,
      tenant: {
        organizationId: orgA,
        isSuperAdmin: false,
        hostelAccess: ['ALLOWED_BRANCH'],
      },
      user: {
        _id: new mongoose.Types.ObjectId(),
        role: 'admin',
        isSuperAdmin: false,
        isPrimaryAdmin: false,
        hostels: ['ALLOWED_BRANCH'],
      },
    };

    try {
      restorers.push(stubMethod(Student, 'findOne', () => createChainableQuery(foreignStudent)));
      restorers.push(stubMethod(Student, 'findByIdAndUpdate', () => createChainableQuery(foreignStudent)));
      restorers.push(stubMethod(User, 'findOne', () => createChainableQuery(foreignUser)));
      restorers.push(stubMethod(User, 'findByIdAndUpdate', () => createChainableQuery(foreignUser)));
      restorers.push(stubMethod(User, 'updateOne', async () => ({ modifiedCount: 0 })));
      restorers.push(stubMethod(mongoose, 'startSession', async () => {
        throw new Error('Transactions unsupported in offline unit test');
      }));

      const ctrl = require('../src/controllers/students.controller');
      for (const fnName of [
        'updateStudent',
        'deleteStudent',
        'approveRegistration',
        'rejectRegistration',
        'approveAndRegisterStudent',
      ]) {
        const res = createMockRes();
        await ctrl[fnName](scopedAdminReq, res);
        assert.equal(res.statusCode, 403, `${fnName} MUST enforce assertHostelAccess and return 403, got ${res.statusCode}`);
      }
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('redactConfidentialStudentFields: redacts confidential fields in BOTH customFields (Stage 1) and profileCustomFields (Stage 2) for warden/staff', () => {
    const { redactConfidentialStudentFields } = require('../src/services/registrationValidation.service');

    const student = {
      userId: new mongoose.Types.ObjectId(),
      customFields: {
        secret_medical: 'Diabetes',
        public_hobby: 'Chess',
      },
      profileCustomFields: {
        secret_bank: 'ACCT-9999',
        public_tshirt: 'L',
      },
      customFieldSnapshots: [
        { fieldId: 'secret_medical', sensitivityLevel: 'confidential', collectionStage: 'REGISTRATION' },
        { fieldId: 'secret_bank', sensitivityLevel: 'confidential', collectionStage: 'PROFILE_COMPLETION' },
        { fieldId: 'public_hobby', sensitivityLevel: 'standard', collectionStage: 'REGISTRATION' },
        { fieldId: 'public_tshirt', sensitivityLevel: 'standard', collectionStage: 'PROFILE_COMPLETION' },
      ],
    };

    for (const role of ['warden', 'staff']) {
      const redacted = redactConfidentialStudentFields(student, {
        _id: new mongoose.Types.ObjectId(),
        role,
        isSuperAdmin: false,
        isPrimaryAdmin: false,
      });

      assert.equal(
        redacted.customFields.secret_medical,
        '[Restricted Confidential Field]',
        `Stage 1 confidential field must be redacted for ${role}`
      );
      assert.equal(redacted.customFields.public_hobby, 'Chess');
      assert.equal(
        redacted.profileCustomFields.secret_bank,
        '[Restricted Confidential Field]',
        `Stage 2 profileCustomFields confidential field must be redacted for ${role}`
      );
      assert.equal(redacted.profileCustomFields.public_tshirt, 'L');
    }
  });

  test('fees.controller.js (getSecurityDeposits): populates studentId with "name username roomNo" (not typo room)', async () => {
    const restorers = [];
    const orgA = new mongoose.Types.ObjectId();
    const capturedPopulates = [];

    try {
      restorers.push(stubMethod(SecurityDeposit, 'countDocuments', async () => 0));
      restorers.push(
        stubMethod(SecurityDeposit, 'find', () =>
          createChainableQuery((state) => {
            capturedPopulates.push(...state.populates);
            return [];
          })
        )
      );

      const feesCtrl = require('../src/controllers/fees.controller');
      const fn = feesCtrl.getDeposits || feesCtrl.getSecurityDeposits;
      const res = createMockRes();
      await fn(
        {
          query: {},
          organizationId: orgA,
          tenant: { organizationId: orgA, isSuperAdmin: false },
          user: { _id: new mongoose.Types.ObjectId(), role: 'admin', isSuperAdmin: false },
        },
        res
      );

      assert.equal(res.statusCode, 200);
      const studentPop = capturedPopulates.find((p) => p.field === 'studentId');
      assert.ok(studentPop, 'Expected populate("studentId", ...)');
      assert.equal(
        String(studentPop.select || '').includes('roomNo'),
        true,
        `Expected populate select to include roomNo instead of typo room, got "${studentPop.select}"`
      );
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });

  test('getStudentPolicyAcceptances and getStudentActivity reject cross-tenant / unauthorized access', async () => {
    const ctrl = require('../src/controllers/students.controller');
    assert.equal(
      typeof ctrl.getStudentPolicyAcceptances,
      'function',
      'students.controller.js must export getStudentPolicyAcceptances'
    );
    assert.equal(
      typeof ctrl.getStudentActivity,
      'function',
      'students.controller.js must export getStudentActivity'
    );

    const orgA = new mongoose.Types.ObjectId();
    const orgB = new mongoose.Types.ObjectId();
    const studentBId = new mongoose.Types.ObjectId();
    const restorers = [];

    try {
      restorers.push(
        stubMethod(Student, 'findOne', (filter) => {
          if (filter && String(filter.organizationId || '') === String(orgA)) {
            return createChainableQuery(null);
          }
          return createChainableQuery({ _id: studentBId, organizationId: orgB, hostel: 'B1' });
        })
      );

      for (const fnName of ['getStudentPolicyAcceptances', 'getStudentActivity']) {
        const res = createMockRes();
        await ctrl[fnName](
          {
            params: { id: studentBId.toString() },
            organizationId: orgA,
            tenant: { organizationId: orgA, isSuperAdmin: false },
            user: { _id: new mongoose.Types.ObjectId(), role: 'admin', isSuperAdmin: false },
          },
          res
        );
        assert.ok(
          res.statusCode === 403 || res.statusCode === 404,
          `${fnName} MUST reject cross-tenant access with 403/404, got ${res.statusCode}`
        );
      }
    } finally {
      while (restorers.length) restorers.pop()();
    }
  });
});
