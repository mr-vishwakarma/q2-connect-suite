const mongoose = require('mongoose');
const Fee = require('../models/Fee');
const FeePayment = require('../models/FeePayment');
const SecurityDeposit = require('../models/SecurityDeposit');
const Student = require('../models/Student');
const Hostel = require('../models/Hostel');
const Settings = require('../models/Settings');
const {
  calculateCycleDueDate,
  getNextMonthlyDueDate,
  calculateBillingPeriod,
  calculateLateFeeBreakdown,
  normalizeToDateOnly,
  MONTH_NAMES,
} = require('../utils/billingCycle');

/**
 * Normalizes month labels like "December 2026", "december 2026", or "2026-12" to "YYYY-MM".
 */
function normalizeMonthKey(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${String(parseInt(iso[2], 10)).padStart(2, '0')}`;
  }
  const parts = s.split(/\s+/);
  if (parts.length === 2) {
    const mIdx = MONTH_NAMES.findIndex((m) => m.toLowerCase() === parts[0].toLowerCase());
    const y = parseInt(parts[1], 10);
    if (mIdx >= 0 && Number.isFinite(y)) {
      return `${y}-${String(mIdx + 1).padStart(2, '0')}`;
    }
  }
  return s.toLowerCase();
}

const isValidObjectIdHex = (val) => {
  if (!val) return false;
  if (val instanceof mongoose.Types.ObjectId) return true;
  return /^[0-9a-fA-F]{24}$/.test(String(val).trim());
};

const feeService = {
  async getDashboardData({
    hostel,
    organizationId,
    hostelScope = null,
    page = 1,
    limit = 100,
    sortBy = 'roomNo',
    sortOrder = 'asc',
    search = '',
    status = '',
    month = '',
  }) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitAmount = Math.min(200, Math.max(1, parseInt(limit, 10) || 100));
    const skipAmount = (pageNum - 1) * limitAmount;

    const studentMatch = { isActive: { $ne: false } };
    let normalizedOrgId = organizationId;
    if (organizationId && !(organizationId instanceof mongoose.Types.ObjectId) && isValidObjectIdHex(organizationId)) {
      normalizedOrgId = new mongoose.Types.ObjectId(String(organizationId).trim());
    }
    if (normalizedOrgId) studentMatch.organizationId = normalizedOrgId;

    if (hostel && hostel !== 'All') {
      const cleanHostel = String(hostel).trim();
      if (isValidObjectIdHex(cleanHostel)) {
        const hObjId = new mongoose.Types.ObjectId(cleanHostel);
        const hDoc = await Hostel.findById(hObjId).select('code').lean();
        studentMatch.$or = hDoc?.code
          ? [{ hostelId: hObjId }, { hostel: hDoc.code }]
          : [{ hostelId: hObjId }];
      } else {
        const escaped = cleanHostel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const hostelRegex = new RegExp(`^${escaped}$`, 'i');
        const hQuery = { code: hostelRegex, isDeleted: { $ne: true } };
        if (normalizedOrgId) hQuery.organizationId = normalizedOrgId;
        const hDoc = await Hostel.findOne(hQuery).select('_id code').lean();
        if (hDoc?._id) {
          studentMatch.$or = [{ hostel: hostelRegex }, { hostelId: hDoc._id }];
        } else {
          studentMatch.hostel = hostelRegex;
        }
      }
    } else if (hostelScope) {
      const scopeConds = [];
      if (Array.isArray(hostelScope.objectIds) && hostelScope.objectIds.length > 0) {
        scopeConds.push({ hostelId: { $in: hostelScope.objectIds } });
      }
      if (Array.isArray(hostelScope.codes) && hostelScope.codes.length > 0) {
        scopeConds.push({ hostel: { $in: hostelScope.codes } });
      }
      if (scopeConds.length > 0) {
        studentMatch.$or = scopeConds;
      } else {
        studentMatch._id = { $in: [] };
      }
    }

    // Authoritative branch-wide base match (before search/status page filters)
    const branchBaseMatch = { ...studentMatch };

    if (search && String(search).trim()) {
      const safeSearch = String(search).trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchRx = new RegExp(safeSearch, 'i');
      const searchClause = {
        $or: [
          { name: searchRx },
          { username: searchRx },
          { phone: searchRx },
          { roomNo: searchRx },
          { studentCode: searchRx },
        ],
      };
      if (studentMatch.$or) {
        studentMatch.$and = [...(studentMatch.$and || []), { $or: studentMatch.$or }, searchClause];
        delete studentMatch.$or;
      } else {
        studentMatch.$and = [...(studentMatch.$and || []), searchClause];
      }
    }

    const now = new Date();
    const normalizedStatus = status ? String(status).toLowerCase().trim() : '';
    const cleanMonth = month ? String(month).trim() : '';

    const sortDirection = String(sortOrder).toLowerCase() === 'desc' ? -1 : 1;
    const sortStage = {};
    if (sortBy === 'name') {
      sortStage.name = sortDirection;
      sortStage.roomNo = 1;
    } else if (sortBy === 'createdAt') {
      sortStage.createdAt = sortDirection;
    } else {
      // Default: Natural Room Number sorting, secondary Name ascending
      sortStage.roomNo = sortDirection;
      sortStage.name = 1;
    }
    sortStage._id = 1;

    // Optional server-side fee status filter stages
    const feeFilterStages = [];
    if (normalizedStatus && normalizedStatus !== 'all') {
      const feeLookupMatch = cleanMonth
        ? [{ $eq: ['$studentId', '$$sid'] }, { $eq: ['$month', cleanMonth] }]
        : [{ $eq: ['$studentId', '$$sid'] }];
      feeFilterStages.push({
        $lookup: {
          from: 'fees',
          let: { sid: '$_id' },
          pipeline: [
            { $match: { $expr: { $and: feeLookupMatch } } },
            { $project: { status: 1, dueDate: 1, amount: 1, lateFee: 1, discount: 1, paidAmount: 1 } },
          ],
          as: '_feeFilterDocs',
        },
      });
      if (normalizedStatus === 'paid') {
        feeFilterStages.push({
          $match: {
            _feeFilterDocs: { $ne: [] },
            '_feeFilterDocs.status': { $nin: ['unpaid', 'partial'] },
          },
        });
      } else if (normalizedStatus === 'overdue') {
        feeFilterStages.push({
          $match: {
            _feeFilterDocs: {
              $elemMatch: { status: { $in: ['unpaid', 'partial'] }, dueDate: { $lt: now } },
            },
          },
        });
      } else if (normalizedStatus === 'unpaid' || normalizedStatus === 'pending') {
        feeFilterStages.push({
          $match: {
            $or: [
              { _feeFilterDocs: { $size: 0 } },
              { '_feeFilterDocs.status': { $in: ['unpaid', 'partial'] } },
            ],
          },
        });
      } else if (normalizedStatus === 'partial') {
        feeFilterStages.push({
          $match: { '_feeFilterDocs.status': 'partial' },
        });
      }
      feeFilterStages.push({ $project: { _feeFilterDocs: 0 } });
    }

    const pipeline = [
      { $match: studentMatch },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          'user.role': { $ne: 'admin' },
          'user.admin': { $ne: true },
          'user.isActive': { $ne: false },
        },
      },
      ...feeFilterStages,
      { $sort: sortStage },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [{ $skip: skipAmount }, { $limit: limitAmount }],
        },
      },
    ];

    // Branch-wide authoritative summary across ALL active residents (never limited to page slice)
    const summaryPipeline = [
      { $match: branchBaseMatch },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          pipeline: [{ $project: { role: 1, admin: 1, isActive: 1 } }],
          as: 'user',
        },
      },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          'user.role': { $ne: 'admin' },
          'user.admin': { $ne: true },
          'user.isActive': { $ne: false },
        },
      },
      {
        $lookup: {
          from: 'fees',
          let: { sid: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: cleanMonth
                    ? [{ $eq: ['$studentId', '$$sid'] }, { $eq: ['$month', cleanMonth] }]
                    : [{ $eq: ['$studentId', '$$sid'] }],
                },
              },
            },
            {
              $project: {
                netExpected: {
                  $max: [
                    0,
                    {
                      $subtract: [
                        { $add: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$lateFee', 0] }] },
                        { $ifNull: ['$discount', 0] },
                      ],
                    },
                  ],
                },
                paidAmount: { $ifNull: ['$paidAmount', 0] },
                status: 1,
                dueDate: 1,
              },
            },
            {
              $project: {
                netExpected: 1,
                paidAmount: 1,
                pending: {
                  $cond: [
                    { $eq: ['$status', 'paid'] },
                    0,
                    { $max: [0, { $subtract: ['$netExpected', '$paidAmount'] }] },
                  ],
                },
                isOverdue: {
                  $and: [
                    { $ne: ['$status', 'paid'] },
                    { $ne: ['$dueDate', null] },
                    { $lt: ['$dueDate', now] },
                  ],
                },
              },
            },
          ],
          as: 'feeDocs',
        },
      },
      {
        $project: {
          studentFee: { $ifNull: ['$fees', 0] },
          hasFees: { $gt: [{ $size: '$feeDocs' }, 0] },
          expected: { $sum: '$feeDocs.netExpected' },
          collected: { $sum: '$feeDocs.paidAmount' },
          pending: { $sum: '$feeDocs.pending' },
          overdue: {
            $sum: {
              $map: {
                input: '$feeDocs',
                as: 'fd',
                in: { $cond: ['$$fd.isOverdue', '$$fd.pending', 0] },
              },
            },
          },
          upcoming: {
            $sum: {
              $map: {
                input: '$feeDocs',
                as: 'fd',
                in: { $cond: ['$$fd.isOverdue', 0, '$$fd.pending'] },
              },
            },
          },
        },
      },
      {
        $group: {
          _id: null,
          totalStudents: { $sum: 1 },
          totalExpected: {
            $sum: { $cond: ['$hasFees', '$expected', '$studentFee'] },
          },
          totalCollected: { $sum: '$collected' },
          totalPending: {
            $sum: { $cond: ['$hasFees', '$pending', '$studentFee'] },
          },
          overdueAmount: { $sum: '$overdue' },
          upcomingAmount: {
            $sum: { $cond: ['$hasFees', '$upcoming', '$studentFee'] },
          },
        },
      },
    ];

    const [result, summaryResult] = await Promise.all([
      Student.aggregate(pipeline).collation({ locale: 'en', numericOrdering: true }),
      Student.aggregate(summaryPipeline),
    ]);

    const total = result[0]?.metadata[0] ? result[0].metadata[0].total : 0;
    const paginatedStudents = result[0]?.data || [];

    const rawSummary = summaryResult[0] || {};
    const totalExpected = Number(rawSummary.totalExpected || 0);
    const totalCollected = Number(rawSummary.totalCollected || 0);
    const totalPending = Number(rawSummary.totalPending || 0);
    const summary = {
      totalStudents: Number(rawSummary.totalStudents || 0),
      totalExpected,
      totalCollected,
      totalPending,
      overdueAmount: Number(rawSummary.overdueAmount || 0),
      upcomingAmount: Number(rawSummary.upcomingAmount || 0),
      collectionRate:
        totalExpected > 0
          ? Math.min(100, Math.round((totalCollected / totalExpected) * 1000) / 10)
          : 0,
    };

    const studentIds = paginatedStudents.map((s) => s._id);

    const [fees, payments, deposits, hostelSettings] = await Promise.all([
      studentIds.length
        ? Fee.find({ studentId: { $in: studentIds }, ...(cleanMonth ? { month: cleanMonth } : {}) })
            .select('-createdAt -updatedAt -__v')
            .sort({ createdAt: -1 })
            .lean()
        : Promise.resolve([]),
      studentIds.length
        ? FeePayment.find({ studentId: { $in: studentIds } })
            .select('-createdAt -updatedAt -__v')
            .sort({ paymentDate: -1 })
            .lean()
        : Promise.resolve([]),
      studentIds.length
        ? SecurityDeposit.find({ studentId: { $in: studentIds } })
            .select('-createdAt -updatedAt -__v')
            .lean()
        : Promise.resolve([]),
      organizationId ? Settings.find({ organizationId }).lean() : Settings.find({}).lean(),
    ]);

    // Build fast settings map for late fee calculations
    const settingsMap = new Map();
    hostelSettings.forEach((s) => {
      const key = s.hostel;
      settingsMap.set(key, s);
    });

    const mappedStudents = paginatedStudents.map((s) => ({
      id: s._id,
      user_id: s.user._id,
      name: s.name,
      phone: s.phone,
      parent_phone: s.parentPhone,
      room_no: s.roomNo,
      floor: s.floor || null,
      profile_photo: s.profilePhoto || null,
      fees: s.fees,
      security_deposit: s.securityDeposit || 0,
      start_date: s.startDate,
      valid_date: s.validDate,
      username: s.username,
      student_code: s.studentCode || null,
      welcome_email_status: s.welcomeEmailStatus || 'pending',
    }));

    const mappedFees = fees.map((f) => ({
      id: f._id,
      student_id: f.studentId,
      month: f.month,
      amount: f.amount,
      paid_date: f.paidDate,
      payment_mode: f.paymentMode,
      status: f.status,
      due_date: f.dueDate,
      period_start: f.periodStart || null,
      period_end: f.periodEnd || null,
      cycle_number: f.cycleNumber || null,
      late_fee: f.lateFee,
      discount: f.discount,
      paid_amount: f.paidAmount,
      receipt_no: f.receiptNo,
      notes: f.notes,
    }));

    const mappedPayments = payments.map((p) => ({
      id: p._id,
      fee_id: p.feeId,
      student_id: p.studentId,
      receipt_no: p.receiptNo,
      deposit_receipt_no: p.depositReceiptNo || null,
      amount: p.amount,
      late_fee: p.lateFee,
      discount: p.discount,
      security_deposit: p.securityDeposit,
      payment_mode: p.paymentMode,
      payment_date: p.paymentDate,
      admin_name: p.adminName,
      month: p.month,
      notes: p.notes,
    }));

    const mappedDeposits = deposits.map((d) => ({
      id: d._id,
      student_id: d.studentId,
      amount: d.amount,
      paid_amount: d.paidAmount !== undefined ? d.paidAmount : (d.status === 'collected' ? d.amount : 0),
      receipt_no: d.receiptNo || null,
      payment_mode: d.paymentMode || null,
      status: d.status,
      collected_date: d.collectedDate,
      refund_date: d.refundDate,
      notes: d.notes || null,
    }));

    return {
      students: mappedStudents,
      fees: mappedFees,
      payments: mappedPayments,
      deposits: mappedDeposits,
      summary,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitAmount),
      limit: limitAmount,
    };
  },

  /**
   * Central Authoritative Fee Calculation Service
   * 
   * Computes base fee, paid amount, outstanding amount, derived due date from joining date,
   * applicable late fee based on tenant policy, one-time security deposit due, and total payable.
   * 
   * Strict business rules:
   * - Recurring monthly due dates derive canonically from student.startDate (joining date)
   * - Security deposit is a ONE-TIME charge and is NEVER added into recurring monthly rent
   * - When all existing fees are paid, derives next eligible billing cycle and due date
   * - Unpaid previous cycles (arrears) take precedence over skipping forward
   * - Stored fee configuration is authoritative; no hardcoded ₹520
   */
  async calculatePayableFee({
    studentId,
    hostelId,
    feeId,
    feeMonth,
    organizationId,
    asOfDate,
  }) {
    if (!studentId) {
      const err = new Error('studentId is required for fee calculation');
      err.statusCode = 400;
      throw err;
    }

    const studentQuery = { _id: studentId };
    if (organizationId) studentQuery.organizationId = organizationId;

    const student = await Student.findOne(studentQuery).lean();
    if (!student) {
      const error = new Error('Student not found in your organization');
      error.statusCode = 404;
      throw error;
    }

    // Determine target hostel
    const targetHostel = student.hostel || 'Q2';
    const targetHostelId = student.hostelId || hostelId;
    const effectiveOrgId = student.organizationId || organizationId || null;

    // Load hostel configuration, settings, existing fees, and deposits in parallel
    const hostelLookupPromise = isValidObjectIdHex(targetHostelId)
      ? Hostel.findById(targetHostelId).lean()
      : effectiveOrgId
      ? Hostel.findOne({ organizationId: effectiveOrgId, code: targetHostel }).lean()
      : Promise.resolve(null);

    const settingsLookupPromise = effectiveOrgId
      ? Settings.findOne({
          organizationId: effectiveOrgId,
          $or: [
            { hostel: targetHostel },
            ...(isValidObjectIdHex(targetHostelId) ? [{ hostelId: targetHostelId }] : []),
          ],
        }).lean()
      : Settings.findOne({ hostel: targetHostel }).lean();

    const feesLookupPromise = Fee.find({
      studentId: student._id,
      ...(organizationId ? { organizationId } : {}),
    })
      .sort({ createdAt: 1, dueDate: 1 })
      .lean();

    const depositsLookupPromise = SecurityDeposit.find({
      studentId: student._id,
      ...(organizationId ? { organizationId } : {}),
    }).lean();

    const [initialHostelDoc, initialSettings, allStudentFees, depositRecords] = await Promise.all([
      hostelLookupPromise,
      settingsLookupPromise,
      feesLookupPromise,
      depositsLookupPromise,
    ]);

    let hostelDoc = initialHostelDoc;
    if (!hostelDoc && isValidObjectIdHex(targetHostelId) && effectiveOrgId) {
      hostelDoc = await Hostel.findOne({ organizationId: effectiveOrgId, code: targetHostel }).lean();
    }

    let settings = initialSettings;
    if (!settings && effectiveOrgId && hostelDoc?._id && !isValidObjectIdHex(targetHostelId)) {
      settings = await Settings.findOne({
        organizationId: effectiveOrgId,
        hostelId: hostelDoc._id,
      }).lean();
    }

    const lateFeePerDay = Number(settings?.lateFeePerDay ?? hostelDoc?.settings?.lateFeePerDay ?? 20);
    const gracePeriodDays = Number(settings?.gracePeriodDays ?? hostelDoc?.settings?.gracePeriodDays ?? 5);

    // Canonical joining date anchor
    const joiningDate = student.startDate || student.createdAt || new Date();

    // Resolve which fee / cycle is being calculated
    let fee = null;
    let cycleIndex = 0;
    let targetBillingPeriod = null;

    if (feeId) {
      fee = allStudentFees.find((f) => String(f._id) === String(feeId));
    } else if (feeMonth) {
      const targetKey = normalizeMonthKey(feeMonth);
      fee = allStudentFees.find((f) => normalizeMonthKey(f.month) === targetKey);
      if (!fee) {
        const parts = feeMonth.trim().split(/\s+/);
        const isoMatch = feeMonth.trim().match(/^(\d{4})-(\d{1,2})$/);
        let targetM = -1;
        let targetY = NaN;
        if (parts.length === 2) {
          targetM = MONTH_NAMES.findIndex((m) => m.toLowerCase() === parts[0].toLowerCase());
          targetY = parseInt(parts[1], 10);
        } else if (isoMatch) {
          targetY = parseInt(isoMatch[1], 10);
          targetM = parseInt(isoMatch[2], 10) - 1;
        }
        const joinD = new Date(joiningDate);
        if (targetM >= 0 && !isNaN(targetY) && !isNaN(joinD.getTime())) {
          // Allow negative diff without clamping so explicitly selected months NEVER silently flip!
          const diff = (targetY - joinD.getFullYear()) * 12 + (targetM - joinD.getMonth());
          cycleIndex = diff;
          targetBillingPeriod = calculateBillingPeriod(joiningDate, diff);
        }
      }
    } else {
      // Default: Find the oldest unpaid or partial fee record (Case A & Case C: preserve arrears)
      const oldestUnpaid = allStudentFees.find((f) => f.status === 'unpaid' || f.status === 'partial');
      if (oldestUnpaid) {
        fee = oldestUnpaid;
      } else if (allStudentFees.length > 0) {
        // Case B: All existing cycles are fully settled.
        // Resolve the next eligible cycle index
        cycleIndex = allStudentFees.length;
        targetBillingPeriod = calculateBillingPeriod(joiningDate, cycleIndex);
      } else {
        // First admission cycle (cycle 0)
        cycleIndex = 0;
        targetBillingPeriod = calculateBillingPeriod(joiningDate, 0);
      }
    }

    // Determine authoritative base fee amount
    const studentContractedFee = Number(student.fees || 0);
    const baseMonthlyFee = studentContractedFee > 0 ? studentContractedFee : Number(fee?.amount || 0);
    const paidAmount = Number(fee?.paidAmount || 0);
    const discount = Number(fee?.discount || 0);
    const isExplicitlyPaid = fee?.status === 'paid';
    const outstandingBase = isExplicitlyPaid ? 0 : Math.max(0, baseMonthlyFee - paidAmount);
    let feeStatus = isExplicitlyPaid ? 'paid' : (outstandingBase === 0 ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid'));

    // Determine authoritative Due Date & Billing Period
    let dueDate = null;
    let periodStart = null;
    let periodEnd = null;
    let resolvedMonth = feeMonth || fee?.month;

    if (fee) {
      // Existing fee record
      if (fee.dueDate) {
        dueDate = new Date(fee.dueDate);
      } else {
        // If due date was missing on historical record, derive from student joining date
        const feeIdx = allStudentFees.findIndex((f) => String(f._id) === String(fee._id));
        dueDate = calculateCycleDueDate(joiningDate, Math.max(0, feeIdx));
      }
      periodStart = fee.periodStart ? new Date(fee.periodStart) : dueDate;
      periodEnd = fee.periodEnd ? new Date(fee.periodEnd) : new Date(dueDate.getTime() + 30 * 24 * 60 * 60 * 1000);
      resolvedMonth = fee.month;
    } else {
      // New / Next billing cycle
      if (!targetBillingPeriod) {
        targetBillingPeriod = calculateBillingPeriod(joiningDate, cycleIndex);
      }
      dueDate = targetBillingPeriod.dueDate;
      periodStart = targetBillingPeriod.periodStart;
      periodEnd = targetBillingPeriod.periodEnd;
      resolvedMonth = feeMonth ? feeMonth.trim() : targetBillingPeriod.feeMonth;
    }

    // Authoritative Centralized Late Fee Calculation (Phase 3)
    const calculationDate = asOfDate || new Date();
    const lateFeeBreakdown = calculateLateFeeBreakdown({
      dueDate,
      asOfDate: calculationDate,
      gracePeriodDays,
      lateFeePerDay,
      isPaid: feeStatus === 'paid',
      historicalLateFee: fee?.lateFee,
    });

    const applicableLateFee = lateFeeBreakdown.lateFee;
    const daysOverdue = lateFeeBreakdown.overdueDays;
    const chargeableDays = lateFeeBreakdown.chargeableDays;
    const isOverdue = lateFeeBreakdown.isOverdue;

    if (feeStatus !== 'paid') {
      feeStatus = isOverdue ? 'overdue' : (paidAmount > 0 ? 'partial' : 'unpaid');
    }

    // Security Deposit: STRICT ONE-TIME CHARGE (Phase 4) (pre-fetched in parallel above)
    let requiredDeposit = Number(student.securityDeposit || 0);
    if (!requiredDeposit && depositRecords.length > 0) {
      requiredDeposit = depositRecords.reduce((max, d) => Math.max(max, Number(d.amount || 0)), 0);
    }

    const collectedDeposit = depositRecords.reduce((sum, d) => {
      if (d.paidAmount !== undefined && d.paidAmount !== null) {
        return sum + Number(d.paidAmount || 0);
      }
      if (d.status === 'collected' || d.status === 'held') {
        return sum + Number(d.amount || 0);
      }
      return sum;
    }, 0);
    const depositDue = Math.max(0, requiredDeposit - collectedDeposit);

    // Monthly Rent Total: ONLY base + late fee - discount (DO NOT add deposit here!)
    const monthlyTotal = feeStatus === 'paid' ? 0 : Math.max(0, outstandingBase + applicableLateFee - discount);

    // Total Payable: Separate combination (Monthly Fee + One-Time Security Deposit Due)
    const totalPayable = monthlyTotal + depositDue;

    return {
      success: true,
      studentId: student._id,
      studentName: student.name,
      username: student.username,
      roomNo: student.roomNo,
      hostel: targetHostel,
      joiningDate,
      billingCycle: {
        periodStart,
        periodEnd,
        dueDate,
        feeMonth: resolvedMonth,
        cycleIndex,
      },
      feeId: fee?._id || null,
      feeMonth: resolvedMonth,
      dueDate,
      periodStart,
      periodEnd,
      baseFee: baseMonthlyFee,
      paidAmount,
      discount,
      outstandingAmount: outstandingBase,
      monthlyTotal,
      applicableLateFee,
      overdueDays: daysOverdue,
      chargeableDays,
      gracePeriodDays,
      lateFeePerDay,
      isOverdue,
      feeStatus,
      status: feeStatus,
      // Security Deposit explicitly distinct from recurring monthly rent
      securityDepositRequired: requiredDeposit,
      securityDepositCollected: collectedDeposit,
      depositDue,
      isDepositFullyPaid: depositDue === 0,
      totalPayable,
    };
  },
  normalizeMonthKey,
};

module.exports = feeService;
