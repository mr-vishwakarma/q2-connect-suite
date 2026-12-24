const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('./models/User');
const Hostel = require('./models/Hostel');
const Student = require('./models/Student');
const Membership = require('./models/Membership');
const { isAllowedOrigin } = require('./config/cors');
const { getJwtSecret } = require('./services/session.service');

/**
 * Initialize Socket.io on the HTTP server.
 * @param {import('http').Server} httpServer
 * @returns {import('socket.io').Server} io
 */
const initSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
          callback(null, origin || true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // JWT authentication middleware for Socket.io (handshake.auth.token ONLY)
  io.use(async (socket, next) => {
    try {
      if (socket.handshake.query?.token) {
        return next(new Error('Authentication token must be passed via handshake.auth.token'));
      }
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication token required'));

      const decoded = jwt.verify(token, getJwtSecret());
      const user = await User.findById(decoded.id).select('-password -refreshTokens');
      if (!user) return next(new Error('User not found'));

      if (!user.isActive || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
        return next(new Error('Account is deactivated'));
      }

      if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
        return next(new Error('Session has been invalidated'));
      }

      if (decoded.isImpersonating) {
        if (!decoded.sessionId) {
          return next(new Error('Invalid impersonation session'));
        }
        const ImpersonationSession = require('./models/ImpersonationSession');
        const impSession = await ImpersonationSession.findById(decoded.sessionId)
          .select('isActive')
          .lean();
        if (!impSession || !impSession.isActive) {
          return next(new Error('Impersonation session has ended'));
        }
      }

      socket.user = user;
      next();
    } catch (err) {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', async (socket) => {
    const userId = socket.user._id.toString();
    console.log(`🔌 Socket connected: ${socket.user.name} (${userId})`);

    // Join user's personal room for targeted notifications
    socket.join(userId);

    // Verified super_admin sockets join platform-level support & ops room
    if (socket.user.isSuperAdmin || socket.user.role === 'super_admin') {
      socket.join('super_admin');
    }

    // Resolve and join tenant organization room
    let userOrgId = socket.user.activeOrganizationId
      ? socket.user.activeOrganizationId.toString()
      : null;

    try {
      if (!userOrgId && socket.user.role === 'student') {
        const studentDoc = await Student.findOne({ userId: socket.user._id })
          .select('organizationId hostelId hostel')
          .lean();
        if (studentDoc?.organizationId) {
          userOrgId = studentDoc.organizationId.toString();
        }
      }
      if (userOrgId) {
        socket.userOrgId = userOrgId;
        socket.join(`org:${userOrgId}`);
      }
    } catch (orgErr) {
      console.warn('Socket org room resolution notice:', orgErr.message);
    }

    socket.on('join:hostel', async (hostelInput) => {
      try {
        const target = typeof hostelInput === 'string' ? hostelInput.trim() : '';
        if (!target) return;

        const isSuperAdmin = socket.user.isSuperAdmin || socket.user.role === 'super_admin';
        if (isSuperAdmin) {
          socket.join(`hostel:${target}`);
          return;
        }

        const orgId = socket.userOrgId || (socket.user.activeOrganizationId ? socket.user.activeOrganizationId.toString() : null);
        if (!orgId) {
          return;
        }

        // Strictly scope hostel lookup to authenticated user's organization
        let hostelDoc = null;
        if (mongoose.Types.ObjectId.isValid(target)) {
          hostelDoc = await Hostel.findOne({
            _id: target,
            organizationId: orgId,
            isDeleted: { $ne: true },
          })
            .select('_id organizationId code name')
            .lean();
        } else {
          hostelDoc = await Hostel.findOne({
            organizationId: orgId,
            $or: [{ code: target.toUpperCase() }, { code: target }, { name: target }],
            isDeleted: { $ne: true },
          })
            .select('_id organizationId code name')
            .lean();
        }

        if (!hostelDoc || String(hostelDoc.organizationId) !== String(orgId)) {
          return;
        }

        if (socket.user.role === 'student') {
          const student = await Student.findOne({
            userId: socket.user._id,
            organizationId: orgId,
          })
            .select('hostelId hostel')
            .lean();
          const studentMatchesHostel =
            (student?.hostelId && String(student.hostelId) === String(hostelDoc._id)) ||
            (student?.hostel &&
              (student.hostel === hostelDoc.code || student.hostel === hostelDoc.name));
          if (!studentMatchesHostel) {
            return;
          }
        } else if (socket.user.role !== 'admin') {
          const membership = await Membership.findOne({
            userId: socket.user._id,
            organizationId: orgId,
            status: 'ACTIVE',
          })
            .select('hostelAccess role')
            .lean();
          const allowed =
            membership?.hostelAccess?.length > 0
              ? membership.hostelAccess
              : Array.isArray(socket.user.hostels)
              ? socket.user.hostels
              : [];
          const normalized = allowed.map((v) => String(v).trim().toLowerCase());
          const hasAccess =
            normalized.includes('all') ||
            normalized.includes(String(hostelDoc._id).toLowerCase()) ||
            normalized.includes(String(hostelDoc.code || '').toLowerCase()) ||
            (socket.user.activeHostelId &&
              String(socket.user.activeHostelId) === String(hostelDoc._id));
          if (!hasAccess) {
            return;
          }
        }

        socket.join(`hostel:${target}`);
        console.log(`📡 ${socket.user.name} joined hostel room: ${target}`);
      } catch (err) {
        console.warn('Socket join:hostel rejected:', err.message);
      }
    });

    socket.on('disconnect', () => {
      console.log(`❌ Socket disconnected: ${socket.user.name}`);
    });
  });

  return io;
};

module.exports = initSocket;
