const FeePayment = require('../models/FeePayment');
const Fee = require('../models/Fee');
const Student = require('../models/Student');
const Hostel = require('../models/Hostel');
const Organization = require('../models/Organization');
const InvoiceSequence = require('../models/InvoiceSequence');
const SecurityDeposit = require('../models/SecurityDeposit');
const { CANONICAL_FRONTEND_URL } = require('../config/domains');
const { assertHostelAccess } = require('../utils/assertHostelAccess');

/**
 * Normalizes month strings like "2025-10" or "October 2025"
 */
function formatMonthDisplay(monthStr) {
  if (!monthStr) return 'Current Month';
  if (/^\d{4}-\d{2}$/.test(monthStr)) {
    const [year, month] = monthStr.split('-');
    const date = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
    return date.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  }
  return monthStr;
}

function formatAddressFromEntity(entity) {
  if (!entity?.address) return '';
  const statePart = entity.state
    ? `${entity.state}${entity.pincode ? ` - ${entity.pincode}` : ''}`
    : entity.pincode;
  return [entity.address, entity.city, statePart].filter(Boolean).join(', ');
}

function isBranchCodeLike(val) {
  const s = String(val || '').trim();
  if (!s) return true;
  // Short uppercase codes like 'MAIN', 'Q2', 'Q2.0', 'B1' are internal branch codes, not display names
  return /^[A-Z0-9._-]{1,6}$/.test(s);
}

/**
 * Resolves authoritative tenant-specific receipt branding:
 * Primary identity ALWAYS comes from the official registered hostel name
 * stored on Organization during Super Admin onboarding (`Organization.name`).
 * Logo prefers `Organization.logo` (latest approved Hostel Admin upload),
 * falling back to `Hostel.logo`. Zero fake Hosteliq contact placeholders.
 */
function resolveBranding(hostel, organization, fallbackHostelName) {
  const rawOrgName = String(organization?.name || '').trim();
  const rawHostelName = String(hostel?.name || '').trim();
  const rawFallback = String(fallbackHostelName || '').trim();

  const officialName =
    (rawOrgName && rawOrgName.toLowerCase() !== 'hosteliq' ? rawOrgName : '') ||
    (rawHostelName && !isBranchCodeLike(rawHostelName) ? rawHostelName : '') ||
    (rawFallback && !isBranchCodeLike(rawFallback) ? rawFallback : '') ||
    rawHostelName ||
    rawFallback ||
    'Hostel';

  // Only show a distinct branch subtitle when Hostel.name is a real name different from Organization.name
  const branchSubtitle =
    rawHostelName &&
    !isBranchCodeLike(rawHostelName) &&
    rawHostelName.toLowerCase() !== officialName.toLowerCase()
      ? rawHostelName
      : '';

  const tagline = String(organization?.tagline || hostel?.tagline || '').trim();
  const logo = String(organization?.logo || hostel?.logo || '').trim();
  const address = formatAddressFromEntity(hostel) || formatAddressFromEntity(organization) || '';
  const phone = String(
    organization?.publicPhone || hostel?.contactPhone || organization?.phone || ''
  ).trim();
  const email = String(
    organization?.publicEmail || hostel?.contactEmail || organization?.contactEmail || ''
  ).trim();

  return {
    organizationName: officialName,
    hostelName: officialName,
    branchName: branchSubtitle || officialName,
    tagline,
    logo,
    address,
    phone,
    email,
    isBranchBranded: Boolean(logo || rawOrgName),
  };
}

/**
 * Builds an immutable fee receipt snapshot.
 */
