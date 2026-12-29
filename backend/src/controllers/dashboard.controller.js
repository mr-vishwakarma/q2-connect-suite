const mongoose = require('mongoose');
const Student = require('../models/Student');
const Complaint = require('../models/Complaint');
const Suggestion = require('../models/Suggestion');
const Room = require('../models/Room');
const MenuRating = require('../models/MenuRating');
const Organization = require('../models/Organization');
const { sanitizeTimezone, getStartOfTodayUtc, formatDateKeyUtcToTz } = require('../utils/timezone');
const { assertHostelAccess } = require('../utils/assertHostelAccess');

exports.getAdminDashboard = async (req, res) => {
  try {
    const { hostel } = req.query;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    // Enforce Tenant Scoping
    const filter = {};
    if (!isSuperAdmin) {
      filter.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      filter.organizationId = orgId;
    }

    if (hostel && hostel !== 'All') {
      if (!isSuperAdmin && !assertHostelAccess(req, hostel)) {
        return res.status(403).json({
          success: false,
          message: 'Access denied for this hostel branch',
        });
      }
      filter.hostel = hostel;
    } else if (req.tenant?.hostelAccess && !req.tenant.hostelAccess.includes('all') && !isSuperAdmin) {
      filter.hostel = { $in: req.tenant.hostelAccess };
    }

    const studentMatch = { isActive: { $ne: false }, ...filter };


    let tenantTimezone = sanitizeTimezone(null);
    if (orgId && mongoose.connection.readyState === 1) {
      try {
        const orgDoc = await Organization.findById(orgId).select('settings.timezone').lean();
        tenantTimezone = sanitizeTimezone(orgDoc?.settings?.timezone);
      } catch {
        tenantTimezone = sanitizeTimezone(null);
      }
    }

    const now = new Date();
    const startOfToday = getStartOfTodayUtc(tenantTimezone, now);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);

    // Consolidated $facet aggregations (replaces 10 separate countDocuments round-trips with 3 pipelines)
    const [
      studentFacetRes,
      complaintFacetRes,
      suggestionFacetRes,
      recentComplaintsRaw,
      recentSuggestions,
      roomAgg,
      menuRatingAgg,
    ] = await Promise.all([
      Student.aggregate([
        { $match: studentMatch },
        {
          $facet: {
            total: [{ $count: 'count' }],
            lastMonth: [
              { $match: { createdAt: { $lt: thirtyDaysAgo } } },
              { $count: 'count' },
            ],
            assigned: [
              { $match: { roomNo: { $exists: true, $nin: ['', null] } } },
              { $count: 'count' },
            ],
            distribution: [
              { $group: { _id: '$hostel', value: { $sum: 1 } } },
              { $project: { name: '$_id', value: 1, _id: 0 } },
            ],
          },
        },
      ]),
      Complaint.aggregate([
        { $match: filter },
        {
          $facet: {
            total: [{ $count: 'count' }],
            lastMonth: [
              { $match: { createdAt: { $gte: sixtyDaysAgo, $lt: thirtyDaysAgo } } },
              { $count: 'count' },
            ],
            today: [
              { $match: { createdAt: { $gte: startOfToday } } },
              { $count: 'count' },
            ],
            thisWeek: [
              { $match: { createdAt: { $gte: sevenDaysAgo } } },
              { $count: 'count' },
            ],
            thisMonth: [
              { $match: { createdAt: { $gte: thirtyDaysAgo } } },
              { $count: 'count' },
            ],
            daily: [
              { $match: { createdAt: { $gte: sevenDaysAgo } } },
              {
                $group: {
                  _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: tenantTimezone } },
                  value: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
              { $project: { name: '$_id', value: 1, _id: 0 } },
            ],
          },
        },
      ]),
      Suggestion.aggregate([
        { $match: filter },
        {
          $facet: {
            total: [{ $count: 'count' }],
            lastMonth: [
              { $match: { createdAt: { $gte: sixtyDaysAgo, $lt: thirtyDaysAgo } } },
              { $count: 'count' },
            ],
          },
        },
      ]),

      // Recents
      Complaint.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(5)
        .select('_id title description status createdAt userId')
        .lean(),
      Suggestion.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(3)
        .select('_id title description createdAt userId')
        .lean(),

      // Room capacity vs occupied
      Room.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            totalCapacity: { $sum: '$capacity' },
            occupiedCount: { $sum: '$occupiedCount' },
            roomCount: { $sum: 1 },
          },
        },
      ]),

      // Menu ratings summary (strictly tenant-scoped)
      MenuRating.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            averageRating: { $avg: '$rating' },
            totalRatings: { $sum: 1 },
          },
        },
      ]),
    ]);

    const studentFacet = studentFacetRes[0] || {};
    const complaintFacet = complaintFacetRes[0] || {};
    const suggestionFacet = suggestionFacetRes[0] || {};

    const totalStudents = studentFacet.total?.[0]?.count || 0;
    const lastMonthStudents = studentFacet.lastMonth?.[0]?.count || 0;
    const activeStudentsAssigned = studentFacet.assigned?.[0]?.count || 0;
    const studentDistribution = studentFacet.distribution || [];

    const totalComplaints = complaintFacet.total?.[0]?.count || 0;
    const lastMonthComplaints = complaintFacet.lastMonth?.[0]?.count || 0;
    const complaintsToday = complaintFacet.today?.[0]?.count || 0;
    const complaintsThisWeek = complaintFacet.thisWeek?.[0]?.count || 0;
    const complaintsThisMonth = complaintFacet.thisMonth?.[0]?.count || 0;
    const complaintsAgg = complaintFacet.daily || [];

    const totalSuggestions = suggestionFacet.total?.[0]?.count || 0;
    const lastMonthSuggestions = suggestionFacet.lastMonth?.[0]?.count || 0;

    // Build complete 7-day timeline in tenant IANA timezone (ensuring no missing days in chart)
    const complaintsDataMap = new Map();
    complaintsAgg.forEach(item => complaintsDataMap.set(item.name, item.value));

    const labelFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tenantTimezone,
      month: 'short',
      day: '2-digit',
    });
    const complaintsData = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = formatDateKeyUtcToTz(d, tenantTimezone).dateKey;
      const name = labelFormatter.format(d);
      complaintsData.push({
        name,
        value: complaintsDataMap.get(key) || complaintsDataMap.get(name) || 0
      });
    }

    // Helper to compute percentage trend string
    const calcTrend = (current, previous) => {
      if (previous === 0) return current > 0 ? `+${current * 100}%` : '+0%';
      const diff = Math.round(((current - previous) / previous) * 100);
      return diff >= 0 ? `+${diff}%` : `${diff}%`;
    };

    // Calculate allocation distribution
    const roomStats = roomAgg[0] || { totalCapacity: 0, occupiedCount: 0, roomCount: 0 };
    const allocatedStudents = activeStudentsAssigned;
    const pendingStudents = Math.max(0, totalStudents - allocatedStudents);
    const vacantBeds = Math.max(0, roomStats.totalCapacity - roomStats.occupiedCount);

    // Enrich recent complaints with inferred category and isNew tag
    const recentComplaints = recentComplaintsRaw.map(c => {
      const text = `${c.title} ${c.description}`.toLowerCase();
      let category = 'Room';
      if (text.includes('water') || text.includes('tap') || text.includes('leak') || text.includes('pipe')) category = 'Water';
      else if (text.includes('wifi') || text.includes('internet') || text.includes('network')) category = 'WiFi';
      else if (text.includes('food') || text.includes('mess') || text.includes('meal')) category = 'Mess';
      else if (text.includes('light') || text.includes('fan') || text.includes('electric') || text.includes('ac')) category = 'Electrical';
      else if (text.includes('clean') || text.includes('washroom') || text.includes('toilet') || text.includes('dust')) category = 'Cleaning';

      const isNew = c.status === 'pending' || (Date.now() - new Date(c.createdAt).getTime()) < 48 * 60 * 60 * 1000;
      return {
        ...c,
        category,
        tag: category,
        isNew
      };
    });

    // Rating summary
    const ratingSummary = menuRatingAgg[0] ? {
      averageRating: Math.round(menuRatingAgg[0].averageRating * 10) / 10,
      totalRatings: menuRatingAgg[0].totalRatings
    } : {
      averageRating: 0,
      totalRatings: 0
    };

    return res.status(200).json({
      success: true,
      data: {
        stats: {
          totalStudents,
          totalComplaints,
          totalSuggestions,
          studentsTrend: calcTrend(totalStudents, lastMonthStudents),
          complaintsTrend: calcTrend(totalComplaints, lastMonthComplaints),
          suggestionsTrend: calcTrend(totalSuggestions, lastMonthSuggestions),
        },
        complaintsSummary: {
          today: complaintsToday,
          thisWeek: complaintsThisWeek,
          thisMonth: complaintsThisMonth
        },
        recentComplaints,
        recentSuggestions,
        complaintsData,
        studentDistribution,
        allocationDistribution: {
          total: totalStudents,
          allocated: allocatedStudents,
          pending: pendingStudents,
          vacant: vacantBeds,
          totalCapacity: roomStats.totalCapacity
        },
        ratingSummary
      }
    });

  } catch (error) {
    console.error('Error fetching admin dashboard data:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};

exports.getStudentDashboard = async (req, res) => {
  try {
    const userId = req.user._id;
    const MessRequest = require('../models/MessRequest');
    const RegistrationForm = require('../models/RegistrationForm');
    const {
      getActiveFieldsForStage,
      computeProfileCompletionMetrics,
    } = require('../services/registrationValidation.service');
    const { ensureInitialPublishedForm } = require('../services/registrationTemplate.service');

    const [studentData, leaveRequests, complaints, suggestions, approvedRequests] = await Promise.all([
      Student.findOne({ userId })
        .select('organizationId hostelId name username email phone parentPhone roomNo fees startDate validDate hostel studentCode profilePhoto profileCompletionStatus profileCompletionPercentage profileCompletionRequired profileCompletionStartedAt profileCompletionSubmittedAt profileCompletionUpdatedAt courseDetails profileCustomFields customFieldFiles')
        .lean(),
      MessRequest.countDocuments({ userId }),
      Complaint.countDocuments({ userId }),
      Suggestion.countDocuments({ userId }),
      MessRequest.countDocuments({ userId, status: 'approved' })
    ]);

    if (!studentData) {
      return res.status(404).json({ success: false, message: 'Student data not found' });
    }

    let profileCompletion = {
      status: studentData.profileCompletionStatus || 'NOT_REQUIRED',
      percentage: Number.isFinite(studentData.profileCompletionPercentage) ? studentData.profileCompletionPercentage : 100,
      required: Boolean(studentData.profileCompletionRequired),
      enableProfileCompletion: true,
      requireProfileCompletion: Boolean(studentData.profileCompletionRequired),
      showProfileCompletionReminder: true,
      allowSaveAndContinueLater: true,
      remainingRequiredCount: 0,
      totalRequiredCount: 0,
    };

    if (studentData.organizationId) {
      let formDoc = null;
      if (studentData.hostelId) {
        formDoc = await RegistrationForm.findOne({
          organizationId: studentData.organizationId,
          hostelId: studentData.hostelId,
          status: 'PUBLISHED',
        }).lean();
      }
      if (!formDoc) {
        const orgForm = await ensureInitialPublishedForm(studentData.organizationId, null, userId);
        formDoc = typeof orgForm?.toObject === 'function' ? orgForm.toObject() : orgForm;
      }

      if (formDoc) {
        const formSettings = formDoc.settings || {};
        const enableProfile = formSettings.enableProfileCompletion !== false;
        const activeProfileFields = getActiveFieldsForStage(formDoc, 'PROFILE_COMPLETION');
        if (enableProfile && activeProfileFields.length > 0) {
          const profileFiles = (studentData.customFieldFiles || []).filter(
            (f) => f.collectionStage === 'PROFILE_COMPLETION'
          );
          const metrics = computeProfileCompletionMetrics(
            formDoc,
            studentData.profileCustomFields || {},
            profileFiles
          );
          profileCompletion = {
            status: studentData.profileCompletionStatus === 'NOT_REQUIRED' ? 'PENDING' : (studentData.profileCompletionStatus || 'PENDING'),
            percentage: metrics.percentage,
            required: Boolean(formSettings.requireProfileCompletion),
            enableProfileCompletion: true,
            requireProfileCompletion: Boolean(formSettings.requireProfileCompletion),
            showProfileCompletionReminder: formSettings.showProfileCompletionReminder !== false,
            allowSaveAndContinueLater: formSettings.allowSaveAndContinueLater !== false,
            remainingRequiredCount: metrics.remainingRequiredCount,
            totalRequiredCount: metrics.totalRequiredCount,
          };
        } else {
          profileCompletion.status = 'NOT_REQUIRED';
          profileCompletion.percentage = 100;
          profileCompletion.required = false;
          profileCompletion.enableProfileCompletion = enableProfile;
        }
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        student: {
          name: studentData.name,
          username: studentData.username,
          email: studentData.email || req.user.email,
          phone: studentData.phone,
          parent_phone: studentData.parentPhone,
          room_no: studentData.roomNo,
          fees: studentData.fees,
          start_date: studentData.startDate,
          valid_date: studentData.validDate,
          hostel: studentData.hostel,
          student_code: studentData.studentCode,
          profile_photo: studentData.profilePhoto,
          course_details: studentData.courseDetails || null,
        },
        profileCompletion,
        stats: {
          leaveRequests,
          complaints,
          suggestions,
          approvedRequests
        }
      }
    });

  } catch (error) {
    console.error('Error fetching student dashboard data:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
};
