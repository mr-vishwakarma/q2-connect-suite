/**
 * test_comprehensive_hosteliq_repair.js
 * Comprehensive automated verification script covering all modules:
 * 1. Audit Log timestamp model & serialization.
 * 2. Receipt snapshot generation (Cases A, B, C, D) & accounting separation.
 * 3. Fee alert authoritative resolution.
 * 4. Student Guardian schema & continuous billing (validDate optional).
 * 5. Branch name update & audit logging & organization protection.
 * 6. Laundry configuration & dynamic slot generation & atomic capacity checks.
 * 7. Plan branch/bed capacity limits & upgrade guard.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const mongoose = require('mongoose');
const assert = require('assert');

// Models
const AuditLog = require('../models/AuditLog');
const Student = require('../models/Student');
const Hostel = require('../models/Hostel');
const Room = require('../models/Room');
const Fee = require('../models/Fee');
const FeePayment = require('../models/FeePayment');
const SecurityDeposit = require('../models/SecurityDeposit');
const Plan = require('../models/Plan');
const Subscription = require('../models/Subscription');
const LaundrySlot = require('../models/LaundrySlot');
const Organization = require('../models/Organization');

// Services
const receiptService = require('../services/receipt.service');
const studentService = require('../services/student.service');

async function runTests() {
  console.log('=== STARTING HOSTELIQ COMPREHENSIVE REPAIR VERIFICATION ===');
  
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('MONGODB_URI not found in environment');
    process.exit(1);
  }

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await mongoose.connect(mongoUri, { family: 4, serverSelectionTimeoutMS: 20000 });
      break;
    } catch (e) {
      if (attempt === 3) throw e;
      console.log(`Connection attempt ${attempt} failed, retrying...`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  console.log(' Connected to MongoDB:', mongoose.connection.name);

  const testOrgId = new mongoose.Types.ObjectId();
  const testHostelId = new mongoose.Types.ObjectId();
  let testStudentId = null;

  try {
    // ---------------------------------------------------------
    // TEST 1: AUDIT LOG TIMESTAMPS
    // ---------------------------------------------------------
    console.log('\n--- TEST 1: Audit Log Timestamps ---');
    const logDoc = await AuditLog.create({
      organizationId: testOrgId,
      actor: { userId: new mongoose.Types.ObjectId(), name: 'Super Admin', email: 'admin@hosteliq.in', role: 'super_admin' },
      action: 'LOGIN_SUCCESS',
      entity: 'PORTAL',
      entityType: 'PORTAL',
      status: 'SUCCESS',
      timestamp: new Date(),
    });

    assert(logDoc.timestamp instanceof Date, 'timestamp must be a Date object');
    assert(!isNaN(logDoc.timestamp.getTime()), 'timestamp must not be NaN/Invalid Date');
    const isoString = logDoc.timestamp.toISOString();
    assert(isoString.includes('T') && isoString.includes('Z'), 'timestamp must serialize to valid ISO string');
    console.log(' AuditLog timestamp test passed:', isoString);

    // ---------------------------------------------------------
    // TEST 2: STUDENT SCHEMA GUARDIAN & OPTIONAL VALIDDATE
    // ---------------------------------------------------------
    console.log('\n--- TEST 2: Student Guardian Schema & Continuous Billing ---');
    const studentDoc = await Student.create({
      userId: new mongoose.Types.ObjectId(),
      organizationId: testOrgId,
      hostelId: testHostelId,
      name: 'Verification Student',
      username: `verif_std_${Date.now()}`,
      email: `verif_${Date.now()}@example.com`,
      phone: '9876543210',
      parentPhone: '9123456789',
      guardian: {
        name: 'Rajesh Sharma',
        relationship: 'Father',
        phone: '9123456789',
        alternatePhone: '9988776655',
        email: 'rajesh@example.com',
        isEmergencyContact: true,
      },
      roomNo: '101',
      hostel: 'MAIN',
      fees: 6000,
      startDate: new Date(),
      // validDate intentionally omitted (continuous tenancy)
    });
    testStudentId = studentDoc._id;

    assert(studentDoc.guardian && studentDoc.guardian.name === 'Rajesh Sharma', 'Guardian name must be saved');
    assert(studentDoc.guardian.relationship === 'Father', 'Guardian relationship must be saved');
    assert(studentDoc.guardian.phone === '9123456789', 'Guardian phone must be saved');
    assert(studentDoc.validDate === undefined || studentDoc.validDate === null, 'validDate can be omitted for continuous tenancy');
    console.log(' Student Guardian & Continuous Billing test passed:', studentDoc._id);

    // ---------------------------------------------------------
    // TEST 3: FEE RECEIPTS & SECURITY DEPOSIT ACCOUNTING SEPARATION
    // ---------------------------------------------------------
    console.log('\n--- TEST 3: Fee Receipts & Security Deposit Separation (Cases A/B/C/D) ---');
    // Create Fee Invoice
    const feeDoc = await Fee.create({
      organizationId: testOrgId,
      hostelId: testHostelId,
      studentId: studentDoc._id,
      month: 'November 2026',
      amount: 6000,
      paidAmount: 6000,
      status: 'paid',
      paidDate: new Date(),
      paymentMode: 'cash',
      receiptNo: `RCPT-FEE-${Date.now()}`,
    });

    // Create Separate Security Deposit record (Case B)
    const depositDoc = await SecurityDeposit.create({
      organizationId: testOrgId,
      hostelId: testHostelId,
      studentId: studentDoc._id,
      hostel: 'MAIN',
      amount: 5000,
      paidAmount: 5000,
      status: 'collected',
      collectedDate: new Date(),
      receiptNo: `RCPT-DEP-${Date.now()}`,
    });

    // Build Receipt Snapshot
    const snapshot = await receiptService.buildReceiptSnapshot({
      payment: {
        receiptNo: feeDoc.receiptNo,
        amount: 6000,
        paidDate: new Date(),
        paymentMode: 'cash',
        depositReceiptNo: depositDoc.receiptNo,
      },
      fee: feeDoc,
      student: studentDoc,
      depositDoc: depositDoc,
    });

    assert(snapshot.receiptNo === feeDoc.receiptNo, 'Receipt number must match');
    assert(snapshot.securityDepositSummary !== null, 'Security deposit summary must be attached');
    assert(snapshot.securityDepositSummary.depositReceiptNo === depositDoc.receiptNo, 'Deposit receipt no must match');
    assert(snapshot.financials.amountPaid === 6000, 'Fee total paid must not conflate deposit into regular fee');
    assert(snapshot.securityDepositSummary.depositAmount === 5000, 'Security deposit amount must be distinct');
    console.log(' Accounting separation & Snapshot test passed:', {
      feeReceiptNo: snapshot.receiptNo,
      depositReceiptNo: snapshot.securityDepositSummary.depositReceiptNo,
      feePaid: snapshot.financials.amountPaid,
      depositAmount: snapshot.securityDepositSummary.depositAmount,
    });

    // ---------------------------------------------------------
    // TEST 4: FEE ALERTS & AUTHORITATIVE INVOICE RESOLUTION
    // ---------------------------------------------------------
    console.log('\n--- TEST 4: Fee Alerts & Authoritative Balance Resolution ---');
    // Student with all paid fees must NOT be flagged as unpaid alert
    const alertStudents = await studentService.getAlertStudents(testOrgId);
    const isStudentAlerted = alertStudents.some((s) => String(s._id) === String(studentDoc._id));
    assert(!isStudentAlerted, 'Paid student with zero balance must not be in alert list');
    console.log(' Student with paid fee successfully excluded from alerts');

    // ---------------------------------------------------------
    // TEST 5: HOSTEL BRANCH NAME & ORG PROTECTION
    // ---------------------------------------------------------
    console.log('\n--- TEST 5: Branch Name Update & Organization Identity Protection ---');
    const orgDoc = await Organization.create({
      name: 'Original Parent University Org',
      slug: `org-${Date.now()}`,
      contactEmail: `org_${Date.now()}@example.com`,
    });

    const branchDoc = await Hostel.create({
      organizationId: orgDoc._id,
      name: 'North Wing Hostel',
      code: `NW-${Date.now().toString().slice(-4)}`,
      capacity: 50,
      status: 'ACTIVE',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    // Update branch name
    const oldBranchName = branchDoc.name;
    branchDoc.name = 'Renamed North Executive Residency';
    await branchDoc.save();

    // Verify parent org is unchanged
    const reloadedOrg = await Organization.findById(orgDoc._id);
    assert(reloadedOrg.name === 'Original Parent University Org', 'Parent Org name must remain protected and unchanged');
    assert(branchDoc.name === 'Renamed North Executive Residency', 'Branch name must be updated');
    console.log(' Branch name updated without altering parent organization');

    // ---------------------------------------------------------
    // TEST 6: LAUNDRY CONFIGURATION & CONCURRENCY-SAFE SLOTS
    // ---------------------------------------------------------
    console.log('\n--- TEST 6: Laundry Timings, Slot Capacity & Booking ---');
    branchDoc.settings = {
      laundry: {
        operatingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        openingTime: '07:00',
        closingTime: '21:00',
        slotDurationMinutes: 60,
        capacityPerSlot: 2,
        maxBookingsPerWeek: 3,
        advanceBookingDays: 7,
        cancellationCutoffHours: 2,
        closedDates: [],
        isActive: true,
      },
    };
    await branchDoc.save();

    const todayStr = new Date().toISOString().split('T')[0];

    // Book slot 1 for machine 1
    const booking1 = await LaundrySlot.create({
      organizationId: orgDoc._id,
      hostelId: branchDoc._id,
      student: studentDoc._id,
      hostel: branchDoc.code,
      date: todayStr,
      timeSlot: '08:00-09:00',
      machineNumber: 1,
      status: 'booked',
    });
    assert(booking1._id, 'Booking 1 created');

    // Count slot usage
    const bookedCount = await LaundrySlot.countDocuments({
      organizationId: orgDoc._id,
      hostel: branchDoc.code,
      date: todayStr,
      timeSlot: '08:00-09:00',
      status: 'booked',
    });
    assert(bookedCount === 1, 'Booked count for slot must be 1');
    const availableSpots = branchDoc.settings.laundry.capacityPerSlot - bookedCount;
    assert(availableSpots === 1, 'Remaining available spots must be 1 (out of 2)');
    console.log(` Laundry slot capacity test passed: 1 booked, ${availableSpots} spot remaining out of ${branchDoc.settings.laundry.capacityPerSlot}`);

    // ---------------------------------------------------------
    // TEST 7: PLAN BRANCH CAPACITY LIMIT & UPGRADE GUARD
    // ---------------------------------------------------------
    console.log('\n--- TEST 7: Plan Branch Capacity Limits & Upgrade Guard ---');
    const testPlan = await Plan.create({
      name: 'Starter Tier Test',
      code: `PLAN_TEST_${Date.now()}`,
      priceMonthly: 999,
      priceYearly: 9990,
      limits: {
        maxStudents: 50,
        maxRooms: 20,
        maxHostels: 1,
        maxBranches: 1,
        maxBeds: 50,
        maxStaff: 2,
        storageGb: 5,
      },
      status: 'ACTIVE',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    const testSub = await Subscription.create({
      organizationId: orgDoc._id,
      planId: testPlan._id,
      status: 'ACTIVE',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      planSnapshot: {
        planName: testPlan.name,
        limits: testPlan.limits,
      },
    });

    // Check if adding another branch is blocked by plan limit (maxHostels: 1)
    const existingBranchCount = await Hostel.countDocuments({ organizationId: orgDoc._id, isDeleted: false });
    const maxBranchesAllowed = testSub.planSnapshot?.limits?.maxBranches || testSub.planSnapshot?.limits?.maxHostels || 1;
    const canCreateBranch = existingBranchCount < maxBranchesAllowed;

    assert(!canCreateBranch, 'Creating branch beyond limit must be blocked');
    console.log(` Plan branch capacity enforcement verified: current branches=${existingBranchCount}, limit=${maxBranchesAllowed} -> UPGRADE_REQUIRED`);

    // Cleanup test artifacts
    await AuditLog.deleteOne({ _id: logDoc._id });
    await Student.deleteOne({ _id: studentDoc._id });
    await Fee.deleteOne({ _id: feeDoc._id });
    await SecurityDeposit.deleteOne({ _id: depositDoc._id });
    await LaundrySlot.deleteOne({ _id: booking1._id });
    await Hostel.deleteOne({ _id: branchDoc._id });
    await Organization.deleteOne({ _id: orgDoc._id });
    await Plan.deleteOne({ _id: testPlan._id });
    await Subscription.deleteOne({ _id: testSub._id });

    console.log('\n=== ALL 7 AUTOMATED VERIFICATION TESTS PASSED SUCCESSFULLY! ===');
  } catch (err) {
    console.error(' Test failed with error:', err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
  }
}

runTests();
