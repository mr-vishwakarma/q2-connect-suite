const test = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveBranding,
  buildReceiptSnapshot,
  buildSecurityDepositSnapshot,
} = require('../src/services/receipt.service');

const TENANTS = [
  {
    organization: {
      _id: 'org-indeyes',
      name: 'Indeyes Boys Hostel',
      slug: 'indeyes',
      logo: 'https://ik.imagekit.io/test/indeyes-logo.png',
      tagline: 'Scholar Residence',
      address: '12 Lake Road',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      pincode: '462001',
      publicPhone: '+91 98000 11111',
      publicEmail: 'office@indeyes.in',
    },
    hostel: {
      _id: 'h-indeyes',
      name: 'MAIN',
      logo: 'https://ik.imagekit.io/test/stale-old-logo.png',
      address: '12 Lake Road',
      city: 'Bhopal',
      state: 'Madhya Pradesh',
      pincode: '462001',
    },
  },
  {
    organization: {
      _id: 'org-sunrise',
      name: 'Sunrise Girls Hostel',
      slug: 'sunrise',
      logo: 'https://ik.imagekit.io/test/sunrise-logo.png',
      address: '45 Park Avenue',
      city: 'Indore',
      state: 'Madhya Pradesh',
      pincode: '452001',
      publicPhone: '+91 98000 22222',
      publicEmail: 'care@sunrise.in',
    },
    hostel: {
      _id: 'h-sunrise',
      name: 'North Wing',
      address: '45 Park Avenue',
      city: 'Indore',
      state: 'Madhya Pradesh',
      pincode: '452001',
    },
  },
  {
    organization: {
      _id: 'org-green',
      name: 'Green Residency',
      slug: 'green',
      logo: '',
      address: '9 Garden Lane',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
      phone: '',
      contactEmail: '',
    },
    hostel: {
      _id: 'h-green',
      name: 'Q2',
      logo: '',
    },
  },
];

test('resolveBranding uses exact official Organization.name and prefers Organization.logo over stale branch logo', () => {
  const b1 = resolveBranding(TENANTS[0].hostel, TENANTS[0].organization, 'MAIN');
  assert.equal(b1.organizationName, 'Indeyes Boys Hostel');
  assert.equal(b1.hostelName, 'Indeyes Boys Hostel');
  // Internal code 'MAIN' must NOT leak as display branch name
  assert.equal(b1.branchName, 'Indeyes Boys Hostel');
  // Latest Organization.logo takes precedence over stale Hostel.logo
  assert.equal(b1.logo, 'https://ik.imagekit.io/test/indeyes-logo.png');
  assert.equal(b1.phone, '+91 98000 11111');
  assert.equal(b1.email, 'office@indeyes.in');

  // Distinct real branch name is preserved as branchName subtitle
  const b2 = resolveBranding(TENANTS[1].hostel, TENANTS[1].organization, 'NORTH');
  assert.equal(b2.organizationName, 'Sunrise Girls Hostel');
  assert.equal(b2.branchName, 'North Wing');
  assert.equal(b2.logo, 'https://ik.imagekit.io/test/sunrise-logo.png');

  // Missing logo/phone/email MUST stay empty (no fake Hosteliq placeholders)
  const b3 = resolveBranding(TENANTS[2].hostel, TENANTS[2].organization, 'Q2');
  assert.equal(b3.organizationName, 'Green Residency');
  assert.equal(b3.branchName, 'Green Residency');
  assert.equal(b3.logo, '');
  assert.equal(b3.phone, '');
  assert.equal(b3.email, '');
});

test('buildReceiptSnapshot preserves exact hostel branding and financial math across 3 tenants', () => {
  for (let i = 0; i < TENANTS.length; i++) {
    const t = TENANTS[i];
    const snap = buildReceiptSnapshot({
      payment: {
        _id: `pay-${i}`,
        receiptNo: `RCPT-FEE-00${i + 1}`,
        amount: 8000,
        lateFee: 200,
        discount: 500,
        securityDeposit: 0,
        paymentMode: 'upi',
        paymentDate: '2026-12-20T10:00:00.000Z',
        month: '2026-12',
        hostel: t.hostel.name,
      },
      fee: {
        amount: 8000,
        lateFee: 200,
        discount: 500,
        paidAmount: 7700,
        receiptNo: `RCPT-FEE-00${i + 1}`,
        month: '2026-12',
      },
      student: {
        _id: `stu-${i}`,
        name: `Student ${i + 1}`,
        studentCode: `STU-00${i + 1}`,
        roomNo: `A-10${i + 1}`,
      },
      hostel: t.hostel,
      organization: t.organization,
      baseUrl: 'https://www.hosteliq.in',
    });

    assert.equal(snap.receiptType, 'FEE');
    assert.equal(snap.branding.organizationName, t.organization.name);
    assert.equal(snap.branding.logo, t.organization.logo);
    assert.equal(snap.financials.totalAmount, 7700);
    assert.equal(snap.financials.remainingBalance, 0);
    assert.equal(snap.status, 'PAID');
    assert.ok(snap.verificationUrl.startsWith('https://www.hosteliq.in/verify-receipt?no='));
  }
});

