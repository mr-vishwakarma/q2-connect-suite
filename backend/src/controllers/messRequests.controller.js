const mongoose = require('mongoose');
const MessRequest = require('../models/MessRequest');
const Student = require('../models/Student');
const Notification = require('../models/Notification');
const { sendMessRequestUpdate } = require('../utils/email');
const { startSafeTransaction } = require('../utils/transaction');
const { assertHostelAccess, getScopedHostelFilter } = require('../utils/assertHostelAccess');

const getMessRequests = async (req, res) => {
  try {
    const { hostel, status, studentId, page = 1, limit = 20 } = req.query;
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
      if (studentId) {
        if (!mongoose.Types.ObjectId.isValid(studentId)) {
          return res.status(400).json({ success: false, code: 'INVALID_ID', message: 'Invalid studentId format' });
        }
        const targetStudent = await Student.findOne({
          _id: studentId,
          ...(!isSuperAdmin ? { organizationId: orgId } : (orgId ? { organizationId: orgId } : {})),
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
    if (status) query.status = status;

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const limitAmount = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const skip = (pageNum - 1) * limitAmount;

    const [total, requests] = await Promise.all([
      MessRequest.countDocuments(query),
      MessRequest.find(query)
        .populate('userId', 'name email username')
        .populate('studentId', 'name roomNo hostel')
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitAmount)
        .lean()
    ]);

    return res.status(200).json({ 
      success: true, 
      count: requests.length,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1),
      limit: limitAmount,
      data: requests 
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const createMessRequest = async (req, res) => {
  try {
    const { leavingDate, returnDate, reason, parentMobile, documentUrl, documentName, documentFileId } = req.body;
    if (!leavingDate || !returnDate) {
      return res.status(400).json({ success: false, message: 'leavingDate and returnDate are required' });
    }

    const student = await Student.findOne({ userId: req.user._id }).lean();
    const orgId = req.organizationId || req.tenant?.organizationId || student?.organizationId || null;
    if (!req.tenant?.isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }
    const hostelId = student?.hostelId || null;

    const request = await MessRequest.create({
      organizationId: orgId,
      hostelId,
      userId: req.user._id,
      studentId: student?._id,
      hostel: student?.hostel || 'Q2',
      leavingDate: new Date(leavingDate),
      returnDate: new Date(returnDate),
      reason,
      parentMobile,
      documentUrl,
      documentName,
      documentFileId,
    });

    return res.status(201).json({ success: true, data: request });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updateMessRequest = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ success: false, code: 'INVALID_ID', message: 'Invalid mess request ID format' });
  }
  const tx = await startSafeTransaction();
  const session = tx.session;
  const sessionOpts = session ? { session, ordered: true } : { ordered: true };
  
  try {
    const { status, adminMessage } = req.body;
    
    const updateData = {};
    if (status) updateData.status = status;
    if (adminMessage !== undefined) updateData.adminMessage = adminMessage;
    if (status && status !== 'pending') {
      updateData.approvedDate = new Date();
      if (status === 'approved') {
        updateData.approvedBy = req.user?._id;
        updateData.approverName = req.user?.name || 'Hostel Admin';
      }
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      await tx.abort();
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }

    // Enforce Tenant Ownership & branch authorization before mutating
    const filter = { _id: req.params.id };
    if (!isSuperAdmin) {
      filter.organizationId = orgId;
    } else if (orgId) {
      filter.organizationId = orgId;
    }

    const existingReq = await (session ? MessRequest.findOne(filter).session(session) : MessRequest.findOne(filter));
    if (!existingReq) {
      await tx.abort();
      return res.status(404).json({ success: false, message: 'Request not found' });
    }
    if (!isSuperAdmin && !assertHostelAccess(req, existingReq)) {
      await tx.abort();
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const messReq = await MessRequest.findOneAndUpdate(
      filter,
      { $set: updateData },
      session ? { new: true, session } : { new: true }
    ).populate('userId', 'name email');

    if (!messReq) {
      await tx.abort();
      return res.status(404).json({ success: false, message: 'Request not found' });
    }

    // Notify student
    await Notification.create([{
      userId: messReq.userId._id,
      organizationId: messReq.organizationId || orgId,
      hostelId: messReq.hostelId || null,
      hostel: messReq.hostel,
      title: `Mess Off Request ${status === 'approved' ? 'Approved' : (status === 'returned' ? 'Returned' : 'Rejected')}`,
      message: adminMessage || `Your mess off request has been marked as ${status}.`,
      type: status === 'approved' ? 'success' : (status === 'returned' ? 'info' : 'error'),
    }], sessionOpts);

    await tx.commit();

    // Parent WhatsApp Notification (Only for APPROVED status)
    let parentNotificationWarning = null;
    if (status === 'approved') {
      try {
        let studentDoc = null;
        if (messReq.studentId) {
          studentDoc = await Student.findById(messReq.studentId).lean();
        }
        if (!studentDoc && messReq.userId) {
          studentDoc = await Student.findOne({ userId: messReq.userId._id }).lean();
        }

        const parentPhone = studentDoc?.parentPhone || messReq.parentMobile;
        const studentName = studentDoc?.name || messReq.userId?.name || 'Student';

        if (!parentPhone) {
          await MessRequest.findByIdAndUpdate(messReq._id, {
            parentNotificationStatus: 'SKIPPED_NO_PHONE',
            parentNotificationError: 'No parent/guardian phone registered in student profile',
          });
          parentNotificationWarning = 'Parent WhatsApp notification skipped: Guardian contact number is not registered.';
        } else {
          const { queueLeaveApprovalNotification } = require('../services/whatsapp.service');
          queueLeaveApprovalNotification({
            leaveRequestId: messReq._id,
            studentName,
            hostelName: messReq.hostel || 'Q2 Hostel',
            startDate: messReq.leavingDate ? messReq.leavingDate.toISOString().split('T')[0] : '',
            endDate: messReq.returnDate ? messReq.returnDate.toISOString().split('T')[0] : '',
            approverName: req.user?.name || 'Hostel Admin',
            parentPhone,
          });
        }
      } catch (waErr) {
        console.error('Error queuing parent WhatsApp notification:', waErr.message);
      }
    }

    // Send email to student (outside transaction)
    try {
      if (messReq.userId?.email) {
        await sendMessRequestUpdate({
          to: messReq.userId.email,
          name: messReq.userId.name,
          status,
          leavingDate: messReq.leavingDate.toDateString(),
          returnDate: messReq.returnDate.toDateString(),
          adminMessage,
        });
      }
    } catch (emailErr) {
      console.error('Email send failed (non-fatal):', emailErr.message);
    }

    return res.status(200).json({
      success: true,
      data: messReq,
      parentNotificationWarning,
    });
  } catch (error) {
    await tx.abort();
    console.error('Error updating mess request:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getMessRequests, createMessRequest, updateMessRequest };

