const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMonthKey } = require('../src/services/fee.service');

test('normalizeMonthKey matches both "MMMM yyyy" and "YYYY-MM" formats identically', () => {
  assert.equal(normalizeMonthKey('December 2026'), '2026-12');
  assert.equal(normalizeMonthKey('december 2026'), '2026-12');
  assert.equal(normalizeMonthKey('2026-12'), '2026-12');
  assert.equal(normalizeMonthKey('January 2027'), '2027-01');
  assert.equal(normalizeMonthKey('2027-1'), '2027-01');
});

test('calculatePayableFee preserves explicitly selected earlier month without clamping back to joining month', async () => {
  const Student = require('../src/models/Student');
  const Hostel = require('../src/models/Hostel');
  const Settings = require('../src/models/Settings');
  const Fee = require('../src/models/Fee');
  const SecurityDeposit = require('../src/models/SecurityDeposit');
  const feeService = require('../src/services/fee.service');

  const origStudentFindOne = Student.findOne;
  const origHostelFindOne = Hostel.findOne;
  const origSettingsFindOne = Settings.findOne;
  const origFeeFind = Fee.find;
  const origDepFind = SecurityDeposit.find;

  try {
    Student.findOne = () => ({
      lean: async () => ({
        _id: '507f1f77bcf86cd799439011',
        organizationId: '507f1f77bcf86cd799439012',
        name: 'Alpesh Bhilware',
        username: 'alpesh123',
        roomNo: '101',
        hostel: 'MAIN',
        fees: 5000,
        securityDeposit: 0,
        startDate: new Date('2026-12-18T00:00:00.000Z'),
      }),
    });
    Hostel.findOne = () => ({ lean: async () => ({ _id: 'h1', code: 'MAIN', settings: { gracePeriodDays: 5, lateFeePerDay: 20 } }) });
    Settings.findOne = () => ({ lean: async () => ({ gracePeriodDays: 5, lateFeePerDay: 20 }) });
    Fee.find = () => ({
      sort: () => ({
        lean: async () => [
          { _id: 'f1', month: '2026-12', amount: 5000, paidAmount: 5000, status: 'paid', dueDate: new Date('2026-12-18T00:00:00.000Z') },
        ],
      }),
    });
    SecurityDeposit.find = () => ({ lean: async () => [] });

    // Month format normalization: querying "December 2026" matches stored "2026-12" paid record
    const dec = await feeService.calculatePayableFee({
      studentId: '507f1f77bcf86cd799439011',
      feeMonth: 'December 2026',
      organizationId: '507f1f77bcf86cd799439012',
      asOfDate: new Date('2026-12-26T00:00:00.000Z'),
    });
    assert.equal(dec.status, 'paid');
    assert.equal(dec.paidAmount, 5000);

    // Earlier month: querying "November 2026" when student joined Dec 2026 MUST NOT flip to "December 2026"
    const nov = await feeService.calculatePayableFee({
      studentId: '507f1f77bcf86cd799439011',
      feeMonth: 'November 2026',
      organizationId: '507f1f77bcf86cd799439012',
      asOfDate: new Date('2026-12-26T00:00:00.000Z'),
    });
    assert.equal(nov.feeMonth, 'November 2026');
    assert.equal(nov.billingCycle.cycleIndex, -1);

    // Future month: "January 2027" due 18 Jan 2027 checked on 26 Dec 2026 -> overdueDays === 0, lateFee === 0
    const jan = await feeService.calculatePayableFee({
      studentId: '507f1f77bcf86cd799439011',
      feeMonth: 'January 2027',
      organizationId: '507f1f77bcf86cd799439012',
      asOfDate: new Date('2026-12-26T00:00:00.000Z'),
    });
    assert.equal(jan.feeMonth, 'January 2027');
    assert.equal(jan.isOverdue, false);
    assert.equal(jan.overdueDays, 0);
    assert.equal(jan.applicableLateFee, 0);
  } finally {
    Student.findOne = origStudentFindOne;
    Hostel.findOne = origHostelFindOne;
    Settings.findOne = origSettingsFindOne;
    Fee.find = origFeeFind;
    SecurityDeposit.find = origDepFind;
  }
});
