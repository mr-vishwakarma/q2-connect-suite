const mongoose = require('mongoose');
const Complaint = require('../models/Complaint');
const Student = require('../models/Student');
const { assertHostelAccess, getScopedHostelFilter } = require('../utils/assertHostelAccess');
const {
  validateComplaintFilesBatch,
  uploadComplaintMediaFiles,
  getSignedComplaintMediaUrl,
  purgeComplaintMedia,
  cleanupTempFiles,
  SIGNED_URL_TTL_SECONDS,
} = require('../services/complaintMedia.service');

function applyScopedHostelQuery(query, req) {
  const scope = getScopedHostelFilter(req);
  if (!scope) return;
  const conds = [];
  if (scope.codes.length > 0) conds.push({ hostel: { $in: scope.codes } });
  if (scope.objectIds.length > 0) conds.push({ hostelId: { $in: scope.objectIds } });
  if (conds.length === 1) {
    Object.assign(query, conds[0]);
  } else if (conds.length > 1) {
    query.$and = query.$and || [];
    query.$and.push({ $or: conds });
  } else {
    query._id = { $in: [] };
  }
}

const STUDENT_LIST_PROJECTION = '_id title description status adminReply hostel hostelId attachments.mediaId attachments.fileName attachments.mimeType attachments.fileType attachments.size attachments.uploadedAt mediaCleanedAt mediaPurgedCount createdAt updatedAt';
const ADMIN_LIST_PROJECTION = '_id userId studentId organizationId hostelId hostel title description status adminReply attachments.mediaId attachments.fileName attachments.mimeType attachments.fileType attachments.size attachments.uploadedAt mediaCleanedAt mediaPurgedCount createdAt updatedAt';

