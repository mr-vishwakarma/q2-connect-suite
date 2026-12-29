const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const Student = require('../models/Student');
const { assertHostelAccess, getScopedHostelFilter } = require('../utils/assertHostelAccess');

const getNotifications = async (req, res) => {
  try {
    const { hostel, page = 1, limit = 50, scope } = req.query;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = Boolean(req.tenant?.isSuperAdmin || req.user?.isSuperAdmin || req.user?.role === 'super_admin');

    const query = {};

    // Enforce Tenant Scoping
    if (isSuperAdmin) {
      if (orgId) {
        query.organizationId = orgId;
      }
      // Super Admins receive their targeted platform notifications (e.g., support tickets, customization requests)
      query.userId = req.user._id;
    } else {
      query.organizationId = orgId || new mongoose.Types.ObjectId();
      if (req.user.role === 'student' || scope === 'mine') {
        query.userId = req.user._id;
      } else if (req.user.role === 'warden') {
        // Wardens only receive their own or branch-scoped non-financial notifications
        const hostelScope = getScopedHostelFilter(req);
        const branchCond = hostelScope && hostelScope.codes.length > 0
          ? { hostel: { $in: hostelScope.codes }, title: { $not: /fee payment|payment confirmed|refund|security deposit/i } }
          : { _id: { $in: [] } };
        query.$or = [{ userId: req.user._id }, branchCond];
      }
    }

    if (hostel && hostel !== 'All' && !isSuperAdmin && scope !== 'mine') {
      if (req.user.role !== 'student' && !assertHostelAccess(req, hostel)) {
        return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
      }
      query.hostel = hostel;
    }

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const defaultLimit = req.user.role === 'admin' || isSuperAdmin ? 50 : 20;
    const limitAmount = Math.min(Math.max(parseInt(limit) || defaultLimit, 1), 100);
    const skip = (pageNum - 1) * limitAmount;

    const unreadFilter = isSuperAdmin
      ? { userId: req.user._id, isRead: false }
      : { organizationId: orgId || new mongoose.Types.ObjectId(), userId: req.user._id, isRead: false };

    const [total, notifications, unreadCount] = await Promise.all([
      Notification.countDocuments(query),
      Notification.find(query)
        .populate('userId', 'name email username studentId')
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limitAmount)
        .lean(),
      Notification.countDocuments(unreadFilter),
    ]);

    return res.status(200).json({ 
      success: true, 
      count: notifications.length,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1),
      limit: limitAmount,
      data: notifications, 
      unreadCount 
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const markAsRead = async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { isRead: true },
      { new: true }
    );
    if (!notification) return res.status(404).json({ success: false, message: 'Notification not found' });
    return res.status(200).json({ success: true, data: notification });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const markAllAsRead = async (req, res) => {
  try {
    await Notification.updateMany({ userId: req.user._id, isRead: false }, { isRead: true });
    return res.status(200).json({ success: true, message: 'All notifications marked as read' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Admin: broadcast notification to a hostel or specific user within own tenant
const broadcastNotification = async (req, res) => {
  try {
    const { hostel, title, message, type, recipient } = req.body;
    if (!title || !message) {
      return res.status(400).json({ success: false, message: 'title and message are required' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context required' });
    }

    const studentQuery = {};
    if (!isSuperAdmin) {
      studentQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      studentQuery.organizationId = orgId;
    }
    
    let targetUserIds = [];
    if (recipient && recipient !== 'all') {
      studentQuery._id = recipient;
      const student = await Student.findOne(studentQuery);
      if (student && student.userId) targetUserIds.push(student.userId);
    } else {
      if (hostel && hostel !== 'All') studentQuery.hostel = hostel;
      const students = await Student.find(studentQuery).select('userId');
      targetUserIds = students.map(s => s.userId).filter(Boolean);
    }

    if (targetUserIds.length === 0) {
      return res.status(404).json({ success: false, message: 'No students found to notify in your organization' });
    }

    const notifications = targetUserIds.map(userId => ({
      userId,
      organizationId: orgId || null,
      hostel,
      title,
      message,
      type: type || 'info',
    }));

    await Notification.insertMany(notifications);
    
    if (req.io) {
      targetUserIds.forEach((id) =>
        req.io.to(id.toString()).emit('notification', { title, message, type })
      );
      if (orgId) {
        req.io.to(`org:${orgId.toString()}`).emit('notifications-updated');
      } else {
        targetUserIds.forEach((id) =>
          req.io.to(id.toString()).emit('notifications-updated')
        );
      }
    }

    return res.status(201).json({ success: true, message: `Sent to ${targetUserIds.length} students` });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const deleteNotification = async (req, res) => {
  try {
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const filter = { _id: req.params.id };
    if (!isSuperAdmin) {
      filter.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      filter.organizationId = orgId;
    }

    const notification = await Notification.findOneAndDelete(filter);
    if (!notification) return res.status(404).json({ success: false, message: 'Notification not found in your organization' });
    
    if (req.io) {
      const notifOrgId = notification.organizationId || orgId;
      if (notifOrgId) {
        req.io.to(`org:${notifOrgId.toString()}`).emit('notifications-updated');
      } else if (notification.userId) {
        req.io.to(notification.userId.toString()).emit('notifications-updated');
      }
    }
    return res.status(200).json({ success: true, message: 'Deleted successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getNotifications, markAsRead, markAllAsRead, broadcastNotification, deleteNotification };

