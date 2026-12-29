const mongoose = require('mongoose');
const LaundrySlot = require('../models/LaundrySlot');
const Student = require('../models/Student');
const Hostel = require('../models/Hostel');
const { logAuditAction } = require('../middleware/audit.middleware');
const { assertHostelAccess } = require('../utils/assertHostelAccess');

// Helper to resolve laundry settings with production defaults
const resolveLaundryConfig = (hostelDoc) => {
  const custom = hostelDoc?.settings?.laundry || {};
  return {
    operatingDays: Array.isArray(custom.operatingDays) && custom.operatingDays.length > 0
      ? custom.operatingDays
      : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    openingTime: custom.openingTime || '06:00',
    closingTime: custom.closingTime || '22:00',
    slotDurationMinutes: Number(custom.slotDurationMinutes) || 60,
    capacityPerSlot: Number(custom.capacityPerSlot) || 2,
    maxBookingsPerWeek: Number(custom.maxBookingsPerWeek) || (hostelDoc?.settings?.laundrySlotsPerWeek ?? 2),
    advanceBookingDays: Number(custom.advanceBookingDays) || 7,
    cancellationCutoffHours: Number(custom.cancellationCutoffHours) !== undefined ? Number(custom.cancellationCutoffHours) : 2,
    closedDates: Array.isArray(custom.closedDates) ? custom.closedDates : [],
    isActive: custom.isActive !== false,
  };
};

// Generate time slots based on opening time, closing time, and duration
const generateSlots = (openingTime, closingTime, durationMinutes) => {
  const [openH, openM] = (openingTime || '06:00').split(':').map(Number);
  const [closeH, closeM] = (closingTime || '22:00').split(':').map(Number);
  const startMin = openH * 60 + (openM || 0);
  const endMin = closeH * 60 + (closeM || 0);
  const duration = Math.max(15, Math.min(240, durationMinutes || 60));

  const slots = [];
  let current = startMin;

  const pad = (n) => String(n).padStart(2, '0');

  while (current + duration <= endMin) {
    const sH = Math.floor(current / 60);
    const sM = current % 60;
    const eTime = current + duration;
    const eH = Math.floor(eTime / 60);
    const eM = eTime % 60;
    slots.push(`${pad(sH)}:${pad(sM)}-${pad(eH)}:${pad(eM)}`);
    current += duration;
  }

  return slots.length > 0
    ? slots
    : [
        '06:00-07:00', '07:00-08:00', '08:00-09:00', '09:00-10:00',
        '10:00-11:00', '11:00-12:00', '12:00-13:00', '13:00-14:00',
        '14:00-15:00', '15:00-16:00', '16:00-17:00', '17:00-18:00',
        '18:00-19:00', '19:00-20:00', '20:00-21:00', '21:00-22:00'
      ];
};

// Day name lookup
const getDayName = (dateStr) => {
  const dateObj = new Date(`${dateStr}T12:00:00Z`);
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dateObj.getUTCDay()];
};

