const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');

const Complaint = require('../src/models/Complaint');
const MediaMetadata = require('../src/models/MediaMetadata');
const {
  detectComplaintMediaMime,
  validateComplaintFilesBatch,
  purgeComplaintMedia,
} = require('../src/services/complaintMedia.service');
const { updateComplaint, getComplaintAttachmentUrl } = require('../src/controllers/complaints.controller');

function writeTemp(bytes, ext) {
  const filePath = path.join(os.tmpdir(), `cmp_test_${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`);
  fs.writeFileSync(filePath, bytes);
  return filePath;
}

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

describe('Complaint Media Upload & Auto-Delete on Resolution', () => {
  test('detectComplaintMediaMime validates real JPEG, PNG, WebP, MP4, WebM headers and rejects spoofed files', () => {
    const tmpFiles = [];
    try {
      const jpg = writeTemp(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), '.jpg');
      const png = writeTemp(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]), '.png');
      const webp = writeTemp(Buffer.from('RIFF\x00\x00\x00\x00WEBP'), '.webp');
      const mp4 = writeTemp(Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]), '.mp4');
      const webm = writeTemp(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00]), '.webm');
      const spoof = writeTemp(Buffer.from('<script>alert(1)</script>'), '.jpg');
      tmpFiles.push(jpg, png, webp, mp4, webm, spoof);

      assert.equal(detectComplaintMediaMime(jpg), 'image/jpeg');
      assert.equal(detectComplaintMediaMime(png), 'image/png');
      assert.equal(detectComplaintMediaMime(webp), 'image/webp');
      assert.equal(detectComplaintMediaMime(mp4), 'video/mp4');
      assert.equal(detectComplaintMediaMime(webm), 'video/webm');
      assert.equal(detectComplaintMediaMime(spoof), null);

      const resSpoof = validateComplaintFilesBatch([{ path: spoof, originalname: 'fake.jpg', mimetype: 'image/jpeg', size: 25 }]);
      assert.equal(resSpoof.valid, false);
      assert.equal(resSpoof.status, 415);

      const resTwoVideos = validateComplaintFilesBatch([
        { path: mp4, originalname: 'a.mp4', mimetype: 'video/mp4', size: 100 },
        { path: webm, originalname: 'b.webm', mimetype: 'video/webm', size: 100 },
      ]);
      assert.equal(resTwoVideos.valid, false);
      assert.equal(resTwoVideos.status, 400);
    } finally {
      tmpFiles.forEach((f) => { try { fs.unlinkSync(f); } catch {} });
    }
  });

  test('purgeComplaintMedia deletes remote files and marks MediaMetadata DELETED (or PENDING_DELETE on error)', async () => {
    const updates = [];
    const deletedIds = [];
    const r = stubMethod(MediaMetadata, 'updateOne', async (filter, update) => {
      updates.push({ filter, update });
      return { modifiedCount: 1 };
    });

    try {
      const m1 = new mongoose.Types.ObjectId();
      const m2 = new mongoose.Types.ObjectId();
      const result = await purgeComplaintMedia(
        {
          attachments: [
            { mediaId: m1, fileId: 'file_ok_1' },
            { mediaId: m2, fileId: 'file_fail_2' },
          ],
        },
        {
          deleteFileFn: async (id) => {
            deletedIds.push(id);
            if (id === 'file_fail_2') throw new Error('ImageKit temporary outage');
          },
        }
      );

      assert.deepEqual(deletedIds, ['file_ok_1', 'file_fail_2']);
      assert.equal(result.purgedCount, 1);
      assert.equal(result.pendingDeleteCount, 1);
      assert.equal(updates[0].update.$set.status, 'DELETED');
      assert.equal(updates[1].update.$set.status, 'PENDING_DELETE');
    } finally {
      r();
    }
  });

  test('updateComplaint automatically clears attachments and marks mediaCleanedAt when status becomes resolved', async () => {
    const orgId = new mongoose.Types.ObjectId();
    const cmpId = new mongoose.Types.ObjectId();
    const mediaId = new mongoose.Types.ObjectId();
    let savedUpdate = null;

    const r1 = stubMethod(Complaint, 'findOne', () => ({
      lean: async () => ({
        _id: cmpId,
        organizationId: orgId,
        hostel: 'MAIN',
        status: 'in_progress',
        mediaPurgedCount: 0,
        attachments: [{ mediaId, fileId: 'mock_cmp_123', filePath: '/q2-connect/orgs/x/complaints/y/a.jpg', fileName: 'a.jpg' }],
      }),
    }));
    const r2 = stubMethod(Complaint, 'findOneAndUpdate', async (_q, update) => {
      savedUpdate = update;
      return { _id: cmpId, ...update };
    });
    const r3 = stubMethod(MediaMetadata, 'updateOne', async () => ({ modifiedCount: 1 }));

    try {
      const req = {
        params: { id: cmpId.toString() },
        body: { status: 'resolved' },
        organizationId: orgId,
        tenant: { organizationId: orgId, isSuperAdmin: false, hostelAccess: ['all'] },
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin', isSuperAdmin: false },
      };
      const res = createMockRes();
      await updateComplaint(req, res);

      assert.equal(res.statusCode, 200);
      assert.deepEqual(savedUpdate.attachments, []);
      assert.ok(savedUpdate.mediaCleanedAt instanceof Date);
      assert.equal(savedUpdate.mediaPurgedCount, 1);
      assert.equal(res.body.mediaPurgedCount, 1);
    } finally {
      r1(); r2(); r3();
    }
  });

  test('getComplaintAttachmentUrl rejects cross-tenant requests with 403', async () => {
    const orgA = new mongoose.Types.ObjectId();
    const orgB = new mongoose.Types.ObjectId();
    const cmpId = new mongoose.Types.ObjectId();
    const mediaId = new mongoose.Types.ObjectId();

    const r = stubMethod(Complaint, 'findById', () => ({
      select: () => ({
        lean: async () => ({
          _id: cmpId,
          organizationId: orgB,
          hostel: 'MAIN',
          userId: new mongoose.Types.ObjectId(),
          attachments: [{ mediaId, filePath: '/x/y.jpg', fileName: 'y.jpg' }],
        }),
      }),
    }));

    try {
      const req = {
        params: { id: cmpId.toString(), mediaId: mediaId.toString() },
        organizationId: orgA,
        tenant: { organizationId: orgA, isSuperAdmin: false },
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin', isSuperAdmin: false },
      };
      const res = createMockRes();
      await getComplaintAttachmentUrl(req, res);
      assert.equal(res.statusCode, 403);
    } finally {
      r();
    }
  });
});
