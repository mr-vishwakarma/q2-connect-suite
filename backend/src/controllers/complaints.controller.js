const mongoose = require('mongoose');
const Complaint = require('../models/Complaint');
const Student = require('../models/Student');
const { assertHostelAccess, getScopedHostelFilter } = require('../utils/assertHostelAccess');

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

const STUDENT_LIST_PROJECTION = '_id title description status adminReply hostel hostelId createdAt updatedAt';
const ADMIN_LIST_PROJECTION = '_id userId studentId organizationId hostelId hostel title description status adminReply createdAt updatedAt';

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
  try {
    const { title, description } = req.body;
    if (!title || !description) {
      return res.status(400).json({ success: false, message: 'title and description are required' });
    }
    const student = await Student.findOne({ userId: req.user._id })
      .select('_id organizationId hostelId hostel')
      .lean();
    const orgId = req.organizationId || req.tenant?.organizationId || student?.organizationId || null;

    const complaint = await Complaint.create({
      userId: req.user._id,
      studentId: student?._id,
      organizationId: orgId,
      hostelId: student?.hostelId || req.user.activeHostelId || null,
      hostel: student?.hostel || 'Q2',
      title: String(title).trim(),
      description: String(description).trim(),
    });
    return res.status(201).json({ success: true, data: complaint });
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

    const complaint = await Complaint.findOneAndUpdate(
      complaintQuery,
      updateData,
      { new: true, runValidators: true }
    );
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found' });
    return res.status(200).json({ success: true, data: complaint });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getComplaints, createComplaint, updateComplaint };
