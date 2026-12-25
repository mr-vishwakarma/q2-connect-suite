/**
 * Complaint Media Storage & Auto-Cleanup Service (ImageKit + MediaMetadata)
 *
 * - Stores optional student complaint images & short videos PRIVATELY in ImageKit
 *   (never embeds raw video blobs in MongoDB documents!).
 * - Validates extension, declared MIME, size (images <= 3MB, video <= 15MB),
 *   counts (max 4 files total, max 1 video), and real magic bytes.
 * - Uses diskStorage streaming with guaranteed temp file cleanup.
 * - Serves media strictly via short-lived (300s) signed URLs after auth/tenant checks.
 * - Automatically deletes ImageKit files and marks MediaMetadata DELETED (or
 *   PENDING_DELETE on transient failure) when a complaint is resolved.
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const multer = require('multer');
const imagekit = require('../config/imagekit');
const MediaMetadata = require('../models/MediaMetadata');

const MAX_COMPLAINT_MEDIA_COUNT = 4;
const MAX_VIDEO_COUNT = 1;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB post-compression
const MAX_VIDEO_BYTES = 15 * 1024 * 1024; // 15 MB short clip
const SIGNED_URL_TTL_SECONDS = 300;

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);
const ALLOWED_MIMES = new Set([...ALLOWED_IMAGE_MIMES, ...ALLOWED_VIDEO_MIMES]);

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.webm']);

function sanitizeFileName(name = 'attachment') {
  return path.basename(String(name || 'attachment')).replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getSafeExtension(fileName = '') {
  return path.extname(String(fileName || '')).toLowerCase().trim().replace(/[^a-z0-9.]/g, '');
}

/**
 * Inspects file header magic bytes to verify actual MIME type.
 * Supports JPEG, PNG, WebP, MP4 (ISO BMFF `ftyp`), and WebM (EBML header).
 */
function detectComplaintMediaMime(filePath) {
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
    if (bytesRead >= 8 && header.subarray(4, 8).toString('ascii') === 'ftyp') {
      return 'video/mp4';
    }
    if (
      bytesRead >= 4 &&
      header[0] === 0x1a &&
      header[1] === 0x45 &&
      header[2] === 0xdf &&
      header[3] === 0xa3
    ) {
      return 'video/webm';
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

const complaintDiskStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, os.tmpdir()),
  filename: (req, file, cb) => {
    const ext = getSafeExtension(file.originalname) || '.bin';
    cb(null, `q2_complaint_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`);
  },
});

const complaintMulter = multer({
  storage: complaintDiskStorage,
  limits: {
    fileSize: MAX_VIDEO_BYTES,
    files: MAX_COMPLAINT_MEDIA_COUNT,
  },
  fileFilter: (req, file, cb) => {
    const ext = getSafeExtension(file.originalname);
    const mime = String(file.mimetype || '').toLowerCase().trim();
    if (ALLOWED_MIMES.has(mime) && ALLOWED_EXTENSIONS.has(ext)) {
      cb(null, true);
    } else {
      const err = new Error('Only JPEG, PNG, WebP images and MP4/WebM videos are allowed.');
      err.statusCode = 400;
      cb(err, false);
    }
  },
});

function cleanupTempFiles(files = []) {
  if (!Array.isArray(files)) return;
  for (const file of files) {
    if (file && file.path) {
      try {
        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      } catch {}
    }
  }
}

/**
 * Optional multipart upload middleware: passes straight through for JSON requests.
 */
function optionalComplaintMediaUpload(req, res, next) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('multipart/form-data')) {
    return next();
  }
  return complaintMulter.array('media', MAX_COMPLAINT_MEDIA_COUNT)(req, res, (err) => {
    if (!err) return next();
    cleanupTempFiles(req.files);
    const status = err.statusCode || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400);
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'File exceeds maximum allowed size (images ≤ 3 MB, video ≤ 15 MB).'
        : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE'
          ? `Maximum ${MAX_COMPLAINT_MEDIA_COUNT} attachments allowed per complaint.`
          : err.message || 'Invalid complaint media upload.';
    return res.status(status).json({ success: false, message });
  });
}

