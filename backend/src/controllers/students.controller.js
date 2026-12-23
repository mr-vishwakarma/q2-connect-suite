const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Student = require('../models/Student');
const Room = require('../models/Room');
const Notification = require('../models/Notification');
const RegistrationForm = require('../models/RegistrationForm');
const InvoiceSequence = require('../models/InvoiceSequence');
const { sendStudentCredentials, sendAdminNewStudentRegisteredNotification, getTrustedFrontendUrl } = require('../utils/email');
const { addEmailJob } = require('../queues/queueManager');
const studentService = require('../services/student.service');
const courseCatalogService = require('../services/courseCatalog.service');
const { parsePagination, getPaginationMeta } = require('../utils/pagination');
const { startSafeTransaction } = require('../utils/transaction');
const { logAuditAction } = require('../middleware/audit.middleware');
const { assertHostelAccess, getScopedHostelFilter } = require('../utils/assertHostelAccess');
const { escapeRegex } = require('../utils/escapeRegex');
const { revokeAllUserSessions } = require('../services/session.service');
const { ensureInitialPublishedForm } = require('../services/registrationTemplate.service');
const {
  resolveAndValidateStudentCustomSubmission,
  validateStudentCustomSubmission,
  getActiveFieldsForStage,
  computeProfileCompletionMetrics,
  markSubmittedCustomFieldsUsed,
  redactConfidentialStudentFields,
} = require('../services/registrationValidation.service');