test('buildSecurityDepositSnapshot keeps deposit receipts distinct while reusing identical hostel branding', () => {
  const depSnap = buildSecurityDepositSnapshot({
    deposit: {
      _id: 'dep-1',
      receiptNo: 'RCPT-DEP-001',
      amount: 5000,
      paidAmount: 5000,
      status: 'collected',
      paymentMode: 'cash',
      collectedDate: '2026-12-20T10:00:00.000Z',
      adminName: 'Warden Meera',
      hostel: 'MAIN',
    },
    student: {
      _id: 'stu-1',
      name: 'Riya Verma',
      studentCode: 'STU-101',
      roomNo: 'B-204',
    },
    hostel: TENANTS[0].hostel,
    organization: TENANTS[0].organization,
    baseUrl: 'https://www.hosteliq.in',
  });

  assert.equal(depSnap.receiptType, 'SECURITY_DEPOSIT');
  assert.equal(depSnap.receiptNo, 'RCPT-DEP-001');
  assert.equal(depSnap.branding.organizationName, 'Indeyes Boys Hostel');
  assert.equal(depSnap.branding.logo, 'https://ik.imagekit.io/test/indeyes-logo.png');
  assert.equal(depSnap.financials.amountPaid, 5000);
  assert.equal(depSnap.status, 'PAID');
});

test('getReceiptByNumber returns stored snapshot unchanged and enforces tenant fail-closed scoping', async () => {
  const FeePayment = require('../src/models/FeePayment');
  const SecurityDeposit = require('../src/models/SecurityDeposit');
  const receiptService = require('../src/services/receipt.service');

  const frozenSnapshot = {
    receiptType: 'FEE',
    receiptNo: 'RCPT-HIST-1',
    branding: {
      organizationName: 'Indeyes Boys Hostel',
      hostelName: 'Indeyes Boys Hostel',
      branchName: 'Indeyes Boys Hostel',
      logo: 'https://ik.imagekit.io/test/original-logo-at-issue.png',
    },
    financials: { amountPaid: 8000, totalAmount: 8000, remainingBalance: 0 },
  };

  const origFpFindOne = FeePayment.findOne;
  const origFpExists = FeePayment.exists;
  const origDepFindOne = SecurityDeposit.findOne;
  const origDepExists = SecurityDeposit.exists;

  try {
    // 1. Fail-closed when non-super-admin lacks organizationId
    await assert.rejects(
      () =>
        receiptService.getReceiptByNumber('RCPT-HIST-1', {
          user: { role: 'admin' },
          tenant: {},
          isSuperAdmin: false,
        }),
      (err) => err.statusCode === 403
    );

    // 2. Historical snapshot returned unchanged verbatim (original issue-time logo preserved)
    FeePayment.findOne = (q) => ({
      lean: async () =>
        q.receiptNo === 'RCPT-HIST-1' && q.organizationId === 'org-indeyes'
          ? { _id: 'p1', receiptNo: 'RCPT-HIST-1', organizationId: 'org-indeyes', hostel: 'MAIN', receiptSnapshot: frozenSnapshot }
          : null,
    });
    const hist = await receiptService.getReceiptByNumber('RCPT-HIST-1', {
      user: { role: 'admin', hostels: ['MAIN'] },
      tenant: { organizationId: 'org-indeyes', hostelScope: null },
      isSuperAdmin: false,
    });
    assert.equal(hist.branding.logo, 'https://ik.imagekit.io/test/original-logo-at-issue.png');
    assert.equal(hist.branding.organizationName, 'Indeyes Boys Hostel');

    // 3. Cross-tenant probe gets 403
    FeePayment.exists = async () => true;
    SecurityDeposit.exists = async () => false;
    SecurityDeposit.findOne = () => ({ lean: async () => null });
    await assert.rejects(
      () =>
        receiptService.getReceiptByNumber('RCPT-HIST-1', {
          user: { role: 'admin' },
          tenant: { organizationId: 'org-sunrise' },
          isSuperAdmin: false,
        }),
      (err) => err.statusCode === 403
    );

    // 4. Standalone Security Deposit receipt lookup works by deposit receiptNo
    const frozenDep = {
      receiptType: 'SECURITY_DEPOSIT',
      receiptNo: 'RCPT-DEP-99',
      branding: { organizationName: 'Sunrise Girls Hostel', logo: 'https://ik.imagekit.io/test/sunrise-logo.png' },
      financials: { amountPaid: 5000, totalAmount: 5000, remainingBalance: 0 },
    };
    FeePayment.findOne = () => ({ lean: async () => null });
    SecurityDeposit.findOne = (q) => ({
      lean: async () =>
        q.receiptNo === 'RCPT-DEP-99' && q.organizationId === 'org-sunrise'
          ? { _id: 'd1', receiptNo: 'RCPT-DEP-99', organizationId: 'org-sunrise', receiptSnapshot: frozenDep }
          : null,
    });
    const depResult = await receiptService.getReceiptByNumber('RCPT-DEP-99', {
      user: { role: 'admin', hostels: ['ALL'] },
      tenant: { organizationId: 'org-sunrise', hostelScope: null },
      isSuperAdmin: false,
    });
    assert.equal(depResult.receiptType, 'SECURITY_DEPOSIT');
    assert.equal(depResult.branding.organizationName, 'Sunrise Girls Hostel');
  } finally {
    FeePayment.findOne = origFpFindOne;
    FeePayment.exists = origFpExists;
    SecurityDeposit.findOne = origDepFindOne;
    SecurityDeposit.exists = origDepExists;
  }
});

