const mongoose = require('mongoose');
const Fee = require('../models/Fee');
const FeePayment = require('../models/FeePayment');
const SecurityDeposit = require('../models/SecurityDeposit');
const Student = require('../models/Student');
const Settings = require('../models/Settings');
const Notification = require('../models/Notification');
const InvoiceSequence = require('../models/InvoiceSequence');
const feeService = require('../services/fee.service');
const receiptService = require('../services/receipt.service');
const { calculateCycleDueDate, getNextMonthlyDueDate, calculateBillingPeriod } = require('../utils/billingCycle');
const { assertHostelAccess, getScopedHostelFilter } = require('../utils/assertHostelAccess');
const { escapeRegex } = require('../utils/escapeRegex');
const {
  isWardenOnlyUser,
  redactFeeDashboardSummary,
} = require('../utils/wardenRedaction');

const STAFF_FEE_ROLES = new Set(['admin', 'super_admin', 'warden', 'accountant', 'staff']);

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

// @desc    Get complete fee management data for admin or warden (aggregates redacted for warden)
// @route   GET /api/fees/dashboard
const getFeeManagementDashboard = async (req, res) => {
  try {
    const { hostel, page = 1, limit = 100, sortBy = 'roomNo', sortOrder = 'asc', search = '', status = '', month = '' } = req.query;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && hostel && hostel !== 'All' && !assertHostelAccess(req, hostel)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const data = await feeService.getDashboardData({
      hostel,
      organizationId: req.tenant?.organizationId,
      hostelScope: isSuperAdmin ? null : getScopedHostelFilter(req),
      page,
      limit,
      sortBy,
      sortOrder,
      search,
      status,
      month,
    });

    return res.status(200).json({
      success: true,
      data: redactFeeDashboardSummary(data, req.user),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Calculate payable fee breakdown authoritatively
// @route   GET /api/fees/calculate
const calculatePayableFeeEndpoint = async (req, res) => {
  try {
    const { studentId, hostel, feeId, hostelId } = req.query;
    const month = req.query.month || req.query.feeMonth;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && studentId) {
      if (!mongoose.Types.ObjectId.isValid(studentId)) {
        return res.status(400).json({ success: false, message: 'Invalid studentId format' });
      }
      const targetStudent = await Student.findOne({ _id: studentId, organizationId: orgId })
        .select('_id hostel hostelId organizationId')
        .lean();
      if (!targetStudent) {
        return res.status(404).json({ success: false, message: 'Student not found in your organization' });
      }
      if (!assertHostelAccess(req, targetStudent)) {
        return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
      }
    }

    const breakdown = await feeService.calculatePayableFee({
      studentId,
      hostelId,
      feeId,
      feeMonth: month,
      organizationId: isSuperAdmin ? null : orgId,
    });

    return res.status(200).json({
      success: true,
      data: breakdown,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};

// ... keep existing functions

// @desc    Get authoritative fee & deposit summary for authenticated student (or scoped studentId for admin)
// @route   GET /api/fees/student-summary
const getStudentFeeSummary = async (req, res) => {
  try {
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;
    const isStudentRole = req.user?.role === 'student';

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }
    if (!isStudentRole && !isSuperAdmin && !STAFF_FEE_ROLES.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Not authorized to access fee summaries' });
    }

    const studentFilter = isStudentRole
      ? { userId: req.user._id }
      : { _id: req.query.studentId };

    if (!studentFilter.userId && !studentFilter._id) {
      return res.status(400).json({ success: false, message: 'studentId is required' });
    }
    if (!isSuperAdmin) {
      studentFilter.organizationId = orgId;
    } else if (orgId) {
      studentFilter.organizationId = orgId;
    }

    const student = await Student.findOne(studentFilter)
      .select('_id name username roomNo hostel fees securityDeposit studentCode hostelId organizationId')
      .lean();

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student profile not found' });
    }

    if (isStudentRole && req.query.studentId) {
      const requestedId = String(req.query.studentId);
      if (requestedId !== String(student._id) && requestedId !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to another student fee summary' });
      }
    }
    if (!isStudentRole && !isSuperAdmin && !assertHostelAccess(req, student)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const scopedOrgId = !isSuperAdmin ? (orgId || student.organizationId) : (orgId || student.organizationId);
    const ledgerMatch = {
      studentId: student._id,
      ...(scopedOrgId ? { organizationId: new mongoose.Types.ObjectId(scopedOrgId) } : {}),
    };

    const [feeAgg, paymentAgg, deposits, hostelSettings] = await Promise.all([
      Fee.aggregate([
        { $match: ledgerMatch },
        {
          $group: {
            _id: null,
            totalHostelFeesBilled: {
              $sum: {
                $subtract: [
                  { $add: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$lateFee', 0] }] },
                  { $ifNull: ['$discount', 0] },
                ],
              },
            },
            hostelFeesOutstanding: {
              $sum: {
                $max: [
                  0,
                  {
                    $subtract: [
                      {
                        $subtract: [
                          { $add: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$lateFee', 0] }] },
                          { $ifNull: ['$discount', 0] },
                        ],
                      },
                      { $ifNull: ['$paidAmount', 0] },
                    ],
                  },
                ],
              },
            },
            unpaidOrPendingWithDueDateCount: {
              $sum: {
                $cond: [
                  { $and: [{ $ne: ['$status', 'paid'] }, { $ne: ['$dueDate', null] }] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      FeePayment.aggregate([
        { $match: ledgerMatch },
        {
          $group: {
            _id: null,
            hostelFeesPaid: { $sum: { $ifNull: ['$amount', 0] } },
            inlineDepositPaid: { $sum: { $ifNull: ['$securityDeposit', 0] } },
            totalPayments: { $sum: 1 },
          },
        },
      ]),
      SecurityDeposit.find(ledgerMatch)
        .select('receiptNo amount paidAmount paymentMode status collectedDate adminName notes')
        .sort({ collectedDate: -1, createdAt: -1 })
        .lean(),
      Settings.findOne({
        ...(scopedOrgId ? { organizationId: scopedOrgId } : {}),
        hostel: student.hostel,
      })
        .select('lateFeePerDay gracePeriodDays securityDeposit')
        .lean(),
    ]);

    const feeTotals = feeAgg[0] || {};
    const paymentTotals = paymentAgg[0] || {};

    const totalHostelFeesBilled = Number(feeTotals.totalHostelFeesBilled || 0);
    const hostelFeesPaid = Number(paymentTotals.hostelFeesPaid || 0);
    const hostelFeesOutstanding = Number(feeTotals.hostelFeesOutstanding || 0);
    const inlineDepositPaid = Number(paymentTotals.inlineDepositPaid || 0);

    const securityDepositRequired = Number(
      deposits[0]?.amount || student.securityDeposit || hostelSettings?.securityDeposit || 5000
    );
    const directDepositPaid = deposits.reduce(
      (sum, d) => sum + (d.status === 'collected' ? Number(d.paidAmount || d.amount || 0) : Number(d.paidAmount || 0)),
      0
    );
    const securityDepositPaid = Math.max(directDepositPaid, inlineDepositPaid);
    const securityDepositBalance = Math.max(0, securityDepositRequired - securityDepositPaid);
    const overallAmountCollected = hostelFeesPaid + securityDepositPaid;

    return res.status(200).json({
      success: true,
      data: {
        student: {
          _id: student._id,
          name: student.name,
          username: student.username,
          roomNo: student.roomNo,
          hostel: student.hostel,
          fees: student.fees,
          securityDeposit: student.securityDeposit,
          studentCode: student.studentCode,
        },
        summary: {
          totalHostelFeesBilled,
          hostelFeesPaid,
          hostelFeesOutstanding,
          securityDepositRequired,
          securityDepositPaid,
          securityDepositBalance,
          inlineDepositPaid,
          overallAmountCollected,
          totalPayments: Number(paymentTotals.totalPayments || 0),
        },
        deposits,
        settings: {
          lateFeePerDay: isWardenOnlyUser(req.user) ? null : (hostelSettings?.lateFeePerDay ?? 20),
          gracePeriodDays: hostelSettings?.gracePeriodDays ?? 5,
        },
        hasLateFeeNotice: Number(feeTotals.unpaidOrPendingWithDueDateCount || 0) > 0,
      },
    });
  } catch (error) {
    console.error('getStudentFeeSummary error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Failed to load fee summary' });
  }
};

// @desc    Get fees (admin: all/by student; student: own)
// @route   GET /api/fees
const getFees = async (req, res) => {
  try {
    const { studentId, hostel, month, status, search, page = 1, limit = 50 } = req.query;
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

    const isStudentRole = req.user.role === 'student';
    if (!isStudentRole && !isSuperAdmin && !STAFF_FEE_ROLES.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Not authorized to list fee records' });
    }

    if (isStudentRole) {
      const student = await Student.findOne({ userId: req.user._id }).select('_id').lean();
      if (!student) return res.status(404).json({ success: false, message: 'Student profile not found' });
      query.studentId = student._id;
    } else {
      if (studentId) {
        if (!isSuperAdmin && getScopedHostelFilter(req)) {
          const targetStudent = await Student.findOne({ _id: studentId, organizationId: orgId })
            .select('_id hostel hostelId')
            .lean();
          if (!targetStudent) {
            return res.status(404).json({ success: false, message: 'Student not found in your organization' });
          }
          if (!assertHostelAccess(req, targetStudent)) {
            return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
          }
        }
        query.studentId = studentId;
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

    if (month) query.month = month;
    if (status && status !== 'all') query.status = status;
    if (search && String(search).trim()) {
      const safeSearch = escapeRegex(search);
      if (safeSearch) {
        const safeRegex = new RegExp(safeSearch, 'i');
        query.$or = [{ month: safeRegex }, { receiptNo: safeRegex }];
      }
    }

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const limitAmount = Math.min(Math.max(parseInt(limit) || 50, 1), 100);
    const skip = (pageNum - 1) * limitAmount;

    const feeQuery = Fee.find(query)
      .sort({ month: -1, _id: -1 })
      .skip(skip)
      .limit(limitAmount);

    if (isStudentRole) {
      feeQuery.select('month amount paidDate paymentMode status lateFee discount paidAmount dueDate receiptNo');
    } else {
      feeQuery.populate('studentId', 'name username roomNo hostel');
    }

    const [total, fees] = await Promise.all([
      Fee.countDocuments(query),
      feeQuery.lean(),
    ]);

    return res.status(200).json({ 
      success: true, 
      count: fees.length,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1),
      limit: limitAmount,
      data: fees
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Create a fee record
// @route   POST /api/fees
const createFee = async (req, res) => {
  try {
    const { studentId, hostel, month, amount, discount, lateFee, dueDate, notes, status, paymentMode } = req.body;
    if (!studentId || !month || !amount) {
      return res.status(400).json({ success: false, message: 'studentId, month, amount are required' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context required' });
    }

    // Verify student belongs to this tenant organization
    const studentQuery = { _id: studentId };
    if (!isSuperAdmin) {
      studentQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      studentQuery.organizationId = orgId;
    }

    const student = await Student.findOne(studentQuery);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found in your organization' });
    }

    if (!isSuperAdmin && !assertHostelAccess(req, student)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }
    if (hostel && hostel !== student.hostel && !isSuperAdmin && !assertHostelAccess(req, hostel)) {
      return res.status(403).json({ success: false, message: 'Access denied for target hostel branch' });
    }

    const Hostel = require('../models/Hostel');
    const hostelDoc = await Hostel.findOne({ organizationId: orgId, code: hostel || student.hostel });

    const fee = await Fee.create({
      studentId,
      organizationId: orgId || null,
      hostelId: student.hostelId || hostelDoc?._id || null,
      hostel: hostel || student.hostel || 'Q2',
      month,
      amount,
      discount,
      lateFee,
      dueDate,
      notes,
      status,
      paymentMode,
    });
    return res.status(201).json({ success: true, data: fee });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Fee record for this student/month already exists' });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update fee (e.g. record payment)
// @route   PUT /api/fees/:id
const updateFee = async (req, res) => {
  try {
    const { paidAmount, status, paymentMode, receiptNo, paidDate, discount, lateFee, notes, amount } = req.body;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const feeQuery = { _id: req.params.id };
    if (!isSuperAdmin) {
      feeQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      feeQuery.organizationId = orgId;
    }

    const existingFee = await Fee.findOne(feeQuery).lean();
    if (!existingFee) return res.status(404).json({ success: false, message: 'Fee not found in your organization' });
    if (!isSuperAdmin && !assertHostelAccess(req, existingFee)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const fee = await Fee.findOneAndUpdate(
      feeQuery,
      { paidAmount, status, paymentMode, receiptNo, paidDate, discount, lateFee, notes, amount },
      { new: true, runValidators: true }
    ).populate('studentId', 'name username hostel userId');

    if (!fee) return res.status(404).json({ success: false, message: 'Fee not found in your organization' });

    // If marked as paid, notify student
    if (status === 'paid' && fee.studentId) {
      await Notification.create({
        userId: fee.studentId.userId,
        organizationId: fee.organizationId || null,
        hostelId: fee.hostelId || null,
        hostel: fee.hostel,
        title: 'Fee Payment Confirmed',
        message: `Your fee for ${fee.month} has been marked as paid. Receipt: ${receiptNo || fee.receiptNo}`,
        type: 'success',
      });
    }

    return res.status(200).json({ success: true, data: fee });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};


// @desc    Generate monthly fees for all active students
// @route   POST /api/fees/generate-monthly
const generateMonthlyFees = async (req, res) => {
  try {
    const { month, hostel } = req.body;
    if (!month) return res.status(400).json({ success: false, message: 'month is required (e.g. "October 2026" or "2026-10")' });

    const query = { isActive: true };

    // Enforce Tenant Scoping
    if (req.tenant && req.tenant.organizationId && !req.tenant.isSuperAdmin) {
      query.organizationId = req.tenant.organizationId;
    }

    if (hostel && hostel !== 'All') {
      if (!req.tenant?.isSuperAdmin && !assertHostelAccess(req, hostel)) {
        return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
      }
      query.hostel = hostel;
    } else if (req.tenant && req.tenant.hostelAccess && !req.tenant.hostelAccess.includes('all') && !req.tenant.isSuperAdmin) {
      query.hostel = { $in: req.tenant.hostelAccess };
    }

    const MONTHS = [
      'january', 'february', 'march', 'april', 'may', 'june',
      'july', 'august', 'september', 'october', 'november', 'december'
    ];
    const monthParts = (month || '').trim().split(/\s+/);
    let targetM = -1;
    let targetY = NaN;
    if (monthParts.length === 2) {
      targetM = MONTHS.indexOf(monthParts[0].toLowerCase());
      targetY = parseInt(monthParts[1], 10);
    }

    // Stream active students via cursor and flush chunked bulkWrite batches to bound RAM usage
    const BATCH_SIZE = 500;
    const cursor = Student.find(query)
      .select('_id hostel hostelId organizationId fees validDate startDate')
      .lean()
      .cursor({ batchSize: BATCH_SIZE });

    let bulkOps = [];
    let created = 0;
    let skipped = 0;
    let processed = 0;

    const flushBatch = async () => {
      if (bulkOps.length === 0) return;
      const writeResult = await Fee.bulkWrite(bulkOps, { ordered: false });
      created += writeResult.upsertedCount || 0;
      skipped += writeResult.matchedCount || 0;
      bulkOps = [];
    };

    try {
      for await (const student of cursor) {
        processed++;
        let derivedDueDate = student.validDate || new Date();
        if (student.startDate) {
          if (targetM >= 0 && !isNaN(targetY)) {
            const joinD = new Date(student.startDate);
            if (!isNaN(joinD.getTime())) {
              const diffMonths = (targetY - joinD.getFullYear()) * 12 + (targetM - joinD.getMonth());
              derivedDueDate = calculateCycleDueDate(student.startDate, Math.max(0, diffMonths));
            }
          } else {
            derivedDueDate = calculateCycleDueDate(student.startDate, 0);
          }
        }

        bulkOps.push({
          updateOne: {
            filter: {
              studentId: student._id,
              month,
            },
            update: {
              $setOnInsert: {
                studentId: student._id,
                organizationId: student.organizationId || req.tenant?.organizationId || null,
                hostelId: student.hostelId || null,
                hostel: student.hostel || 'Q2',
                month,
                amount: student.fees || 0,
                paidAmount: 0,
                status: 'unpaid',
                dueDate: derivedDueDate,
              },
            },
            upsert: true,
          },
        });

        if (bulkOps.length >= BATCH_SIZE) {
          await flushBatch();
        }
      }
      await flushBatch();
    } finally {
      await cursor.close().catch(() => {});
    }

    if (processed === 0) {
      return res.status(200).json({
        success: true,
        message: 'No active students found for fee generation',
        created: 0,
        skipped: 0,
      });
    }

    return res.status(200).json({
      success: true,
      message: `Generated monthly fees: ${created} created, ${skipped} skipped (already existed)`,
      created,
      skipped,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get fee payments
// @route   GET /api/fees/payments
const getFeePayments = async (req, res) => {
  try {
    const { studentId, hostel, paymentMode, search, page = 1, limit = 50 } = req.query;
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

    const isStudentRole = req.user.role === 'student';
    if (!isStudentRole && !isSuperAdmin && !STAFF_FEE_ROLES.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Not authorized to list fee payments' });
    }

    if (isStudentRole) {
      const student = await Student.findOne({ userId: req.user._id }).select('_id').lean();
      if (!student) return res.status(404).json({ success: false, message: 'Student not found' });
      query.studentId = student._id;
    } else {
      if (studentId) {
        if (!isSuperAdmin && getScopedHostelFilter(req)) {
          const targetStudent = await Student.findOne({ _id: studentId, organizationId: orgId })
            .select('_id hostel hostelId')
            .lean();
          if (!targetStudent) {
            return res.status(404).json({ success: false, message: 'Student not found in your organization' });
          }
          if (!assertHostelAccess(req, targetStudent)) {
            return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
          }
        }
        query.studentId = studentId;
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

    if (paymentMode && paymentMode !== 'all') {
      query.paymentMode = paymentMode;
    }
    if (search && String(search).trim()) {
      const safeSearch = escapeRegex(search);
      if (safeSearch) {
        const safeRegex = new RegExp(safeSearch, 'i');
        query.$or = [{ receiptNo: safeRegex }, { month: safeRegex }, { notes: safeRegex }];
      }
    }

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const limitAmount = Math.min(Math.max(parseInt(limit) || 50, 1), 100);
    const skip = (pageNum - 1) * limitAmount;

    const paymentsQuery = FeePayment.find(query)
      .sort({ paymentDate: -1, _id: -1 })
      .skip(skip)
      .limit(limitAmount);

    if (isStudentRole) {
      paymentsQuery.select('receiptNo amount lateFee discount securityDeposit paymentMode paymentDate month adminName notes receiptUrl');
    } else {
      paymentsQuery.populate('studentId', 'name username');
    }

    const [total, payments] = await Promise.all([
      FeePayment.countDocuments(query),
      paymentsQuery.lean(),
    ]);

    return res.status(200).json({ 
      success: true, 
      count: payments.length,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1),
      limit: limitAmount,
      data: payments
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get security deposits
// @route   GET /api/fees/deposits
const getSecurityDeposits = async (req, res) => {
  try {
    const { studentId, hostel, status, page = 1, limit = 50 } = req.query;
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

    const isStudentRole = req.user.role === 'student';
    if (!isStudentRole && !isSuperAdmin && !STAFF_FEE_ROLES.has(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Not authorized to list security deposits' });
    }

    if (isStudentRole) {
      const student = await Student.findOne({ userId: req.user._id }).lean();
      if (!student) return res.status(404).json({ success: false, message: 'Student not found' });
      query.studentId = student._id;
    } else {
      if (studentId) {
        if (!isSuperAdmin && getScopedHostelFilter(req)) {
          const targetStudent = await Student.findOne({ _id: studentId, organizationId: orgId })
            .select('_id hostel hostelId')
            .lean();
          if (!targetStudent) {
            return res.status(404).json({ success: false, message: 'Student not found in your organization' });
          }
          if (!assertHostelAccess(req, targetStudent)) {
            return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
          }
        }
        query.studentId = studentId;
      }
      if (status) query.status = status;
      if (hostel && hostel !== 'All') {
        if (!isSuperAdmin && !assertHostelAccess(req, hostel)) {
          return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
        }
        query.hostel = hostel;
      } else if (!isSuperAdmin) {
        applyScopedHostelQuery(query, req);
      }
    }

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const limitAmount = Math.min(Math.max(parseInt(limit) || 50, 1), 100);
    const skip = (pageNum - 1) * limitAmount;

    const [total, deposits] = await Promise.all([
      SecurityDeposit.countDocuments(query),
      SecurityDeposit.find(query)
        .populate('studentId', 'name username roomNo')
        .sort({ collectedDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limitAmount)
        .lean()
    ]);

    return res.status(200).json({
      success: true,
      count: deposits.length,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1),
      limit: limitAmount,
      data: deposits
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const { startSafeTransaction } = require('../utils/transaction');

// @desc    Record a fee payment (handles fees, fee_payments, security_deposits, and students table)
// @route   POST /api/fees/collect
const collectPayment = async (req, res) => {
  let tx = null;
  let idempotencyKey = null;
  let orgId = null;

  try {
    const {
      studentId, hostel, month, amount, lateFee, discount, securityDeposit,
      receivedAmount, paymentMode, notes, receiptNo, depositReceiptNo: reqDepositReceiptNo,
      receiptUrl, idempotencyKey: bodyIdempotencyKey, transactionId, bankName
    } = req.body;

    const rawIdempotencyKey = req.headers['idempotency-key'] || bodyIdempotencyKey;
    idempotencyKey =
      typeof rawIdempotencyKey === 'string' && rawIdempotencyKey.trim()
        ? rawIdempotencyKey.trim()
        : undefined;

    if (!studentId || !month || receivedAmount === undefined || receivedAmount === null || !paymentMode) {
      return res.status(400).json({ success: false, message: 'Missing required fields: studentId, month, receivedAmount, paymentMode' });
    }

    const numReceived = Number(receivedAmount);
    if (isNaN(numReceived) || numReceived <= 0) {
      return res.status(400).json({ success: false, message: 'Received amount must be greater than zero' });
    }

    orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context required' });
    }

    // Run read-only pre-checks BEFORE opening MongoDB transaction locks
    const studentQuery = { _id: studentId };
    if (!isSuperAdmin) {
      studentQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      studentQuery.organizationId = orgId;
    }

    const [existingIdemPayment, student] = await Promise.all([
      idempotencyKey
        ? FeePayment.findOne({
            idempotencyKey,
            ...(orgId ? { organizationId: orgId } : {}),
          }).lean()
        : Promise.resolve(null),
      Student.findOne(studentQuery).lean(),
    ]);

    if (existingIdemPayment) {
      return res.status(200).json({
        success: true,
        data: existingIdemPayment,
        idempotent: true,
        message: 'Payment already recorded successfully (idempotent response)'
      });
    }

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found in this organization' });
    }
    if (!isSuperAdmin && !assertHostelAccess(req, student)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }
    const actualHostel = student.hostel || hostel;

    const Hostel = require('../models/Hostel');
    const Organization = require('../models/Organization');

    const [breakdown, preCheckFee, hostelDoc, organizationDoc] = await Promise.all([
      feeService.calculatePayableFee({
        studentId: student._id,
        hostelId: student.hostelId,
        feeMonth: month,
        organizationId: orgId,
      }),
      Fee.findOne({ studentId, month, ...(orgId ? { organizationId: orgId } : {}) }).lean(),
      student.hostelId
        ? Hostel.findById(student.hostelId).lean()
        : Hostel.findOne({
            ...(orgId ? { organizationId: orgId } : {}),
            $or: [{ code: actualHostel }, { name: actualHostel }],
          }).lean(),
      orgId ? Organization.findById(orgId).lean() : Promise.resolve(null),
    ]);

    const explicitFeeAmount = amount !== undefined && amount !== null ? Number(amount) : null;
    const numAmount = student.fees > 0 ? Number(student.fees) : (Number(amount) || breakdown.baseFee);
    let numLateFee = lateFee !== undefined && !isNaN(Number(lateFee)) ? Number(lateFee) : breakdown.applicableLateFee;
    const numDiscount = Number(discount) || 0;
    const numSecDeposit = Number(securityDeposit) || 0;

    if (explicitFeeAmount !== null && lateFee === undefined && Math.abs((explicitFeeAmount + numSecDeposit) - numReceived) < 0.01) {
      numLateFee = 0;
    }

    if (numSecDeposit > 0) {
      if (breakdown.isDepositFullyPaid || breakdown.depositDue === 0) {
        return res.status(400).json({
          success: false,
          message: 'Security deposit has already been fully paid for this student and cannot be charged again.'
        });
      }
      if (numSecDeposit > breakdown.depositDue) {
        return res.status(400).json({
          success: false,
          message: `Security deposit amount (₹${numSecDeposit}) exceeds the outstanding deposit balance of ₹${breakdown.depositDue}.`
        });
      }
    }

    const computedFeeTarget = explicitFeeAmount !== null
      ? Math.max(0, explicitFeeAmount + numLateFee - numDiscount)
      : Math.max(0, numAmount + numLateFee - numDiscount);

    if (explicitFeeAmount !== null && Math.abs((computedFeeTarget + numSecDeposit) - numReceived) > 0.01) {
      return res.status(400).json({
        success: false,
        message: `Allocation mismatch: received amount (₹${numReceived}) does not match the sum of fee allocation (₹${computedFeeTarget}) and security deposit (₹${numSecDeposit}).`
      });
    }

    const feeCore = Math.max(0, numReceived - numSecDeposit);
    const totalDue = Math.max(0, numAmount + numLateFee - numDiscount);

    if (Math.abs((feeCore + numSecDeposit) - numReceived) > 0.01) {
      return res.status(400).json({
        success: false,
        message: `Sum of fee allocation (₹${feeCore}) and deposit allocation (₹${numSecDeposit}) must equal total received amount (₹${numReceived}).`
      });
    }

    if (preCheckFee && preCheckFee.status === 'paid' && feeCore > 0) {
      return res.status(400).json({
        success: false,
        message: `Monthly fee for ${month} is already fully paid. Only outstanding security deposit can be collected.`
      });
    }

    if (preCheckFee && preCheckFee.status === 'paid' && breakdown.depositDue === 0) {
      return res.status(400).json({
        success: false,
        message: 'Both monthly fee and security deposit are already fully settled. No payment due.'
      });
    }

    // Generate or validate distinct receipt numbers BEFORE opening transaction
    let generatedFeeReceiptNo = null;
    if (feeCore > 0 && !receiptNo) {
      const branchCode = actualHostel ? actualHostel.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() : 'RCPT';
      if (orgId) {
        try {
          generatedFeeReceiptNo = await InvoiceSequence.getNextReceiptNumber(orgId, branchCode);
        } catch {
          generatedFeeReceiptNo = `RCPT-FEE-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
        }
      } else {
        generatedFeeReceiptNo = `RCPT-FEE-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
      }
    }
    const feeReceiptNo = feeCore > 0 ? (receiptNo || generatedFeeReceiptNo) : null;
    const depositReceiptNo = numSecDeposit > 0
      ? (reqDepositReceiptNo || (feeCore === 0 ? receiptNo : null) || `RCPT-DEP-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`)
      : null;

    if (orgId && (feeReceiptNo || depositReceiptNo)) {
      const [existingReceipt, existingDepositReceipt] = await Promise.all([
        feeReceiptNo
          ? FeePayment.findOne({ receiptNo: feeReceiptNo, organizationId: orgId }).lean()
          : Promise.resolve(null),
        depositReceiptNo
          ? SecurityDeposit.findOne({ receiptNo: depositReceiptNo, organizationId: orgId }).lean()
          : Promise.resolve(null),
      ]);

      if (existingReceipt) {
        if (idempotencyKey && existingReceipt.idempotencyKey === idempotencyKey) {
          return res.status(200).json({
            success: true,
            data: existingReceipt,
            idempotent: true,
            message: 'Payment already recorded successfully (idempotent response)'
          });
        }
        return res.status(409).json({
          success: false,
          message: `Receipt number "${feeReceiptNo}" has already been issued.`
        });
      }

      if (existingDepositReceipt) {
        return res.status(409).json({
          success: false,
          message: `Security Deposit Receipt number "${depositReceiptNo}" has already been issued.`
        });
      }
    }

    // Open transaction ONLY for the authoritative atomic writes
    tx = await startSafeTransaction();
    const session = tx.session;
    const withSession = (q) => (session ? q.session(session) : q);
    const sessionOpts = session ? { session, ordered: true } : { ordered: true };

    const feeFilter = { studentId, month };
    if (orgId) feeFilter.organizationId = orgId;
    let feeRow = await withSession(Fee.findOne(feeFilter));
    if (feeRow && !feeRow.hostel && actualHostel) {
      feeRow.hostel = actualHostel;
    }

    if (feeRow && feeRow.status === 'paid' && feeCore > 0) {
      await tx.abort();
      return res.status(400).json({
        success: false,
        message: `Monthly fee for ${month} is already fully paid. Only outstanding security deposit can be collected.`
      });
    }

    // 1. Ensure or update monthly fee row
    if (!feeRow) {
      const newFees = await Fee.create([{
        studentId,
        organizationId: orgId || null,
        hostelId: student.hostelId || null,
        hostel: actualHostel,
        month,
        amount: numAmount,
        lateFee: numLateFee,
        discount: numDiscount,
        status: 'unpaid',
        paymentMode,
        dueDate: breakdown.dueDate,
        periodStart: breakdown.periodStart,
        periodEnd: breakdown.periodEnd,
        cycleNumber: breakdown.billingCycle?.cycleIndex ?? null,
      }], sessionOpts);
      feeRow = newFees[0];
    } else if (feeCore > 0) {
      feeRow = await Fee.findByIdAndUpdate(
        feeRow._id,
        {
          lateFee: numLateFee,
          discount: numDiscount,
          amount: numAmount,
          ...(breakdown.dueDate && !feeRow.dueDate ? { dueDate: breakdown.dueDate } : {}),
        },
        session ? { new: true, session } : { new: true }
      );
    }

    const now = new Date();
    const primaryReceiptNo = feeReceiptNo || depositReceiptNo;
    let newPaidAmount = (feeRow.paidAmount || 0) + (feeCore > 0 ? feeCore : 0);

    // Build receipt snapshot in memory (zero post-commit re-reads/rewrites) using trusted canonical URL
    const { CANONICAL_FRONTEND_URL } = require('../config/domains');
    const trustedBaseUrl = process.env.CLIENT_URL || CANONICAL_FRONTEND_URL;
    const paymentId = new mongoose.Types.ObjectId();
    const previouslyCollected = breakdown.securityDepositCollected || 0;
    const totalPaidNow = previouslyCollected + numSecDeposit;
    const isDepositSettled = numSecDeposit > 0 && totalPaidNow >= breakdown.securityDepositRequired;
    const depositDocForSnapshot = numSecDeposit > 0
      ? {
          amount: breakdown.securityDepositRequired || student.securityDeposit || numSecDeposit,
          paidAmount: totalPaidNow,
          status: isDepositSettled ? 'collected' : 'pending',
          collectedDate: now,
          paymentMode,
          receiptNo: depositReceiptNo,
          adminName: req.user.name,
          hostel: actualHostel,
        }
      : null;

    const depositSnapshot = numSecDeposit > 0 && depositReceiptNo
      ? receiptService.buildSecurityDepositSnapshot({
          deposit: depositDocForSnapshot,
          student,
          hostel: hostelDoc,
          organization: organizationDoc,
          baseUrl: trustedBaseUrl,
        })
      : null;

    const receiptSnapshot = feeCore > 0 && primaryReceiptNo
      ? receiptService.buildReceiptSnapshot({
          payment: {
            _id: paymentId,
            studentId,
            hostel: actualHostel,
            month,
            amount: feeCore,
            lateFee: numLateFee,
            discount: numDiscount,
            securityDeposit: numSecDeposit,
            paymentMode,
            paymentDate: now,
            receiptNo: primaryReceiptNo,
            depositReceiptNo: depositReceiptNo || undefined,
            adminName: req.user.name,
            transactionId: transactionId || null,
            bankName: bankName || null,
          },
          fee: {
            ...(feeRow.toObject ? feeRow.toObject() : feeRow),
            amount: numAmount,
            lateFee: numLateFee,
            discount: numDiscount,
            paidAmount: newPaidAmount,
            receiptNo: feeReceiptNo,
          },
          student,
          hostel: hostelDoc,
          organization: organizationDoc,
          baseUrl: trustedBaseUrl,
          depositDoc: depositDocForSnapshot,
        })
      : depositSnapshot;

    // 2. Create the FeePayment record with embedded immutable receiptSnapshot
    const payments = await FeePayment.create([{
      _id: paymentId,
      feeId: feeRow._id,
      studentId,
      organizationId: orgId || null,
      hostelId: student.hostelId || null,
      hostel: actualHostel,
      receiptNo: primaryReceiptNo,
      depositReceiptNo: depositReceiptNo || undefined,
      receiptUrl,
      amount: feeCore,
      lateFee: numLateFee,
      discount: numDiscount,
      securityDeposit: numSecDeposit,
      paymentMode,
      paymentDate: now,
      adminId: req.user._id,
      adminName: req.user.name,
      month,
      notes: notes || null,
      transactionId: transactionId || null,
      bankName: bankName || null,
      ...(receiptSnapshot ? { receiptSnapshot } : {}),
      ...(idempotencyKey ? { idempotencyKey } : {}),
    }], sessionOpts);
    const payment = payments[0];

    // 3. Security deposit tracking: update pending deposit or record new collected deposit
    if (numSecDeposit > 0) {
      const pendingDeposit = await withSession(SecurityDeposit.findOne({
        studentId,
        status: 'pending',
        ...(orgId ? { organizationId: orgId } : {}),
      }));

      if (pendingDeposit) {
        pendingDeposit.status = isDepositSettled ? 'collected' : 'pending';
        if (!pendingDeposit.amount || pendingDeposit.amount < totalPaidNow) {
          pendingDeposit.amount = breakdown.securityDepositRequired || student.securityDeposit || totalPaidNow;
        }
        pendingDeposit.paidAmount = totalPaidNow;
        pendingDeposit.collectedDate = now;
        pendingDeposit.paymentMode = paymentMode;
        pendingDeposit.receiptNo = depositReceiptNo;
        pendingDeposit.adminId = req.user._id;
        pendingDeposit.adminName = req.user.name;
        pendingDeposit.feePaymentId = payment._id;
        pendingDeposit.notes = notes || 'Security deposit collected';
        if (depositSnapshot) pendingDeposit.receiptSnapshot = depositSnapshot;
        await pendingDeposit.save(session ? { session } : undefined);
      } else {
        await SecurityDeposit.create([{
          studentId,
          organizationId: orgId || null,
          hostelId: student.hostelId || null,
          hostel: actualHostel,
          amount: breakdown.securityDepositRequired || student.securityDeposit || numSecDeposit,
          paidAmount: totalPaidNow,
          collectedDate: now,
          status: isDepositSettled ? 'collected' : 'pending',
          paymentMode,
          receiptNo: depositReceiptNo,
          adminId: req.user._id,
          adminName: req.user.name,
          feePaymentId: payment._id,
          notes: notes || 'Security deposit collected',
          ...(depositSnapshot ? { receiptSnapshot: depositSnapshot } : {}),
        }], sessionOpts);
      }
    }

    // 4. Update Fee status and advance validDate strictly to settled cycle's periodEnd (never double-jump +1m)
    if (feeCore > 0) {
      if (newPaidAmount >= totalDue) {
        await Fee.findByIdAndUpdate(
          feeRow._id,
          { status: 'paid', paidAmount: newPaidAmount, paidDate: now, receiptNo: feeReceiptNo },
          session ? { session } : undefined
        );
        const settledPeriodEnd = feeRow.periodEnd || breakdown.periodEnd;
        const currentValid = student?.validDate ? new Date(student.validDate) : null;
        let nextValid = null;
        if (settledPeriodEnd) {
          const endDate = new Date(settledPeriodEnd);
          if (!isNaN(endDate.getTime()) && (!currentValid || endDate.getTime() > currentValid.getTime())) {
            nextValid = endDate;
          }
        } else {
          const fallbackBase = new Date(Math.max(currentValid?.getTime() || 0, Date.now()));
          fallbackBase.setMonth(fallbackBase.getMonth() + 1);
          nextValid = fallbackBase;
        }
        if (nextValid) {
          await Student.findByIdAndUpdate(
            studentId,
            { validDate: nextValid },
            session ? { session } : undefined
          );
        }

        if (student?.userId) {
          await Notification.updateMany(
            { userId: student.userId, title: { $regex: /fee|due|reminder/i }, isRead: false },
            { $set: { isRead: true } },
            session ? { session } : undefined
          );
        }
      } else {
        await Fee.findByIdAndUpdate(
          feeRow._id,
          { status: 'partial', paidAmount: newPaidAmount, paidDate: now },
          session ? { session } : undefined
        );
      }
    }

    await tx.commit();

    // Construct structured receipts payload with authoritative branding for immediate download / presentation
    const resolvedBranding = receiptService.resolveBranding(hostelDoc, organizationDoc, actualHostel);
    const feeReceipt = feeCore > 0 ? {
      receiptNo: feeReceiptNo,
      receipt_no: feeReceiptNo,
      amount: feeCore,
      amount_paid: feeCore,
      monthly_fee: numAmount,
      late_fee: numLateFee,
      discount: numDiscount,
      month,
      billing_period: breakdown.periodStart && breakdown.periodEnd
        ? `${new Date(breakdown.periodStart).toLocaleDateString('en-IN')} - ${new Date(breakdown.periodEnd).toLocaleDateString('en-IN')}`
        : undefined,
      payment_mode: paymentMode,
      paymentMode,
      payment_date: now.toISOString(),
      paymentDate: now.toISOString(),
      deposit_collected_separately: numSecDeposit > 0 ? numSecDeposit : null,
      deposit_receipt_no: depositReceiptNo,
      remaining_fee_balance: Math.max(0, totalDue - newPaidAmount),
      student_name: student.name,
      username: student.username,
      student_code: student.studentCode,
      room_no: student.roomNo,
      hostel: resolvedBranding.branchName || actualHostel,
      organizationName: resolvedBranding.organizationName,
      logo: resolvedBranding.logo,
      address: resolvedBranding.address,
      phone: resolvedBranding.phone,
      email: resolvedBranding.email,
      admin_name: req.user.name,
      notes,
    } : null;

    const depositReceipt = numSecDeposit > 0 ? {
      receiptNo: depositReceiptNo,
      receipt_no: depositReceiptNo,
      deposit_amount: numSecDeposit,
      amount: numSecDeposit,
      total_required: breakdown.securityDepositRequired,
      previously_paid: breakdown.securityDepositCollected || 0,
      remaining_balance: Math.max(0, breakdown.depositDue - numSecDeposit),
      payment_mode: paymentMode,
      paymentMode,
      payment_date: now.toISOString(),
      paymentDate: now.toISOString(),
      student_name: student.name,
      username: student.username,
      student_code: student.studentCode,
      room_no: student.roomNo,
      hostel: resolvedBranding.branchName || actualHostel,
      organizationName: resolvedBranding.organizationName,
      logo: resolvedBranding.logo,
      address: resolvedBranding.address,
      phone: resolvedBranding.phone,
      email: resolvedBranding.email,
      admin_name: req.user.name,
      notes,
    } : null;

    return res.status(200).json({
      success: true,
      data: {
        payment,
        feeReceipt,
        depositReceipt,
        receiptSnapshot,
      }
    });
  } catch (error) {
    if (tx) await tx.abort();
    if (error.code === 11000 || error.code === 112 || (error.hasErrorLabel && error.hasErrorLabel('TransientTransactionError')) || (error.message && error.message.includes('Write conflict'))) {
      if (idempotencyKey) {
        for (let attempt = 0; attempt < 6; attempt++) {
          await new Promise((r) => setTimeout(r, 80));
          const existingPayment = await FeePayment.findOne({
            idempotencyKey,
            ...(orgId ? { organizationId: orgId } : {})
          });
          if (existingPayment) {
            return res.status(200).json({
              success: true,
              data: existingPayment,
              idempotent: true,
              message: 'Payment already recorded successfully (idempotent response)'
            });
          }
        }
      }
      return res.status(409).json({ success: false, message: 'Concurrent write conflict or duplicate receipt detected' });
    }
    console.error('Error in collectPayment:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Send fee statement / reminder email to a student
// @route   POST /api/fees/send-reminder/:studentId
// @access  Admin
const sendFeeReminderEmail = async (req, res) => {
  try {
    const { studentId } = req.params;
    const { month } = req.body;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const studentQuery = { _id: studentId };
    if (orgId && !isSuperAdmin) {
      studentQuery.organizationId = orgId;
    }

    const student = await Student.findOne(studentQuery);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }
    if (!isSuperAdmin && !assertHostelAccess(req, student)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    if (!student.email || !student.email.includes('@')) {
      return res.status(400).json({ success: false, message: 'Student has no registered email address' });
    }

    const targetMonth = month || new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date());
    const fee = await Fee.findOne({ studentId: student._id, month: targetMonth });

    const monthlyAmount = fee?.amount ?? (student.fees || 0);
    const lateFee = fee?.lateFee || 0;
    const paidAmount = fee?.paidAmount || 0;
    const discount = fee?.discount || 0;
    const totalDue = fee ? Math.max(0, monthlyAmount + lateFee - paidAmount - discount) : (student.fees || 0);
    const feeStatus = fee ? (fee.status || (totalDue === 0 ? 'paid' : 'pending')) : (totalDue === 0 ? 'paid' : 'pending');

    const emailUtils = require('../utils/email');
    const esc = emailUtils.escapeHtml;
    const safeHostel = esc(student.hostel || '');
    const safeStudentName = esc(student.name || 'Resident');
    const safeTargetMonth = esc(targetMonth || '');
    const safeStudentCode = esc(student.studentCode || student.username || '');
    const safeRoomNo = esc(student.roomNo || 'N/A');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1e293b; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0;">
        <div style="text-align: center; border-bottom: 2px solid #f1f5f9; padding-bottom: 16px; margin-bottom: 20px;">
          <h2 style="color: #6366f1; margin: 0 0 6px 0;">Hostel Fee Statement & Notice</h2>
          <p style="color: #64748b; font-size: 14px; margin: 0;">${safeHostel} Hostel — Resident Billing</p>
        </div>

        <p style="font-size: 15px; line-height: 1.5; margin: 0 0 16px 0;">
          Dear <strong>${safeStudentName}</strong>,
        </p>
        <p style="font-size: 14px; line-height: 1.5; color: #475569; margin: 0 0 16px 0;">
          Here is your official hostel fee status statement for the billing period of <strong>${safeTargetMonth}</strong>.
        </p>

        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px; margin-bottom: 20px;">
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="color: #64748b; padding: 6px 0;">Student Code:</td>
              <td style="color: #0f172a; font-weight: 600; text-align: right; font-family: monospace;">${safeStudentCode}</td>
            </tr>
            <tr>
              <td style="color: #64748b; padding: 6px 0;">Room No:</td>
              <td style="color: #0f172a; font-weight: 600; text-align: right;">${safeRoomNo}</td>
            </tr>
            <tr>
              <td style="color: #64748b; padding: 6px 0;">Fee Month:</td>
              <td style="color: #0f172a; font-weight: 600; text-align: right;">${safeTargetMonth}</td>
            </tr>
            <tr>
              <td style="color: #64748b; padding: 6px 0;">Monthly Rent:</td>
              <td style="color: #0f172a; font-weight: 600; text-align: right;">₹${monthlyAmount.toLocaleString('en-IN')}</td>
            </tr>
            ${lateFee > 0 ? `
            <tr>
              <td style="color: #d97706; padding: 6px 0;">Late Fee:</td>
              <td style="color: #d97706; font-weight: 600; text-align: right;">₹${lateFee.toLocaleString('en-IN')}</td>
            </tr>` : ''}
            ${paidAmount > 0 ? `
            <tr>
              <td style="color: #10b981; padding: 6px 0;">Paid Amount:</td>
              <td style="color: #10b981; font-weight: 600; text-align: right;">₹${paidAmount.toLocaleString('en-IN')}</td>
            </tr>` : ''}
            <tr style="border-top: 1px solid #e2e8f0;">
              <td style="color: #0f172a; font-weight: 700; padding: 10px 0 0 0; font-size: 15px;">Total Balance Due:</td>
              <td style="color: ${totalDue > 0 ? '#ef4444' : '#10b981'}; font-weight: 700; text-align: right; padding: 10px 0 0 0; font-size: 16px;">
                ₹${totalDue.toLocaleString('en-IN')} (${totalDue > 0 ? 'Pending' : 'Settled'})
              </td>
            </tr>
          </table>
        </div>

        <p style="font-size: 13px; color: #64748b; line-height: 1.5; margin: 0 0 16px 0;">
          Hostel fees are collected offline at the hostel administration desk. Please contact your branch administrator or warden to clear any outstanding dues.
        </p>

        <div style="border-top: 1px solid #f1f5f9; padding-top: 14px; margin-top: 20px; font-size: 12px; color: #94a3b8;">
          <p style="margin: 0;">Sent by ${safeHostel} Hostel Administration via Hosteliq.</p>
        </div>
      </div>
    `;

    await emailUtils.sendEmail({
      to: student.email,
      subject: `Hostel Fee Statement — ${targetMonth} (${student.hostel} Hostel)`,
      html,
      text: `Hello ${student.name}, your hostel fee for ${targetMonth} at ${student.hostel} is ₹${totalDue} (${feeStatus.toUpperCase()}). Please contact hostel administration for payment clearance.`,
      purpose: 'FEE_REMINDER',
      targetStudentId: student._id,
      metadata: { month: targetMonth, totalDue, monthlyAmount },
    });

    return res.status(200).json({
      success: true,
      message: `Fee statement email sent successfully to ${student.email}`,
    });
  } catch (error) {
    console.error('sendFeeReminderEmail error:', error);
    return res.status(500).json({ success: false, message: error.message || 'Failed to send fee statement email' });
  }
};

module.exports = {
  getFeeManagementDashboard,
  calculatePayableFeeEndpoint,
  getStudentFeeSummary,
  getFees,
  createFee,
  updateFee,
  generateMonthlyFees,
  getFeePayments,
  getSecurityDeposits,
  collectPayment,
  sendFeeReminderEmail,
};