function validateComplaintFilesBatch(files = []) {
  if (!Array.isArray(files) || files.length === 0) return { valid: true, validated: [] };
  if (files.length > MAX_COMPLAINT_MEDIA_COUNT) {
    return { valid: false, status: 400, message: `Maximum ${MAX_COMPLAINT_MEDIA_COUNT} attachments allowed.` };
  }

  let videoCount = 0;
  const validated = [];

  for (const file of files) {
    const declaredMime = String(file.mimetype || '').toLowerCase().trim();
    const ext = getSafeExtension(file.originalname);
    if (!ALLOWED_MIMES.has(declaredMime) || !ALLOWED_EXTENSIONS.has(ext)) {
      return { valid: false, status: 400, message: 'Unsupported file type. Use JPEG, PNG, WebP, MP4, or WebM.' };
    }

    const detectedMime = detectComplaintMediaMime(file.path);
    if (!detectedMime || !ALLOWED_MIMES.has(detectedMime)) {
      return { valid: false, status: 415, message: 'File content does not match a valid image or video format.' };
    }

    const isVideo = ALLOWED_VIDEO_MIMES.has(detectedMime);
    if (isVideo !== ALLOWED_VIDEO_MIMES.has(declaredMime)) {
      return { valid: false, status: 415, message: 'Uploaded file header does not match its declared type.' };
    }

    if (isVideo) {
      videoCount += 1;
      if (videoCount > MAX_VIDEO_COUNT) {
        return { valid: false, status: 400, message: 'Only 1 short video is allowed per complaint.' };
      }
      if (file.size > MAX_VIDEO_BYTES) {
        return { valid: false, status: 413, message: 'Video exceeds the 15 MB limit.' };
      }
    } else if (file.size > MAX_IMAGE_BYTES) {
      return { valid: false, status: 413, message: 'Compressed image exceeds the 3 MB limit.' };
    }

    validated.push({
      file,
      detectedMime,
      fileType: isVideo ? 'video' : 'image',
    });
  }

  return { valid: true, validated };
}

async function uploadComplaintMediaFiles(validatedFiles, { organizationId, hostelId, userId, complaintId }) {
  const uploaded = [];
  if (!validatedFiles || validatedFiles.length === 0) return uploaded;

  const safeOrg = organizationId ? String(organizationId) : 'unscoped';
  const safeComplaint = String(complaintId);
  const folder = `/q2-connect/orgs/${safeOrg}/complaints/${safeComplaint}`;

  for (const item of validatedFiles) {
    const { file, detectedMime, fileType } = item;
    const safeName = sanitizeFileName(file.originalname || `complaint_${fileType}`);
    const uniqueName = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${safeName}`;

    let fileId;
    let url;
    let filePath;

    if (imagekit && typeof imagekit.files?.upload === 'function') {
      const stream = fs.createReadStream(file.path);
      const res = await imagekit.files.upload({
        file: stream,
        fileName: uniqueName,
        folder,
        useUniqueFileName: true,
        isPrivateFile: true,
        tags: [`tenant:${safeOrg}`, 'cat:COMPLAINT_MEDIA', `complaint:${safeComplaint}`, `user:${userId}`],
      });
      fileId = res.fileId;
      url = res.url;
      filePath = res.filePath || `${folder}/${res.name || uniqueName}`;
    } else if (imagekit && typeof imagekit.upload === 'function') {
      const buffer = fs.readFileSync(file.path);
      const res = await imagekit.upload({
        file: buffer,
        fileName: uniqueName,
        folder,
        useUniqueFileName: true,
        isPrivateFile: true,
        tags: [`tenant:${safeOrg}`, 'cat:COMPLAINT_MEDIA', `complaint:${safeComplaint}`, `user:${userId}`],
      });
      fileId = res.fileId;
      url = res.url;
      filePath = res.filePath || `${folder}/${res.name || uniqueName}`;
    } else {
      // Degraded/local mode when IMAGEKIT_PRIVATE_KEY is unset
      fileId = `mock_cmp_${crypto.randomBytes(8).toString('hex')}`;
      filePath = `${folder}/${uniqueName}`;
      url = `https://ik.imagekit.io/mock${filePath}`;
    }

    const mediaDoc = await MediaMetadata.create({
      organizationId,
      hostelId: hostelId || null,
      uploadedBy: userId,
      fileId,
      url,
      filePath,
      fileName: uniqueName,
      originalName: safeName,
      fileType,
      mimeType: detectedMime,
      size: file.size || 0,
      category: 'COMPLAINT_MEDIA',
      ownerId: complaintId,
      ownerModel: 'Complaint',
      status: 'CONFIRMED',
      confirmedAt: new Date(),
    });

    uploaded.push({
      mediaId: mediaDoc._id,
      fileId,
      filePath,
      fileName: safeName,
      mimeType: detectedMime,
      fileType,
      size: file.size || 0,
      uploadedAt: new Date(),
    });
  }

  return uploaded;
}