function buildReceiptSnapshot({ payment, fee, student, hostel, organization, baseUrl, depositDoc = null }) {
  const effPay = payment || fee || {};
  const branding = resolveBranding(hostel, organization, effPay.hostel || student?.hostel);
  const clientUrl = baseUrl || process.env.CLIENT_URL || CANONICAL_FRONTEND_URL;

  const paymentDate =
    effPay.paymentDate || effPay.paidDate
      ? new Date(effPay.paymentDate || effPay.paidDate)
      : new Date();
  const receiptNo = effPay.receiptNo || fee?.receiptNo || `RCPT-${Date.now()}`;
  const invoiceNo = fee?.receiptNo
    ? `INV-${fee.receiptNo.replace(/^RCPT-|^HLQ-/, '')}`
    : `INV-${receiptNo}`;

  const studentInfo = {
    id: student?._id?.toString() || payment?.studentId?.toString(),
    name: student?.name || 'Student Resident',
    studentId: student?.studentCode || student?.username || '—',
    username: student?.username || 'resident',
    course: student?.course || '',
    yearSemester: student?.yearSemester || '',
    roomNo: student?.roomNo || 'N/A',
    floor: student?.floor || undefined,
  };

  const formattedMonth = formatMonthDisplay(payment?.month || fee?.month);
  const dueDate = fee?.dueDate ? new Date(fee.dueDate) : new Date(paymentDate);
  const billingPeriod =
    fee?.periodStart && fee?.periodEnd
      ? `${new Date(fee.periodStart).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })} - ${new Date(fee.periodEnd).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })}`
      : formattedMonth;

  const lineItems = [];
  let itemIndex = 1;

  const totalFeeBase = Number(fee?.amount ?? payment?.amount ?? 0);
  const lateFee = Number(payment?.lateFee ?? fee?.lateFee ?? 0);
  const discount = Number(payment?.discount ?? fee?.discount ?? 0);
  const combinedSecDeposit = Number(payment?.securityDeposit) || 0;

  lineItems.push({
    index: itemIndex++,
    particulars: 'Monthly Hostel Fee',
    amount: totalFeeBase,
    isDeduction: false,
  });

  if (lateFee > 0) {
    lineItems.push({
      index: itemIndex++,
      particulars: 'Late Fee / Surcharge',
      amount: lateFee,
      isDeduction: false,
    });
  }

  if (discount > 0) {
    lineItems.push({
      index: itemIndex++,
      particulars: 'Concession / Fee Discount',
      amount: discount,
      isDeduction: true,
    });
  }

  if (combinedSecDeposit > 0) {
    lineItems.push({
      index: itemIndex++,
      particulars: 'Security Deposit (Refundable)',
      amount: combinedSecDeposit,
      isDeduction: false,
    });
  }

  const invoiceTotal = Math.max(0, totalFeeBase + lateFee - discount + combinedSecDeposit);
  const amountPaid = Number(payment?.amount || 0) + combinedSecDeposit;
  const totalPaidForFee = Number(fee?.paidAmount ?? payment?.amount ?? 0) + combinedSecDeposit;
  const remainingBalance = Math.max(0, invoiceTotal - totalPaidForFee);

  const isFullSettlement = remainingBalance <= 0;
  const paymentStatus = isFullSettlement ? 'PAID' : 'PARTIALLY PAID';
  const confirmationMessage = isFullSettlement
    ? 'Payment received successfully.'
    : `Partial payment received. Balance due: ₹${remainingBalance.toLocaleString('en-IN')}`;

  const paymentDetails = {
    method: (effPay.paymentMode || 'cash').toUpperCase(),
    transactionId:
      effPay.transactionId || effPay._id?.toString().slice(-12).toUpperCase() || `TXN-${receiptNo}`,
    paidAmount: amountPaid,
    paymentStatus: isFullSettlement ? 'Success' : 'Partial Success',
    bankOrApp:
      effPay.bankName ||
      (effPay.paymentMode === 'upi'
        ? 'UPI'
        : effPay.paymentMode === 'cash'
          ? 'Cash Counter'
          : 'Bank Transfer'),
    receivedBy: effPay.adminName || 'Authorized Hostel Representative',
  };

  const verificationUrl = `${clientUrl.replace(/\/$/, '')}/verify-receipt?no=${encodeURIComponent(
    receiptNo
  )}`;

  let securityDepositSummary = null;
  if (depositDoc) {
    const isCollected = depositDoc.status === 'collected';
    const isPartial =
      Number(depositDoc.paidAmount) > 0 &&
      Number(depositDoc.paidAmount) < Number(depositDoc.amount || 0);
    securityDepositSummary = {
      depositAmount: Number(depositDoc.paidAmount ?? depositDoc.amount ?? 0),
      status: isCollected ? 'collected' : isPartial ? 'partially_paid' : depositDoc.status || 'pending',
      paymentDate: depositDoc.collectedDate
        ? new Date(depositDoc.collectedDate).toLocaleDateString('en-IN')
        : undefined,
      depositReceiptNo: depositDoc.receiptNo || undefined,
      depositUrl: depositDoc.receiptNo
        ? `${clientUrl.replace(/\/$/, '')}/verify-receipt?no=${encodeURIComponent(depositDoc.receiptNo)}`
        : undefined,
      balanceDue: Math.max(0, Number(depositDoc.amount || 0) - Number(depositDoc.paidAmount || 0)),
    };
  } else if (student?.securityDeposit) {
    securityDepositSummary = {
      depositAmount: Number(student.securityDeposit),
      status: 'pending',
      balanceDue: Number(student.securityDeposit),
    };
  }

  return {
    receiptType: 'FEE',
    receiptNo,
    invoiceNo,
    issuedAt: paymentDate.toISOString(),
    receiptDate: paymentDate.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    paymentDate: paymentDate.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
    status: paymentStatus,
    confirmationMessage,
    isFullSettlement,
    branding,
    student: studentInfo,
    billing: {
      month: formattedMonth,
      rawMonth: effPay.month || fee?.month,
      dueDate: dueDate.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      paymentDate: paymentDate.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      billingPeriod,
      numberOfDays: 'Full Month',
    },
    lineItems,
    financials: {
      subtotal: totalFeeBase,
      lateFee,
      discount,
      totalAmount: invoiceTotal,
      amountPaid,
      remainingBalance,
    },
    paymentDetails,
    verificationUrl,
    securityDepositSummary,
    depositReceiptNo: effPay.depositReceiptNo || depositDoc?.receiptNo,
    notes: [
      'This is a computer-generated receipt and does not require a physical signature.',
      'For any billing query, please contact the hostel office directly.',
    ],
  };
}