// @desc    Get all students (with optional hostel filter)
// @route   GET /api/students
// @access  Admin
const getAllStudents = async (req, res) => {
  try {
    const { hostel, search, profileStatus } = req.query;
    const { page, limit: limitAmount, skip: skipAmount } = parsePagination(req.query, 50);

    const studentMatch = { isActive: { $ne: false } };
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    // Enforce Tenant Scoping (fail closed)
    if (!isSuperAdmin) {
      if (!orgId) {
        return res.status(403).json({
          success: false,
          message: 'Organization tenant context is required',
        });
      }
      studentMatch.organizationId = orgId;
    } else if (orgId) {
      studentMatch.organizationId = orgId;
    }

    if (hostel && hostel !== 'All') {
      if (!isSuperAdmin && !assertHostelAccess(req, hostel)) {
        return res.status(403).json({
          success: false,
          message: 'Access denied for this hostel branch',
        });
      }
      studentMatch.hostel = hostel;
    } else if (!isSuperAdmin) {
      const scope = getScopedHostelFilter(req);
      if (scope) {
        const conds = [];
        if (scope.codes.length > 0) conds.push({ hostel: { $in: scope.codes } });
        if (scope.objectIds.length > 0) conds.push({ hostelId: { $in: scope.objectIds } });
        if (conds.length === 1) {
          Object.assign(studentMatch, conds[0]);
        } else if (conds.length > 1) {
          studentMatch.$and = studentMatch.$and || [];
          studentMatch.$and.push({ $or: conds });
        } else {
          studentMatch._id = { $in: [] };
        }
      }
    }

    if (profileStatus && profileStatus !== 'ALL') {
      const normalizedProfileStatus = String(profileStatus).toUpperCase().trim();
      if (normalizedProfileStatus === 'COMPLETED' || normalizedProfileStatus === 'SUBMITTED') {
        studentMatch.profileCompletionStatus = 'SUBMITTED';
      } else if (['PENDING', 'IN_PROGRESS', 'NEEDS_UPDATE', 'NOT_REQUIRED'].includes(normalizedProfileStatus)) {
        studentMatch.profileCompletionStatus = normalizedProfileStatus;
      }
    }

    if (search) {
      const safeSearch = escapeRegex(search);
      if (safeSearch) {
        studentMatch.$or = [
          { name: { $regex: safeSearch, $options: 'i' } },
          { username: { $regex: safeSearch, $options: 'i' } },
          { phone: { $regex: safeSearch, $options: 'i' } },
          { roomNo: { $regex: safeSearch, $options: 'i' } },
          { studentCode: { $regex: safeSearch, $options: 'i' } },
        ];
      }
    }

    const pipeline = [
      { $match: studentMatch },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          as: 'user'
        }
      },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: false } },
      {
        $match: {
          'user.role': { $ne: 'admin' },
          'user.admin': { $ne: true },
          'user.isActive': { $ne: false }
        }
      },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [{ $skip: skipAmount }, { $limit: limitAmount }]
        }
      }
    ];

    const result = await Student.aggregate(pipeline);
    
    const total = result[0].metadata[0] ? result[0].metadata[0].total : 0;
    const paginatedStudents = result[0].data.map(s => {
       s.userId = {
         _id: s.user._id,
         role: s.user.role,
         isActive: s.user.isActive,
         admin: s.user.admin
       };
       delete s.user;
       return redactConfidentialStudentFields(s, req.user);
    });

    return res.status(200).json({
      success: true,
      data: paginatedStudents,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / limitAmount),
      limit: limitAmount
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get single student
// @route   GET /api/students/:id
// @access  Admin or the student themselves
const getStudent = async (req, res) => {
  try {
    let student;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (req.params.id === 'me') {
      student = await Student.findOne({ userId: req.user._id }).lean();
    } else {
      if (!isSuperAdmin && !orgId) {
        return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
      }
      const studentQuery = { _id: req.params.id };
      if (!isSuperAdmin) {
        studentQuery.organizationId = orgId;
      } else if (orgId) {
        studentQuery.organizationId = orgId;
      }
      student = await Student.findOne(studentQuery).lean();
    }
    
    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

    // Students can only see their own profile; wardens/staff must have branch access
    if (req.user.role === 'student') {
      if (String(student.userId) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Access denied' });
      }
    } else if (!isSuperAdmin && !assertHostelAccess(req, student)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    return res.status(200).json({ success: true, data: redactConfidentialStudentFields(student, req.user) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};


// @desc    Register a new student (creates User + Student records)
// @route   POST /api/students
// @access  Admin
const createStudent = async (req, res) => {
  let tx = null;

  try {
    const { name, username, email, phone, parentPhone, guardian, roomNo, hostel, fees, startDate, validDate, password, initialFeePaid } = req.body;

    if (!name || !email) {
      return res.status(400).json({ success: false, message: 'name and email are required' });
    }

    const finalUsername = username || (email ? email.toLowerCase().split('@')[0] + Math.floor(100 + Math.random() * 900) : `std_${Date.now()}`);
    const finalPassword = password || `${crypto.randomBytes(18).toString('base64url')}A1!`;

    const orgId = req.organizationId || req.tenant?.organizationId || req.user?.activeOrganizationId;
    if (!orgId) {
      return res.status(403).json({
        success: false,
        code: 'TENANT_CONTEXT_REQUIRED',
        message: 'Organization tenant context is required to register a student.',
      });
    }

    // Resolve hostelDoc canonically BEFORE opening DB transaction
    const Hostel = require('../models/Hostel');
    let hostelDoc = null;
    if (req.body.hostelId && mongoose.Types.ObjectId.isValid(req.body.hostelId)) {
      hostelDoc = await Hostel.findOne({ _id: req.body.hostelId, organizationId: orgId }).lean();
      if (!hostelDoc) {
        return res.status(403).json({
          success: false,
          code: 'HOSTEL_ACCESS_DENIED',
          message: 'Requested hostel branch does not belong to your organization.',
        });
      }
    }
    if (!hostelDoc && hostel) {
      hostelDoc = await Hostel.findOne({ organizationId: orgId, code: hostel }).lean();
      if (!hostelDoc) {
        hostelDoc = await Hostel.findOne({ organizationId: orgId, name: hostel }).lean();
      }
    }

    if (!hostelDoc) {
      const defaultHostelId = req.tenant?.hostelId || req.user.activeHostelId;
      if (defaultHostelId && mongoose.Types.ObjectId.isValid(defaultHostelId)) {
        hostelDoc = await Hostel.findOne({ _id: defaultHostelId, organizationId: orgId }).lean();
      } else if (Array.isArray(req.user.hostels) && req.user.hostels.length > 0) {
        hostelDoc = await Hostel.findOne({ organizationId: orgId, code: req.user.hostels[0] }).lean();
      }
    }

    if (hostelDoc && (hostelDoc.status === 'SUSPENDED' || hostelDoc.status === 'INACTIVE')) {
      return res.status(400).json({
        success: false,
        code: 'HOSTEL_SUSPENDED',
        message: `Cannot register residents into branch '${hostelDoc.name}' because it is currently suspended or inactive.`,
      });
    }

    // Verify Admin has legitimate authority over this specific hostel branch in the database
    const isSuperAdmin = req.user.role === 'super_admin' || req.user.isSuperAdmin || req.tenant?.isSuperAdmin;
    if (!isSuperAdmin && (hostelDoc || hostel) && !assertHostelAccess(req, hostelDoc || hostel)) {
      return res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_BRANCH_ACCESS',
        message: `You are not authorized to enroll students into '${hostelDoc?.name || hostel}'. You can only register students for your assigned hostel branch.`,
      });
    }

    const resolvedBranchCode = hostelDoc ? hostelDoc.code : (hostel || 'Q2');

    // Run custom field validation, bcrypt hashing, and atomic studentCode generation OUTSIDE transaction
    const [dynamicCustom, passwordHash, existingUserCheck] = await Promise.all([
      resolveAndValidateStudentCustomSubmission({
        organizationId: orgId,
        hostelId: hostelDoc?._id || null,
        requestedFormVersion: req.body.registrationFormVersion,
        rawCustomFields: req.body.customFields,
        rawCustomFieldFiles: req.body.customFieldFiles,
        actorUserId: req.user._id,
      }),
      bcrypt.hash(finalPassword, 12),
      User.findOne({ $or: [{ email: email.toLowerCase() }, { username: finalUsername }] })
        .select('registrationStatus email')
        .lean(),
    ]);

    if (existingUserCheck && !(existingUserCheck.registrationStatus === 'pending_approval' && existingUserCheck.email === email.toLowerCase())) {
      return res.status(409).json({ success: false, message: 'Email or username already exists' });
    }

    // Generate atomic studentCode via InvoiceSequence counter (race-safe, outside tx)
    let finalStudentCode = req.body.studentCode;
    if (!finalStudentCode) {
      const year = new Date(startDate || Date.now()).getFullYear();
      const cleanHostel = resolvedBranchCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const seqRecord = await InvoiceSequence.findOneAndUpdate(
        { organizationId: orgId, year, prefix: `STU-${cleanHostel}` },
        { $inc: { seq: 1 } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
      finalStudentCode = `${cleanHostel}S${year}${String(seqRecord.seq).padStart(3, '0')}`;
    }

    // Generate secure single-use activation token for account setup
    const rawActivationToken = crypto.randomBytes(32).toString('hex');
    const hashedActivationToken = crypto.createHash('sha256').update(rawActivationToken).digest('hex');
    const activationExpires = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours

    // Open transaction ONLY for coordinated multi-document writes
    tx = await startSafeTransaction();
    const session = tx.session;
    const withSession = (q) => (session ? q.session(session) : q);
    const sessionOpts = session ? { session, ordered: true } : { ordered: true };

    let user;
    const existingUser = await withSession(User.findOne({ $or: [{ email: email.toLowerCase() }, { username: finalUsername }] }));
    if (existingUser) {
      if (existingUser.registrationStatus === 'pending_approval' && existingUser.email === email.toLowerCase()) {
        existingUser.name = name;
        existingUser.username = finalUsername;
        existingUser.password = passwordHash;
        existingUser.role = 'student';
        existingUser.registrationStatus = 'active';
        existingUser.status = 'ACTIVE';
        existingUser.mustChangePassword = true;
        existingUser.activationToken = hashedActivationToken;
        existingUser.activationExpires = activationExpires;
        existingUser.temporaryPasswordIssuedAt = new Date();
        existingUser.hostels = [resolvedBranchCode];
        existingUser.activeHostelId = hostelDoc ? hostelDoc._id : null;
        if (orgId) existingUser.activeOrganizationId = orgId;
        if (existingUser.authProvider === 'google') existingUser.authProvider = 'both';
        await existingUser.save(session ? { session } : undefined);
        user = existingUser;
      } else {
        await tx.abort();
        return res.status(409).json({ success: false, message: 'Email or username already exists' });
      }
    } else {
      const users = await User.create([{
        name,
        email: email.toLowerCase(),
        username: finalUsername,
        password: passwordHash,
        role: 'student',
        registrationStatus: 'active',
        status: 'ACTIVE',
        mustChangePassword: true,
        activationToken: hashedActivationToken,
        activationExpires: activationExpires,
        temporaryPasswordIssuedAt: new Date(),
        hostels: [resolvedBranchCode],
        activeHostelId: hostelDoc ? hostelDoc._id : null,
        activeOrganizationId: orgId || null,
      }], sessionOpts);
      user = users[0];
    }

    const parsedSecurityDeposit = Number(req.body.securityDeposit) >= 0 ? Number(req.body.securityDeposit) : 0;
    const { deriveBillingCycle } = require('../utils/billingCycle');
    const studentStartDate = startDate ? new Date(startDate) : new Date();
    const initialCycle = deriveBillingCycle(studentStartDate, 0);

    let finalGuardian = null;
    if (guardian && typeof guardian === 'object') {
      finalGuardian = {
        name: guardian.name ? String(guardian.name).trim() : '',
        relationship: guardian.relationship ? String(guardian.relationship).trim() : 'Parent',
        phone: guardian.phone ? String(guardian.phone).trim() : '',
        alternatePhone: guardian.alternatePhone ? String(guardian.alternatePhone).trim() : '',
        email: guardian.email ? String(guardian.email).trim().toLowerCase() : '',
        isEmergencyContact: guardian.isEmergencyContact !== false,
      };
    } else if (parentPhone) {
      finalGuardian = {
        name: '',
        relationship: 'Parent',
        phone: String(parentPhone).trim(),
        isEmergencyContact: true,
      };
    }
    const finalParentPhone = finalGuardian?.phone || parentPhone || '';

    // If validDate is not explicitly provided (e.g. End Date removed from registration),
    // derive it if initial fee was paid, or leave as null without corrupting contract dates.
    let resolvedValidDate = validDate ? new Date(validDate) : null;
    if (!resolvedValidDate && initialFeePaid) {
      resolvedValidDate = new Date(studentStartDate);
      resolvedValidDate.setMonth(resolvedValidDate.getMonth() + 1);
    }

    // Create Student profile
    const students = await Student.create([{
      userId: user._id,
      organizationId: orgId || null,
      hostelId: hostelDoc?._id || null,
      name,
      username: finalUsername,
      email: email.toLowerCase(),
      phone,
      parentPhone: finalParentPhone,
      guardian: finalGuardian,
      roomNo,
      hostel: resolvedBranchCode,
      fees: fees || 0,
      securityDeposit: parsedSecurityDeposit,
      startDate: studentStartDate,
      validDate: resolvedValidDate,
      studentCode: finalStudentCode,
      welcomeEmailStatus: 'pending',
      course: dynamicCustom.courseDetails?.displayValue || '',
      courseDetails: dynamicCustom.courseDetails || null,
      registrationFormId: dynamicCustom.registrationFormId,
      registrationFormVersion: dynamicCustom.registrationFormVersion,
      registrationBranchId: dynamicCustom.registrationBranchId,
      customFields: dynamicCustom.customFields,
      customFieldSnapshots: dynamicCustom.customFieldSnapshots,
      customFieldFiles: dynamicCustom.customFieldFiles,
      profileCompletionStatus: dynamicCustom.profileCompletionStatus,
      profileCompletionPercentage: dynamicCustom.profileCompletionPercentage,
      profileCompletionRequired: dynamicCustom.profileCompletionRequired,
      profileCompletionFormVersionId: dynamicCustom.profileCompletionFormVersionId,
    }], sessionOpts);
    const student = students[0];

    const feeReceiptNo = initialFeePaid && fees > 0
      ? `RCPT-FEE-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`
      : null;
    const depositReceiptNo = initialFeePaid && parsedSecurityDeposit > 0
      ? `RCPT-DEP-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`
      : null;

    // Record security deposit liability (status: collected if initialFeePaid, else pending)
    if (parsedSecurityDeposit > 0) {
      const SecurityDeposit = require('../models/SecurityDeposit');
      await SecurityDeposit.create([{
        organizationId: orgId || null,
        hostelId: hostelDoc?._id || null,
        studentId: student._id,
        hostel: resolvedBranchCode,
        amount: parsedSecurityDeposit,
        paidAmount: initialFeePaid ? parsedSecurityDeposit : 0,
        status: initialFeePaid ? 'collected' : 'pending',
        receiptNo: depositReceiptNo || undefined,
        collectedDate: initialFeePaid ? new Date() : undefined,
        paymentMode: initialFeePaid ? 'cash' : undefined,
        adminId: initialFeePaid ? req.user._id : undefined,
        adminName: initialFeePaid ? req.user.name : undefined,
        notes: initialFeePaid
          ? 'Initial security deposit collected at student enrollment'
          : 'Required security deposit registered at student enrollment',
      }], sessionOpts);
    }

    // Link student to user
    user.studentId = student._id;
    await user.save(session ? { validateBeforeSave: false, session } : { validateBeforeSave: false });

    // Ensure Membership exists for student user
    if (orgId) {
      const Membership = require('../models/Membership');
      await Membership.findOneAndUpdate(
        { organizationId: orgId, userId: user._id },
        {
          organizationId: orgId,
          userId: user._id,
          role: 'MEMBER',
          status: 'ACTIVE',
          hostelAccess: [hostel],
        },
        session ? { upsert: true, session } : { upsert: true }
      );
    }

    // Update room occupancy if room assigned with atomic capacity check to prevent race condition
    if (roomNo && hostel) {
      const roomQuery = { roomNumber: roomNo, hostel };
      if (orgId && !req.tenant?.isSuperAdmin) {
        roomQuery.organizationId = orgId;
      }
      const updatedRoom = await Room.findOneAndUpdate(
        {
          ...roomQuery,
          $expr: {
            $lt: [{ $ifNull: ['$occupiedCount', 0] }, '$capacity'],
          },
        },
        [
          {
            $set: {
              occupiedCount: { $add: [{ $ifNull: ['$occupiedCount', 0] }, 1] },
              status: {
                $cond: {
                  if: { $gte: [{ $add: [{ $ifNull: ['$occupiedCount', 0] }, 1] }, '$capacity'] },
                  then: 'full',
                  else: 'available',
                },
              },
            },
          },
        ],
        session ? { session, new: true } : { new: true }
      );

      if (!updatedRoom) {
        const existingRoom = await withSession(Room.findOne(roomQuery));
        await tx.abort();
        if (!existingRoom) {
          return res.status(400).json({
            success: false,
            message: `Room ${roomNo} in ${hostel} does not exist`,
          });
        }
        return res.status(400).json({
          success: false,
          message: `Room ${roomNo} in ${hostel} is already fully occupied (capacity: ${existingRoom.capacity})`,
        });
      }
    }

    // Handle initial Fee creation anchored to student startDate billing cycle
    let feeRecord = null;
    if (fees && fees > 0) {
      const Fee = require('../models/Fee');
      const FeePayment = require('../models/FeePayment');
      const now = new Date();
      const month = initialCycle.feeMonth;

      if (initialFeePaid) {
        const feeRecords = await Fee.create([{
          studentId: student._id,
          organizationId: orgId || null,
          hostelId: hostelDoc?._id || null,
          hostel,
          month,
          amount: fees,
          paidAmount: fees,
          status: 'paid',
          paidDate: now,
          paymentMode: 'cash',
          receiptNo: feeReceiptNo,
          dueDate: initialCycle.dueDate,
          periodStart: initialCycle.periodStart,
          periodEnd: initialCycle.periodEnd,
          cycleNumber: initialCycle.cycleNumber,
        }], sessionOpts);
        feeRecord = feeRecords[0];

        await FeePayment.create([{
          feeId: feeRecord._id,
          studentId: student._id,
          organizationId: orgId || null,
          hostelId: hostelDoc?._id || null,
          hostel,
          receiptNo: feeReceiptNo,
          depositReceiptNo: depositReceiptNo || undefined,
          amount: fees,
          lateFee: 0,
          discount: 0,
          securityDeposit: parsedSecurityDeposit,
          paymentMode: 'cash',
          paymentDate: now,
          adminId: req.user._id,
          adminName: req.user.name,
          month,
          notes: 'Initial fee paid at registration',
        }], sessionOpts);
      } else {
        // Create UNPAID Fee record anchored to student startDate
        await Fee.create([{
          studentId: student._id,
          organizationId: orgId || null,
          hostelId: hostelDoc?._id || null,
          hostel,
          month,
          amount: fees,
          paidAmount: 0,
          status: 'unpaid',
          dueDate: initialCycle.dueDate,
          periodStart: initialCycle.periodStart,
          periodEnd: initialCycle.periodEnd,
          cycleNumber: initialCycle.cycleNumber,
        }], sessionOpts);
      }
    }

    // Create welcome notification
    await Notification.create([{
      userId: user._id,
      organizationId: orgId || null,
      hostelId: hostelDoc?._id || null,
      hostel,
      title: 'Welcome to Hosteliq!',
      message: `Hello ${name}, your account has been set up. Welcome to ${hostel} hostel.`,
      type: 'success',
    }], sessionOpts);

    await tx.commit();

    if (orgId && dynamicCustom.submittedFieldIds?.length > 0) {
      await markSubmittedCustomFieldsUsed(orgId, dynamicCustom.submittedFieldIds);
    }

    // Construct structured receipts payload for immediate download / presentation
    const receipts = initialFeePaid ? {
      feeReceipt: (fees > 0 && feeReceiptNo) ? {
        receiptNo: feeReceiptNo,
        receipt_no: feeReceiptNo,
        amount: fees,
        amount_paid: fees,
        monthly_fee: fees,
        late_fee: 0,
        discount: 0,
        month: initialCycle.feeMonth,
        billing_period: initialCycle.periodStart && initialCycle.periodEnd
          ? `${new Date(initialCycle.periodStart).toLocaleDateString('en-IN')} - ${new Date(initialCycle.periodEnd).toLocaleDateString('en-IN')}`
          : undefined,
        payment_mode: 'cash',
        paymentMode: 'cash',
        payment_date: new Date().toISOString(),
        paymentDate: new Date().toISOString(),
        deposit_collected_separately: parsedSecurityDeposit > 0 ? parsedSecurityDeposit : null,
        deposit_receipt_no: depositReceiptNo,
        student_name: student.name,
        username: student.username,
        student_code: student.studentCode,
        room_no: student.roomNo,
        hostel: resolvedBranchCode,
        admin_name: req.user.name,
      } : null,
      depositReceipt: (parsedSecurityDeposit > 0 && depositReceiptNo) ? {
        receiptNo: depositReceiptNo,
        receipt_no: depositReceiptNo,
        deposit_amount: parsedSecurityDeposit,
        amount: parsedSecurityDeposit,
        total_required: parsedSecurityDeposit,
        previously_paid: 0,
        remaining_balance: 0,
        payment_mode: 'cash',
        paymentMode: 'cash',
        payment_date: new Date().toISOString(),
        paymentDate: new Date().toISOString(),
        student_name: student.name,
        username: student.username,
        student_code: student.studentCode,
        room_no: student.roomNo,
        hostel: resolvedBranchCode,
        admin_name: req.user.name,
      } : null,
    } : null;

    // Dispatch single-use time-limited activation welcome email directly to student (single source of email dispatch)
    try {
      await studentService.dispatchStudentWelcomeEmail({
        student,
        user,
        hostelDoc,
        req,
      });
    } catch (emailErr) {
      console.warn('[students.controller] Welcome activation email dispatch warning:', emailErr.message);
    }

    return res.status(201).json({
      success: true,
      message: 'Student registered successfully',
      data: { user: user.toJSON(), student, receipts }
    });
  } catch (error) {
    if (tx) await tx.abort();
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'A student or user with this email or username already exists' });
    }
    if (error.code === 112 || (error.hasErrorLabel && error.hasErrorLabel('TransientTransactionError')) || (error.message && error.message.includes('WriteConflict'))) {
      return res.status(409).json({ success: false, message: 'Write conflict during concurrent registration. Room or user was concurrently modified.' });
    }
    return res.status(error.statusCode || error.status || 500).json({
      success: false,
      code: error.code,
      message: error.message,
      details: error.details,
    });
  }
};

// @desc    Update student
// @route   PUT /api/students/:id
// @access  Admin
const updateStudent = async (req, res) => {
  const tx = await startSafeTransaction();
  const session = tx.session;
  const sessionOpts = session ? { session } : {};
  const withSession = (q) => (session ? q.session(session) : q);

  try {
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;
    const studentQuery = { _id: req.params.id };
    if (!isSuperAdmin) {
      studentQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      studentQuery.organizationId = orgId;
    }

    const student = await withSession(Student.findOne(studentQuery));
    if (!student) {
      await tx.abort();
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    const {
      name,
      username,
      phone,
      parentPhone,
      email,
      roomNo,
      hostel,
      fees,
      startDate,
      validDate,
      address,
      dob,
      profilePhoto,
      guardian,
    } = req.body;

    // Handle room change: update occupancy safely
    const oldRoom = student.roomNo;
    const oldHostel = student.hostel;
    const newRoom = roomNo !== undefined ? (roomNo ? String(roomNo).trim() : null) : oldRoom;
    const newHostel = hostel !== undefined ? (hostel ? String(hostel).trim() : oldHostel) : oldHostel;
    const isRoomChanging = (newRoom !== oldRoom) || (newHostel !== oldHostel);
    if (isRoomChanging) {
      // Safe atomic decrement on old room (only if occupiedCount > 0)
      if (oldRoom && oldHostel) {
        await Room.findOneAndUpdate(
          { roomNumber: oldRoom, hostel: oldHostel, organizationId: student.organizationId, occupiedCount: { $gt: 0 } },
          [
            {
              $set: {
                occupiedCount: { $max: [{ $subtract: [{ $ifNull: ['$occupiedCount', 1] }, 1] }, 0] },
                status: 'available',
              },
            },
          ],
          sessionOpts
        );
      }
      // Atomic increment on new room with live capacity guard
      if (newRoom && newHostel) {
        const newRoomQuery = { roomNumber: newRoom, hostel: newHostel, organizationId: student.organizationId };
        const updatedNewRoom = await Room.findOneAndUpdate(
        {
          ...newRoomQuery,
          $expr: {
            $lt: [{ $ifNull: ['$occupiedCount', 0] }, '$capacity'],
          },
        },
        [
          {
            $set: {
              occupiedCount: { $add: [{ $ifNull: ['$occupiedCount', 0] }, 1] },
              status: {
                $cond: {
                  if: { $gte: [{ $add: [{ $ifNull: ['$occupiedCount', 0] }, 1] }, '$capacity'] },
                  then: 'full',
                  else: 'available',
                },
              },
            },
          },
        ],
        session ? { session, new: true } : { new: true }
      );

      if (!updatedNewRoom) {
        const existingNewRoom = await withSession(Room.findOne(newRoomQuery));
        await tx.abort();
        if (!existingNewRoom) {
          return res.status(400).json({
            success: false,
            message: `Room ${newRoom} in ${newHostel} does not exist`,
          });
        }
        return res.status(400).json({
          success: false,
          message: `Room ${newRoom} in ${newHostel} is already fully occupied (capacity: ${existingNewRoom.capacity})`,
        });
      }
    }
  }

    const updateFields = {};
    if (name !== undefined) updateFields.name = String(name).trim();
    if (phone !== undefined) updateFields.phone = phone ? String(phone).trim() : null;
    if (parentPhone !== undefined) updateFields.parentPhone = parentPhone ? String(parentPhone).trim() : null;
    if (email !== undefined) updateFields.email = email ? String(email).trim().toLowerCase() : null;
    if (roomNo !== undefined) updateFields.roomNo = roomNo ? String(roomNo).trim() : null;
    if (hostel !== undefined) updateFields.hostel = hostel ? String(hostel).trim() : null;
    if (fees !== undefined) updateFields.fees = (fees !== null && fees !== '') ? Number(fees) : 0;
    if (startDate !== undefined) updateFields.startDate = startDate ? new Date(startDate) : null;
    if (validDate !== undefined) updateFields.validDate = validDate ? new Date(validDate) : null;
    if (address !== undefined) updateFields.address = address ? String(address).trim() : null;
    if (dob !== undefined) updateFields.dob = dob ? new Date(dob) : null;
    if (profilePhoto !== undefined) updateFields.profilePhoto = profilePhoto;

    if (guardian !== undefined && typeof guardian === 'object' && guardian !== null) {
      updateFields.guardian = {
        name: guardian.name ? String(guardian.name).trim() : (student.guardian?.name || ''),
        relationship: guardian.relationship ? String(guardian.relationship).trim() : (student.guardian?.relationship || 'Parent'),
        phone: guardian.phone ? String(guardian.phone).trim() : (student.guardian?.phone || ''),
        alternatePhone: guardian.alternatePhone !== undefined ? (guardian.alternatePhone ? String(guardian.alternatePhone).trim() : '') : (student.guardian?.alternatePhone || ''),
        email: guardian.email !== undefined ? (guardian.email ? String(guardian.email).trim().toLowerCase() : '') : (student.guardian?.email || ''),
        isEmergencyContact: guardian.isEmergencyContact !== undefined ? Boolean(guardian.isEmergencyContact) : (student.guardian?.isEmergencyContact ?? true),
      };
      if (updateFields.guardian.phone && !updateFields.parentPhone) {
        updateFields.parentPhone = updateFields.guardian.phone;
      }
    }

    // Check username uniqueness if changing
    if (username !== undefined && username.trim().toLowerCase() !== student.username) {
      const cleanUsername = username.trim().toLowerCase();
      const existingUser = await withSession(User.findOne({ username: cleanUsername, _id: { $ne: student.userId } }));
      const existingStudent = await withSession(Student.findOne({ username: cleanUsername, _id: { $ne: student._id } }));
      if (existingUser || existingStudent) {
        await tx.abort();
        return res.status(400).json({ success: false, message: 'Username is already taken' });
      }
      updateFields.username = cleanUsername;
      if (student.userId) {
        await User.findByIdAndUpdate(student.userId, { username: cleanUsername }, sessionOpts);
      }
    }

    // Also update name on User record
    if (student.userId) {
      const userUpdates = {};
      if (name !== undefined) userUpdates.name = String(name).trim();
      if (email !== undefined && email) userUpdates.email = String(email).trim().toLowerCase();
      if (Object.keys(userUpdates).length > 0) {
        await User.findByIdAndUpdate(student.userId, userUpdates, sessionOpts);
      }
    }

    const updated = await Student.findByIdAndUpdate(
      student._id,
      { $set: updateFields },
      session ? { new: true, runValidators: true, session } : { new: true, runValidators: true }
    ).lean();

    await tx.commit();
    return res.status(200).json({ success: true, data: redactConfidentialStudentFields(updated, req.user) });
  } catch (error) {
    await tx.abort();
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Delete student
// @route   DELETE /api/students/:id
// @access  Admin
const deleteStudent = async (req, res) => {
  const tx = await startSafeTransaction();
  const session = tx.session;
  const sessionOpts = session ? { session } : {};
  const withSession = (q) => (session ? q.session(session) : q);

  try {
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const studentQuery = { _id: req.params.id };
    if (!isSuperAdmin) {
      studentQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      studentQuery.organizationId = orgId;
    }

    let student = await withSession(Student.findOne(studentQuery));
    if (!student) {
      student = await withSession(Student.findOne({
        userId: req.params.id,
        ...(!isSuperAdmin ? { organizationId: orgId || new mongoose.Types.ObjectId() } : (orgId ? { organizationId: orgId } : {})),
      }));
    }

    if (!student) {
      await tx.abort();
      return res.status(404).json({ success: false, message: 'Student not found in your organization' });
    }

    if (student.roomNo && student.hostel) {
      await Room.findOneAndUpdate(
        { roomNumber: student.roomNo, hostel: student.hostel, organizationId: student.organizationId, occupiedCount: { $gt: 0 } },
        [
          {
            $set: {
              occupiedCount: { $max: [{ $subtract: [{ $ifNull: ['$occupiedCount', 1] }, 1] }, 0] },
              status: 'available',
            },
          },
        ],
        sessionOpts
      );
    }
    // Non-destructive deactivation: preserve all financial/statutory audit records
    student.isActive = false;
    student.status = 'FORMER_RESIDENT';
    student.roomNo = null;
    student.checkoutDate = new Date();
    await student.save(session ? { session } : undefined);

    if (student.userId) {
      await User.findByIdAndUpdate(
        student.userId,
        { isActive: false, status: 'DEACTIVATED', refreshTokens: [] },
        sessionOpts
      );
    }

    await tx.commit();

    if (student.userId) {
      await revokeAllUserSessions(student.userId, 'STUDENT_DELETED').catch(() => {});
    }
    return res.status(200).json({
      success: true,
      message: 'Student account deactivated, room bed released, and financial history preserved successfully'
    });
  } catch (error) {
    await tx.abort();
    return res.status(500).json({ success: false, message: error.message });
  }
};


// @desc    Update student's own profile
// @route   PUT /api/students/profile
// @access  Student
const updateOwnProfile = async (req, res) => {
  const tx = await startSafeTransaction();
  const session = tx.session;
  const sessionOpts = session ? { session } : {};
  const withSession = (q) => (session ? q.session(session) : q);

  try {
    const { name, phone, parentPhone, address, dob, profilePhoto, profilePhotoFileId } = req.body;
    
    // Find the student record associated with the logged-in user
    const student = await withSession(Student.findOne({ userId: req.user._id }));
    
    if (!student) {
      await tx.abort();
      return res.status(404).json({ success: false, message: 'Student profile not found' });
    }

    const updated = await Student.findByIdAndUpdate(
      student._id,
      { name, phone, parentPhone, address, dob, profilePhoto, profilePhotoFileId },
      session ? { new: true, runValidators: true, session } : { new: true, runValidators: true }
    );

    // Also update name on User record
    if (name) {
      await User.findByIdAndUpdate(req.user._id, { name }, sessionOpts);
    }

    await tx.commit();
    return res.status(200).json({ success: true, data: updated });
  } catch (error) {
    await tx.abort();
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get count of alert students (expiring within 5 days or already expired)
// @route   GET /api/students/alerts/count
const getAlertsCount = async (req, res) => {
  try {
    const { hostel } = req.query;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }
    if (!isSuperAdmin && hostel && hostel !== 'All' && !assertHostelAccess(req, hostel)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const targetOrgId = isSuperAdmin ? (orgId || null) : orgId;
    const students = await studentService.getAlertStudents(hostel, targetOrgId);
    const scopedStudents = isSuperAdmin ? students : students.filter((s) => assertHostelAccess(req, s));
    const count = scopedStudents.length;
    return res.status(200).json({ success: true, count, data: { count } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get alert students list (pre-filtered)
// @route   GET /api/students/alerts
const getAlertStudents = async (req, res) => {
  try {
    const { hostel } = req.query;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }
    if (!isSuperAdmin && hostel && hostel !== 'All' && !assertHostelAccess(req, hostel)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const targetOrgId = isSuperAdmin ? (orgId || null) : orgId;
    const students = await studentService.getAlertStudents(hostel, targetOrgId);
    const scopedStudents = isSuperAdmin ? students : students.filter((s) => assertHostelAccess(req, s));
    return res.status(200).json({ success: true, data: scopedStudents });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get pending resident registrations awaiting admin approval
// @route   GET /api/students/pending-registrations
// @access  Admin/Warden
const getPendingRegistrations = async (req, res) => {
  try {
    const { hostel } = req.query;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }

    const query = {
      role: 'student',
      registrationStatus: 'pending_approval',
    };

    if (!isSuperAdmin) {
      query.activeOrganizationId = orgId;
    } else if (orgId) {
      query.activeOrganizationId = orgId;
    }

    if (hostel && hostel.toLowerCase() !== 'all') {
      if (!isSuperAdmin && !assertHostelAccess(req, hostel)) {
        return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
      }
      query.$or = [
        { 'registrationDetails.hostel': hostel },
        { hostels: hostel },
      ];
    } else if (!isSuperAdmin) {
      const scope = getScopedHostelFilter(req);
      if (scope) {
        const conds = [];
        if (scope.codes.length > 0) {
          conds.push({ 'registrationDetails.hostel': { $in: scope.codes } });
          conds.push({ hostels: { $in: scope.codes } });
        }
        if (scope.objectIds.length > 0) {
          conds.push({ activeHostelId: { $in: scope.objectIds } });
        }
        if (conds.length > 0) {
          query.$or = conds;
        } else {
          query._id = { $in: [] };
        }
      }
    }

    const { page, limit, skip } = parsePagination(req.query, 50);

    const [total, pendingUsers] = await Promise.all([
      User.countDocuments(query),
      User.find(query)
        .select('name email registrationDetails hostels createdAt registrationStatus')
        .sort({ 'registrationDetails.submittedAt': -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      count: pendingUsers.length,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || (total === 0 ? 0 : 1),
      data: pendingUsers.map((u) => ({
        id: u._id,
        name: u.name,
        email: u.email,
        phone: u.registrationDetails?.phone || 'N/A',
        hostel: u.registrationDetails?.hostel || u.hostels?.[0] || 'Q2',
        picture: u.registrationDetails?.picture || '',
        submittedAt: u.registrationDetails?.submittedAt || u.createdAt,
        registrationStatus: u.registrationStatus,
      })),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Approve resident registration request
// @route   POST /api/students/approve-registration/:id
// @access  Admin
const approveRegistration = async (req, res) => {
  try {
    const { id } = req.params;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const userQuery = { _id: id };
    if (!isSuperAdmin) {
      userQuery.activeOrganizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      userQuery.activeOrganizationId = orgId;
    }

    const user = await User.findOne(userQuery);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Resident request not found in your organization' });
    }
    user.registrationStatus = 'approved';
    if (!user.registrationDetails) user.registrationDetails = {};
    user.registrationDetails.approvedAt = new Date();
    user.registrationDetails.approvedBy = req.user._id;
    await user.save();

    // Create Notification for the student
    await Notification.create({
      userId: user._id,
      organizationId: user.activeOrganizationId || orgId,
      title: 'Hostel Registration Approved!',
      message: `Your registration request for ${user.registrationDetails?.hostel || 'Q2'} has been approved. Please log in with Google to choose your username and password.`,
      type: 'success',
    });

    return res.status(200).json({
      success: true,
      message: `Registration for ${user.name} has been approved! The resident can now sign in with Google to set their username and password.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Reject resident registration request
// @route   POST /api/students/reject-registration/:id
// @access  Admin
const rejectRegistration = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason = 'Registration declined by administrator.' } = req.body;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const userQuery = { _id: id };
    if (!isSuperAdmin) {
      userQuery.activeOrganizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      userQuery.activeOrganizationId = orgId;
    }

    const user = await User.findOne(userQuery);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Resident request not found in your organization' });
    }
    user.registrationStatus = 'rejected';
    if (!user.registrationDetails) user.registrationDetails = {};
    user.registrationDetails.rejectionReason = reason;
    await user.save();

    return res.status(200).json({
      success: true,
      message: `Registration for ${user.name} has been declined.`,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Approve and complete student registration directly by Admin
// @route   POST /api/students/approve-and-register/:id
// @access  Admin
const approveAndRegisterStudent = async (req, res) => {
  let tx = null;

  try {
    const { id } = req.params;
    let {
      name,
      username,
      email,
      phone,
      parentPhone,
      roomNo,
      hostel,
      fees,
      startDate,
      validDate,
      password,
      initialFeePaid
    } = req.body;

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const userQuery = { _id: id };
    if (!isSuperAdmin) {
      userQuery.activeOrganizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      userQuery.activeOrganizationId = orgId;
    }

    // Pre-fetch, validate, pre-hash password, and allocate atomic studentCode BEFORE opening transaction
    const preUser = await User.findOne(userQuery).lean();
    if (!preUser) {
      return res.status(404).json({ success: false, message: 'Applicant user not found in your organization' });
    }

    const finalEmail = (email || preUser.email || '').toLowerCase().trim();
    const finalUsername = (username || finalEmail).toLowerCase().trim();
    const finalPassword = password || finalEmail;
    const finalHostel = hostel || preUser.registrationDetails?.hostel || preUser.hostels?.[0] || 'Q2';
    const finalPhone = phone || preUser.registrationDetails?.phone || '';
    const finalName = name || preUser.name || 'Resident';

    const targetOrgId = orgId || req.tenant?.organizationId || req.user?.activeOrganizationId;
    const Hostel = require('../models/Hostel');
    const hostelDoc = await Hostel.findOne({ organizationId: targetOrgId, code: finalHostel }).lean();

    const [dynamicCustom, passwordHash] = await Promise.all([
      resolveAndValidateStudentCustomSubmission({
        organizationId: targetOrgId,
        hostelId: hostelDoc?._id || null,
        requestedFormVersion: req.body.registrationFormVersion,
        rawCustomFields: req.body.customFields,
        rawCustomFieldFiles: req.body.customFieldFiles,
        actorUserId: req.user._id,
      }),
      bcrypt.hash(finalPassword, 12),
    ]);

    // Generate atomic studentCode via InvoiceSequence counter outside tx
    let finalStudentCode = req.body.studentCode;
    if (!finalStudentCode) {
      const year = new Date(startDate || Date.now()).getFullYear();
      const cleanHostel = (finalHostel || 'Q2').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const seqRecord = await InvoiceSequence.findOneAndUpdate(
        { organizationId: targetOrgId, year, prefix: `STU-${cleanHostel}` },
        { $inc: { seq: 1 } },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );
      finalStudentCode = `${cleanHostel}S${year}${String(seqRecord.seq).padStart(3, '0')}`;
    }

    tx = await startSafeTransaction();
    const session = tx.session;
    const sessionOpts = session ? { session, ordered: true } : { ordered: true };
    const withSession = (q) => (session ? q.session(session) : q);

    const user = await withSession(User.findOne(userQuery));
    if (!user) {
      await tx.abort();
      return res.status(404).json({ success: false, message: 'Applicant user not found in your organization' });
    }

    // Update user properties
    user.name = finalName;
    user.email = finalEmail;
    user.username = finalUsername;
    user.password = passwordHash;
    user.role = 'student';
    user.registrationStatus = 'active';
    user.hostels = [finalHostel];
    if (orgId) user.activeOrganizationId = orgId;
    if (hostelDoc) user.activeHostelId = hostelDoc._id;
    if (user.authProvider === 'google') {
      user.authProvider = 'both';
    }

    if (!user.registrationDetails) user.registrationDetails = {};
    user.registrationDetails.approvedAt = new Date();
    user.registrationDetails.approvedBy = req.user._id;

    // Generate secure single-use activation token for account setup if not set or expired
    let rawActivationToken = null;
    if (!user.activationToken || (user.activationExpires && user.activationExpires < new Date())) {
      rawActivationToken = crypto.randomBytes(32).toString('hex');
      user.activationToken = crypto.createHash('sha256').update(rawActivationToken).digest('hex');
      user.activationExpires = new Date(Date.now() + 48 * 60 * 60 * 1000); // 48 hours
      user.mustChangePassword = true;
    }

    // Check if a Student profile already exists for this user
    let student = await withSession(Student.findOne({ userId: user._id }));

    const { deriveBillingCycle } = require('../utils/billingCycle');
    const studentStartDate = startDate ? new Date(startDate) : (student?.startDate || new Date());
    const initialCycle = deriveBillingCycle(studentStartDate, 0);
    const parsedSecurityDeposit = Number(req.body.securityDeposit) >= 0 ? Number(req.body.securityDeposit) : 0;

    if (student) {
      student.name = finalName;
      student.username = finalUsername;
      student.email = finalEmail;
      student.phone = finalPhone;
      student.parentPhone = parentPhone;
      student.roomNo = roomNo;
      student.hostel = finalHostel;
      if (orgId) student.organizationId = orgId;
      if (hostelDoc) student.hostelId = hostelDoc._id;
      student.fees = fees ? parseFloat(fees) : 0;
      student.securityDeposit = parsedSecurityDeposit;
      student.startDate = studentStartDate;
      student.validDate = validDate || null;
      if (!student.studentCode) student.studentCode = finalStudentCode;
      student.welcomeEmailStatus = 'pending';
      if (dynamicCustom.courseDetails) {
        student.course = dynamicCustom.courseDetails.displayValue || '';
        student.courseDetails = dynamicCustom.courseDetails;
      }
      student.registrationFormId = dynamicCustom.registrationFormId;
      student.registrationFormVersion = dynamicCustom.registrationFormVersion;
      student.registrationBranchId = dynamicCustom.registrationBranchId;
      student.customFields = dynamicCustom.customFields;
      student.customFieldSnapshots = dynamicCustom.customFieldSnapshots;
      student.customFieldFiles = dynamicCustom.customFieldFiles;
      student.profileCompletionStatus = dynamicCustom.profileCompletionStatus;
      student.profileCompletionPercentage = dynamicCustom.profileCompletionPercentage;
      student.profileCompletionRequired = dynamicCustom.profileCompletionRequired;
      student.profileCompletionFormVersionId = dynamicCustom.profileCompletionFormVersionId;
      await student.save(session ? { session } : undefined);
    } else {
      const createdStudents = await Student.create([{
        userId: user._id,
        organizationId: orgId || null,
        hostelId: hostelDoc?._id || null,
        name: finalName,
        username: finalUsername,
        email: finalEmail,
        phone: finalPhone,
        parentPhone,
        roomNo,
        hostel: finalHostel,
        fees: fees ? parseFloat(fees) : 0,
        securityDeposit: parsedSecurityDeposit,
        startDate: studentStartDate,
        validDate: validDate || null,
        studentCode: finalStudentCode,
        welcomeEmailStatus: 'pending',
        course: dynamicCustom.courseDetails?.displayValue || '',
        courseDetails: dynamicCustom.courseDetails || null,
        registrationFormId: dynamicCustom.registrationFormId,
        registrationFormVersion: dynamicCustom.registrationFormVersion,
        registrationBranchId: dynamicCustom.registrationBranchId,
        customFields: dynamicCustom.customFields,
        customFieldSnapshots: dynamicCustom.customFieldSnapshots,
        customFieldFiles: dynamicCustom.customFieldFiles,
        profileCompletionStatus: dynamicCustom.profileCompletionStatus,
        profileCompletionPercentage: dynamicCustom.profileCompletionPercentage,
        profileCompletionRequired: dynamicCustom.profileCompletionRequired,
        profileCompletionFormVersionId: dynamicCustom.profileCompletionFormVersionId,
      }], sessionOpts);
      student = createdStudents[0];
    }

    user.studentId = student._id;
    await user.save(session ? { session } : undefined);

    const feeReceiptNo = initialFeePaid && parseFloat(fees) > 0
      ? `RCPT-FEE-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`
      : null;
    const depositReceiptNo = initialFeePaid && parsedSecurityDeposit > 0
      ? `RCPT-DEP-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`
      : null;

    if (parsedSecurityDeposit > 0) {
      const SecurityDeposit = require('../models/SecurityDeposit');
      await SecurityDeposit.create([{
        organizationId: orgId || null,
        hostelId: hostelDoc?._id || null,
        studentId: student._id,
        hostel: finalHostel,
        amount: parsedSecurityDeposit,
        paidAmount: initialFeePaid ? parsedSecurityDeposit : 0,
        status: initialFeePaid ? 'collected' : 'pending',
        receiptNo: depositReceiptNo || undefined,
        collectedDate: initialFeePaid ? new Date() : undefined,
        paymentMode: initialFeePaid ? 'cash' : undefined,
        adminId: initialFeePaid ? req.user._id : undefined,
        adminName: initialFeePaid ? req.user.name : undefined,
        notes: initialFeePaid
          ? 'Initial security deposit collected at student enrollment'
          : 'Required security deposit registered at student enrollment',
      }], sessionOpts);
    }

    // Ensure Membership exists for student user
    if (orgId) {
      const Membership = require('../models/Membership');
      await Membership.findOneAndUpdate(
        { organizationId: orgId, userId: user._id },
        {
          organizationId: orgId,
          userId: user._id,
          role: 'MEMBER',
          status: 'ACTIVE',
          hostelAccess: [finalHostel],
        },
        session ? { upsert: true, session } : { upsert: true }
      );
    }

    // Update Room occupancy if room assigned with atomic capacity check
    if (roomNo && finalHostel) {
      const roomQuery = { roomNumber: roomNo, hostel: finalHostel };
      if (orgId && !req.tenant?.isSuperAdmin) {
        roomQuery.organizationId = orgId;
      }
      const updatedRoom = await Room.findOneAndUpdate(
        {
          ...roomQuery,
          $expr: {
            $lt: [{ $ifNull: ['$occupiedCount', 0] }, '$capacity'],
          },
        },
        [
          {
            $set: {
              occupiedCount: { $add: [{ $ifNull: ['$occupiedCount', 0] }, 1] },
              status: {
                $cond: {
                  if: { $gte: [{ $add: [{ $ifNull: ['$occupiedCount', 0] }, 1] }, '$capacity'] },
                  then: 'full',
                  else: 'available',
                },
              },
            },
          },
        ],
        session ? { session, new: true } : { new: true }
      );

      if (!updatedRoom) {
        const existingRoom = await withSession(Room.findOne(roomQuery));
        await tx.abort();
        if (!existingRoom) {
          return res.status(400).json({
            success: false,
            message: `Room ${roomNo} in ${finalHostel} does not exist`,
          });
        }
        return res.status(400).json({
          success: false,
          message: `Room ${roomNo} in ${finalHostel} is already fully occupied (capacity: ${existingRoom.capacity})`,
        });
      }
    }

    // Handle Fee creation anchored to student startDate billing cycle
    if (fees && parseFloat(fees) > 0) {
      const Fee = require('../models/Fee');
      const FeePayment = require('../models/FeePayment');
      const now = new Date();
      const month = initialCycle.feeMonth;
      const feeAmount = parseFloat(fees);

      if (initialFeePaid) {
        const feeRecords = await Fee.create([{
          studentId: student._id,
          organizationId: orgId || null,
          hostelId: hostelDoc?._id || null,
          hostel: finalHostel,
          month,
          amount: feeAmount,
          paidAmount: feeAmount,
          status: 'paid',
          paidDate: now,
          paymentMode: 'cash',
          receiptNo: feeReceiptNo,
          dueDate: initialCycle.dueDate,
          periodStart: initialCycle.periodStart,
          periodEnd: initialCycle.periodEnd,
          cycleNumber: initialCycle.cycleNumber,
        }], sessionOpts);

        await FeePayment.create([{
          feeId: feeRecords[0]._id,
          studentId: student._id,
          organizationId: orgId || null,
          hostelId: hostelDoc?._id || null,
          hostel: finalHostel,
          receiptNo: feeReceiptNo,
          depositReceiptNo: depositReceiptNo || undefined,
          amount: feeAmount,
          lateFee: 0,
          discount: 0,
          securityDeposit: parsedSecurityDeposit,
          paymentMode: 'cash',
          paymentDate: now,
          adminId: req.user._id,
          adminName: req.user.name,
          month,
          notes: 'Initial registration fee collection',
        }], sessionOpts);
      } else {
        await Fee.create([{
          studentId: student._id,
          organizationId: orgId || null,
          hostelId: hostelDoc?._id || null,
          hostel: finalHostel,
          month,
          amount: feeAmount,
          paidAmount: 0,
          status: 'unpaid',
          dueDate: initialCycle.dueDate,
          periodStart: initialCycle.periodStart,
          periodEnd: initialCycle.periodEnd,
          cycleNumber: initialCycle.cycleNumber,
        }], sessionOpts);
      }
    }

    // In-app Notifications
    const notificationsToCreate = [
      {
        userId: user._id,
        organizationId: orgId || null,
        hostelId: hostelDoc?._id || null,
        title: 'Hostel Registration Complete!',
        message: `Welcome to ${finalHostel}! You have been assigned to Room ${roomNo || 'TBD'}. You can now sign in with Google or your credentials.`,
        type: 'success',
        hostel: finalHostel,
      }
    ];

    if (req.user?._id) {
      notificationsToCreate.push({
        userId: req.user._id,
        organizationId: orgId || null,
        hostelId: hostelDoc?._id || null,
        hostel: finalHostel,
        title: 'New Student Registration Complete',
        message: `${finalName} has been officially registered and assigned to Room ${roomNo || 'N/A'} in ${finalHostel}.`,
        type: 'info',
      });
    }

    await Notification.create(notificationsToCreate, sessionOpts);

    await tx.commit();

    if (targetOrgId && dynamicCustom.submittedFieldIds?.length > 0) {
      await markSubmittedCustomFieldsUsed(targetOrgId, dynamicCustom.submittedFieldIds);
    }

    // Construct structured receipts payload for immediate download / presentation
    const receipts = initialFeePaid ? {
      feeReceipt: (fees && parseFloat(fees) > 0 && feeReceiptNo) ? {
        receiptNo: feeReceiptNo,
        receipt_no: feeReceiptNo,
        amount: parseFloat(fees),
        amount_paid: parseFloat(fees),
        monthly_fee: parseFloat(fees),
        late_fee: 0,
        discount: 0,
        month: initialCycle.feeMonth,
        billing_period: initialCycle.periodStart && initialCycle.periodEnd
          ? `${new Date(initialCycle.periodStart).toLocaleDateString('en-IN')} - ${new Date(initialCycle.periodEnd).toLocaleDateString('en-IN')}`
          : undefined,
        payment_mode: 'cash',
        paymentMode: 'cash',
        payment_date: new Date().toISOString(),
        paymentDate: new Date().toISOString(),
        deposit_collected_separately: parsedSecurityDeposit > 0 ? parsedSecurityDeposit : null,
        deposit_receipt_no: depositReceiptNo,
        student_name: student.name,
        username: student.username,
        student_code: student.studentCode,
        room_no: student.roomNo,
        hostel: finalHostel,
        admin_name: req.user.name,
      } : null,
      depositReceipt: (parsedSecurityDeposit > 0 && depositReceiptNo) ? {
        receiptNo: depositReceiptNo,
        receipt_no: depositReceiptNo,
        deposit_amount: parsedSecurityDeposit,
        amount: parsedSecurityDeposit,
        total_required: parsedSecurityDeposit,
        previously_paid: 0,
        remaining_balance: 0,
        payment_mode: 'cash',
        paymentMode: 'cash',
        payment_date: new Date().toISOString(),
        paymentDate: new Date().toISOString(),
        student_name: student.name,
        username: student.username,
        student_code: student.studentCode,
        room_no: student.roomNo,
        hostel: finalHostel,
        admin_name: req.user.name,
      } : null,
    } : null;

    // Dispatch single-use time-limited activation welcome email directly to student (single source of email dispatch)
    try {
      await studentService.dispatchStudentWelcomeEmail({
        student,
        user,
        hostelDoc,
        req,
      });
    } catch (emailErr) {
      console.warn('[students.controller] Welcome activation email dispatch warning on approval:', emailErr.message);
    }

    return res.status(200).json({
      success: true,
      message: `Student ${finalName} successfully registered and approved!`,
      data: { user: user.toJSON(), student, receipts },
    });
  } catch (error) {
    if (tx) await tx.abort();
    console.error('approveAndRegisterStudent error:', error);
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'A student or user with this email or username already exists' });
    }
    return res.status(error.statusCode || error.status || 500).json({
      success: false,
      code: error.code,
      message: error.message,
      details: error.details,
    });
  }
};

// @desc    Resend welcome invitation email to a student
// @route   POST /api/students/:id/resend-invite
// @access  Admin
const resendStudentInvitation = async (req, res) => {
  try {
    const studentId = req.params.id;
    const orgId = req.organizationId || req.tenant?.organizationId || req.user.activeOrganizationId;
    const isSuperAdmin = req.user.role === 'super_admin' || req.user.isSuperAdmin || req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization tenant context is required' });
    }

    const studentQuery = { _id: studentId };
    if (!isSuperAdmin) {
      studentQuery.organizationId = orgId;
    } else if (orgId) {
      studentQuery.organizationId = orgId;
    }
    const student = await Student.findOne(studentQuery);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student record not found' });
    }

    // Branch authorization check
    if (!isSuperAdmin && !assertHostelAccess(req, student)) {
      return res.status(403).json({ success: false, message: 'Not authorized for this hostel branch' });
    }

    const user = await User.findById(student.userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Associated user account not found' });
    }

    try {
      await studentService.dispatchStudentWelcomeEmail({
        student,
        user,
        hostelDoc: null,
        req,
      });

      return res.status(200).json({
        success: true,
        message: `Welcome & activation invitation successfully sent to ${student.email}`,
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        message: `Failed to deliver welcome invitation email: ${err.message}`,
      });
    }
  } catch (error) {
    console.error('resendStudentInvitation error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Batch force-resend activation welcome emails to all unconfirmed registered students
// @route   POST /api/students/force-resend-unconfirmed
// @access  Private (Admin / Super Admin)
const forceResendUnconfirmedStudents = async (req, res) => {
  try {
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin || req.user?.isSuperAdmin || req.user?.role === 'super_admin';

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({
        success: false,
        message: 'Organization tenant context is required',
      });
    }

    const frontendUrl = getTrustedFrontendUrl(req);
    const userFilter = {
      role: 'student',
      $or: [
        { mustChangePassword: true },
        { activationToken: { $exists: true, $ne: null } },
      ],
    };
    if (orgId) {
      userFilter.activeOrganizationId = orgId;
    }

    const MAX_BATCH_SIZE = 100;
    const users = await User.find(userFilter)
      .select('_id email username')
      .limit(MAX_BATCH_SIZE)
      .lean();

    if (users.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'Processed 0 unconfirmed students',
        batchLimit: MAX_BATCH_SIZE,
        processedCount: 0,
        dispatchedCount: 0,
        failedCount: 0,
        results: [],
      });
    }

    const userIds = users.map((u) => u._id);
    const studentFilter = { userId: { $in: userIds } };
    if (orgId) {
      studentFilter.organizationId = orgId;
    }
    const students = await Student.find(studentFilter)
      .select('_id userId name email username studentCode hostel')
      .lean();
    const studentByUserId = new Map(students.map((s) => [String(s.userId), s]));

    const userOps = [];
    const studentOps = [];
    const emailPayloads = [];
    const now = new Date();
    const activationExpires = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const loginLink = `${frontendUrl}/login?role=student`;

    for (const user of users) {
      if (!user.email || !user.email.includes('@')) continue;
      const student = studentByUserId.get(String(user._id));
      if (!student) continue;

      const rawActivationToken = crypto.randomBytes(32).toString('hex');
      const hashedActivationToken = crypto.createHash('sha256').update(rawActivationToken).digest('hex');

      userOps.push({
        updateOne: {
          filter: { _id: user._id },
          update: {
            $set: {
              activationToken: hashedActivationToken,
              activationExpires,
              mustChangePassword: true,
            },
          },
        },
      });

      studentOps.push({
        updateOne: {
          filter: { _id: student._id },
          update: {
            $set: {
              welcomeEmailStatus: 'pending',
              welcomeEmailError: null,
            },
          },
        },
      });

      emailPayloads.push({
        student,
        payload: {
          to: student.email.toLowerCase(),
          name: student.name,
          studentName: student.name,
          username: student.username || user.username,
          studentCode: student.studentCode || student.username,
          hostel: student.hostel || 'Q2',
          hostelName: student.hostel || 'Q2',
          studentDocId: student._id.toString(),
          activationLink: `${frontendUrl}/reset-password?token=${rawActivationToken}&type=activation`,
          loginLink,
          correlationId: `force-activation-${student._id}-${Date.now()}`,
        },
      });
    }

    if (userOps.length > 0) {
      await Promise.all([
        User.bulkWrite(userOps, { ordered: false }),
        Student.bulkWrite(studentOps, { ordered: false }),
      ]);
    }

    const results = await Promise.all(
      emailPayloads.map(async ({ student, payload }) => {
        try {
          const jobRes = await addEmailJob('STUDENT_WELCOME_ACTIVATION', payload, {
            jobId: `force-activation-${student._id}-${Date.now()}`,
          });
          return {
            studentId: student._id,
            name: student.name,
            email: student.email,
            studentCode: student.studentCode,
            status: 'QUEUED',
            jobId: jobRes?.jobId || null,
          };
        } catch (enqueueErr) {
          return {
            studentId: student._id,
            name: student.name,
            email: student.email,
            studentCode: student.studentCode,
            status: 'FAILED',
            error: enqueueErr.message,
          };
        }
      })
    );

    const queuedCount = results.filter((r) => r.status === 'QUEUED').length;
    const failedCount = results.filter((r) => r.status === 'FAILED').length;

    return res.status(200).json({
      success: true,
      message: `Queued ${queuedCount} unconfirmed student invitation email(s)`,
      batchLimit: MAX_BATCH_SIZE,
      processedCount: results.length,
      dispatchedCount: queuedCount,
      failedCount,
      results,
    });
  } catch (error) {
    console.error('forceResendUnconfirmedStudents error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

async function resolveStudentProfileContext(userId) {
  const student = await Student.findOne({ userId, isActive: { $ne: false } });
  if (!student) {
    const err = new Error('Student profile not found.');
    err.statusCode = 404;
    throw err;
  }

  let formDoc = null;
  if (student.hostelId) {
    formDoc = await RegistrationForm.findOne({
      organizationId: student.organizationId,
      hostelId: student.hostelId,
      status: 'PUBLISHED',
    }).lean();
  }
  if (!formDoc) {
    const orgForm = await ensureInitialPublishedForm(student.organizationId, null, userId);
    formDoc = typeof orgForm?.toObject === 'function' ? orgForm.toObject() : orgForm;
  }

  const profileFields = getActiveFieldsForStage(formDoc, 'PROFILE_COMPLETION');
  const stageFieldSet = new Set(profileFields.map((f) => f.fieldId));
  const stageSections = [];
  const sectionsById = new Map((formDoc?.sections || []).map((s) => [s.sectionId, s]));
  const seenSections = new Set();
  for (const field of profileFields) {
    if (!seenSections.has(field.sectionId)) {
      const sec = sectionsById.get(field.sectionId);
      if (sec) stageSections.push(sec);
      seenSections.add(field.sectionId);
    }
  }
  stageSections.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const profileFiles = (student.customFieldFiles || []).filter(
    (f) => f.collectionStage === 'PROFILE_COMPLETION'
  );
  const metrics = computeProfileCompletionMetrics(formDoc, student.profileCustomFields || {}, profileFiles);

  return {
    student,
    formDoc,
    profileSections: stageSections,
    profileFields,
    stageFieldSet,
    profileFiles,
    metrics,
  };
}

function buildFilteredStagePayload(rawFieldsInput, rawFilesInput, existingProfileFields, existingProfileFiles, stageFieldSet) {
  const mergedFields = {};
  if (existingProfileFields && typeof existingProfileFields === 'object') {
    for (const [k, v] of Object.entries(existingProfileFields)) {
      if (stageFieldSet.has(k)) mergedFields[k] = v;
    }
  }
  if (rawFieldsInput && typeof rawFieldsInput === 'object') {
    for (const [k, v] of Object.entries(rawFieldsInput)) {
      if (stageFieldSet.has(k)) mergedFields[k] = v;
    }
  }

  const incomingFiles = Array.isArray(rawFilesInput) ? rawFilesInput : [];
  const incomingFileFieldIds = new Set(incomingFiles.map((f) => f?.fieldId).filter(Boolean));
  const preservedFiles = (existingProfileFiles || []).filter(
    (f) => stageFieldSet.has(f.fieldId) && !incomingFileFieldIds.has(f.fieldId)
  );
  const filteredIncomingFiles = incomingFiles.filter((f) => f && stageFieldSet.has(f.fieldId));

  return {
    mergedFields,
    mergedFiles: [...preservedFiles, ...filteredIncomingFiles],
  };
}

// @desc    Get logged-in student's profile completion form & progress
// @route   GET /api/students/profile-completion
// @access  Student
const getOwnProfileCompletion = async (req, res) => {
  try {
    if (req.user?.role !== 'student') {
      return res.status(403).json({ success: false, message: 'Only student accounts can access profile completion.' });
    }
    const {
      student,
      formDoc,
      profileSections,
      profileFields,
      profileFiles,
      metrics,
    } = await resolveStudentProfileContext(req.user._id);

    const catalogResult = await courseCatalogService.listCourses({ organizationId: student.organizationId });
    const courses = Array.isArray(catalogResult) ? catalogResult : (catalogResult?.courses || []);
    const enableProfileCompletion = formDoc?.settings?.enableProfileCompletion !== false;
    const isApplicable = enableProfileCompletion && profileFields.length > 0;

    return res.status(200).json({
      success: true,
      data: {
        enabled: enableProfileCompletion,
        applicable: isApplicable,
        student: {
          _id: student._id,
          name: student.name,
          email: student.email,
          studentCode: student.studentCode,
          hostel: student.hostel,
          roomNo: student.roomNo,
          course: student.course || '',
          courseDetails: student.courseDetails || null,
          profileCompletionStatus: isApplicable ? (student.profileCompletionStatus === 'NOT_REQUIRED' ? 'PENDING' : student.profileCompletionStatus) : 'NOT_REQUIRED',
          profileCompletionPercentage: isApplicable ? metrics.percentage : 100,
          profileCompletionRequired: isApplicable ? Boolean(formDoc?.settings?.requireProfileCompletion) : false,
          profileCompletionStartedAt: student.profileCompletionStartedAt || null,
          profileCompletionSubmittedAt: student.profileCompletionSubmittedAt || null,
          profileCompletionUpdatedAt: student.profileCompletionUpdatedAt || null,
          profileCustomFields: student.profileCustomFields || {},
          customFieldFiles: profileFiles,
        },
        form: {
          _id: formDoc._id,
          version: formDoc.version,
          formName: formDoc.formName,
          settings: formDoc.settings || {},
        },
        sections: isApplicable ? profileSections : [],
        fields: isApplicable ? profileFields : [],
        metrics: isApplicable
          ? metrics
          : {
              hasProfileFields: false,
              totalFields: 0,
              requiredFields: 0,
              totalRequiredCount: 0,
              completedRequiredCount: 0,
              remainingRequiredCount: 0,
              missingRequiredFieldIds: [],
              percentage: 100,
            },
        courses,
      },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

// @desc    Save draft progress for logged-in student's profile completion
// @route   PUT /api/students/profile-completion/draft
// @access  Student
const saveOwnProfileCompletionDraft = async (req, res) => {
  try {
    if (req.user?.role !== 'student') {
      return res.status(403).json({ success: false, message: 'Only student accounts can save profile progress.' });
    }
    const { student, formDoc, profileFields, stageFieldSet, profileFiles } = await resolveStudentProfileContext(req.user._id);

    if (formDoc?.settings?.enableProfileCompletion === false || profileFields.length === 0) {
      return res.status(400).json({ success: false, code: 'PROFILE_COMPLETION_DISABLED', message: 'Profile completion is not active for this hostel.' });
    }
    if (formDoc?.settings?.allowSaveAndContinueLater === false) {
      return res.status(400).json({ success: false, code: 'SAVE_LATER_DISABLED', message: 'Draft saving is disabled by your hostel administrator. Please complete and submit your profile.' });
    }

    const { mergedFields, mergedFiles } = buildFilteredStagePayload(
      req.body.profileCustomFields ?? req.body.customFields,
      req.body.customFieldFiles,
      student.profileCustomFields,
      profileFiles,
      stageFieldSet
    );

    const validated = await validateStudentCustomSubmission({
      organizationId: student.organizationId,
      formDoc,
      rawCustomFields: mergedFields,
      rawCustomFieldFiles: mergedFiles,
      stage: 'PROFILE_COMPLETION',
      allowPartial: true,
      ownerUserId: req.user._id,
    });

    const metrics = computeProfileCompletionMetrics(formDoc, validated.customFields, validated.customFieldFiles);
    const stage1Snapshots = (student.customFieldSnapshots || []).filter((s) => (s.collectionStage || 'REGISTRATION') !== 'PROFILE_COMPLETION');
    const stage1Files = (student.customFieldFiles || []).filter((f) => (f.collectionStage || 'REGISTRATION') !== 'PROFILE_COMPLETION');

    student.profileCustomFields = validated.customFields;
    student.customFieldSnapshots = [...stage1Snapshots, ...validated.customFieldSnapshots];
    student.customFieldFiles = [...stage1Files, ...validated.customFieldFiles];
    student.profileCompletionFormVersionId = formDoc._id;
    student.profileCompletionPercentage = metrics.percentage;
    student.profileCompletionRequired = Boolean(formDoc.settings?.requireProfileCompletion);
    student.profileCompletionStartedAt = student.profileCompletionStartedAt || new Date();
    student.profileCompletionUpdatedAt = new Date();
    if (student.profileCompletionStatus !== 'SUBMITTED' || metrics.missingRequiredFieldIds.length > 0) {
      student.profileCompletionStatus = 'IN_PROGRESS';
    }
    if (validated.courseDetails) {
      student.courseDetails = validated.courseDetails;
      student.course = validated.courseDetails.displayValue || student.course;
    }

    await student.save();
    await markSubmittedCustomFieldsUsed(student.organizationId, Object.keys(validated.customFields || {}));

    return res.status(200).json({
      success: true,
      message: 'Profile progress saved successfully.',
      data: {
        profileCompletionStatus: student.profileCompletionStatus,
        profileCompletionPercentage: student.profileCompletionPercentage,
        profileCompletionUpdatedAt: student.profileCompletionUpdatedAt,
        profileCustomFields: student.profileCustomFields,
        customFieldFiles: validated.customFieldFiles,
        courseDetails: student.courseDetails || null,
        metrics,
      },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code || 'PROFILE_DRAFT_FAILED',
      message: error.message,
      details: error.details,
    });
  }
};

// @desc    Final submit of logged-in student's profile completion
// @route   POST /api/students/profile-completion/submit
// @access  Student
const submitOwnProfileCompletion = async (req, res) => {
  try {
    if (req.user?.role !== 'student') {
      return res.status(403).json({ success: false, message: 'Only student accounts can submit profile completion.' });
    }
    const { student, formDoc, profileFields, stageFieldSet, profileFiles } = await resolveStudentProfileContext(req.user._id);

    if (formDoc?.settings?.enableProfileCompletion === false || profileFields.length === 0) {
      return res.status(400).json({ success: false, code: 'PROFILE_COMPLETION_DISABLED', message: 'Profile completion is not active for this hostel.' });
    }

    const { mergedFields, mergedFiles } = buildFilteredStagePayload(
      req.body.profileCustomFields ?? req.body.customFields,
      req.body.customFieldFiles,
      student.profileCustomFields,
      profileFiles,
      stageFieldSet
    );

    const validated = await validateStudentCustomSubmission({
      organizationId: student.organizationId,
      formDoc,
      rawCustomFields: mergedFields,
      rawCustomFieldFiles: mergedFiles,
      stage: 'PROFILE_COMPLETION',
      allowPartial: false,
      ownerUserId: req.user._id,
    });

    const stage1Snapshots = (student.customFieldSnapshots || []).filter((s) => (s.collectionStage || 'REGISTRATION') !== 'PROFILE_COMPLETION');
    const stage1Files = (student.customFieldFiles || []).filter((f) => (f.collectionStage || 'REGISTRATION') !== 'PROFILE_COMPLETION');

    student.profileCustomFields = validated.customFields;
    student.customFieldSnapshots = [...stage1Snapshots, ...validated.customFieldSnapshots];
    student.customFieldFiles = [...stage1Files, ...validated.customFieldFiles];
    student.profileCompletionFormVersionId = formDoc._id;
    student.profileCompletionStatus = 'SUBMITTED';
    student.profileCompletionPercentage = 100;
    student.profileCompletionRequired = Boolean(formDoc.settings?.requireProfileCompletion);
    student.profileCompletionStartedAt = student.profileCompletionStartedAt || new Date();
    student.profileCompletionSubmittedAt = new Date();
    student.profileCompletionUpdatedAt = new Date();
    if (validated.courseDetails) {
      student.courseDetails = validated.courseDetails;
      student.course = validated.courseDetails.displayValue || student.course;
    }

    await student.save();
    await markSubmittedCustomFieldsUsed(student.organizationId, Object.keys(validated.customFields || {}));

    await logAuditAction({
      req,
      action: 'STUDENT_PROFILE_COMPLETED',
      entityType: 'Student',
      entityId: String(student._id),
      description: `Student '${student.name}' completed their additional hostel profile (Form v${formDoc.version})`,
    });

    return res.status(200).json({
      success: true,
      message: 'Your hostel profile has been submitted successfully.',
      data: {
        profileCompletionStatus: student.profileCompletionStatus,
        profileCompletionPercentage: 100,
        profileCompletionSubmittedAt: student.profileCompletionSubmittedAt,
        profileCompletionUpdatedAt: student.profileCompletionUpdatedAt,
        profileCustomFields: student.profileCustomFields,
        customFieldFiles: validated.customFieldFiles,
        courseDetails: student.courseDetails || null,
      },
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      success: false,
      code: error.code || 'PROFILE_SUBMIT_FAILED',
      message: error.message,
      details: error.details,
    });
  }
};

module.exports = {
  getAllStudents,
  getStudent,
  createStudent,
  updateStudent,
  deleteStudent,
  updateOwnProfile,
  getOwnProfileCompletion,
  saveOwnProfileCompletionDraft,
  submitOwnProfileCompletion,
  getAlertsCount,
  getAlertStudents,
  getPendingRegistrations,
  approveRegistration,
  approveAndRegisterStudent,
  rejectRegistration,
  resendStudentInvitation,
  forceResendUnconfirmedStudents,
};

