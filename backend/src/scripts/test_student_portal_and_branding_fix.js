/**
 * Verification Suite: Student Portal Performance, Indexed Queries, Authoritative Fee Summary & Tenant Isolation
 *
 * Verifies:
 * 1. Mongoose compound index synchronization on Fee & FeePayment collections.
 * 2. Live MongoDB `.explain('executionStats')` verifying IXSCAN efficiency for student ledger & payment queries.
 * 3. Live HTTP API verification for:
 *    - GET /api/fees/student-summary
 *    - GET /api/fees?page=1&limit=10 (plus status & search filters)
 *    - GET /api/fees/payments?page=1&limit=10 (plus paymentMode & search filters)
 * 4. Cross-organization tenant isolation enforcement.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const dns = require('dns');
try {
  dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
} catch {}

const { spawn } = require('child_process');
const mongoose = require('mongoose');
const axios = require('axios');
const jwt = require('jsonwebtoken');

const User = require('../models/User');
const Organization = require('../models/Organization');
const Hostel = require('../models/Hostel');
const Membership = require('../models/Membership');
const Student = require('../models/Student');
const Fee = require('../models/Fee');
const FeePayment = require('../models/FeePayment');
const SecurityDeposit = require('../models/SecurityDeposit');
const Settings = require('../models/Settings');

const BASE_PORT = '5055';
const BASE_URL = `http://127.0.0.1:${BASE_PORT}/api`;

async function runSuite() {
  console.log('==================================================================');
  console.log('STUDENT PORTAL PERFORMANCE & TENANT ISOLATION VERIFICATION SUITE');
  console.log('==================================================================\n');

  let passed = 0;
  let failed = 0;
  let serverProcess = null;

  const createdIds = {
    orgIds: [],
    hostelIds: [],
    userIds: [],
    membershipIds: [],
    studentIds: [],
    feeIds: [],
    paymentIds: [],
    depositIds: [],
    settingsIds: [],
  };

  function assert(condition, label, details = '') {
    if (condition) {
      console.log(`  PASS: ${label}`);
      passed++;
    } else {
      console.error(`  FAIL: ${label}${details ? ` (${details})` : ''}`);
      failed++;
    }
  }

  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) throw new Error('MONGODB_URI is required');

    console.log(`Spawning isolated test backend server on port ${BASE_PORT}...`);
    serverProcess = spawn(
      'node',
      ['-e', "require('dns').setServers(['8.8.8.8','1.1.1.1']); require('./src/app.js');"],
      {
        cwd: path.resolve(__dirname, '../..'),
        env: { ...process.env, PORT: BASE_PORT, NODE_ENV: 'test' },
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    let serverErr = '';
    serverProcess.stderr.on('data', (d) => { serverErr += d.toString(); });
    let ready = false;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 500));
      try {
        const res = await axios.get(`http://127.0.0.1:${BASE_PORT}/api/health/live`, { timeout: 1000 });
        if (res.status === 200) {
          ready = true;
          break;
        }
      } catch {}
    }
    if (!ready) throw new Error(`Backend server failed to become healthy within 20s. stderr=${serverErr.slice(0, 500)}`);
    console.log('Backend server is live.\n');

    await mongoose.connect(mongoUri, { family: 4, serverSelectionTimeoutMS: 20000 });
    console.log('Connected to MongoDB:', mongoose.connection.name);

    await Promise.all([Fee.syncIndexes(), FeePayment.syncIndexes()]);
    assert(true, 'Synchronized Fee & FeePayment compound indexes');

    // Create isolated Org A & Org B test fixtures
    const ts = Date.now();
    const orgA = await Organization.create({
      name: `Sunrise Org ${ts}`,
      slug: `sunrise-org-${ts}`,
      contactEmail: `admin-${ts}@sunrise.test`,
      status: 'ACTIVE',
    });
    const orgB = await Organization.create({
      name: `Other Org ${ts}`,
      slug: `other-org-${ts}`,
      contactEmail: `admin-${ts}@other.test`,
      status: 'ACTIVE',
    });
    createdIds.orgIds.push(orgA._id, orgB._id);

    const hostelA = await Hostel.create({
      organizationId: orgA._id,
      name: 'Sunrise Residency',
      code: `SR${String(ts).slice(-4)}`,
      status: 'ACTIVE',
      capacity: 100,
    });
    const hostelB = await Hostel.create({
      organizationId: orgB._id,
      name: 'Other Residency',
      code: `OT${String(ts).slice(-4)}`,
      status: 'ACTIVE',
      capacity: 50,
    });
    createdIds.hostelIds.push(hostelA._id, hostelB._id);

    const userA = await User.create({
      name: 'Student A',
      username: `stua_${ts}`,
      email: `stua_${ts}@sunrise.test`,
      password: 'TestPassword123!',
      role: 'student',
      organizationId: orgA._id,
      status: 'ACTIVE',
    });
    const userB = await User.create({
      name: 'Student B',
      username: `stub_${ts}`,
      email: `stub_${ts}@other.test`,
      password: 'TestPassword123!',
      role: 'student',
      organizationId: orgB._id,
      status: 'ACTIVE',
    });
    createdIds.userIds.push(userA._id, userB._id);

    const memA = await Membership.create({
      userId: userA._id,
      organizationId: orgA._id,
      role: 'STUDENT',
      hostelAccess: [hostelA.code],
      status: 'ACTIVE',
    });
    const memB = await Membership.create({
      userId: userB._id,
      organizationId: orgB._id,
      role: 'STUDENT',
      hostelAccess: [hostelB.code],
      status: 'ACTIVE',
    });
    createdIds.membershipIds.push(memA._id, memB._id);

    const studentA = await Student.create({
      userId: userA._id,
      organizationId: orgA._id,
      hostelId: hostelA._id,
      hostel: hostelA.code,
      name: 'Student A',
      username: userA.username,
      roomNo: 'A-101',
      fees: 8000,
      securityDeposit: 5000,
    });
    const studentB = await Student.create({
      userId: userB._id,
      organizationId: orgB._id,
      hostelId: hostelB._id,
      hostel: hostelB.code,
      name: 'Student B',
      username: userB.username,
      roomNo: 'B-201',
      fees: 6000,
      securityDeposit: 4000,
    });
    createdIds.studentIds.push(studentA._id, studentB._id);

    const settingsA = await Settings.create({
      organizationId: orgA._id,
      hostelId: hostelA._id,
      hostel: hostelA.code,
      lateFeePerDay: 30,
      gracePeriodDays: 4,
      securityDeposit: 5000,
    });
    createdIds.settingsIds.push(settingsA._id);

    // Seed 12 monthly fees + 11 payments + 1 deposit for pagination & summary checks
    const feeDocs = [];
    for (let i = 1; i <= 12; i++) {
      const monthStr = `2026-${String(i).padStart(2, '0')}`;
      const isPaid = i <= 10;
      const isPartial = i === 11;
      feeDocs.push({
        studentId: studentA._id,
        organizationId: orgA._id,
        hostelId: hostelA._id,
        hostel: hostelA.code,
        month: monthStr,
        amount: 8000,
        lateFee: 0,
        discount: 0,
        paidAmount: isPaid ? 8000 : isPartial ? 3000 : 0,
        status: isPaid ? 'paid' : isPartial ? 'partial' : 'unpaid',
        paymentMode: i % 2 === 0 ? 'upi' : 'cash',
        dueDate: new Date(2026, i - 1, 5),
        receiptNo: isPaid || isPartial ? `RCPT-SR-${ts}-${i}` : null,
      });
    }
    const insertedFees = await Fee.insertMany(feeDocs);
    createdIds.feeIds.push(...insertedFees.map((d) => d._id));

    const paymentDocs = [];
    for (let i = 1; i <= 11; i++) {
      const feeRow = insertedFees[i - 1];
      const isPaid = i <= 10;
      paymentDocs.push({
        feeId: feeRow._id,
        studentId: studentA._id,
        organizationId: orgA._id,
        hostelId: hostelA._id,
        hostel: hostelA.code,
        receiptNo: feeRow.receiptNo,
        amount: isPaid ? 8000 : 3000,
        lateFee: 0,
        discount: 0,
        securityDeposit: 0,
        paymentMode: feeRow.paymentMode,
        paymentDate: new Date(2026, i - 1, 4),
        month: feeRow.month,
        adminName: 'Admin A',
      });
    }
    const insertedPayments = await FeePayment.insertMany(paymentDocs);
    createdIds.paymentIds.push(...insertedPayments.map((d) => d._id));
    const depA = await SecurityDeposit.create({
      studentId: studentA._id,
      organizationId: orgA._id,
      hostelId: hostelA._id,
      hostel: hostelA.code,
      amount: 5000,
      paidAmount: 5000,
      paymentMode: 'upi',
      status: 'collected',
      receiptNo: `RCPT-DEP-${ts}`,
      collectedDate: new Date(2026, 0, 2),
      adminName: 'Admin A',
    });
    createdIds.depositIds.push(depA._id);

    const jwtSecret = process.env.JWT_SECRET;
    const tokenA = jwt.sign(
      { id: userA._id, role: 'student', organizationId: orgA._id },
      jwtSecret,
      { expiresIn: '1h' }
    );
    const tokenB = jwt.sign(
      { id: userB._id, role: 'student', organizationId: orgB._id },
      jwtSecret,
      { expiresIn: '1h' }
    );

    const headersA = { Authorization: `Bearer ${tokenA}`, 'x-organization-id': String(orgA._id) };
    const headersB = { Authorization: `Bearer ${tokenB}`, 'x-organization-id': String(orgB._id) };

    // 1. Live HTTP latency + payload test for /fees/student-summary
    const t0 = performance.now();
    const sumRes = await axios.get(`${BASE_URL}/fees/student-summary`, { headers: headersA });
    const summaryLatency = performance.now() - t0;

    assert(sumRes.status === 200 && sumRes.data?.success, `GET /fees/student-summary succeeded (${summaryLatency.toFixed(1)} ms)`);
    const sum = sumRes.data.data.summary;
    assert(sum.totalHostelFeesBilled === 96000, 'Authoritative billed total matches 12 x 8000 = 96000', `got ${sum.totalHostelFeesBilled}`);
    assert(sum.hostelFeesPaid === 83000, 'Authoritative hostel fees paid matches (10*8000)+3000 = 83000', `got ${sum.hostelFeesPaid}`);
    assert(sum.hostelFeesOutstanding === 13000, 'Authoritative outstanding matches 5000+8000 = 13000', `got ${sum.hostelFeesOutstanding}`);
    assert(sum.securityDepositPaid === 5000 && sum.securityDepositBalance === 0, 'Security deposit liability totals separated cleanly');
    assert(sum.overallAmountCollected === 88000, 'Overall collected matches 83000 + 5000 = 88000');
    assert(sumRes.data.data.settings.lateFeePerDay === 30 && sumRes.data.data.settings.gracePeriodDays === 4, 'Scoped branch settings returned in single call');

    // Warm request timing check after initial TLS/pool warmup
    const tWarm0 = performance.now();
    await axios.get(`${BASE_URL}/fees/student-summary`, { headers: headersA });
    const warmSummaryLatency = performance.now() - tWarm0;
    console.log(`    Warm GET /fees/student-summary latency: ${warmSummaryLatency.toFixed(1)} ms`);

    // 2. Paginated /fees & filtering
    const feePage1 = await axios.get(`${BASE_URL}/fees?page=1&limit=10`, { headers: headersA });
    assert(
      feePage1.data.data.length === 10 && feePage1.data.total === 12 && feePage1.data.totalPages === 2,
      'GET /fees returns exact server-side page 1 of 2 (10/12 rows)'
    );
    const feeFiltered = await axios.get(`${BASE_URL}/fees?status=partial&limit=10`, { headers: headersA });
    assert(feeFiltered.data.data.length === 1 && feeFiltered.data.data[0].month === '2026-11', 'GET /fees server-side status=partial filter works');
    assert(
      typeof feeFiltered.data.data[0].studentId !== 'object' || feeFiltered.data.data[0].studentId === null,
      'Student GET /fees omits unnecessary populate($lookup) overhead'
    );

    // 3. Paginated /fees/payments & filtering
    const payPage1 = await axios.get(`${BASE_URL}/fees/payments?page=1&limit=10&paymentMode=upi`, { headers: headersA });
    assert(payPage1.data.total === 5 && payPage1.data.data.every((p) => p.paymentMode === 'upi'), 'GET /fees/payments filters by paymentMode=upi');

    // 4. Tenant Isolation Verification (Student B cannot view Student A's summary or payments)
    const sumB = await axios.get(`${BASE_URL}/fees/student-summary`, { headers: headersB });
    assert(
      sumB.data.data.summary.totalHostelFeesBilled === 0 && sumB.data.data.student._id === String(studentB._id),
      'Cross-tenant student summary strictly scoped to Org B student'
    );

    // 5. MongoDB explain('executionStats') index verification
    const feeExplain = await Fee.find({ organizationId: orgA._id, studentId: studentA._id })
      .sort({ month: -1, _id: -1 })
      .limit(10)
      .explain('executionStats');
    const feeStage = JSON.stringify(feeExplain.queryPlanner.winningPlan);
    assert(
      feeStage.includes('IXSCAN'),
      `Fee sorted pagination uses IXSCAN (${feeExplain.executionStats.executionTimeMillis} ms, docsExamined=${feeExplain.executionStats.totalDocsExamined})`
    );

    const payExplain = await FeePayment.find({ organizationId: orgA._id, studentId: studentA._id })
      .sort({ paymentDate: -1, _id: -1 })
      .limit(10)
      .explain('executionStats');
    const payStage = JSON.stringify(payExplain.queryPlanner.winningPlan);
    assert(
      payStage.includes('IXSCAN'),
      `FeePayment sorted pagination uses IXSCAN (${payExplain.executionStats.executionTimeMillis} ms, docsExamined=${payExplain.executionStats.totalDocsExamined})`
    );

    console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    // Clean up test fixtures cleanly
    try {
      if (createdIds.depositIds.length) await SecurityDeposit.deleteMany({ _id: { $in: createdIds.depositIds } });
      if (createdIds.paymentIds.length) await FeePayment.deleteMany({ _id: { $in: createdIds.paymentIds } });
      if (createdIds.feeIds.length) await Fee.deleteMany({ _id: { $in: createdIds.feeIds } });
      if (createdIds.settingsIds.length) await Settings.deleteMany({ _id: { $in: createdIds.settingsIds } });
      if (createdIds.studentIds.length) await Student.deleteMany({ _id: { $in: createdIds.studentIds } });
      if (createdIds.membershipIds.length) await Membership.deleteMany({ _id: { $in: createdIds.membershipIds } });
      if (createdIds.userIds.length) await User.deleteMany({ _id: { $in: createdIds.userIds } });
      if (createdIds.hostelIds.length) await Hostel.deleteMany({ _id: { $in: createdIds.hostelIds } });
      if (createdIds.orgIds.length) await Organization.deleteMany({ _id: { $in: createdIds.orgIds } });
    } catch (cleanupErr) {
      console.error('Cleanup error:', cleanupErr.message);
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    if (serverProcess) {
      serverProcess.kill();
    }
  }
}

runSuite().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
