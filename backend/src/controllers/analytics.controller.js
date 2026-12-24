const mongoose = require('mongoose');
const User = require('../models/User');
const Student = require('../models/Student');
const Room = require('../models/Room');
const Fee = require('../models/Fee');
const Complaint = require('../models/Complaint');
const Suggestion = require('../models/Suggestion');
const MessRequest = require('../models/MessRequest');
const AuthSession = require('../models/AuthSession');
const Organization = require('../models/Organization');
const { getStats } = require('../middleware/requestLogger.middleware');
const { sanitizeTimezone } = require('../utils/timezone');

const getAnalytics = async (req, res) => {
  try {
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin === true;

    const orgFilter = {};
    const userFilter = {};

    // Enforce Tenant Scoping: Ordinary admins only see their own organization's metrics
    if (!isSuperAdmin) {
      orgFilter.organizationId = orgId || new mongoose.Types.ObjectId();
      userFilter.activeOrganizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      orgFilter.organizationId = orgId;
      userFilter.activeOrganizationId = orgId;
    }

    let tenantTimezone = sanitizeTimezone(null);
    if (orgId && mongoose.connection.readyState === 1) {
      try {
        const orgDoc = await Organization.findById(orgId).select('settings.timezone').lean();
        tenantTimezone = sanitizeTimezone(orgDoc?.settings?.timezone);
      } catch {
        tenantTimezone = sanitizeTimezone(null);
      }
    }

    const [
      totalUsers,
      totalStudents,
      totalRooms,
      totalFees,
      totalComplaints,
      totalSuggestions,
      totalMessRequests
    ] = await Promise.all([
      User.countDocuments(userFilter),
      Student.countDocuments(orgFilter),
      Room.countDocuments(orgFilter),
      Fee.countDocuments(orgFilter),
      Complaint.countDocuments(orgFilter),
      Suggestion.countDocuments(orgFilter),
      MessRequest.countDocuments(orgFilter)
    ]);

    // Calculate active sessions using indexed AuthSession collection instead of unindexed User.refreshTokens
    const now = new Date();
    let activeSessions = 0;
    if (userFilter.activeOrganizationId) {
      const tenantUserIds = await User.distinct('_id', userFilter);
      activeSessions = tenantUserIds.length > 0
        ? await AuthSession.countDocuments({
            userId: { $in: tenantUserIds },
            revokedAt: null,
            absoluteExpiresAt: { $gt: now },
          })
        : 0;
    } else {
      activeSessions = await AuthSession.countDocuments({
        revokedAt: null,
        absoluteExpiresAt: { $gt: now },
      });
    }

    // Login Activity (simulated from user creation/login for this tenant)
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentLogins = await User.aggregate([
      { $match: { ...userFilter, updatedAt: { $gte: thirtyDaysAgo } } },
      { 
        $group: { 
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$updatedAt", timezone: tenantTimezone } }, 
          count: { $sum: 1 } 
        } 
      },
      { $sort: { _id: 1 } }
    ]);

    const responseData = {
      timezone: tenantTimezone,
      database: {
        totalUsers,
        totalStudents,
        totalRooms,
        totalFees,
        totalComplaints,
        totalSuggestions,
        totalMessRequests
      },
      sessions: {
        active: activeSessions,
        recentLogins: recentLogins.map(r => ({ date: r._id, logins: r.count }))
      }
    };

    // Global process resources and cross-tenant request stats are restricted strictly to Super Admins
    if (isSuperAdmin) {
      const memory = process.memoryUsage();
      const apiStats = getStats();
      responseData.system = {
        memory: {
          rss: Math.round(memory.rss / 1024 / 1024),
          heapTotal: Math.round(memory.heapTotal / 1024 / 1024),
          heapUsed: Math.round(memory.heapUsed / 1024 / 1024),
          external: Math.round(memory.external / 1024 / 1024),
        },
        uptime: apiStats.uptimeSeconds,
        platform: process.platform,
        nodeVersion: process.version
      };
      responseData.api = {
        totalRequests: apiStats.total,
        errors: apiStats.errors,
        byMethod: apiStats.byMethod,
        byEndpoint: Object.entries(apiStats.byEndpoint)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .reduce((obj, [k, v]) => ({ ...obj, [k]: v }), {})
      };
    }

    return res.status(200).json({
      success: true,
      data: responseData
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getAnalytics };
