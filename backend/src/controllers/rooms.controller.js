const mongoose = require('mongoose');
const Room = require('../models/Room');
const Hostel = require('../models/Hostel');
const { escapeRegex } = require('../utils/escapeRegex');
const { assertHostelAccess } = require('../utils/assertHostelAccess');

const getAllRooms = async (req, res) => {
  try {
    const { hostel, status, page = 1, limit = 50 } = req.query;
    const query = {};

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    // Strict Tenant Scoping: Unassigned/foreign tenant rooms are never exposed
    if (!isSuperAdmin) {
      query.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      query.organizationId = orgId;
    }

    if (hostel && hostel !== 'All') {
      const cleanHostel = escapeRegex(hostel);
      if (cleanHostel) {
        query.hostel = { $regex: new RegExp(`^${cleanHostel}$`, 'i') };
      }
    } else if (req.tenant && req.tenant.hostelAccess && !req.tenant.hostelAccess.includes('all') && !isSuperAdmin) {
      query.hostel = {
        $in: req.tenant.hostelAccess
          .map((h) => escapeRegex(h))
          .filter(Boolean)
          .map((h) => new RegExp(`^${h}$`, 'i')),
      };
    }

    if (status === 'available' || status === 'full') {
      query.status = status;
    }

    const pageNum = Math.max(parseInt(page) || 1, 1);
    const limitAmount = Math.min(Math.max(parseInt(limit) || 20, 1), 100);
    const skip = (pageNum - 1) * limitAmount;

    const [total, rooms] = await Promise.all([
      Room.countDocuments(query),
      Room.find(query)
        .sort({ roomNumber: 1, _id: 1 })
        .skip(skip)
        .limit(limitAmount)
        .lean()
    ]);

    const processedRooms = rooms.map(r => ({
      ...r,
      status: (r.occupiedCount || 0) >= (r.capacity || 2) ? 'full' : 'available'
    }));

    return res.status(200).json({ 
      success: true, 
      data: processedRooms,
      total,
      page: pageNum,
      totalPages: Math.ceil(total / limitAmount) || (total === 0 ? 0 : 1),
      limit: limitAmount
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getRoomById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, code: 'INVALID_ID', message: 'Invalid room ID format' });
    }
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;
    const query = { _id: req.params.id };

    if (!isSuperAdmin) {
      query.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      query.organizationId = orgId;
    }

    const room = await Room.findOne(query).lean();
    if (!room) return res.status(404).json({ success: false, message: 'Room not found' });
    if (!isSuperAdmin && !assertHostelAccess(req, room)) {
      return res.status(403).json({ success: false, message: 'Access denied for this hostel branch' });
    }
    return res.status(200).json({ success: true, data: room });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const createRoom = async (req, res) => {
  try {
    const { roomNumber, hostel, capacity = 2 } = req.body;
    if (!roomNumber || !hostel) {
      return res.status(400).json({ success: false, message: 'roomNumber and hostel are required' });
    }

    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    if (!isSuperAdmin && !orgId) {
      return res.status(403).json({
        success: false,
        code: 'TENANT_CONTEXT_REQUIRED',
        message: 'Organization tenant context is required to create a room.',
      });
    }

    const hostelQuery = { code: hostel };
    if (orgId) hostelQuery.organizationId = orgId;
    const hostelDoc = await Hostel.findOne(hostelQuery);

    const room = await Room.create({
      roomNumber,
      hostel,
      capacity,
      organizationId: orgId || null,
      hostelId: hostelDoc?._id || null,
    });
    return res.status(201).json({ success: true, data: room });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Room already exists in this hostel' });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updateRoom = async (req, res) => {
  try {
    const { capacity, occupiedCount } = req.body;
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const roomQuery = { _id: req.params.id };
    if (!isSuperAdmin) {
      roomQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      roomQuery.organizationId = orgId;
    }

    const room = await Room.findOne(roomQuery);
    if (!room) return res.status(404).json({ success: false, message: 'Room not found' });

    if (capacity !== undefined) {
      if (capacity < (occupiedCount !== undefined ? occupiedCount : room.occupiedCount)) {
        return res.status(400).json({
          success: false,
          message: `Capacity cannot be less than current occupancy (${room.occupiedCount})`,
        });
      }
      room.capacity = capacity;
    }

    if (occupiedCount !== undefined) {
      if (occupiedCount < 0) {
        return res.status(400).json({ success: false, message: 'Occupancy cannot be negative' });
      }
      if (occupiedCount > room.capacity) {
        return res.status(400).json({ success: false, message: `Occupancy cannot exceed capacity (${room.capacity})` });
      }
      room.occupiedCount = occupiedCount;
    }

    await room.save();
    return res.status(200).json({ success: true, data: room });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const deleteRoom = async (req, res) => {
  try {
    const orgId = req.organizationId || req.tenant?.organizationId;
    const isSuperAdmin = req.tenant?.isSuperAdmin;

    const roomQuery = { _id: req.params.id };
    if (!isSuperAdmin) {
      roomQuery.organizationId = orgId || new mongoose.Types.ObjectId();
    } else if (orgId) {
      roomQuery.organizationId = orgId;
    }

    const room = await Room.findOne(roomQuery);
    if (!room) return res.status(404).json({ success: false, message: 'Room not found' });

    if (room.occupiedCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete Room ${room.roomNumber}: currently has ${room.occupiedCount} resident(s) assigned. Please reassign residents first.`,
      });
    }

    await Room.deleteOne({ _id: room._id });
    return res.status(200).json({ success: true, message: 'Room deleted' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getAllRooms, getRoomById, createRoom, updateRoom, deleteRoom };

