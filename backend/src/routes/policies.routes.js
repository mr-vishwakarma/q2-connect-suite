const express = require('express');
const router = express.Router();
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middleware/auth.middleware');
const { resolveTenantContext } = require('../middleware/tenant.middleware');
const { adminOnly } = require('../middleware/admin.middleware');
const {
  getPolicySettings,
  uploadPolicyDraft,
  uploadPolicyImages,
  reextractPolicyDraft,
  createManualPolicyDraft,
  updateDraft,
  publishPolicyVersion,
  getDocumentHistory,
  splitCombinedDocument,
  getApplicablePolicies,
  getStudentStatus,
  acceptPolicies,
  getStudentHistory,
  viewPolicyVersion,
  viewPolicyAsset,
} = require('../controllers/hostelPolicy.controller');

// Memory storage for PDF text extraction (legacy compatibility)
const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only PDF documents are supported for PDF upload.'), false);
    }
  },
});

// Memory storage for multi-page image extraction (JPEG, PNG, WebP)
const uploadImages = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10 }, // 5MB per image, max 10 pages
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const ext = file.originalname.toLowerCase();
    const validExt = /\.(jpe?g|png|webp)$/.test(ext);
    if (allowedMimes.includes((file.mimetype || '').toLowerCase()) || validExt) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, and WebP images are supported.'), false);
    }
  },
});

// Dedicated rate limiter for Gemini document extraction calls
const geminiExtractLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many document image extraction requests. Please wait a few minutes before retrying.',
  },
});

// All policy routes require authentication and tenant resolution
router.use(protect, resolveTenantContext);

// --- Student Endpoints (Whitelisted from policy gate) ---
router.get('/applicable', getApplicablePolicies);
router.get('/student-status', getStudentStatus);
router.post('/accept', acceptPolicies);
router.get('/history', getStudentHistory);
router.get('/view/:versionId', viewPolicyVersion);
router.get('/asset/:versionId/:index', viewPolicyAsset);

// --- Hostel Admin Management Endpoints ---
router.get('/settings', adminOnly, getPolicySettings);
router.post('/upload-draft', adminOnly, uploadPdf.single('file'), uploadPolicyDraft);
router.post('/upload-images', adminOnly, geminiExtractLimiter, uploadImages.array('images', 10), uploadPolicyImages);
router.post('/re-extract/:versionId', adminOnly, geminiExtractLimiter, reextractPolicyDraft);
router.post('/manual-draft', adminOnly, createManualPolicyDraft);
router.put('/draft/:versionId', adminOnly, updateDraft);
router.post('/publish/:versionId', adminOnly, publishPolicyVersion);
router.get('/history/:documentId', adminOnly, getDocumentHistory);
router.post('/split-combined', adminOnly, splitCombinedDocument);

module.exports = router;