/**
 * Builds an immutable standalone Security Deposit receipt snapshot
 * using the exact same authoritative tenant branding hierarchy.
 */
function buildSecurityDepositSnapshot({ deposit, student, hostel, organization, baseUrl }) {
  const branding = resolveBranding(hostel, organization, deposit?.hostel || student?.hostel);
  const clientUrl = baseUrl || process.env.CLIENT_URL || CANONICAL_FRONTEND_URL;

  const collectedDate = deposit?.collectedDate ? new Date(deposit.collectedDate) : new Date();
  const receiptNo = deposit?.receiptNo || `RCPT-DEP-${Date.now()}`;
  const requiredAmount = Number(deposit?.amount ?? student?.securityDeposit ?? 0);
  const paidAmount = Number(deposit?.paidAmount ?? requiredAmount);
  const remainingBalance = Math.max(0, requiredAmount - paidAmount);
  const isSettled = deposit?.status === 'collected' || remainingBalance <= 0;

  return {
    receiptType: 'SECURITY_DEPOSIT',
    receiptNo,
    invoiceNo: `DEP-${receiptNo.replace(/^RCPT-DEP-|^RCPT-|^HLQ-/, '')}`,
    issuedAt: collectedDate.toISOString(),
    receiptDate: collectedDate.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    paymentDate: collectedDate.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
    status: isSettled ? 'PAID' : 'PARTIALLY PAID',
    confirmationMessage: isSettled
      ? 'Security deposit received and recorded as a refundable liability.'
      : `Partial security deposit received. Remaining due: ₹${remainingBalance.toLocaleString('en-IN')}`,
    isFullSettlement: isSettled,
    branding,
    student: {
      id: student?._id?.toString() || deposit?.studentId?.toString(),
      name: student?.name || 'Student Resident',
      studentId: student?.studentCode || student?.username || '—',
      username: student?.username || 'resident',
      course: student?.course || '',
      yearSemester: student?.yearSemester || '',
      roomNo: student?.roomNo || 'N/A',
      floor: student?.floor || undefined,
    },
    billing: {
      month: 'One-Time Security Deposit',
      dueDate: collectedDate.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      paymentDate: collectedDate.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
      billingPeriod: 'Refundable Deposit Liability',
      numberOfDays: 'One-Time',
    },
    lineItems: [
      {
        index: 1,
        particulars: 'Security Deposit (Refundable Liability)',
        amount: requiredAmount || paidAmount,
        isDeduction: false,
      },
    ],
    financials: {
      subtotal: requiredAmount || paidAmount,
      lateFee: 0,
      discount: 0,
      totalAmount: requiredAmount || paidAmount,
      amountPaid: paidAmount,
      remainingBalance,
    },
    paymentDetails: {
      method: (deposit?.paymentMode || 'cash').toUpperCase(),
      transactionId: deposit?._id?.toString().slice(-12).toUpperCase() || `TXN-${receiptNo}`,
      paidAmount,
      paymentStatus: isSettled ? 'Success' : 'Partial Success',
      bankOrApp:
        deposit?.paymentMode === 'upi'
          ? 'UPI'
          : deposit?.paymentMode === 'cash'
            ? 'Cash Counter'
            : 'Bank Transfer',
      receivedBy: deposit?.adminName || 'Authorized Hostel Representative',
    },
    verificationUrl: `${clientUrl.replace(/\/$/, '')}/verify-receipt?no=${encodeURIComponent(
      receiptNo
    )}`,
    depositReceiptNo: receiptNo,
    notes: [
      'This is an official receipt for a one-time refundable security deposit, held separately from monthly hostel fees.',
      'Refundable upon formal checkout subject to room clearance and hostel policy.',
    ],
  };
}

