const mongoose = require('mongoose');
const FeePayment = require('../models/FeePayment');
const Fee = require('../models/Fee');
const Student = require('../models/Student');
const Hostel = require('../models/Hostel');
const Organization = require('../models/Organization');
const InvoiceSequence = require('../models/InvoiceSequence');
const SecurityDeposit = require('../models/SecurityDeposit');
const { CANONICAL_FRONTEND_URL } = require('../config/domains');

/**
 * Normalizes month strings like "2025-10" or "October 2025"
 */
function formatMonthDisplay(monthStr) {
  if (!monthStr) return 'Current Month';
  if (/^\d{4}-\d{2}$/.test(monthStr)) {
    const [year, month] = monthStr.split('-');
    const date = new Date(parseInt(year), parseInt(month) - 1, 1);
    return date.toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  }
  return monthStr;
}

/**
 * Resolves dynamic branding according to the hierarchy:
 * 1. Branch (Hostel)
 * 2. Parent Organization
 * 3. Neutral Hosteliq Fallback
 */
function resolveBranding(hostel, organization, fallbackHostelName) {
  const particularHostelName = hostel?.name || fallbackHostelName || (organization?.name && organization.name !== 'Hosteliq' ? organization.name : null) || 'Hostel Campus';
  const orgName = particularHostelName;
  const branchName = particularHostelName;
  const tagline = hostel?.tagline || organization?.tagline || 'STUDENT RESIDENCE & ACCOMMODATION';

  // Logo resolution
  const logo = hostel?.logo || organization?.logo || '';

  // Address resolution
  let address = '';
  if (hostel?.address) {
    const parts = [
      hostel.address,
      hostel.city,
      hostel.state ? `${hostel.state}${hostel.pincode ? ' - ' + hostel.pincode : ''}` : hostel.pincode,
    ].filter(Boolean);
    address = parts.join(', ');
  } else if (organization?.address) {
    const parts = [
      organization.address,
      organization.city,
      organization.state ? `${organization.state}${organization.pincode ? ' - ' + organization.pincode : ''}` : organization.pincode,
    ].filter(Boolean);
    address = parts.join(', ');
  } else {
    address = 'Hostel Office Campus';
  }

  // Contact resolution
  const phone = hostel?.contactPhone || organization?.phone || '+91 98765 43210';
  const email = hostel?.contactEmail || organization?.contactEmail || 'office@hosteliq.in';

  return {
    organizationName: orgName,
    hostelName: particularHostelName,
    branchName,
    tagline,
    logo,
    address,
    phone,
    email,
    isBranchBranded: Boolean(hostel?.logo || hostel?.name),
  };
}

/**
 * Builds an immutable receipt snapshot
 */