test('enrichLegacySnapshotBranding fills missing logo and old name on pre-logo snapshots without mutating financials', async () => {
  const Organization = require('../src/models/Organization');
  const Hostel = require('../src/models/Hostel');
  const FeePayment = require('../src/models/FeePayment');
  const { enrichLegacySnapshotBranding, verifyReceipt } = require('../src/services/receipt.service');

  const origOrgFindById = Organization.findById;
  const origHostelFindById = Hostel.findById;
  const origFpFindOne = FeePayment.findOne;

  try {
    Organization.findById = () => ({
      lean: async () => ({
        _id: 'org-q2',
        name: 'Q2 Group of Hostel',
        logo: 'https://ik.imagekit.io/demo/q2-logo.png',
        address: 'Katara Hills',
        city: 'Bhopal',
        state: 'Madhya Pradesh',
        pincode: '462043',
        publicPhone: '7987660323',
        publicEmail: 'kar704894@gmail.com',
      }),
    });
    Hostel.findById = () => ({
      lean: async () => ({
        _id: 'h-q2',
        name: 'Q2.0',
        code: 'MAIN',
        logo: 'https://ik.imagekit.io/demo/q2-logo.png',
      }),
    });

    // Case 1: Legacy receipt saved BEFORE logo upload (`logo: ""`, old branch name `"Q - Main Campus"`)
    const legacySnapshot = {
      receiptNo: 'MAIN-2026-12-0001',
      branding: {
        organizationName: 'Q - Main Campus',
        hostelName: 'Q - Main Campus',
        branchName: 'Q - Main Campus',
        logo: '',
      },
      financials: { amountPaid: 5040, totalAmount: 5040, remainingBalance: 0 },
      student: { name: 'Alpesh Bhatt' },
      billing: { month: 'December 2026' },
      paymentDetails: { method: 'UPI', transactionId: 'BD6A2B903A65' },
      receiptDate: '25 Dec 2026',
    };

    const enriched = await enrichLegacySnapshotBranding(legacySnapshot, {
      organizationId: 'org-q2',
      hostelId: 'h-q2',
      hostel: 'MAIN',
    });

    assert.equal(enriched.branding.logo, 'https://ik.imagekit.io/demo/q2-logo.png');
    assert.equal(enriched.branding.organizationName, 'Q2 Group of Hostel');
    assert.equal(enriched.branding.hostelName, 'Q2 Group of Hostel');
    // Financials & receipt identity MUST stay untouched
    assert.equal(enriched.receiptNo, 'MAIN-2026-12-0001');
    assert.equal(enriched.financials.amountPaid, 5040);

    // Case 2: Already-branded snapshot (non-empty historical logo) stays frozen unchanged
    const brandedSnapshot = {
      ...legacySnapshot,
      branding: {
        organizationName: 'Indeyes Boys Hostel',
        hostelName: 'Indeyes Boys Hostel',
        branchName: 'Indeyes Boys Hostel',
        logo: 'https://ik.imagekit.io/demo/original-historical-logo.png',
      },
    };
    const untouched = await enrichLegacySnapshotBranding(brandedSnapshot, {
      organizationId: 'org-q2',
      hostelId: 'h-q2',
      hostel: 'MAIN',
    });
    assert.equal(untouched.branding.logo, 'https://ik.imagekit.io/demo/original-historical-logo.png');
    assert.equal(untouched.branding.organizationName, 'Indeyes Boys Hostel');

    // Case 3: Public verifyReceipt returns enriched logo & official registered name
    FeePayment.findOne = () => ({
      lean: async () => ({
        _id: 'fp-legacy',
        receiptNo: 'MAIN-2026-12-0001',
        organizationId: 'org-q2',
        hostelId: 'h-q2',
        hostel: 'MAIN',
        receiptSnapshot: legacySnapshot,
      }),
    });
    const verifyRes = await verifyReceipt('MAIN-2026-12-0001');
    assert.equal(verifyRes.valid, true);
    assert.equal(verifyRes.organizationName, 'Q2 Group of Hostel');
    assert.equal(verifyRes.logo, 'https://ik.imagekit.io/demo/q2-logo.png');
    assert.equal(verifyRes.paidAmount, 5040);
  } finally {
    Organization.findById = origOrgFindById;
    Hostel.findById = origHostelFindById;
    FeePayment.findOne = origFpFindOne;
  }
});