async function resolveHostelAndOrg(record) {
  const [hostel, organization] = await Promise.all([
    record.hostelId
      ? Hostel.findById(record.hostelId).lean()
      : Hostel.findOne({
          ...(record.organizationId ? { organizationId: record.organizationId } : {}),
          $or: [{ code: record.hostel }, { name: record.hostel }],
        }).lean(),
    record.organizationId ? Organization.findById(record.organizationId).lean() : null,
  ]);
  return { hostel, organization };
}

async function findScopedDepositForPayment(payment) {
  const orgScope = payment.organizationId ? { organizationId: payment.organizationId } : {};
  if (payment.depositReceiptNo) {
    const exact = await SecurityDeposit.findOne({
      ...orgScope,
      receiptNo: payment.depositReceiptNo,
      studentId: payment.studentId,
    }).lean();
    if (exact) return exact;
  }
  const linked = await SecurityDeposit.findOne({
    ...orgScope,
    feePaymentId: payment._id,
    studentId: payment.studentId,
  }).lean();
  if (linked) return linked;
  return SecurityDeposit.findOne({
    ...orgScope,
    studentId: payment.studentId,
  })
    .sort({ createdAt: -1 })
    .lean();
}

/**
 * Enriches legacy/unbranded receipt snapshots strictly when `branding.logo` is missing/empty
 * OR `branding.organizationName` is blank/generic — without EVER altering historical financial
 * values, receipt numbers, dates, or snapshots that already froze a valid logo at issue time.
 */
