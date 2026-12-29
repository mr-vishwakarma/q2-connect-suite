'use strict';

/**
 * Server-side financial & KYC redaction helpers for Warden (and non-admin) roles.
 * Ensures raw monetary values and sensitive organization KYC fields never leave the
 * API over the wire for users who are not allowed to see them.
 */

function isWardenOnlyUser(user) {
  if (!user) return false;
  if (user.isSuperAdmin || user.role === 'super_admin' || user.role === 'admin') {
    return false;
  }
  return user.role === 'warden';
}

function isTenantAdminOrSuperAdmin(user) {
  if (!user) return false;
  return Boolean(user.isSuperAdmin || user.role === 'super_admin' || user.role === 'admin');
}

function redactStudentFinancials(student, user) {
  if (!student || !isWardenOnlyUser(user)) return student;
  const copy = typeof student.toObject === 'function' ? student.toObject() : { ...student };
  if ('fees' in copy) copy.fees = null;
  if ('securityDeposit' in copy) copy.securityDeposit = null;
  if ('outstandingBalance' in copy) copy.outstandingBalance = null;
  return copy;
}

function redactFeeRecord(fee, user) {
  if (!fee || !isWardenOnlyUser(user)) return fee;
  const copy = typeof fee.toObject === 'function' ? fee.toObject() : { ...fee };
  copy.amount = null;
  copy.discount = null;
  copy.lateFee = null;
  copy.paidAmount = null;
  return copy;
}

function redactPaymentRecord(payment, user) {
  if (!payment || !isWardenOnlyUser(user)) return payment;
  const copy = typeof payment.toObject === 'function' ? payment.toObject() : { ...payment };
  copy.amount = null;
  copy.discount = null;
  copy.lateFee = null;
  copy.securityDeposit = null;
  delete copy.receiptSnapshot;
  delete copy.receiptUrl;
  return copy;
}

function redactDepositRecord(deposit, user) {
  if (!deposit || !isWardenOnlyUser(user)) return deposit;
  const copy = typeof deposit.toObject === 'function' ? deposit.toObject() : { ...deposit };
  copy.amount = null;
  copy.paidAmount = null;
  delete copy.receiptSnapshot;
  return copy;
}

function redactFeeSummaryPayload(data, user) {
  if (!data || !isWardenOnlyUser(user)) return data;
  return {
    ...data,
    student: data.student
      ? {
          ...data.student,
          fees: null,
          securityDeposit: null,
        }
      : data.student,
    summary: data.summary
      ? {
          ...data.summary,
          totalHostelFeesBilled: null,
          hostelFeesPaid: null,
          hostelFeesOutstanding: null,
          securityDepositRequired: null,
          securityDepositPaid: null,
          securityDepositBalance: null,
          inlineDepositPaid: null,
          overallAmountCollected: null,
        }
      : data.summary,
    deposits: Array.isArray(data.deposits)
      ? data.deposits.map((d) => redactDepositRecord(d, user))
      : [],
    settings: data.settings
      ? {
          ...data.settings,
          lateFeePerDay: null,
        }
      : data.settings,
  };
}

function redactHostelFinancialSettings(hostel, user) {
  if (!hostel || !isWardenOnlyUser(user)) return hostel;
  const copy = typeof hostel.toObject === 'function' ? hostel.toObject() : { ...hostel };
  if (copy.settings && typeof copy.settings === 'object') {
    copy.settings = {
      ...copy.settings,
      lateFeePerDay: null,
      securityDeposit: null,
      messRebatePerDay: null,
    };
  }
  return copy;
}

function redactSettingsDoc(settings, user) {
  if (!settings || !isWardenOnlyUser(user)) return settings;
  const copy = typeof settings.toObject === 'function' ? settings.toObject() : { ...settings };
  copy.lateFeePerDay = null;
  copy.securityDeposit = null;
  return copy;
}

function redactOrganizationForNonAdmin(org, user) {
  if (!org || isTenantAdminOrSuperAdmin(user)) return org;
  const copy = typeof org.toObject === 'function' ? org.toObject() : { ...org };
  delete copy.aadhaarNumber;
  delete copy.aadhaarDocument;
  delete copy.gstin;
  delete copy.pan;
  if (copy.publishedSnapshot && typeof copy.publishedSnapshot === 'object') {
    const snap = { ...copy.publishedSnapshot };
    delete snap.aadhaarNumber;
    delete snap.aadhaarDocument;
    delete snap.gstin;
    delete snap.pan;
    copy.publishedSnapshot = snap;
  }
  return copy;
}

function redactFeeDashboardSummary(data, user) {
  if (!data || !isWardenOnlyUser(user)) return data;
  if (!data.summary || typeof data.summary !== 'object') return data;
  return {
    ...data,
    summary: {
      ...data.summary,
      totalExpected: null,
      totalCollected: null,
      totalPending: null,
      overdueAmount: null,
      upcomingAmount: null,
      collectionRate: null,
    },
  };
}

module.exports = {
  isWardenOnlyUser,
  isTenantAdminOrSuperAdmin,
  redactStudentFinancials,
  redactFeeRecord,
  redactPaymentRecord,
  redactDepositRecord,
  redactFeeSummaryPayload,
  redactFeeDashboardSummary,
  redactHostelFinancialSettings,
  redactSettingsDoc,
  redactOrganizationForNonAdmin,
};
