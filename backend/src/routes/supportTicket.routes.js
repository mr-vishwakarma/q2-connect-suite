const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext, requireTenantContext } = require('../middleware/tenant.middleware');
const { adminOrWarden } = require('../middleware/admin.middleware');
const { handleSupportUploadMiddleware } = require('../services/supportAttachment.service');
const supportTicketController = require('../controllers/supportTicket.controller');

const createTicketLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: {
    success: false,
    message: 'Too many support tickets created. Please wait before submitting another ticket.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const replyTicketLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 40,
  message: {
    success: false,
    message: 'Too many replies submitted. Please wait before sending another message.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

const supportUploadMiddleware = handleSupportUploadMiddleware('attachments', 5);

// All tenant support routes strictly require authenticated Admin or Warden with valid organization context
router.use(protect, resolveTenantContext, requireTenantContext, adminOrWarden);

router.get('/', supportTicketController.listTickets);
router.post('/', createTicketLimiter, supportUploadMiddleware, supportTicketController.createTicket);
router.get('/:id', supportTicketController.getTicketById);
router.get('/:id/messages', supportTicketController.getTicketMessages);
router.post('/:id/messages', replyTicketLimiter, supportUploadMiddleware, supportTicketController.addTicketMessage);
router.post('/:id/reopen', replyTicketLimiter, supportTicketController.reopenTicket);
router.get('/:id/attachments/:mediaId', supportTicketController.getAttachmentUrl);

module.exports = router;
module.exports.createTicketLimiter = createTicketLimiter;
module.exports.replyTicketLimiter = replyTicketLimiter;
module.exports.supportUploadMiddleware = supportUploadMiddleware;