async function enrichLegacySnapshotBranding(snapshot, record) {
  if (!snapshot || typeof snapshot !== 'object') return snapshot;
  const existingLogo = String(snapshot.branding?.logo || '').trim();
  const existingOrgName = String(snapshot.branding?.organizationName || '').trim();
  const needsOrgFix =
    !existingOrgName ||
    existingOrgName.toLowerCase() === 'hosteliq' ||
    existingOrgName.toLowerCase() === 'hostel campus' ||
    isBranchCodeLike(existingOrgName);

  if (existingLogo && !needsOrgFix) {
    return snapshot;
  }

  const { hostel, organization } = await resolveHostelAndOrg(record);
  const fresh = resolveBranding(hostel, organization, record.hostel);

  const shouldFillBranding =
    (!existingLogo && Boolean(fresh.logo)) ||
    needsOrgFix ||
    (!existingLogo && fresh.organizationName && fresh.organizationName !== existingOrgName);

  if (!shouldFillBranding) {
    return snapshot;
  }

  return {
    ...snapshot,
    branding: {
      ...snapshot.branding,
      organizationName: fresh.organizationName || existingOrgName,
      hostelName: fresh.hostelName || snapshot.branding?.hostelName || existingOrgName,
      branchName: fresh.branchName || snapshot.branding?.branchName || existingOrgName,
      tagline: snapshot.branding?.tagline || fresh.tagline,
      logo: existingLogo || fresh.logo,
      address: fresh.address || snapshot.branding?.address || '',
      phone: fresh.phone || snapshot.branding?.phone || '',
      email: fresh.email || snapshot.branding?.email || '',
      isBranchBranded: Boolean(existingLogo || fresh.logo || fresh.organizationName),
    },
  };
}

