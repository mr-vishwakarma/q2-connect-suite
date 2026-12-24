/**
 * Private Support Ticket Attachment Storage Service (ImageKit + MediaMetadata)
 *
 * - Validates extension, declared MIME, size (max 5MB), and file magic bytes.
 * - Uses memory-safe diskStorage streaming (`fs.createReadStream`) with guaranteed temp cleanup.
 * - Persists files privately (`isPrivateFile: true`) inside tenant-scoped ImageKit folders.
 * - Generates short-lived (300s) signed URLs strictly after tenant/ticket/visibility authorization.
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const multer = require('multer');
const imagekit = require('../config/imagekit');
const MediaMetadata = require('../models/MediaMetadata');

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ATTACHMENTS_PER_REQUEST = 5;
const SIGNED_URL_TTL_SECONDS = 300;

const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.pdf',
]);

function sanitizeFileName(name = 'attachment') {
  return path.basename(String(name || 'attachment')).replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getSafeExtension(fileName = '') {
  return path.extname(String(fileName || '')).toLowerCase().trim().replace(/[^a-z0-9.]/g, '');
}

function detectFileMimeFromMagicBytes(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, header, 0, 16, 0);
    if (bytesRead >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      bytesRead >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    ) {
      return 'image/png';
    }
    if (
      bytesRead >= 12 &&
      header.subarray(0, 4).toString('ascii') === 'RIFF' &&
      header.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    if (bytesRead >= 5 && header.subarray(0, 5).toString('ascii') === '%PDF-') {
      return 'application/pdf';
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
}

const supportDiskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, os.tmpdir());
  },
  filename: (req, file, cb) => {
    const ext = getSafeExtension(file.originalname) || '.bin';
    const safeName = `q2_support_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, safeName);
  },
});

const supportUpload = multer({
  storage: supportDiskStorage,
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
    files: MAX_ATTACHMENTS_PER_REQUEST,
  },
  fileFilter: (req, file, cb) => {
    const ext = getSafeExtension(file.originalname);
    const mime = String(file.mimetype || '').toLowerCase().trim();
    if (ALLOWED_ATTACHMENT_MIMES.has(mime) && ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
      cb(null, true);
    } else {
      const err = new Error('Invalid attachment type. Only JPEG, PNG, WebP images and PDF documents are allowed.');
      err.statusCode = 400;
      cb(err, false);
    }
  },
});

function cleanupTempFiles(files = []) {
  if (!Array.isArray(files)) return;
  for (const file of files) {
    const tempPath = file?.path;
    if (tempPath && fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch (err) {
        console.warn(`[SupportAttachment:Cleanup] Failed to unlink ${tempPath}: ${err.message}`);
      }
    }
  }
}

function validateSupportFiles(files = []) {
  if (!Array.isArray(files) || files.length === 0) return [];
  if (files.length > MAX_ATTACHMENTS_PER_REQUEST) {
    const err = new Error(`Maximum of ${MAX_ATTACHMENTS_PER_REQUEST} attachments allowed per request.`);
    err.statusCode = 400;
    throw err;
  }

  const validated = [];
  for (const file of files) {
    if (!file?.path) {
      const err = new Error('Uploaded file path missing.');
      err.statusCode = 400;
      throw err;
    }
    if (Number(file.size || 0) > MAX_ATTACHMENT_BYTES) {
      const err = new Error(`Attachment '${sanitizeFileName(file.originalname)}' exceeds the 5 MB size limit.`);
      err.statusCode = 400;
      throw err;
    }
    const ext = getSafeExtension(file.originalname);
    const declaredMime = String(file.mimetype || '').toLowerCase().trim();
    if (!ALLOWED_ATTACHMENT_EXTENSIONS.has(ext) || !ALLOWED_ATTACHMENT_MIMES.has(declaredMime)) {
      const err = new Error('Invalid attachment type. Only JPEG, PNG, WebP images and PDF documents are allowed.');
      err.statusCode = 400;
      throw err;
    }
    const detectedMime = detectFileMimeFromMagicBytes(file.path);
    if (!detectedMime) {
      const err = new Error(`Unsupported or corrupted attachment '${sanitizeFileName(file.originalname)}' (magic-byte check failed).`);
      err.statusCode = 415;
      throw err;
    }
    if (detectedMime !== declaredMime) {
      const err = new Error(`Attachment '${sanitizeFileName(file.originalname)}' content does not match declared MIME type.`);
      err.statusCode = 400;
      throw err;
    }
    validated.push({ file, ext, detectedMime });
  }
  return validated;
}

async function uploadStreamToImageKit({ filePath, fileName, folder, size, isPrivateFile = true }) {
  if (!imagekit || process.env.IMAGEKIT_PUBLIC_KEY === 'dummy_public_key' || process.env.NODE_ENV === 'test') {
    const cleanName = sanitizeFileName(fileName);
    const mockPath = `${folder}/${Date.now()}_${cleanName}`;
    return {
      fileId: `mock_support_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      filePath: mockPath,
      url: `https://ik.imagekit.io/dummy_id${mockPath}`,
      name: cleanName,
      size: size || 0,
      isPrivateFile: true,
    };
  }

  const stream = fs.createReadStream(filePath);
  const uploadOpts = {
    file: stream,
    fileName: sanitizeFileName(fileName),
    folder,
    useUniqueFileName: true,
    isPrivateFile,
  };

  if (typeof imagekit?.files?.upload === 'function') {
    return await imagekit.files.upload(uploadOpts);
  }
  if (typeof imagekit?.upload === 'function') {
    return await imagekit.upload(uploadOpts);
  }
  throw new Error('ImageKit upload client unavailable');
}

/**
 * Validates, streams to private ImageKit storage, records MediaMetadata, and cleans up temp files.
 */
