'use strict';

/**
 * Comprehensive unit & controller-contract test suite for the
 * Hostel Community Issues & Duplicate Complaint Management System.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Complaint = require('../src/models/Complaint');
const Student = require('../src/models/Student');
const Notification = require('../src/models/Notification');
const feedbackRoutes = require('../src/routes/feedback.routes');
const {
  classifyPotentialCommon,
  buildIncidentKey,
  computeSimilarityScore,
  sanitizeCommunityIssue,
  buildCommunicationTimeline,
  broadcastCommunityIssueEvent,
} = require('../src/services/communityIssues.service');
const {
  createComplaint,
  confirmCommunityIssue,
  withdrawCommunityIssueConfirmation,
  publishComplaintToCommunity,
  getCommunityIssues,
  updateComplaint,
} = require('../src/controllers/complaints.controller');

function stubMethod(target, key, impl) {
  const original = target[key];
  target[key] = impl;
  return () => { target[key] = original; };
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

describe('Community Issues domain service: classification, matching & concurrency keys', () => {
  it('classifies shared hostel problems as potentially common and personal room issues as individual', () => {
    assert.equal(classifyPotentialCommon({ category: 'water', title: 'No water supply', affectedScope: 'floor' }), true);
    assert.equal(classifyPotentialCommon({ category: 'wifi', title: 'Wi-Fi router down', affectedScope: 'common_area' }), true);
    assert.equal(classifyPotentialCommon({ category: 'other', title: 'My roommate borrowed my charger', affectedScope: 'room' }), false);
    assert.equal(classifyPotentialCommon({ category: 'other', title: 'Lift not working on 2nd floor', affectedScope: 'room' }), true);
  });

  it('matches similar complaints across synonyms while keeping different floors and wings strictly separated', () => {
    const existingFloor2 = {
      category: 'water',
      title: 'Water supply interruption on 2nd floor',
      description: 'No water coming in taps since morning on floor 2',
      affectedScope: 'floor',
      affectedFloor: 'Floor 2',
      affectedLocation: 'Block A Floor 2',
      affectedFacility: 'water',
    };

    const similarSameFloor = computeSimilarityScore(existingFloor2, {
      category: 'water',
      title: 'No water in taps on floor 2',
      description: 'Water supply stopped in Block A 2nd floor',
      affectedScope: 'floor',
      affectedFloor: '2nd floor',
      affectedLocation: 'Block A Floor 2',
    });
    assert.equal(similarSameFloor.isLikelyMatch, true, `Expected match, got ${JSON.stringify(similarSameFloor)}`);

    const differentFloor = computeSimilarityScore(existingFloor2, {
      category: 'water',
      title: 'Water supply interruption on 3rd floor',
      description: 'No water coming in taps since morning on floor 3',
      affectedScope: 'floor',
      affectedFloor: 'Floor 3',
      affectedLocation: 'Block A Floor 3',
    });
    assert.equal(differentFloor.isLikelyMatch, false);
    assert.equal(differentFloor.score, 0);

    const differentWing = computeSimilarityScore(existingFloor2, {
      category: 'water',
      title: 'Water supply interruption on 2nd floor',
      description: 'No water in taps on floor 2',
      affectedScope: 'floor',
      affectedFloor: 'Floor 2',
      affectedLocation: 'Block B Floor 2',
    });
    assert.equal(differentWing.isLikelyMatch, false);
    assert.equal(differentWing.score, 0);

    // Same category alone MUST NOT merge unrelated issues
    const unrelatedSameCategory = computeSimilarityScore(
      { category: 'maintenance', title: 'Lift stuck near lobby', description: 'Main elevator door jammed', affectedScope: 'common_area', affectedFacility: 'lift' },
      { category: 'maintenance', title: 'Broken window latch in study room', description: 'Glass window does not close properly', affectedScope: 'common_area', affectedFacility: 'window' }
    );
    assert.equal(unrelatedSameCategory.isLikelyMatch, false);
  });

  it('produces identical incidentKey for same hostel/category/floor/topic and distinct keys for different floors or hostels', () => {
    const orgId = new mongoose.Types.ObjectId();
    const k1 = buildIncidentKey({ organizationId: orgId, hostel: 'MAIN', category: 'water', affectedFloor: 'Floor 2', title: 'No water supply' });
    const k2 = buildIncidentKey({ organizationId: orgId, hostel: 'MAIN', category: 'water', affectedFloor: '2nd floor', title: 'Water supply' });
    const k3 = buildIncidentKey({ organizationId: orgId, hostel: 'MAIN', category: 'water', affectedFloor: 'Floor 3', title: 'No water supply' });
    const k4 = buildIncidentKey({ organizationId: orgId, hostel: 'NORTH', category: 'water', affectedFloor: 'Floor 2', title: 'No water supply' });
    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
    assert.notEqual(k1, k4);
  });

  it('defines unique partial index on incidentKey for active published community issues', () => {
    const indexes = Complaint.schema.indexes();
    const incidentIdx = indexes.find(([spec]) => spec.incidentKey === 1);
    assert.ok(incidentIdx, 'Complaint schema must index incidentKey');
    assert.equal(incidentIdx[1].unique, true);
    assert.equal(incidentIdx[1].partialFilterExpression.visibility, 'community');
    assert.equal(incidentIdx[1].partialFilterExpression.publicationStatus, 'published');
  });
});

describe('Privacy serialization & transparent communication timeline', () => {
  it('enforces reporter privacy consent, hides PII/attachments, and builds full timeline', () => {
    const reporterId = new mongoose.Types.ObjectId();
    const otherResidentId = new mongoose.Types.ObjectId();
    const now = new Date();
    const baseDoc = {
      _id: new mongoose.Types.ObjectId(),
      userId: { _id: reporterId, name: 'Ananya Sharma', email: 'ananya@secret.test', phone: '9999999999' },
      studentId: new mongoose.Types.ObjectId(),
      title: 'Water supply interruption',
      description: 'No water in washrooms on 2nd floor.',
      category: 'water',
      status: 'in_progress',
      affectedScope: 'floor',
      affectedLocation: 'Floor 2 Washrooms',
      affectedFloor: 'Floor 2',
      displayReporterName: false,
      confirmations: [
        { userId: reporterId, source: 'reporter', confirmedAt: now },
        { userId: otherResidentId, source: 'confirm', confirmedAt: now },
      ],
      attachments: [{ fileId: 'ik_secret', filePath: '/private/x.jpg', fileName: 'secret.jpg' }],
      statusHistory: [
        { previousStatus: null, newStatus: 'pending', note: 'Reported', updatedByRole: 'student', updatedAt: now },
        { previousStatus: 'pending', newStatus: 'acknowledged', note: 'Hostel administration acknowledged the issue.', updatedByRole: 'admin', updatedAt: now },
        { previousStatus: 'acknowledged', newStatus: 'in_progress', note: 'Maintenance team is inspecting the supply.', updatedByRole: 'warden', updatedAt: now },
      ],
      adminUpdates: [
        { message: 'Plumber inspecting tank.', authorRole: 'admin', createdAt: now },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const anonView = sanitizeCommunityIssue(baseDoc, { _id: otherResidentId }, { includeDetails: true });
    assert.equal(anonView.reporterDisplayName, 'Resident');
    assert.equal(anonView.affectedResidentCount, 2);
    assert.equal(anonView.hasConfirmed, true);
    assert.equal(anonView.canWithdraw, true);
    assert.equal('attachments' in anonView, false);
    assert.equal('email' in anonView, false);
    assert.equal('phone' in anonView, false);
    assert.equal(JSON.stringify(anonView).includes('ananya@secret.test'), false);
    assert.equal(JSON.stringify(anonView).includes('9999999999'), false);
    assert.equal(anonView.statusHistory[1].updatedByLabel, 'Administration');
    assert.equal(anonView.timeline[0].title, 'Issue reported');
    assert.equal(anonView.timeline[1].title, 'Administration acknowledged');
    assert.equal(anonView.timeline[2].title, 'Maintenance in progress');
    assert.equal(anonView.timeline[3].title, 'Issue resolved');
    assert.equal(anonView.timeline[3].status, 'pending');

    // With explicit consent, expose FIRST NAME ONLY
    const consentView = sanitizeCommunityIssue({ ...baseDoc, displayReporterName: true }, { _id: otherResidentId });
    assert.equal(consentView.reporterDisplayName, 'Ananya');
  });
});

describe('Route ordering, confirmation idempotence, concurrent publish & multi-tenancy', () => {
  it('registers /complaints/community/* routes strictly before /complaints/:id routes', () => {
    const paths = feedbackRoutes.stack
      .filter((l) => l.route)
      .map((l) => l.route.path);
    const firstCommunity = paths.indexOf('/complaints/community/summary');
    const firstParam = paths.findIndex((p) => p.includes('/complaints/:id'));
    assert.ok(firstCommunity >= 0, 'community summary route must exist');
    assert.ok(firstCommunity < firstParam, 'community routes must precede /:id routes');
  });

  it('student complaint creation never auto-publishes and blocks likely duplicates with 409', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const hostelId = new mongoose.Types.ObjectId();
    const studentUserId = new mongoose.Types.ObjectId();
    const existingIssueId = new mongoose.Types.ObjectId();
    let createdDoc = null;

    const r1 = stubMethod(Student, 'findOne', () => ({
      select: () => ({ lean: async () => ({ _id: new mongoose.Types.ObjectId(), organizationId: orgId, hostelId, hostel: 'MAIN' }) }),
    }));
    const r2 = stubMethod(Complaint, 'find', () => ({
      select: () => ({
        populate: () => ({
          sort: () => ({
            limit: () => ({
              lean: async () => [
                {
                  _id: existingIssueId,
                  userId: { _id: new mongoose.Types.ObjectId(), name: 'Priya' },
                  title: 'Wi-Fi down on 2nd floor',
                  description: 'No internet connection on floor 2 router since morning',
                  category: 'wifi',
                  status: 'acknowledged',
                  affectedScope: 'floor',
                  affectedFloor: 'Floor 2',
                  displayReporterName: false,
                  confirmations: [{ userId: new mongoose.Types.ObjectId(), source: 'reporter' }],
                },
              ],
            }),
          }),
        }),
      }),
    }));
    const r3 = stubMethod(Complaint, 'create', async (doc) => {
      createdDoc = doc;
      return { ...doc, _id: new mongoose.Types.ObjectId(), toObject: () => ({ ...doc, _id: new mongoose.Types.ObjectId() }) };
    });

    try {
      const dupReq = {
        body: {
          title: 'Internet not working on 2nd floor',
          description: 'Wi-Fi router is down on floor 2',
          category: 'wifi',
          affectedScope: 'floor',
          affectedFloor: 'Floor 2',
        },
        organizationId: orgId,
        tenant: { organizationId: orgId, isSuperAdmin: false },
        user: { _id: studentUserId, role: 'student', name: 'Meera' },
      };
      const dupRes = createMockRes();
      await createComplaint(dupReq, dupRes);
      assert.equal(dupRes.statusCode, 409);
      assert.equal(dupRes.body.code, 'POTENTIAL_DUPLICATE_FOUND');
      assert.equal(createdDoc, null);

      // Submitting separate unrelated issue succeeds and stays PRIVATE/individual!
      const sepReq = { ...dupReq, body: { ...dupReq.body, forceSeparate: true } };
      const sepRes = createMockRes();
      await createComplaint(sepReq, sepRes);
      assert.equal(sepRes.statusCode, 201);
      assert.equal(createdDoc.visibility, 'individual');
      assert.equal(createdDoc.publicationStatus, 'pending_review');
    } finally {
      r1(); r2(); r3();
    }
  });

  it('prevents duplicate confirmations and blocks original reporter from withdrawing', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const hostelId = new mongoose.Types.ObjectId();
    const reporterId = new mongoose.Types.ObjectId();
    const residentId = new mongoose.Types.ObjectId();
    const issueId = new mongoose.Types.ObjectId();

    const rStudent = stubMethod(Student, 'findOne', () => ({
      select: () => ({ lean: async () => ({ _id: new mongoose.Types.ObjectId(), organizationId: orgId, hostelId, hostel: 'MAIN' }) }),
    }));
    const rUpdateNull = stubMethod(Complaint, 'findOneAndUpdate', () => ({
      populate: () => ({ lean: async () => null }),
    }));
    const rFindExisting = stubMethod(Complaint, 'findOne', () => ({
      populate: () => ({
        lean: async () => ({
          _id: issueId,
          organizationId: orgId,
          hostelId,
          hostel: 'MAIN',
          userId: { _id: reporterId, name: 'Ananya' },
          status: 'pending',
          visibility: 'community',
          publicationStatus: 'published',
          confirmations: [
            { userId: reporterId, source: 'reporter' },
            { userId: residentId, source: 'confirm' },
          ],
          confirmationCount: 2,
        }),
      }),
    }));

    try {
      const resAlready = createMockRes();
      await confirmCommunityIssue(
        { params: { id: issueId.toString() }, body: {}, user: { _id: residentId, role: 'student' }, organizationId: orgId, tenant: { organizationId: orgId } },
        resAlready
      );
      assert.equal(resAlready.statusCode, 200);
      assert.equal(resAlready.body.alreadyConfirmed, true);
      assert.equal(resAlready.body.data.affectedResidentCount, 2);

      const resWithdrawReporter = createMockRes();
      await withdrawCommunityIssueConfirmation(
        { params: { id: issueId.toString() }, query: {}, user: { _id: reporterId, role: 'student' }, organizationId: orgId, tenant: { organizationId: orgId } },
        resWithdrawReporter
      );
      assert.equal(resWithdrawReporter.statusCode, 400);
    } finally {
      rStudent(); rUpdateNull(); rFindExisting();
    }
  });

  it('handles concurrent publish E11000 cleanly by linking to the winning active community issue', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const hostelId = new mongoose.Types.ObjectId();
    const srcId = new mongoose.Types.ObjectId();
    const winId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();

    const rFindOne = stubMethod(Complaint, 'findOne', (q) => ({
      lean: async () => {
        if (q._id) return { _id: srcId, organizationId: orgId, hostelId, hostel: 'MAIN', userId: new mongoose.Types.ObjectId(), title: 'No water', description: 'Floor 2', category: 'water', status: 'pending', affectedScope: 'floor', affectedFloor: 'Floor 2' };
        return { _id: winId, organizationId: orgId, hostelId, hostel: 'MAIN', title: 'No water', status: 'pending', confirmations: [], confirmationCount: 1 };
      },
    }));
    const rFindById = stubMethod(Complaint, 'findById', () => ({ lean: async () => ({ _id: winId, organizationId: orgId, hostel: 'MAIN', confirmations: [{}, {}], confirmationCount: 2 }) }));
    const rFindByIdAndUpdate = stubMethod(Complaint, 'findByIdAndUpdate', async () => ({}));
    const rFindOneAndUpdate = stubMethod(Complaint, 'findOneAndUpdate', (q) => {
      if (q._id && String(q._id) === String(srcId)) {
        return {
          populate: () => ({
            lean: async () => {
              const err = new Error('duplicate key');
              err.code = 11000;
              throw err;
            },
          }),
        };
      }
      return { _id: winId, confirmations: [{}, {}], confirmationCount: 2 };
    });

    try {
      const req = {
        params: { id: srcId.toString() },
        body: { category: 'water', affectedScope: 'floor', affectedFloor: 'Floor 2' },
        organizationId: orgId,
        tenant: { organizationId: orgId, isSuperAdmin: false, hostelAccess: ['all'] },
        user: { _id: adminId, role: 'admin', name: 'Admin' },
        io: null,
      };
      const res = createMockRes();
      await publishComplaintToCommunity(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.linkedToExisting, true);
      assert.equal(String(res.body.canonicalComplaintId), String(winId));
    } finally {
      rFindOne(); rFindById(); rFindByIdAndUpdate(); rFindOneAndUpdate();
    }
  });

  it('scopes community issues query strictly to the student hostel and emits PII-free socket events', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const hostelA = new mongoose.Types.ObjectId();
    let capturedQuery = null;

    const rStudent = stubMethod(Student, 'findOne', () => ({
      select: () => ({ lean: async () => ({ _id: new mongoose.Types.ObjectId(), organizationId: orgId, hostelId: hostelA, hostel: 'HOSTEL_A' }) }),
    }));
    const rCount = stubMethod(Complaint, 'countDocuments', async (q) => { capturedQuery = q; return 0; });
    const rFind = stubMethod(Complaint, 'find', () => ({
      select: () => ({
        populate: () => ({
          sort: () => ({
            skip: () => ({
              limit: () => ({ lean: async () => [] }),
            }),
          }),
        }),
      }),
    }));

    try {
      const res = createMockRes();
      await getCommunityIssues(
        { query: { hostel: 'HOSTEL_B', status: 'all' }, user: { _id: new mongoose.Types.ObjectId(), role: 'student' }, organizationId: orgId, tenant: { organizationId: orgId } },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(capturedQuery.visibility, 'community');
      assert.equal(capturedQuery.publicationStatus, 'published');
      assert.equal(String(capturedQuery.organizationId), String(orgId));
      // Student query ignores spoofed ?hostel=HOSTEL_B and locks to HOSTEL_A!
      assert.ok(JSON.stringify(capturedQuery).includes('HOSTEL_A'));
      assert.equal(JSON.stringify(capturedQuery).includes('HOSTEL_B'), false);
    } finally {
      rStudent(); rCount(); rFind();
    }

    const emitted = [];
    const mockIo = {
      to: (room) => ({ emit: (event, payload) => emitted.push({ room, event, payload }) }),
    };
    await broadcastCommunityIssueEvent({
      io: mockIo,
      issue: {
        _id: new mongoose.Types.ObjectId(),
        organizationId: orgId,
        hostelId: hostelA,
        hostel: 'HOSTEL_A',
        status: 'in_progress',
        category: 'water',
        confirmations: [{ userId: new mongoose.Types.ObjectId() }],
        latestAdminUpdate: 'Team on the way',
      },
      eventType: 'status_in_progress',
      notifyResidents: false,
    });
    assert.ok(emitted.some((e) => e.room === 'hostel:HOSTEL_A' && e.event === 'community-issue:updated'));
    assert.equal(JSON.stringify(emitted).includes('email'), false);
  });

  it('reopening a resolved community issue increments reopenCount and restores incidentKey', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const cmpId = new mongoose.Types.ObjectId();
    let capturedUpdate = null;

    const r1 = stubMethod(Complaint, 'findOne', () => ({
      lean: async () => ({
        _id: cmpId,
        organizationId: orgId,
        hostel: 'MAIN',
        status: 'resolved',
        visibility: 'community',
        publicationStatus: 'published',
        category: 'water',
        affectedFloor: 'Floor 2',
        title: 'Water outage',
        reopenCount: 0,
        attachments: [],
      }),
    }));
    const r2 = stubMethod(Complaint, 'findOneAndUpdate', async (_q, upd) => {
      capturedUpdate = upd;
      return { _id: cmpId, ...upd, visibility: 'individual' };
    });

    try {
      const res = createMockRes();
      await updateComplaint(
        {
          params: { id: cmpId.toString() },
          body: { status: 'reopened', statusNote: 'Issue returned this morning' },
          organizationId: orgId,
          tenant: { organizationId: orgId, isSuperAdmin: false, hostelAccess: ['all'] },
          user: { _id: new mongoose.Types.ObjectId(), role: 'warden', name: 'Riya' },
          io: null,
        },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(capturedUpdate.status, 'reopened');
      assert.equal(capturedUpdate.reopenCount, 1);
      assert.ok(typeof capturedUpdate.incidentKey === 'string' && capturedUpdate.incidentKey.length > 0);
      assert.equal(capturedUpdate.$push.statusHistory.previousStatus, 'resolved');
      assert.equal(capturedUpdate.$push.statusHistory.newStatus, 'reopened');
    } finally {
      r1(); r2();
    }
  });
});
