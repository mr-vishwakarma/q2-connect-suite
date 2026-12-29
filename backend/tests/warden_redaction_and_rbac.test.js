'use strict';

/**
 * Unit tests for Warden server-side financial & KYC redaction, RBAC guards,
 * branch scoping, voucher checkout guard, rating analytics access,
 * notifications scoping, and upload category guards.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  isWardenOnlyUser,
  redactStudentFinancials,
  redactFeeRecord,
  redactPaymentRecord,
  redactDepositRecord,
  redactFeeSummaryPayload,
  redactFeeDashboardSummary,
  redactHostelFinancialSettings,
  redactSettingsDoc,
  redactOrganizationForNonAdmin,
} = require('../src/utils/wardenRedaction');

const { SAAS_ROLES, ROLE_DEFAULT_PERMISSIONS, PERMISSIONS } = require('../src/constants/saas.constants');
const { checkoutVoucherRoutes } = require('../src/routes/voucher.routes');
const ratingRoutes = require('../src/routes/rating.routes');

const WARDEN = { _id: 'w1', role: 'warden', isSuperAdmin: false };
const ADMIN = { _id: 'a1', role: 'admin', isSuperAdmin: false };
const SUPER_ADMIN = { _id: 's1', role: 'super_admin', isSuperAdmin: true };
const STUDENT = { _id: 'u1', role: 'student', isSuperAdmin: false };

describe('wardenRedaction server-side financial & KYC masking', () => {
  it('identifies only pure Warden role (never Admin, Super Admin, or Student)', () => {
    assert.equal(isWardenOnlyUser(WARDEN), true);
    assert.equal(isWardenOnlyUser(ADMIN), false);
    assert.equal(isWardenOnlyUser(SUPER_ADMIN), false);
    assert.equal(isWardenOnlyUser(STUDENT), false);
    assert.equal(isWardenOnlyUser({ role: 'warden', isSuperAdmin: true }), false);
  });

  it('redacts student financial fields for Warden while keeping operational fields and Admin view intact', () => {
    const stu = { _id: 'st1', name: 'Ananya', roomNo: '101', fees: 8500, securityDeposit: 5000, outstandingBalance: 8500, feeStatus: 'unpaid' };
    const w = redactStudentFinancials(stu, WARDEN);
    assert.equal(w.fees, null);
    assert.equal(w.securityDeposit, null);
    assert.equal(w.outstandingBalance, null);
    assert.equal(w.feeStatus, 'unpaid');
    assert.equal(w.roomNo, '101');

    const a = redactStudentFinancials(stu, ADMIN);
    assert.equal(a.fees, 8500);
    assert.equal(a.securityDeposit, 5000);
  });

  it('redacts Fee, FeePayment, SecurityDeposit and fee summary payloads for Warden and strips receiptSnapshot/receiptUrl', () => {
    const fee = { _id: 'f1', month: 'December 2026', amount: 8500, lateFee: 100, discount: 500, paidAmount: 4000, status: 'partial' };
    const wFee = redactFeeRecord(fee, WARDEN);
    assert.deepEqual(
      { amount: wFee.amount, lateFee: wFee.lateFee, discount: wFee.discount, paidAmount: wFee.paidAmount, status: wFee.status },
      { amount: null, lateFee: null, discount: null, paidAmount: null, status: 'partial' }
    );
    assert.equal(redactFeeRecord(fee, ADMIN).amount, 8500);

    const payment = { _id: 'p1', receiptNo: 'RCPT-1', amount: 8500, lateFee: 0, discount: 0, securityDeposit: 5000, receiptSnapshot: { financials: { totalAmount: 8500 } }, receiptUrl: 'https://ik.example/r.pdf' };
    const wPay = redactPaymentRecord(payment, WARDEN);
    assert.equal(wPay.amount, null);
    assert.equal(wPay.securityDeposit, null);
    assert.equal('receiptSnapshot' in wPay, false);
    assert.equal('receiptUrl' in wPay, false);
    assert.equal(wPay.receiptNo, 'RCPT-1');
    assert.equal(redactPaymentRecord(payment, ADMIN).amount, 8500);

    const deposit = { _id: 'd1', receiptNo: 'DEP-1', amount: 5000, paidAmount: 5000, status: 'collected', receiptSnapshot: { foo: 'bar' } };
    const wDep = redactDepositRecord(deposit, WARDEN);
    assert.equal(wDep.amount, null);
    assert.equal(wDep.paidAmount, null);
    assert.equal('receiptSnapshot' in wDep, false);

    const summary = redactFeeSummaryPayload({
      student: { _id: 'st1', name: 'Ananya', fees: 8500, securityDeposit: 5000 },
      summary: { totalHostelFeesBilled: 17000, hostelFeesPaid: 8500, hostelFeesOutstanding: 8500, securityDepositRequired: 5000, securityDepositPaid: 5000, securityDepositBalance: 0, inlineDepositPaid: 0, overallAmountCollected: 13500, totalPayments: 1 },
      deposits: [deposit],
      settings: { lateFeePerDay: 20, gracePeriodDays: 5 },
      hasLateFeeNotice: true,
    }, WARDEN);
    assert.equal(summary.student.fees, null);
    assert.equal(summary.summary.totalHostelFeesBilled, null);
    assert.equal(summary.summary.hostelFeesPaid, null);
    assert.equal(summary.summary.hostelFeesOutstanding, null);
    assert.equal(summary.summary.securityDepositPaid, null);
    assert.equal(summary.summary.overallAmountCollected, null);
    assert.equal(summary.summary.totalPayments, 1);
    assert.equal(summary.deposits[0].paidAmount, null);
    assert.equal(summary.settings.lateFeePerDay, null);
    assert.equal(summary.settings.gracePeriodDays, 5);
  });

  it('redacts hostel/branch financial settings for Warden while keeping operational config', () => {
    const hostel = { _id: 'h1', code: 'MAIN', settings: { curfewTime: '21:30', gracePeriodDays: 5, lateFeePerDay: 50, securityDeposit: 10000, messRebatePerDay: 120 } };
    const wHostel = redactHostelFinancialSettings(hostel, WARDEN);
    assert.equal(wHostel.settings.curfewTime, '21:30');
    assert.equal(wHostel.settings.gracePeriodDays, 5);
    assert.equal(wHostel.settings.lateFeePerDay, null);
    assert.equal(wHostel.settings.securityDeposit, null);
    assert.equal(wHostel.settings.messRebatePerDay, null);
    assert.equal(redactHostelFinancialSettings(hostel, ADMIN).settings.securityDeposit, 10000);

    const sDoc = redactSettingsDoc({ lateFeePerDay: 50, securityDeposit: 10000, gracePeriodDays: 5, curfewTime: '22:00' }, WARDEN);
    assert.equal(sDoc.lateFeePerDay, null);
    assert.equal(sDoc.securityDeposit, null);
    assert.equal(sDoc.curfewTime, '22:00');
  });

  it('redacts Fee Management dashboard aggregate summary KPIs for Warden while preserving Admin view and totalStudents', () => {
    const payload = {
      students: [{ id: 'st1', fees: 8500 }],
      summary: {
        totalStudents: 25,
        totalExpected: 200000,
        totalCollected: 150000,
        totalPending: 50000,
        overdueAmount: 20000,
        upcomingAmount: 30000,
        collectionRate: 75,
      },
    };
    const w = redactFeeDashboardSummary(payload, WARDEN);
    assert.equal(w.summary.totalStudents, 25);
    assert.equal(w.summary.totalExpected, null);
    assert.equal(w.summary.totalCollected, null);
    assert.equal(w.summary.totalPending, null);
    assert.equal(w.summary.overdueAmount, null);
    assert.equal(w.summary.upcomingAmount, null);
    assert.equal(w.summary.collectionRate, null);
    assert.equal(w.students[0].fees, 8500);

    const a = redactFeeDashboardSummary(payload, ADMIN);
    assert.equal(a.summary.totalCollected, 150000);
    assert.equal(a.summary.collectionRate, 75);
  });

  it('strips sensitive KYC fields from Organization for Warden and Student, preserves for Admin and Super Admin', () => {
    const org = {
      _id: 'o1', name: 'Sunrise', slug: 'sunrise', status: 'ACTIVE',
      aadhaarNumber: '1234-5678-9012', aadhaarDocument: 'https://ik.example/aadhaar.pdf', gstin: '27AAAAA0000A1Z5', pan: 'AAAAA0000A',
      publishedSnapshot: { name: 'Sunrise', aadhaarNumber: '1234-5678-9012', gstin: '27AAAAA0000A1Z5' },
    };
    const wOrg = redactOrganizationForNonAdmin(org, WARDEN);
    assert.equal(wOrg.name, 'Sunrise');
    assert.equal('aadhaarNumber' in wOrg, false);
    assert.equal('aadhaarDocument' in wOrg, false);
    assert.equal('gstin' in wOrg, false);
    assert.equal('pan' in wOrg, false);
    assert.equal('aadhaarNumber' in wOrg.publishedSnapshot, false);

    const aOrg = redactOrganizationForNonAdmin(org, ADMIN);
    assert.equal(aOrg.gstin, '27AAAAA0000A1Z5');
    const saOrg = redactOrganizationForNonAdmin(org, SUPER_ADMIN);
    assert.equal(saOrg.aadhaarNumber, '1234-5678-9012');
  });
});

describe('Backend RBAC & scoping hardening', () => {
  it('voucher checkout router explicitly enforces adminOnly middleware', () => {
    const middlewareNames = checkoutVoucherRoutes.stack
      .filter((layer) => !layer.route)
      .map((layer) => layer.name);
    assert.ok(middlewareNames.includes('adminOnly'), `Expected adminOnly on checkoutVoucherRoutes, got: ${middlewareNames.join(', ')}`);
  });

  it('rating analytics route uses adminOrWarden instead of authorize("admin")', () => {
    const analyticsLayer = ratingRoutes.stack.find((l) => l.route && l.route.path === '/analytics');
    assert.ok(analyticsLayer, 'GET /analytics route must exist');
    const names = analyticsLayer.route.stack.map((s) => s.name);
    assert.ok(names.includes('adminOrWarden'), `Expected adminOrWarden on /analytics, got: ${names.join(', ')}`);
  });

  it('receipt.service allows Warden only under tenant & branch scope (never cross-branch)', async () => {
    const src = fs.readFileSync(path.join(__dirname, '../src/services/receipt.service.js'), 'utf8');
    assert.ok(src.includes('assertHostelAccess({ user, tenant }, payment)'), 'receipt.service.js must enforce assertHostelAccess for staff receipts');
    assert.ok(src.includes('organizationId: orgId'), 'receipt.service.js must enforce organizationId scoping');
  });

  it('ROLE_DEFAULT_PERMISSIONS documents canonical WARDEN operational permissions', () => {
    assert.deepEqual([...ROLE_DEFAULT_PERMISSIONS[SAAS_ROLES.WARDEN]], [
      PERMISSIONS.STUDENTS_VIEW,
      PERMISSIONS.STUDENTS_CREATE,
      PERMISSIONS.ROOMS_VIEW,
      PERMISSIONS.ROOMS_MANAGE,
      PERMISSIONS.FEES_VIEW,
      PERMISSIONS.FEES_COLLECT,
    ]);
  });

  it('fees, rooms, laundry, and dashboard controllers enforce branch scoping', () => {
    const feesSrc = fs.readFileSync(path.join(__dirname, '../src/controllers/fees.controller.js'), 'utf8');
    assert.ok(feesSrc.includes('redactFeeDashboardSummary(data, req.user)'), 'fees.controller must redact aggregate summary for Warden');
    assert.ok(feesSrc.includes('assertHostelAccess(req, hostel)'), 'fees.controller must check assertHostelAccess on explicit hostel');
    assert.ok(feesSrc.includes('assertHostelAccess(req, student)'), 'fees.controller must check assertHostelAccess on student mutations');
    assert.ok(feesSrc.includes('assertHostelAccess(req, targetStudent)'), 'fees.controller must check assertHostelAccess on calculate');

    const roomsSrc = fs.readFileSync(path.join(__dirname, '../src/controllers/rooms.controller.js'), 'utf8');
    assert.ok(roomsSrc.includes('assignStudentToRoom'), 'rooms.controller must export assignStudentToRoom');
    assert.ok(roomsSrc.includes('assertHostelAccess(req, room)'), 'rooms.controller must check assertHostelAccess on room');

    const laundrySrc = fs.readFileSync(path.join(__dirname, '../src/controllers/laundry.controller.js'), 'utf8');
    assert.ok(laundrySrc.includes('assertHostelAccess(req, hostelDoc || queryHostel)'), 'laundry.controller must check assertHostelAccess on getLaundryConfig');

    const featureSrc = fs.readFileSync(path.join(__dirname, '../src/services/feature.service.js'), 'utf8');
    assert.ok(featureSrc.includes("key: 'notifications'"), 'feature.service DEFAULT_FEATURES must include notifications');

    const dashboardSrc = fs.readFileSync(path.join(__dirname, '../src/controllers/dashboard.controller.js'), 'utf8');
    assert.ok(dashboardSrc.includes('assertHostelAccess(req, hostel)'), 'dashboard.controller must check assertHostelAccess');

    const hostelSrc = fs.readFileSync(path.join(__dirname, '../src/controllers/hostel.controller.js'), 'utf8');
    assert.ok(hostelSrc.includes('assertHostelAccess(req, hostel)'), 'hostel.controller must check assertHostelAccess');

    const notifSrc = fs.readFileSync(path.join(__dirname, '../src/controllers/notifications.controller.js'), 'utf8');
    assert.ok(notifSrc.includes('assertHostelAccess(req, hostel)'), 'notifications.controller must check assertHostelAccess');
    assert.ok(notifSrc.includes("req.user.role === 'warden'"), 'notifications.controller must scope warden notifications');

    const uploadSrc = fs.readFileSync(path.join(__dirname, '../src/controllers/upload.controller.js'), 'utf8');
    assert.ok(uploadSrc.includes('ADMIN_ONLY_UPLOAD_CATEGORIES'), 'upload.controller must restrict sensitive categories');
    assert.ok(uploadSrc.includes("'FEE_RECEIPT'") && uploadSrc.includes("'ORGANIZATION_AADHAAR'"));
  });
});
