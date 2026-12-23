const mongoose = require('mongoose');
const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const { assertHostelAccess, getScopedHostelFilter } = require('../utils/assertHostelAccess');

const getAttendance = async (req, res) => {
  try {
    const { userId, hostel, startDate, endDate, date, page = 1, limit = 50 } = req.query;
    const query = {};

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    // Enforce Tenant Scoping (fail closed)
    if (!isSuperAdmin) {
      if (!orgId) {
        return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
      }
      query.organizationId = orgId;
    } else if (orgId) {
      query.organizationId = orgId;
    }

    if (req.user.role === 'student') {
      query.userId = req.user._id;
    } else {
      if (userId) query.userId = userId;
      if (hostel && hostel !== 'All') {
        if (!isSuperAdmin && !assertHostelAccess(req, hostel)) {
          return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
        }
        query.hostel = hostel;
      } else if (!isSuperAdmin) {
        const scope = getScopedHostelFilter(req);
        if (scope) {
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
      }
    }

    if (date) {
      query.date = new Date(date);
    } else if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate);
    }

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const limitAmount = Math.min(Math.max(parseInt(limit) || 50, 1), 100);
    const skip = (pageNum - 1) * limitAmount;

    const [total, records] = await Promise.all([
      Attendance.countDocuments(query),
      Attendance.find(query)
        .populate('userId', 'name username')
        .sort({ date: -1, _id: -1 })
        .skip(skip)
        .limit(limitAmount)
        .lean()
    ]);

    return res.status(200).json({ 
      success: true, 
      count: records.length,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1),
      limit: limitAmount,
      data: records 
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const markAttendance = async (req, res) => {
  try {
    const { userId, studentId, hostel, date, status } = req.body;
    if (!userId || !date || !status) {
      return res.status(400).json({ success: false, message: 'userId, date, status are required' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    // Verify student belongs to this organization (fail closed)
    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }
    const studentQuery = { userId };
    if (!isSuperAdmin) {
      studentQuery.organizationId = orgId;
    } else if (orgId) {
      studentQuery.organizationId = orgId;
    }

    const student = await Student.findOne(studentQuery);
    if (!student && !isSuperAdmin) {
      return res.status(404).json({ success: false, message: 'Student not found in your organization' });
    }

    if (!isSuperAdmin && !assertHostelAccess(req, student || { hostel })) {
      return res.status(403).json({ success: false, message: 'Access denied for this branch student' });
    }

    const targetOrgId = student?.organizationId || orgId || null;
    const targetHostelId = student?.hostelId || null;
    const targetHostel = student?.hostel || hostel || 'Q2';

    const filter = { userId, date: new Date(date) };
    if (targetOrgId) filter.organizationId = targetOrgId;

    const record = await Attendance.findOneAndUpdate(
      filter,
      {
        $set: {
          userId,
          studentId: student?._id || studentId,
          organizationId: targetOrgId,
          hostelId: targetHostelId,
          hostel: targetHostel,
          date: new Date(date),
          status
        }
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({ success: true, data: record });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updateAttendance = async (req, res) => {
  try {
    const { status } = req.body;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }

    const filter = { _id: req.params.id };
    if (!isSuperAdmin) {
      filter.organizationId = orgId;
    } else if (orgId) {
      filter.organizationId = orgId;
    }

    const existingRecord = await Attendance.findOne(filter);
    if (!existingRecord) {
      return res.status(404).json({ success: false, message: 'Attendance record not found in your organization' });
    }
    if (!isSuperAdmin && !assertHostelAccess(req, existingRecord)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    existingRecord.status = status;
    await existingRecord.save();
    return res.status(200).json({ success: true, data: existingRecord });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const VALID_ATTENDANCE_STATUSES = new Set(['present', 'absent', 'mess_off']);

const bulkMarkAttendance = async (req, res) => {
  try {
    const { records } = req.body || {};
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, message: 'records array is required and must be non-empty' });
    }
    if (records.length > 500) {
      return res.status(400).json({ success: false, message: 'Maximum 500 attendance records per batch request' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }

    const userIds = [];
    for (const r of records) {
      if (!r || !r.userId || !r.date || !r.status) {
        return res.status(400).json({ success: false, message: 'Each record requires userId, date, and status' });
      }
      if (!VALID_ATTENDANCE_STATUSES.has(r.status)) {
        return res.status(400).json({ success: false, message: `Invalid attendance status '${r.status}'` });
      }
      if (!mongoose.Types.ObjectId.isValid(r.userId)) {
        return res.status(400).json({ success: false, message: `Invalid userId '${r.userId}'` });
      }
      const parsedDate = new Date(r.date);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ success: false, message: `Invalid date '${r.date}'` });
      }
      userIds.push(new mongoose.Types.ObjectId(String(r.userId)));
    }

    const studentQuery = { userId: { $in: userIds } };
    if (!isSuperAdmin) {
      studentQuery.organizationId = orgId;
    } else if (orgId) {
      studentQuery.organizationId = orgId;
    }

    const students = await Student.find(studentQuery)
      .select('_id userId organizationId hostelId hostel')
      .lean();
    const studentByUserId = new Map(students.map((s) => [String(s.userId), s]));

    const bulkOps = [];
    let skippedCount = 0;

    for (const r of records) {
      const student = studentByUserId.get(String(r.userId));
      if (!student) {
        if (!isSuperAdmin) {
          return res.status(404).json({
            success: false,
            message: `Student for userId '${r.userId}' not found in your organization`,
          });
        }
        skippedCount++;
        continue;
      }

      if (!isSuperAdmin && !assertHostelAccess(req, student)) {
        return res.status(403).json({
          success: false,
          message: 'Access denied for one or more students outside your assigned hostel branch',
        });
      }

      const targetDate = new Date(r.date);
      const targetOrgId = student.organizationId || orgId || null;
      const filter = { userId: student.userId, date: targetDate };
      if (targetOrgId) filter.organizationId = targetOrgId;

      bulkOps.push({
        updateOne: {
          filter,
          update: {
            $set: {
              userId: student.userId,
              studentId: student._id,
              organizationId: targetOrgId,
              hostelId: student.hostelId || null,
              hostel: student.hostel || r.hostel || 'Q2',
              date: targetDate,
              status: r.status,
            },
          },
          upsert: true,
        },
      });
    }

    let matchedCount = 0;
    let modifiedCount = 0;
    let upsertedCount = 0;
    if (bulkOps.length > 0) {
      const result = await Attendance.bulkWrite(bulkOps, { ordered: false });
      matchedCount = result.matchedCount || 0;
      modifiedCount = result.modifiedCount || 0;
      upsertedCount = result.upsertedCount || 0;
    }

    return res.status(200).json({
      success: true,
      data: {
        processed: bulkOps.length,
        skippedCount,
        matchedCount,
        modifiedCount,
        upsertedCount,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getAttendance, markAttendance, bulkMarkAttendance, updateAttendance };