function getSignedComplaintMediaUrl(filePath, expiresIn = SIGNED_URL_TTL_SECONDS) {
  if (!filePath) return null;
  const endpoint = (process.env.IMAGEKIT_URL_ENDPOINT || '').trim();
  if (imagekit && endpoint && imagekit.helper && typeof imagekit.helper.buildSrc === 'function') {
    return imagekit.helper.buildSrc({
      urlEndpoint: endpoint,
      src: filePath,
      signed: true,
      expiresIn,
    });
  }
  if (imagekit && typeof imagekit.url === 'function') {
    return imagekit.url({
      path: filePath,
      signed: true,
      expireSeconds: expiresIn,
    });
  }
  // Degraded mode fallback (local/test without keys)
  return null;
}

/**
 * Deletes all ImageKit assets & updates MediaMetadata status when a complaint is resolved.
 * Never throws on transient remote errors — marks failed items PENDING_DELETE for retry.
 */
async function purgeComplaintMedia(complaintDoc, { deleteFileFn } = {}) {
  const attachments = Array.isArray(complaintDoc?.attachments) ? complaintDoc.attachments : [];
  if (attachments.length === 0) {
    return { purgedCount: 0, pendingDeleteCount: 0, cleanedAt: complaintDoc?.mediaCleanedAt || null };
  }

  const doDelete =
    deleteFileFn ||
    (async (fileId) => {
      if (!fileId || String(fileId).startsWith('mock_cmp_')) return;
      if (imagekit && typeof imagekit.files?.delete === 'function') {
        await imagekit.files.delete(fileId);
      } else if (imagekit && typeof imagekit.deleteFile === 'function') {
        await imagekit.deleteFile(fileId);
      }
    });

  let purgedCount = 0;
  let pendingDeleteCount = 0;
  const now = new Date();

  for (const att of attachments) {
    const fileId = att?.fileId;
    const mediaId = att?.mediaId;
    try {
      await doDelete(fileId);
      await MediaMetadata.updateOne(
        mediaId ? { _id: mediaId } : { fileId },
        { $set: { status: 'DELETED', deletedAt: now } }
      );
      purgedCount += 1;
    } catch (err) {
      pendingDeleteCount += 1;
      console.warn('[ComplaintMedia] Deferred delete for fileId:', fileId, err?.message);
      try {
        await MediaMetadata.updateOne(
          mediaId ? { _id: mediaId } : { fileId },
          { $set: { status: 'PENDING_DELETE' } }
        );
      } catch {}
    }
  }

  return {
    purgedCount,
    pendingDeleteCount,
    cleanedAt: now,
  };
}

module.exports = {
  MAX_COMPLAINT_MEDIA_COUNT,
  MAX_VIDEO_COUNT,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  SIGNED_URL_TTL_SECONDS,
  ALLOWED_IMAGE_MIMES,
  ALLOWED_VIDEO_MIMES,
  ALLOWED_MIMES,
  detectComplaintMediaMime,
  optionalComplaintMediaUpload,
  validateComplaintFilesBatch,
  uploadComplaintMediaFiles,
  getSignedComplaintMediaUrl,
  purgeComplaintMedia,
  cleanupTempFiles,
};