const receiptService = {
  resolveBranding,
  buildReceiptSnapshot,
  buildSecurityDepositSnapshot,
  enrichLegacySnapshotBranding,

  async generateReceiptNumber(organizationId, branchCode = 'Q2G', period = null) {
    return InvoiceSequence.getNextReceiptNumber(organizationId, branchCode, period);
  },

  /**
   * Retrieves either a monthly Fee receipt OR a standalone Security Deposit receipt by receipt number.
   * Strictly enforces role-based and tenant authorization (fails closed if org context missing).
   */
  async getReceiptByNumber(receiptNo, { user, tenant, isSuperAdmin, baseUrl }) {
    if (!receiptNo) {
      const err = new Error('Receipt number is required');
      err.statusCode = 400;
      throw err;
    }

    let scope = null;
    if (user.role === 'warden' && !isSuperAdmin) {
      const err = new Error('Access denied: Financial receipts are restricted to administrators and the owning resident.');
      err.statusCode = 403;
      throw err;
    }
    if (user.role === 'student') {
      const currentStudent = await Student.findOne({ userId: user._id }).select('_id organizationId').lean();
      if (!currentStudent) {
        const err = new Error('Student profile not found');
        err.statusCode = 404;
        throw err;
      }
      scope = { studentId: currentStudent._id };
    } else if (!isSuperAdmin) {
      const orgId = tenant?.organizationId;
      if (!orgId) {
        const err = new Error('Access denied: Organization tenant context is required');
        err.statusCode = 403;
        throw err;
      }
      scope = { organizationId: orgId };
    } else {
      scope = {};
    }

    // 1. Check FeePayment by receiptNo
    const payment = await FeePayment.findOne({ receiptNo, ...scope }).lean();
    if (payment) {
      if (user.role !== 'student' && !isSuperAdmin && !assertHostelAccess({ user, tenant }, payment)) {
        const err = new Error('Access denied: Branch scope restriction');
        err.statusCode = 403;
        throw err;
      }

      if (payment.receiptSnapshot && payment.receiptSnapshot.receiptNo === receiptNo) {
        return enrichLegacySnapshotBranding(payment.receiptSnapshot, payment);
      }

      const [fee, student, { hostel, organization }, depositDoc] = await Promise.all([
        Fee.findById(payment.feeId).lean(),
        Student.findById(payment.studentId).lean(),
        resolveHostelAndOrg(payment),
        findScopedDepositForPayment(payment),
      ]);

      const snapshot = buildReceiptSnapshot({
        payment,
        fee,
        student,
        hostel,
        organization,
        baseUrl,
        depositDoc,
      });

      await FeePayment.findByIdAndUpdate(payment._id, { receiptSnapshot: snapshot });
      return snapshot;
    }

    // 2. Check standalone SecurityDeposit receipt (RCPT-DEP-...)
    const deposit = await SecurityDeposit.findOne({ receiptNo, ...scope }).lean();
    if (deposit) {
      if (user.role !== 'student' && !isSuperAdmin && !assertHostelAccess({ user, tenant }, deposit)) {
        const err = new Error('Access denied: Branch scope restriction');
        err.statusCode = 403;
        throw err;
      }

      if (deposit.receiptSnapshot && deposit.receiptSnapshot.receiptNo === receiptNo) {
        return enrichLegacySnapshotBranding(deposit.receiptSnapshot, deposit);
      }

      const [student, { hostel, organization }] = await Promise.all([
        Student.findById(deposit.studentId).lean(),
        resolveHostelAndOrg(deposit),
      ]);

      const snapshot = buildSecurityDepositSnapshot({
        deposit,
        student,
        hostel,
        organization,
        baseUrl,
      });

      await SecurityDeposit.findByIdAndUpdate(deposit._id, { receiptSnapshot: snapshot });
      return snapshot;
    }

    // 3. Distinguish 403 cross-tenant vs 404 not found
    if (user.role === 'student' || !isSuperAdmin) {
      const [feeExists, depExists] = await Promise.all([
        FeePayment.exists({ receiptNo }),
        SecurityDeposit.exists({ receiptNo }),
      ]);
      if (feeExists || depExists) {
        const err = new Error('Access denied: You are not authorized to view this receipt');
        err.statusCode = 403;
        throw err;
      }
    }

    const err = new Error(`Receipt #${receiptNo} not found`);
    err.statusCode = 404;
    throw err;
  },

  /**
   * Public verification lookup by receipt number (supports both fee & security deposit receipts).
   */
  async verifyReceipt(receiptNo) {
    if (!receiptNo) {
      return { valid: false, message: 'Receipt number is required' };
    }

    let snapshot = null;
    const payment = await FeePayment.findOne({ receiptNo }).lean();
    if (payment) {
      snapshot = payment.receiptSnapshot
        ? await enrichLegacySnapshotBranding(payment.receiptSnapshot, payment)
        : null;
      if (!snapshot) {
        const [fee, student, { hostel, organization }, depositDoc] = await Promise.all([
          Fee.findById(payment.feeId).lean(),
          Student.findById(payment.studentId).lean(),
          resolveHostelAndOrg(payment),
          findScopedDepositForPayment(payment),
        ]);
        snapshot = buildReceiptSnapshot({ payment, fee, student, hostel, organization, depositDoc });
      }
    } else {
      const deposit = await SecurityDeposit.findOne({ receiptNo }).lean();
      if (deposit) {
        snapshot = deposit.receiptSnapshot
          ? await enrichLegacySnapshotBranding(deposit.receiptSnapshot, deposit)
          : null;
        if (!snapshot) {
          const [student, { hostel, organization }] = await Promise.all([
            Student.findById(deposit.studentId).lean(),
            resolveHostelAndOrg(deposit),
          ]);
          snapshot = buildSecurityDepositSnapshot({ deposit, student, hostel, organization });
        }
      }
    }

    if (!snapshot) {
      return { valid: false, message: 'Receipt not found or invalid' };
    }

    const nameParts = (snapshot.student?.name || 'Resident').split(' ');
    const maskedName =
      nameParts.length > 1
        ? `${nameParts[0]} ${nameParts[nameParts.length - 1][0]}.`
        : nameParts[0];

    return {
      valid: true,
      receiptType: snapshot.receiptType || 'FEE',
      receiptNo: snapshot.receiptNo,
      invoiceNo: snapshot.invoiceNo,
      status: snapshot.status,
      hostelBranch: snapshot.branding?.branchName || snapshot.branding?.organizationName || '',
      organizationName: snapshot.branding?.organizationName || snapshot.branding?.hostelName || '',
      logo: snapshot.branding?.logo || '',
      maskedStudentName: maskedName,
      billingMonth: snapshot.billing?.month,
      paidAmount: snapshot.financials?.amountPaid,
      paymentDate: snapshot.receiptDate,
      paymentMethod: snapshot.paymentDetails?.method,
      transactionId: snapshot.paymentDetails?.transactionId,
      verifiedAt: new Date().toISOString(),
    };
  },
};

module.exports = receiptService;
