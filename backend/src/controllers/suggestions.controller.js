const mongoose = require('mongoose');
const Suggestion = require('../models/Suggestion');
const Student = require('../models/Student');

const STUDENT_LIST_PROJECTION = '_id title description status adminReply hostel hostelId createdAt updatedAt';
const ADMIN_LIST_PROJECTION = '_id userId studentId organizationId hostelId hostel title description status adminReply createdAt updatedAt';

const getSuggestions = async (req, res) => {
  try {
    const { hostel, status, search, from, to, page = 1, limit = 15 } = req.query;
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
      if (hostel && hostel !== 'All') {
        query.hostel = hostel;
      } else if (req.tenant?.hostelAccess && !req.tenant.hostelAccess.includes('all') && !isSuperAdmin) {
        query.hostel = { $in: req.tenant.hostelAccess };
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

    let findQuery = Suggestion.find(query)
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

    const [total, suggestions] = await Promise.all([
      Suggestion.countDocuments(query),
      findQuery.lean(),
    ]);

    const totalPages = Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1);

    return res.status(200).json({
      success: true,
      data: suggestions,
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

const createSuggestion = async (req, res) => {
  try {
    const { title, description } = req.body;
    if (!title || !description) {
      return res.status(400).json({ success: false, message: 'title and description are required' });
    }
    const student = await Student.findOne({ userId: req.user._id })
      .select('_id organizationId hostelId hostel')
      .lean();
    const orgId = req.organizationId || req.tenant?.organizationId || student?.organizationId || null;

    const suggestion = await Suggestion.create({
      userId: req.user._id,
      studentId: student?._id,
      organizationId: orgId,
      hostelId: student?.hostelId || req.user.activeHostelId || null,
      hostel: student?.hostel || 'Q2',
      title: String(title).trim(),
      description: String(description).trim(),
    });
    return res.status(201).json({ success: true, data: suggestion });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updateSuggestion = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid suggestion ID' });
    }
    const { status, adminReply } = req.body;
    const updateData = {};
    if (status) updateData.status = status;
    if (adminReply !== undefined) updateData.adminReply = adminReply;

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const suggestionQuery = { _id: req.params.id };
    if (!isSuperAdmin) {
      suggestionQuery.organizationId = orgId || new mongoose.Types.ObjectId();
      if (req.tenant?.hostelAccess && !req.tenant.hostelAccess.includes('all')) {
        suggestionQuery.hostel = { $in: req.tenant.hostelAccess };
      }
    } else if (orgId) {
      suggestionQuery.organizationId = orgId;
    }

    const suggestion = await Suggestion.findOneAndUpdate(
      suggestionQuery,
      updateData,
      { new: true, runValidators: true }
    );
    if (!suggestion) return res.status(404).json({ success: false, message: 'Suggestion not found in your organization' });
    return res.status(200).json({ success: true, data: suggestion });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getSuggestions, createSuggestion, updateSuggestion };