const getComplaints = async (req, res) => {
  try {
    const { hostel, status, studentId, search, from, to, page = 1, limit = 15 } = req.query;
    const query = {};

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin) {
      query.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      query.organizationId = orgId;
    }

    const isStudent = req.user.role === 'student';
    if (isStudent) {
      query.userId = req.user._id;
    } else {
      if (studentId) {
        if (!mongoose.Types.ObjectId.isValid(studentId)) {
          return res.status(400).json({ success: false, code: 'INVALID_ID', message: 'Invalid studentId format' });
        }
        const targetStudent = await Student.findOne({
          _id: studentId,
          ...(!isSuperAdmin ? { organizationId: orgId || new mongoose.Types.ObjectId() } : (orgId ? { organizationId: orgId } : {})),
        })
          .select('_id userId hostel hostelId')
          .lean();
        if (!targetStudent) {
          return res.status(404).json({ success: false, message: 'Student not found in your organization' });
        }
        if (!isSuperAdmin && !assertHostelAccess(req, targetStudent)) {
          return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
        }
        query.$and = query.$and || [];
        query.$and.push({ $or: [{ studentId: targetStudent._id }, { userId: targetStudent.userId }] });
      }
      if (hostel && hostel !== 'All') {
        if (!isSuperAdmin && !assertHostelAccess(req, hostel)) {
          return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
        }
        query.hostel = hostel;
      } else if (!isSuperAdmin) {
        applyScopedHostelQuery(query, req);
      }
    }

    if (status && status !== 'all') {
      query.status = status;
    }

    if (from || to) {
      query.createdAt = {};
      if (from) {
        const fromDate = new Date(from);
        if (!isNaN(fromDate.getTime())) query.createdAt.$gte = fromDate;
      }
      if (to) {
        const toDate = new Date(to);
        if (!isNaN(toDate.getTime())) query.createdAt.$lte = toDate;
      }
      if (Object.keys(query.createdAt).length === 0) delete query.createdAt;
    }

    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      query.$or = [{ title: regex }, { description: regex }];
    }

    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const limitAmount = Math.min(Math.max(parseInt(limit, 10) || 15, 1), 100);
    const skip = (pageNum - 1) * limitAmount;

    let findQuery = Complaint.find(query)
      .select(isStudent ? STUDENT_LIST_PROJECTION : ADMIN_LIST_PROJECTION)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limitAmount);

    // Avoid unnecessary populate joins on student self-queries
    if (!isStudent) {
      findQuery = findQuery
        .populate('userId', 'name username')
        .populate('studentId', 'name roomNo');
    }

    const [total, complaints] = await Promise.all([
      Complaint.countDocuments(query),
      findQuery.lean(),
    ]);

    const totalPages = Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1);

    return res.status(200).json({
      success: true,
      data: complaints,
      total,
      page: pageNum,
      totalPages,
      limit: limitAmount,
      hasNextPage: pageNum < totalPages,
      hasPrevPage: pageNum > 1,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const createComplaint = async (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  try {
    const { title, description } = req.body;
    if (!title || !description) {
      return res.status(400).json({ success: false, message: 'title and description are required' });
    }

    const validation = validateComplaintFilesBatch(files);
    if (!validation.valid) {
      return res.status(validation.status || 400).json({ success: false, message: validation.message });
    }

    const student = await Student.findOne({ userId: req.user._id })
      .select('_id organizationId hostelId hostel')
      .lean();
    const orgId = req.organizationId || req.tenant?.organizationId || student?.organizationId || null;
    const hostelId = student?.hostelId || req.user.activeHostelId || null;

    const complaint = await Complaint.create({
      userId: req.user._id,
      studentId: student?._id,
      organizationId: orgId,
      hostelId,
      hostel: student?.hostel || 'Q2',
      title: String(title).trim(),
      description: String(description).trim(),
      attachments: [],
    });

    if (validation.validated.length > 0) {
      try {
        const uploaded = await uploadComplaintMediaFiles(validation.validated, {
          organizationId: orgId,
          hostelId,
          userId: req.user._id,
          complaintId: complaint._id,
        });
        complaint.attachments = uploaded;
        await complaint.save();
      } catch (uploadErr) {
        // Keep complaint created even if optional media fails; report cleanly
        console.error('[Complaints] Optional media upload failed:', uploadErr?.message);
        return res.status(201).json({
          success: true,
          data: complaint,
          mediaWarning: 'Complaint submitted, but attaching media failed. Please try again later.',
        });
      }
    }

    const safeData = complaint.toObject ? complaint.toObject() : complaint;
    if (Array.isArray(safeData.attachments)) {
      safeData.attachments = safeData.attachments.map(({ mediaId, fileName, mimeType, fileType, size, uploadedAt }) => ({
        mediaId,
        fileName,
        mimeType,
        fileType,
        size,
        uploadedAt,
      }));
    }

    return res.status(201).json({ success: true, data: safeData });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    cleanupTempFiles(files);
  }
};

const getComplaintAttachmentUrl = async (req, res) => {
  try {
    const { id, mediaId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(mediaId)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint or attachment ID' });
    }

    const complaint = await Complaint.findById(id)
      .select('_id organizationId hostelId hostel userId status attachments mediaCleanedAt')
      .lean();
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin);
    if (!isSuperAdmin && String(complaint.organizationId || '') !== String(orgId || '')) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    if (req.user.role === 'student') {
      if (String(complaint.userId) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }
    } else if (!isSuperAdmin && !assertHostelAccess(req, complaint)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const attachment = (complaint.attachments || []).find(
      (a) => String(a.mediaId) === String(mediaId)
    );
    if (!attachment) {
      return res.status(404).json({
        success: false,
        message: complaint.mediaCleanedAt
          ? 'Media was automatically deleted after this complaint was resolved.'
          : 'Attachment not found',
      });
    }

    const signedUrl = getSignedComplaintMediaUrl(attachment.filePath, SIGNED_URL_TTL_SECONDS);
    if (!signedUrl) {
      return res.status(503).json({
        success: false,
        message: 'Media storage is not configured in this environment.',
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        url: signedUrl,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        fileType: attachment.fileType,
        size: attachment.size,
        expiresIn: SIGNED_URL_TTL_SECONDS,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updateComplaint = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint ID' });
    }
    const { status, adminReply } = req.body;
    const updateData = {};
    if (status) updateData.status = status;
    if (adminReply !== undefined) updateData.adminReply = adminReply;

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const complaintQuery = { _id: req.params.id };
    if (!isSuperAdmin) {
      complaintQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      complaintQuery.organizationId = orgId;
    }

    const existingComplaint = await Complaint.findOne(complaintQuery).lean();
    if (!existingComplaint) return res.status(404).json({ success: false, message: 'Complaint not found' });
    if (!isSuperAdmin && !assertHostelAccess(req, existingComplaint)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    let mediaCleanup = { purgedCount: 0, pendingDeleteCount: 0, cleanedAt: null };
    if (status === 'resolved' && Array.isArray(existingComplaint.attachments) && existingComplaint.attachments.length > 0) {
      mediaCleanup = await purgeComplaintMedia(existingComplaint);
      updateData.attachments = [];
      updateData.mediaCleanedAt = mediaCleanup.cleanedAt || new Date();
      updateData.mediaPurgedCount =
        (existingComplaint.mediaPurgedCount || 0) +
        mediaCleanup.purgedCount +
        mediaCleanup.pendingDeleteCount;
    }

    const complaint = await Complaint.findOneAndUpdate(
      complaintQuery,
      updateData,
      { new: true, runValidators: true }
    );
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found' });
    return res.status(200).json({
      success: true,
      data: complaint,
      mediaPurgedCount: mediaCleanup.purgedCount,
      mediaPendingDeleteCount: mediaCleanup.pendingDeleteCount,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getComplaints, createComplaint, updateComplaint, getComplaintAttachmentUrl };