async function storeSupportAttachments({
  files = [],
  organizationId,
  hostelId = null,
  ownerId,
  ownerModel = 'SupportTicket',
  ticketId,
  userId,
}) {
  if (!Array.isArray(files) || files.length === 0) return [];

  try {
    const validated = validateSupportFiles(files);
    const safeOrgId = String(organizationId).replace(/[^a-zA-Z0-9_-]/g, '');
    const safeTicketId = String(ticketId || ownerId).replace(/[^a-zA-Z0-9_-]/g, '');
    const folder = `/q2-connect/orgs/${safeOrgId}/support-attachments/${safeTicketId}`;

    const results = [];
    for (const { file, detectedMime } of validated) {
      const cleanOriginalName = sanitizeFileName(file.originalname || 'attachment');
      const storedName = `${Date.now()}_${cleanOriginalName}`;

      const uploadRes = await uploadStreamToImageKit({
        filePath: file.path,
        fileName: storedName,
        folder,
        size: file.size,
        isPrivateFile: true,
      });

      const filePath = uploadRes.filePath || `${folder}/${uploadRes.name || storedName}`;
      const mediaDoc = await MediaMetadata.create({
        organizationId,
        hostelId: hostelId || undefined,
        uploadedBy: userId,
        fileId: uploadRes.fileId,
        url: uploadRes.url,
        filePath,
        fileName: uploadRes.name || storedName,
        originalName: cleanOriginalName,
        fileType: detectedMime === 'application/pdf' ? 'raw' : 'image',
        mimeType: detectedMime,
        size: uploadRes.size || file.size || 0,
        category: 'SUPPORT_ATTACHMENT',
        ownerId: ownerId || ticketId,
        ownerModel,
        status: 'CONFIRMED',
        confirmedAt: new Date(),
      });

      results.push({
        mediaId: mediaDoc?._id || null,
        fileId: uploadRes.fileId,
        filePath,
        fileName: uploadRes.name || storedName,
        originalName: cleanOriginalName,
        mimeType: detectedMime,
        size: uploadRes.size || file.size || 0,
        uploadedBy: userId,
        uploadedAt: new Date(),
        isPrivate: true,
      });
    }

    return results;
  } finally {
    cleanupTempFiles(files);
  }
}

/**
 * Generates a short-lived signed URL (default 300s) for a verified private support attachment.
 */
function buildSignedSupportAttachmentUrl(filePath, expiresInSeconds = SIGNED_URL_TTL_SECONDS) {
  if (!filePath) return null;
  const endpoint = (process.env.IMAGEKIT_URL_ENDPOINT || '').trim();
  const ttl = Math.max(60, Math.min(300, Number(expiresInSeconds) || SIGNED_URL_TTL_SECONDS));

  if (
    imagekit &&
    endpoint &&
    !endpoint.includes('dummy_id') &&
    process.env.IMAGEKIT_PUBLIC_KEY !== 'dummy_public_key' &&
    process.env.NODE_ENV !== 'test'
  ) {
    if (typeof imagekit?.helper?.buildSrc === 'function') {
      return imagekit.helper.buildSrc({
        urlEndpoint: endpoint,
        src: filePath,
        signed: true,
        expiresIn: ttl,
      });
    }
    if (typeof imagekit?.url === 'function') {
      return imagekit.url({
        path: filePath,
        signed: true,
        expireSeconds: ttl,
      });
    }
  }

  // Safe mock/dev fallback for tests & environments without ImageKit credentials
  return `${endpoint || 'https://ik.imagekit.io/dummy_id'}${filePath}?signed=mock&expiresIn=${ttl}`;
}

/**
 * Express middleware wrapper that converts Multer errors into clean 400 JSON responses.
 */
function handleSupportUploadMiddleware(fieldName = 'attachments', maxCount = MAX_ATTACHMENTS_PER_REQUEST) {
  const middleware = supportUpload.array(fieldName, maxCount);
  return (req, res, next) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (!contentType.includes('multipart/form-data')) {
      return next();
    }
    middleware(req, res, (err) => {
      if (!err) return next();
      cleanupTempFiles(req.files);
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            message: 'Each attachment must be 5 MB or smaller.',
          });
        }
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return res.status(400).json({
            success: false,
            message: `A maximum of ${MAX_ATTACHMENTS_PER_REQUEST} attachments can be uploaded at once.`,
          });
        }
      }
      return res.status(err.statusCode || 400).json({
        success: false,
        message: err.message || 'Invalid attachment upload.',
      });
    });
  };
}

module.exports = {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_REQUEST,
  SIGNED_URL_TTL_SECONDS,
  ALLOWED_ATTACHMENT_MIMES,
  ALLOWED_ATTACHMENT_EXTENSIONS,
  detectFileMimeFromMagicBytes,
  supportUpload,
  handleSupportUploadMiddleware,
  cleanupTempFiles,
  validateSupportFiles,
  storeSupportAttachments,
  buildSignedSupportAttachmentUrl,
};