function buildReceiptSnapshot({ payment, fee, student, hostel, organization, baseUrl, depositDoc = null }) {
  const effPay = payment || fee || {};
  const branding = resolveBranding(hostel, organization, effPay.hostel || student?.hostel);
  const clientUrl = baseUrl || process.env.CLIENT_URL || CANONICAL_FRONTEND_URL;

  const paymentDate = effPay.paymentDate || effPay.paidDate ? new Date(effPay.paymentDate || effPay.paidDate) : new Date();
  const receiptNo = effPay.receiptNo || fee?.receiptNo || `RCPT-${Date.now()}`;
  const invoiceNo = fee?.receiptNo ? `INV-${fee.receiptNo.replace(/^RCPT-|^HLQ-/, '')}` : `INV-${receiptNo}`;

  // Student info
  const studentInfo = {
    id: student?._id?.toString() || payment.studentId?.toString(),
    name: student?.name || 'Student Resident',
    studentId: student?.studentCode || student?.username || 'STU-001',
    username: student?.username || 'resident',
    course: student?.course || 'General Residency',
    yearSemester: student?.yearSemester || 'Academic Resident',
    roomNo: student?.roomNo || 'N/A',
    floor: student?.floor || 'N/A',
  };

  // Billing period calculation
  const formattedMonth = formatMonthDisplay(payment.month || fee?.month);
  const dueDate = fee?.dueDate ? new Date(fee.dueDate) : new Date(paymentDate);
  const billingPeriod = fee?.periodStart && fee?.periodEnd
    ? `${new Date(fee.periodStart).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} - ${new Date(fee.periodEnd).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`
    : formattedMonth;

  // Calculate itemized breakdown
  const lineItems = [];
  let itemIndex = 1;

  const totalFeeBase = (fee?.amount || payment.amount || 0);
  const lateFee = payment.lateFee || fee?.lateFee || 0;
  const discount = payment.discount || fee?.discount || 0;
  const combinedSecDeposit = Number(payment.securityDeposit) || 0;

  lineItems.push({
    index: itemIndex++,
    particulars: 'Hostel Rent',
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

  // Case A: If collected in the same transaction, show security deposit as separate line item
  if (combinedSecDeposit > 0) {
    lineItems.push({
      index: itemIndex++,
      particulars: 'Security Deposit (Refundable)',
      amount: combinedSecDeposit,
      isDeduction: false,
    });
  }

  const invoiceTotal = Math.max(0, totalFeeBase + lateFee - discount + combinedSecDeposit);
  const amountPaid = Number(payment.amount) + combinedSecDeposit || invoiceTotal;
  const totalPaidForFee = (fee?.paidAmount || Number(payment.amount) || 0) + combinedSecDeposit;
  const remainingBalance = Math.max(0, invoiceTotal - totalPaidForFee);

  const isFullSettlement = remainingBalance <= 0;
  const paymentStatus = isFullSettlement ? 'PAID' : 'PARTIALLY PAID';
  const confirmationMessage = isFullSettlement
    ? 'Payment received successfully.'
    : `Partial payment received. Balance due: ₹${remainingBalance.toLocaleString('en-IN')}`;

  const paymentDetails = {
    method: (effPay.paymentMode || 'cash').toUpperCase(),
    transactionId: effPay.transactionId || effPay._id?.toString().slice(-12).toUpperCase() || `TXN-${receiptNo}`,
    paidAmount: amountPaid,
    paymentStatus: isFullSettlement ? 'Success' : 'Partial Success',
    bankOrApp: effPay.bankName || (effPay.paymentMode === 'upi' ? 'UPI' : effPay.paymentMode === 'cash' ? 'Cash Counter' : 'Bank Transfer'),
    receivedBy: effPay.adminName || 'Authorized Hostel Warden',
  };

  const verificationUrl = `${clientUrl.replace(/\/$/, '')}/verify-receipt?no=${encodeURIComponent(receiptNo)}`;

  // Case B / C / D: Distinct security deposit summary representation
  let securityDepositSummary = null;
  if (depositDoc) {
    const isCollected = depositDoc.status === 'collected';
    const isPartial = depositDoc.paidAmount > 0 && depositDoc.paidAmount < (depositDoc.amount || 0);
    securityDepositSummary = {
      depositAmount: depositDoc.paidAmount || depositDoc.amount || 0,
      status: isCollected ? 'collected' : (isPartial ? 'partially_paid' : 'pending'),
      paymentDate: depositDoc.collectedDate ? new Date(depositDoc.collectedDate).toLocaleDateString('en-IN') : undefined,
      depositReceiptNo: depositDoc.receiptNo || undefined,
      depositUrl: depositDoc.receiptNo ? `${clientUrl.replace(/\/$/, '')}/verify-receipt?no=${encodeURIComponent(depositDoc.receiptNo)}` : undefined,
      balanceDue: Math.max(0, (depositDoc.amount || 0) - (depositDoc.paidAmount || 0)),
    };
  } else if (student?.securityDeposit) {
    securityDepositSummary = {
      depositAmount: student.securityDeposit,
      status: 'pending',
      balanceDue: student.securityDeposit,
    };
  }

  return {
    receiptNo,
    invoiceNo,
    issuedAt: paymentDate.toISOString(),
    receiptDate: paymentDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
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
      dueDate: dueDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      paymentDate: paymentDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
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
      'This is a system-generated receipt and does not require a physical signature.',
      'For any query, please contact the hostel office.',
    ],
  };
}

const receiptService = {
  buildReceiptSnapshot,

  /**
   * Generates a new unique receipt number atomically
   */
  async generateReceiptNumber(organizationId, branchCode = 'Q2G', period = null) {
    return InvoiceSequence.getNextReceiptNumber(organizationId, branchCode, period);
  },

  /**
   * Retrieves a receipt snapshot by receipt number, enforcing role-based and tenant authorization.
   * If snapshot already exists on payment, returns it to guarantee historical integrity.
   * If not, generates snapshot, saves it, and returns it.
   */
  async getReceiptByNumber(receiptNo, { user, tenant, isSuperAdmin, baseUrl }) {
    if (!receiptNo) {
      const err = new Error('Receipt number is required');
      err.statusCode = 400;
      throw err;
    }

    let payment = null;
    let currentStudent = null;

    if (user.role === 'student') {
      currentStudent = await Student.findOne({ userId: user._id }).lean();
      if (!currentStudent) {
        const err = new Error('Student profile not found');
        err.statusCode = 404;
        throw err;
      }
      payment = await FeePayment.findOne({ receiptNo, studentId: currentStudent._id }).lean();
      if (!payment) {
        const existsElsewhere = await FeePayment.exists({ receiptNo });
        if (existsElsewhere) {
          const err = new Error('Access denied: You are not authorized to view this receipt');
          err.statusCode = 403;
          throw err;
        }
        const err = new Error(`Receipt #${receiptNo} not found`);
        err.statusCode = 404;
        throw err;
      }
    } else if (!isSuperAdmin) {
      const orgId = tenant?.organizationId;
      payment = await FeePayment.findOne({
        receiptNo,
        ...(orgId ? { organizationId: orgId } : {}),
      }).lean();

      if (!payment) {
        const existsElsewhere = await FeePayment.exists({ receiptNo });
        if (existsElsewhere) {
          const err = new Error('Access denied: This receipt does not belong to your organization');
          err.statusCode = 403;
          throw err;
        }
        const err = new Error(`Receipt #${receiptNo} not found`);
        err.statusCode = 404;
        throw err;
      }

      if (tenant?.hostelAccess && !tenant.hostelAccess.includes('all')) {
        if (payment.hostel && !tenant.hostelAccess.includes(payment.hostel)) {
          const err = new Error('Access denied: Branch scope restriction');
          err.statusCode = 403;
          throw err;
        }
      }
    } else {
      payment = await FeePayment.findOne({ receiptNo }).lean();
      if (!payment) {
        const err = new Error(`Receipt #${receiptNo} not found`);
        err.statusCode = 404;
        throw err;
      }
    }

    // Return stored snapshot if already created (ensuring historical immutability)
    if (payment.receiptSnapshot && payment.receiptSnapshot.receiptNo === receiptNo) {
      return payment.receiptSnapshot;
    }

    // Otherwise, generate snapshot from underlying records and save it
    const [fee, student, hostel, organization, depositDoc] = await Promise.all([
      Fee.findById(payment.feeId).lean(),
      Student.findById(payment.studentId).lean(),
      payment.hostelId
        ? Hostel.findById(payment.hostelId).lean()
        : Hostel.findOne({
            ...(payment.organizationId ? { organizationId: payment.organizationId } : {}),
            $or: [{ code: payment.hostel }, { name: payment.hostel }],
          }).lean(),
      payment.organizationId ? Organization.findById(payment.organizationId).lean() : null,
      SecurityDeposit.findOne({ studentId: payment.studentId }).sort({ createdAt: -1 }).lean(),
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

    // Save snapshot on FeePayment asynchronously for historical stability
    await FeePayment.findByIdAndUpdate(payment._id, { receiptSnapshot: snapshot });

    return snapshot;
  },

  /**
   * Public verification lookup by receipt number.
   * Returns non-sensitive, verified summary data for external QR scanners without leaking PII.
   */
  async verifyReceipt(receiptNo) {
    if (!receiptNo) {
      return { valid: false, message: 'Receipt number is required' };
    }

    const payment = await FeePayment.findOne({ receiptNo }).lean();
    if (!payment) {
      return { valid: false, message: 'Receipt not found or invalid' };
    }

    let snapshot = payment.receiptSnapshot;
    if (!snapshot) {
      const [fee, student, hostel, organization, depositDoc] = await Promise.all([
        Fee.findById(payment.feeId).lean(),
        Student.findById(payment.studentId).lean(),
        payment.hostelId
          ? Hostel.findById(payment.hostelId).lean()
          : Hostel.findOne({
              ...(payment.organizationId ? { organizationId: payment.organizationId } : {}),
              $or: [{ code: payment.hostel }, { name: payment.hostel }],
            }).lean(),
        payment.organizationId ? Organization.findById(payment.organizationId).lean() : null,
        SecurityDeposit.findOne({ studentId: payment.studentId }).sort({ createdAt: -1 }).lean(),
      ]);
      snapshot = buildReceiptSnapshot({ payment, fee, student, hostel, organization, depositDoc });
    }

    // Mask student name: "Aaradhya Sharma" -> "Aaradhya S."
    const nameParts = (snapshot.student?.name || 'Resident').split(' ');
    const maskedName = nameParts.length > 1
      ? `${nameParts[0]} ${nameParts[nameParts.length - 1][0]}.`
      : nameParts[0];

    return {
      valid: true,
      receiptNo: snapshot.receiptNo,
      invoiceNo: snapshot.invoiceNo,
      status: snapshot.status,
      hostelBranch: snapshot.branding?.branchName || 'Hosteliq Living',
      organizationName: snapshot.branding?.organizationName || 'Hosteliq',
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