exports.getAvailableSlots = async (req, res) => {
  try {
    const { date, hostel: queryHostel } = req.query; // format: YYYY-MM-DD
    if (!date) {
      return res.status(400).json({ success: false, message: 'Date is required (YYYY-MM-DD)' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization context is required' });
    }

    let targetHostel = queryHostel;
    let hostelDoc = null;

    if (targetHostel) {
      const q = { organizationId: orgId, isDeleted: false };
      if (mongoose.Types.ObjectId.isValid(targetHostel)) {
        hostelDoc = await Hostel.findOne({ ...q, _id: targetHostel });
      }
      if (!hostelDoc) {
        hostelDoc = await Hostel.findOne({ ...q, $or: [{ code: targetHostel.toUpperCase() }, { name: targetHostel }] });
      }
    }

    if (!hostelDoc && req.user) {
      if (req.user.studentId) {
        const student = await Student.findById(req.user.studentId).lean();
        targetHostel = student?.hostel || req.user.hostels?.[0];
        if (student?.hostelId) {
          hostelDoc = await Hostel.findById(student.hostelId);
        }
      } else if (req.user.hostels && req.user.hostels.length > 0) {
        targetHostel = req.user.hostels[0];
      }
      if (!hostelDoc && targetHostel) {
        hostelDoc = await Hostel.findOne({ organizationId: orgId, $or: [{ code: targetHostel }, { name: targetHostel }] });
      }
    }

    if (!targetHostel) targetHostel = hostelDoc?.code || 'Q2';

    const config = resolveLaundryConfig(hostelDoc);
    const dayName = getDayName(date);
    const isOperatingDay = config.operatingDays.includes(dayName);
    const isClosedDate = config.closedDates.includes(date);
    const isServiceOpen = config.isActive && isOperatingDay && !isClosedDate;

    const operatingHours = generateSlots(config.openingTime, config.closingTime, config.slotDurationMinutes);

    // Get all active bookings for that tenant, hostel, and date
    const query = {
      date,
      hostel: targetHostel,
      status: { $in: ['booked', 'maintenance'] },
    };
    if (orgId) {
      query.organizationId = orgId;
    }

    if (queryHostel && !isSuperAdmin && req.user?.role !== 'student') {
      if (!assertHostelAccess(req, hostelDoc || targetHostel)) {
        return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
      }
    }

    const isStaff = ['admin', 'super_admin', 'warden'].includes(req.user?.role);
    const studentSelect = isStaff ? 'name roomNo phone email username' : 'name roomNo';

    const bookings = await LaundrySlot.find(query)
      .populate('student', studentSelect)
      .sort({ timeSlot: 1, machineNumber: 1, _id: 1 })
      .lean();

    // Index bookings by timeSlot in O(B) instead of O(S * B) repeated filtering
    const bookingsBySlot = new Map();
    for (const b of bookings) {
      if (!bookingsBySlot.has(b.timeSlot)) {
        bookingsBySlot.set(b.timeSlot, []);
      }
      bookingsBySlot.get(b.timeSlot).push(b);
    }

    // Compute remaining slots and statuses in O(S)
    const slotSummaries = operatingHours.map((slot) => {
      const slotBookings = bookingsBySlot.get(slot) || [];
      let isMaintenance = false;
      let bookedCount = 0;
      for (const b of slotBookings) {
        if (b.status === 'maintenance') isMaintenance = true;
        else if (b.status === 'booked') bookedCount++;
      }
      const capacity = config.capacityPerSlot;
      const availableCapacity = isMaintenance ? 0 : Math.max(0, capacity - bookedCount);
      const isFull = availableCapacity <= 0;

      return {
        timeSlot: slot,
        capacity,
        bookedCount,
        availableCapacity,
        isMaintenance,
        isFull,
        isClosed: !isServiceOpen,
        bookings: slotBookings,
      };
    });

    res.status(200).json({
      success: true,
      data: {
        totalMachines: config.capacityPerSlot,
        capacityPerSlot: config.capacityPerSlot,
        operatingHours,
        hostel: targetHostel,
        hostelId: hostelDoc?._id || null,
        isServiceOpen,
        dayName,
        closureReason: !config.isActive
          ? 'Laundry service is temporarily disabled.'
          : isClosedDate
          ? 'Laundry is scheduled closed on this date.'
          : !isOperatingDay
          ? `Laundry is closed on ${dayName}s.`
          : null,
        config,
        bookings,
        slotsStatus: slotSummaries,
      },
    });
  } catch (error) {
    console.error('getAvailableSlots error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.bookSlot = async (req, res) => {
  try {
    const { date, timeSlot, machineNumber, notes } = req.body;
    let studentId = req.user.studentId;

    if (!studentId && req.user.role === 'student') {
      const foundStudent = await Student.findOne({ userId: req.user._id });
      if (foundStudent) studentId = foundStudent._id;
    }

    if (!studentId) {
      return res.status(400).json({ success: false, message: 'Student profile not linked to user account' });
    }

    if (!date || !timeSlot) {
      return res.status(400).json({ success: false, message: 'Please provide date and time slot' });
    }

    // Determine student hostel and organization
    const student = await Student.findById(studentId);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId || student.organizationId;
    const targetHostel = student.hostel || req.user.hostels?.[0] || 'Q2';
    const hostelId = student.hostelId || null;

    if (!orgId) {
      return res.status(403).json({ success: false, message: 'Organization context is required' });
    }

    // Fetch branch laundry configuration
    let hostelDoc = hostelId ? await Hostel.findById(hostelId) : null;
    if (!hostelDoc && targetHostel) {
      hostelDoc = await Hostel.findOne({ organizationId: orgId, $or: [{ code: targetHostel }, { name: targetHostel }] });
    }
    const config = resolveLaundryConfig(hostelDoc);

    if (!config.isActive) {
      return res.status(400).json({ success: false, message: 'Laundry service is currently disabled for this branch.' });
    }

    // Validate date window
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const requestedDate = new Date(`${date}T00:00:00Z`);
    const requestedDateLocal = new Date(`${date}T00:00:00`);
    requestedDateLocal.setHours(0, 0, 0, 0);

    if (requestedDateLocal < today) {
      return res.status(400).json({ success: false, message: 'Cannot book laundry slots for past dates.' });
    }

    const maxAdvanceDate = new Date(today);
    maxAdvanceDate.setDate(maxAdvanceDate.getDate() + config.advanceBookingDays);
    if (requestedDateLocal > maxAdvanceDate) {
      return res.status(400).json({
        success: false,
        message: `Bookings can only be made up to ${config.advanceBookingDays} days in advance.`
      });
    }

    // Check operating day and closed date
    const dayName = getDayName(date);
    if (!config.operatingDays.includes(dayName)) {
      return res.status(400).json({ success: false, message: `Laundry is closed on ${dayName}s.` });
    }
    if (config.closedDates.includes(date)) {
      return res.status(400).json({ success: false, message: 'Laundry is scheduled closed on this date.' });
    }

    // Check daily booking limit (1 slot per resident per day)
    const existingStudentDaily = await LaundrySlot.findOne({
      organizationId: orgId,
      student: studentId,
      date,
      status: 'booked',
    });

    if (existingStudentDaily) {
      return res.status(400).json({
        success: false,
        message: 'You have already booked a laundry slot for this date. Daily limit is 1 slot per resident.',
      });
    }

    // Check weekly booking limit (Mon-Sun)
    const curr = new Date(`${date}T12:00:00Z`);
    const dayOfWeek = curr.getUTCDay();
    const diffToMonday = curr.getUTCDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
    const monday = new Date(curr);
    monday.setUTCDate(diffToMonday);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);

    const pad = (n) => String(n).padStart(2, '0');
    const startWeek = `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`;
    const endWeek = `${sunday.getUTCFullYear()}-${pad(sunday.getUTCMonth() + 1)}-${pad(sunday.getUTCDate())}`;

    const weeklyCount = await LaundrySlot.countDocuments({
      organizationId: orgId,
      student: studentId,
      date: { $gte: startWeek, $lte: endWeek },
      status: 'booked',
    });

    if (weeklyCount >= config.maxBookingsPerWeek) {
      return res.status(400).json({
        success: false,
        message: `You have reached your weekly booking limit of ${config.maxBookingsPerWeek} slots.`,
      });
    }

    // Concurrency-safe atomic capacity verification
    const activeSlotBookings = await LaundrySlot.find({
      organizationId: orgId,
      hostel: targetHostel,
      date,
      timeSlot,
      status: { $in: ['booked', 'maintenance'] },
    }).lean();

    const isMaintenance = activeSlotBookings.some((b) => b.status === 'maintenance');
    if (isMaintenance) {
      return res.status(400).json({
        success: false,
        message: 'This time slot is temporarily reserved for machine maintenance.',
      });
    }

    const bookedCount = activeSlotBookings.filter((b) => b.status === 'booked').length;
    if (bookedCount >= config.capacityPerSlot) {
      return res.status(400).json({
        success: false,
        message: `This slot is fully booked (${bookedCount}/${config.capacityPerSlot} capacity taken). Please choose another time.`,
      });
    }

    // Allocate next available machine number
    const usedMachines = new Set(activeSlotBookings.map((b) => b.machineNumber));
    let assignedMachine = machineNumber && !usedMachines.has(machineNumber) ? machineNumber : null;
    if (!assignedMachine) {
      for (let m = 1; m <= config.capacityPerSlot; m++) {
        if (!usedMachines.has(m)) {
          assignedMachine = m;
          break;
        }
      }
    }
    if (!assignedMachine) assignedMachine = bookedCount + 1;

    const newBooking = await LaundrySlot.create({
      organizationId: orgId,
      hostelId: hostelDoc?._id || hostelId,
      student: studentId,
      hostel: targetHostel,
      date,
      timeSlot,
      machineNumber: assignedMachine,
      notes: notes || undefined,
      status: 'booked',
    });

    const populated = await LaundrySlot.findById(newBooking._id).populate('student', 'name roomNo phone');

    res.status(201).json({
      success: true,
      message: `Laundry slot booked successfully for ${timeSlot} (Machine ${assignedMachine})!`,
      data: populated,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'This laundry slot or machine was just booked, or you already have an active booking for this date.',
      });
    }
    console.error('bookSlot error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.cancelBooking = async (req, res) => {
  try {
    const { id } = req.params;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization context is required' });
    }

    const filter = { _id: id };
    if (!isSuperAdmin) {
      filter.organizationId = orgId;
    }

    const booking = await LaundrySlot.findOne(filter);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    // Check if user is the student owner or an authorized admin/warden
    const isOwner = req.user.studentId && booking.student.toString() === req.user.studentId.toString();
    const isAdmin = ['admin', 'super_admin', 'warden'].includes(req.user.role);

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Not authorized to cancel this booking' });
    }
    if (!isOwner && isAdmin && !isSuperAdmin && !assertHostelAccess(req, booking)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    // If student is cancelling, verify cancellation cutoff window
    if (isOwner && !isAdmin) {
      const hostelDoc = await Hostel.findOne({
        organizationId: booking.organizationId,
        $or: [{ code: booking.hostel }, { _id: booking.hostelId }],
      });
      const config = resolveLaundryConfig(hostelDoc);

      const [startHourStr, startMinStr] = (booking.timeSlot.split('-')[0] || '00:00').split(':');
      const slotStartTime = new Date(`${booking.date}T${startHourStr.padStart(2, '0')}:${(startMinStr || '00').padStart(2, '0')}:00`);
      const now = new Date();
      const diffMs = slotStartTime.getTime() - now.getTime();
      const cutoffMs = config.cancellationCutoffHours * 60 * 60 * 1000;

      if (diffMs < cutoffMs) {
        return res.status(400).json({
          success: false,
          message: `Cancellations must be made at least ${config.cancellationCutoffHours} hour(s) before the scheduled slot.`,
        });
      }
    }

    booking.status = 'cancelled';
    await booking.save();

    res.status(200).json({
      success: true,
      message: 'Laundry slot booking cancelled successfully',
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.getMyBookings = async (req, res) => {
  try {
    let studentId = req.user.studentId;
    if (!studentId && req.user.role === 'student') {
      const foundStudent = await Student.findOne({ userId: req.user._id }).lean();
      if (foundStudent) studentId = foundStudent._id;
    }

    if (!studentId) {
      return res.status(200).json({ success: true, data: [] });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const filter = { student: studentId };
    if (orgId && !req.tenant?.isSuperAdmin) {
      filter.organizationId = orgId;
    }

    const bookings = await LaundrySlot.find(filter)
      .sort({ date: -1, timeSlot: -1, _id: -1 })
      .limit(20)
      .lean();

    res.status(200).json({
      success: true,
      data: bookings,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.adminBlockSlot = async (req, res) => {
  try {
    const { date, timeSlot, hostel = 'Q2', notes = 'Machine Maintenance' } = req.body;
    if (!date || !timeSlot) {
      return res.status(400).json({ success: false, message: 'Date and timeSlot are required' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization context is required' });
    }

    const hostelDoc = orgId
      ? await Hostel.findOne({ organizationId: orgId, $or: [{ code: hostel }, { name: hostel }] })
      : null;

    if (!isSuperAdmin && !assertHostelAccess(req, hostelDoc || { hostel })) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    const filter = {
      date,
      timeSlot,
      hostel,
      status: { $in: ['booked', 'maintenance'] },
    };
    if (orgId) filter.organizationId = orgId;

    const existing = await LaundrySlot.findOne(filter);

    if (existing) {
      if (existing.status === 'maintenance') {
        // Toggle unblock
        await LaundrySlot.deleteOne({ _id: existing._id, ...(orgId ? { organizationId: orgId } : {}) });
        return res.status(200).json({ success: true, message: 'Maintenance block removed. Slot is now available.' });
      }
      return res.status(400).json({ success: false, message: 'Slot has active bookings. Cancel them first or toggle maintenance on individual machines.' });
    }

    const blocked = await LaundrySlot.create({
      organizationId: orgId,
      hostelId: hostelDoc?._id || null,
      student: req.user._id,
      hostel,
      date,
      timeSlot,
      machineNumber: 1,
      status: 'maintenance',
      notes,
    });

    return res.status(201).json({ success: true, message: 'Slot blocked for maintenance', data: blocked });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'This slot already has an active booking or maintenance block.',
      });
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get Laundry Configuration for branch
// @route   GET /api/laundry/config
// @access  Admin, Super Admin, Warden, Student
exports.getLaundryConfig = async (req, res) => {
  try {
    const { hostel: queryHostel } = req.query;
    const orgId = req.organizationId || req.tenant?.organizationId;
    if (!req.tenant?.isSuperAdmin && !orgId) {
      return res.status(403).json({ success: false, message: 'Organization context is required' });
    }

    let hostelDoc = null;
    if (queryHostel) {
      const q = { organizationId: orgId, isDeleted: false };
      if (mongoose.Types.ObjectId.isValid(queryHostel)) {
        hostelDoc = await Hostel.findOne({ ...q, _id: queryHostel });
      }
      if (!hostelDoc) {
        hostelDoc = await Hostel.findOne({ ...q, $or: [{ code: queryHostel.toUpperCase() }, { name: queryHostel }] });
      }
      if (
        !req.tenant?.isSuperAdmin &&
        req.user?.role !== 'student' &&
        !assertHostelAccess(req, hostelDoc || queryHostel)
      ) {
        return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
      }
    }

    if (!hostelDoc && req.user?.hostels && req.user.hostels.length > 0) {
      hostelDoc = await Hostel.findOne({ organizationId: orgId, code: req.user.hostels[0] });
    }

    const config = resolveLaundryConfig(hostelDoc);
    const slots = generateSlots(config.openingTime, config.closingTime, config.slotDurationMinutes);

    return res.status(200).json({
      success: true,
      data: {
        hostel: hostelDoc?.code || queryHostel || 'Q2',
        hostelName: hostelDoc?.name || 'Main Hostel',
        hostelId: hostelDoc?._id || null,
        config,
        generatedSlots: slots,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update Laundry Configuration for branch
// @route   PUT /api/laundry/config
// @access  Admin, Super Admin, Warden
exports.updateLaundryConfig = async (req, res) => {
  try {
    const {
      hostel: queryHostel,
      operatingDays,
      openingTime,
      closingTime,
      slotDurationMinutes,
      capacityPerSlot,
      maxBookingsPerWeek,
      advanceBookingDays,
      cancellationCutoffHours,
      closedDates,
      isActive,
    } = req.body;

    const orgId = req.organizationId || req.tenant?.organizationId;
    if (!orgId && !req.tenant?.isSuperAdmin) {
      return res.status(403).json({ success: false, message: 'Organization context is required' });
    }

    let hostelDoc = null;
    const filter = { isDeleted: false };
    if (orgId) filter.organizationId = orgId;

    if (queryHostel) {
      if (mongoose.Types.ObjectId.isValid(queryHostel)) {
        hostelDoc = await Hostel.findOne({ ...filter, _id: queryHostel });
      }
      if (!hostelDoc) {
        hostelDoc = await Hostel.findOne({ ...filter, $or: [{ code: queryHostel.toUpperCase() }, { name: queryHostel }] });
      }
    }

    if (!hostelDoc && req.user?.hostels && req.user.hostels.length > 0) {
      hostelDoc = await Hostel.findOne({ ...filter, code: req.user.hostels[0] });
    }

    if (!hostelDoc) {
      return res.status(404).json({ success: false, message: 'Hostel branch not found' });
    }

    if (!req.tenant?.isSuperAdmin && !assertHostelAccess(req, hostelDoc)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }

    if (!hostelDoc.settings) hostelDoc.settings = {};
    if (!hostelDoc.settings.laundry) hostelDoc.settings.laundry = {};

    const l = hostelDoc.settings.laundry;

    if (operatingDays !== undefined && Array.isArray(operatingDays)) {
      l.operatingDays = operatingDays;
    }
    if (openingTime !== undefined) l.openingTime = String(openingTime).trim();
    if (closingTime !== undefined) l.closingTime = String(closingTime).trim();
    if (slotDurationMinutes !== undefined) {
      l.slotDurationMinutes = Math.max(15, Math.min(240, Number(slotDurationMinutes)));
    }
    if (capacityPerSlot !== undefined) {
      l.capacityPerSlot = Math.max(1, Math.min(20, Number(capacityPerSlot)));
    }
    if (maxBookingsPerWeek !== undefined) {
      l.maxBookingsPerWeek = Math.max(1, Math.min(14, Number(maxBookingsPerWeek)));
      hostelDoc.settings.laundrySlotsPerWeek = l.maxBookingsPerWeek;
    }
    if (advanceBookingDays !== undefined) {
      l.advanceBookingDays = Math.max(1, Math.min(30, Number(advanceBookingDays)));
    }
    if (cancellationCutoffHours !== undefined) {
      l.cancellationCutoffHours = Math.max(0, Math.min(48, Number(cancellationCutoffHours)));
    }
    if (closedDates !== undefined && Array.isArray(closedDates)) {
      l.closedDates = closedDates;
    }
    if (isActive !== undefined) {
      l.isActive = Boolean(isActive);
    }

    hostelDoc.markModified('settings');
    await hostelDoc.save();

    await logAuditAction({
      req,
      action: 'UPDATE_LAUNDRY_CONFIG',
      entityType: 'Hostel',
      entityId: hostelDoc._id,
      newValue: hostelDoc.settings.laundry,
    });

    return res.status(200).json({
      success: true,
      message: 'Laundry operational configuration updated successfully',
      data: hostelDoc.settings.laundry,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
