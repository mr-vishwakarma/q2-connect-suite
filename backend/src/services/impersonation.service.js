const ImpersonationSession = require('../models/ImpersonationSession');
const User = require('../models/User');
const Organization = require('../models/Organization');
const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('./session.service');

const impersonationService = {
  async startImpersonationSession({ superAdminId, targetUserId, organizationId, reason }) {
    const targetUser = await User.findById(targetUserId);
    if (!targetUser) throw new Error('Target user not found');

    if (targetUser.role === 'super_admin' || targetUser.isSuperAdmin) {
      throw new Error('Cannot impersonate a Super Administrator account');
    }

    const org = await Organization.findById(organizationId);
    if (!org) throw new Error('Organization not found');

    const session = await ImpersonationSession.create({
      superAdminId,
      targetUserId,
      organizationId,
      targetUserName: targetUser.name,
      organizationName: org.name,
      reason,
      startedAt: new Date(),
      isActive: true,
    });

    // Generate impersonation token bound to target tokenVersion & active ImpersonationSession
    const impersonationToken = jwt.sign(
      {
        id: targetUser._id,
        tv: targetUser.tokenVersion ?? 0,
        isImpersonating: true,
        impersonatorId: superAdminId,
        sessionId: session._id,
        organizationId: org._id,
        organizationName: org.name,
      },
      getJwtSecret(),
      { expiresIn: '2h' }
    );

    return {
      session,
      token: impersonationToken,
      targetUser: targetUser.toJSON(),
      organization: org,
    };
  },

  async endImpersonationSession(sessionId) {
    const session = await ImpersonationSession.findByIdAndUpdate(
      sessionId,
      { isActive: false, endedAt: new Date() },
      { new: true }
    );
    return session;
  },
};

module.exports = { impersonationService };
