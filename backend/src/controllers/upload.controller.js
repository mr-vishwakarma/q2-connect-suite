/**
 * Upload & Media Controller (Phase E — Memory-Safe & Direct ImageKit Architecture)
 * 
 * Features:
 * - Direct Client Upload Authorization (Signed ImageKit tokens + tenant-safe folder paths)
 * - Confirmation & MediaMetadata lifecycle tracking (INITIALIZED -> CONFIRMED -> REPLACED -> DELETED)
 * - Safe replacement semantics (new asset confirmed before old asset deleted)
 * - Memory-Safe disk streaming fallback for server-proxied uploads (Zero Buffer base64 conversion)
 * - Multi-tenant media namespace isolation
 * - Category-specific file size and MIME type enforcement
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const multer = require('multer');
const imagekit = require('../config/imagekit');
const MediaMetadata = require('../models/MediaMetadata');
const Student = require('../models/Student');
const User = require('../models/User');
const MessRequest = require('../models/MessRequest');
const FeePayment = require('../models/FeePayment');

// Category-Specific Constraints
const UPLOAD_CATEGORIES = {
  PROFILE_PHOTO: {
    maxSizeBytes: 3 * 1024 * 1024, // 3 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
    folderPrefix: 'profiles',
    ownerModel: 'Student',
  },
  MESS_LEAVE_DOCUMENT: {
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.pdf'],
    folderPrefix: 'mess-documents',
    ownerModel: 'MessRequest',
  },
  FEE_RECEIPT: {
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.pdf'],
    folderPrefix: 'receipts',
    ownerModel: 'FeePayment',
  },
  ORGANIZATION_LOGO: {
    maxSizeBytes: 2 * 1024 * 1024, // 2 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
    folderPrefix: 'logos',
    ownerModel: 'Organization',
  },
  ORGANIZATION_COVER: {
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
    folderPrefix: 'covers',
    ownerModel: 'Organization',
  },
  ORGANIZATION_GALLERY: {
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp'],
    folderPrefix: 'gallery',
    ownerModel: 'Organization',
  },
  ORGANIZATION_AADHAAR: {
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ['image/jpeg', 'image/png', 'application/pdf'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.pdf'],
    folderPrefix: 'kyc',
    ownerModel: 'Organization',
  },
  HOSTEL_POLICY_ASSET: {
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.pdf'],
    folderPrefix: 'policies',
    ownerModel: 'HostelPolicyVersion',
  },
  STUDENT_REGISTRATION_DOC: {
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.pdf'],
    folderPrefix: 'student-registrations',
    ownerModel: 'Student',
  },
  SUPPORT_TICKET_ATTACHMENT: {
    maxSizeBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.pdf'],
    folderPrefix: 'support-attachments',
    ownerModel: 'SupportTicket',
    mediaCategory: 'SUPPORT_ATTACHMENT',
    isPrivateFile: true,
  },
  GENERAL_MEDIA: {
    maxSizeBytes: 10 * 1024 * 1024, // 10 MB
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.pdf'],
    folderPrefix: 'general',
    ownerModel: null,
  },
};

// Memory-Safe Disk Storage for server fallback (randomized filename in OS temp directory)
const diskStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, os.tmpdir());
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeName = `q2_upload_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, safeName);
  },
});

const ALLOWED_UPLOAD_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const ALLOWED_UPLOAD_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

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

function isAllowedImageKitUrl(rawUrl, organizationId) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl));
  } catch {
    return { valid: false, reason: 'Invalid media URL format' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Media URL must use HTTPS' };
  }
  const configuredEndpoint = (process.env.IMAGEKIT_URL_ENDPOINT || '').trim();
  const allowedHosts = new Set(['ik.imagekit.io']);
  if (configuredEndpoint && !configuredEndpoint.includes('dummy_id')) {
    try {
      allowedHosts.add(new URL(configuredEndpoint).hostname.toLowerCase());
    } catch {}
  }
  if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
    return { valid: false, reason: 'Media URL host is not an authorized ImageKit domain' };
  }
  if (parsed.pathname.includes('/q2-connect/orgs/')) {
    const expectedSegment = `/q2-connect/orgs/${String(organizationId)}/`;
    if (!parsed.pathname.includes(expectedSegment)) {
      return { valid: false, reason: 'Media URL does not belong to your organization namespace', status: 403 };
    }
  }
  return { valid: true };
}

const upload = multer({
  storage: diskStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // Max 10 MB hard limit
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase().trim();

    if (ALLOWED_UPLOAD_MIMES.has(mime) && ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, WebP images and PDF documents are allowed.'), false);
    }
  },
});

/**
 * Sanitizes and extracts safe file extension.
 */
function getSafeExtension(fileName = '') {
  const ext = path.extname(fileName).toLowerCase().trim();
  return ext.replace(/[^a-z0-9.]/g, '');
}

/**
 * ImageKit SDK compatibility helpers (handles @imagekit/nodejs v7+ and legacy versions)
 */
const getImageKitAuthParams = (token, expire) => {
  if (typeof imagekit?.helper?.getAuthenticationParameters === 'function') {
    return imagekit.helper.getAuthenticationParameters(token, expire);
  }
  if (typeof imagekit?.getAuthenticationParameters === 'function') {
    return imagekit.getAuthenticationParameters(token, expire);
  }
  const defaultExpire = expire || Math.floor(Date.now() / 1000) + 1800;
  const finalToken = token || crypto.randomUUID();
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY || 'dummy_private_key';
  const signature = crypto.createHmac('sha1', privateKey).update(finalToken + defaultExpire).digest('hex');
  return { token: finalToken, expire: defaultExpire, signature };
};

const deleteImageKitFile = async (fileId) => {
  if (typeof imagekit?.files?.delete === 'function') {
    return await imagekit.files.delete(fileId);
  }
  if (typeof imagekit?.deleteFile === 'function') {
    return await imagekit.deleteFile(fileId);
  }
};

const uploadToImageKit = async (options) => {
  if (typeof imagekit?.files?.upload === 'function') {
    return await imagekit.files.upload(options);
  }
  if (typeof imagekit?.upload === 'function') {
    return await imagekit.upload(options);
  }
  throw new Error('ImageKit upload method unavailable');
};

/**
 * Validates tenant ownership for upload context.
 */
function resolveUploadTenant(req) {
  if (req.tenant?.isSuperAdmin) {
    return req.body.organizationId || req.tenant.organizationId || null;
  }
  return req.tenant?.organizationId || req.user?.activeOrganizationId || null;
}

const ADMIN_ONLY_UPLOAD_CATEGORIES = new Set([
  'FEE_RECEIPT',
  'ORGANIZATION_AADHAAR',
  'ORGANIZATION_LOGO',
  'HOSTEL_POLICY_ASSET',
]);

const ADMIN_OR_WARDEN_UPLOAD_CATEGORIES = new Set([
  'ORGANIZATION_COVER',
  'ORGANIZATION_GALLERY',
]);

function checkUploadCategoryPermission(req, category) {
  const isAdminOrSuperAdmin = Boolean(
    req.user?.isSuperAdmin || req.user?.role === 'super_admin' || req.user?.role === 'admin'
  );
  const isWarden = req.user?.role === 'warden';
  if (ADMIN_ONLY_UPLOAD_CATEGORIES.has(category) && !isAdminOrSuperAdmin) {
    return {
      ok: false,
      message: `Role '${req.user?.role || 'unknown'}' is not authorized to upload category ${category}`,
    };
  }
  if (ADMIN_OR_WARDEN_UPLOAD_CATEGORIES.has(category) && !isAdminOrSuperAdmin && !isWarden) {
    return {
      ok: false,
      message: `Role '${req.user?.role || 'unknown'}' is not authorized to upload category ${category}`,
    };
  }
  return { ok: true };
}

// @desc    Authorize a direct client-to-ImageKit upload
// @route   POST /api/upload/authorize
// @access  Private (Authenticated users)
const authorizeUpload = async (req, res) => {
  try {
    const { category = 'PROFILE_PHOTO', fileName, fileSize, mimeType, resourceId } = req.body;

    // 1. Resolve & Validate Tenant
    const organizationId = resolveUploadTenant(req);
    if (!organizationId && !req.tenant?.isSuperAdmin) {
      return res.status(403).json({ success: false, message: 'Active organization tenant context is required' });
    }

    // 2. Validate Upload Category
    const config = UPLOAD_CATEGORIES[category];
    if (!config) {
      return res.status(400).json({
        success: false,
        message: `Invalid upload category. Allowed categories: ${Object.keys(UPLOAD_CATEGORIES).join(', ')}`,
      });
    }

    const confirmPermission = checkUploadCategoryPermission(req, category);
    if (!confirmPermission.ok) {
      return res.status(403).json({
        success: false,
        message: confirmPermission.message,
      });
    }

    // 3. Validate File Size if provided
    if (fileSize && typeof fileSize === 'number') {
      if (fileSize > config.maxSizeBytes) {
        return res.status(400).json({
          success: false,
          message: `File size exceeds maximum allowed limit of ${(config.maxSizeBytes / 1024 / 1024).toFixed(1)} MB for category ${category}`,
        });
      }
    }

    // 4. Validate MIME Type if provided
    if (mimeType) {
      const normalizedMime = mimeType.toLowerCase().trim();
      if (!config.allowedMimes.includes(normalizedMime)) {
        return res.status(400).json({
          success: false,
          message: `MIME type '${mimeType}' is not allowed for category ${category}. Allowed: ${config.allowedMimes.join(', ')}`,
        });
      }
    }

    // 5. Validate File Extension
    const ext = getSafeExtension(fileName || 'file.jpg') || '.jpg';
    if (!config.allowedExtensions.includes(ext)) {
      return res.status(400).json({
        success: false,
        message: `File extension '${ext}' is not permitted for category ${category}. Allowed: ${config.allowedExtensions.join(', ')}`,
      });
    }

    // 6. Role & Ownership Permission Guard (category access enforced right after category lookup)
    if (category === 'PROFILE_PHOTO' && req.user?.role === 'student') {
      // Students may only authorize photo uploads for their own profile
      if (resourceId && resourceId !== req.user._id.toString() && resourceId !== req.user.studentId?.toString()) {
        return res.status(403).json({
          success: false,
          message: 'Students are not authorized to upload profile photos for other residents',
        });
      }
    }

    // 7. Deterministic Tenant-Safe Folder Path
    const safeResourceId = (resourceId || req.user._id).toString().replace(/[^a-zA-Z0-9_-]/g, '');
    const tenantFolderPath = `/q2-connect/orgs/${organizationId}/${config.folderPrefix}/${safeResourceId}`;

    // 8. Unique Safe File Name
    const uniqueFileName = `${config.folderPrefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;

    // 9. Generate Signed ImageKit Authentication Parameters
    let authParams = { token: 'mock_token', expire: Math.floor(Date.now() / 1000) + 1800, signature: 'mock_sig' };
    try {
      authParams = getImageKitAuthParams();
    } catch (e) {
      console.warn('[Upload:Authorize] ImageKit SDK auth parameters notice:', e.message);
    }

    return res.status(200).json({
      success: true,
      uploadMode: 'DIRECT_IMAGEKIT',
      auth: {
        token: authParams.token,
        expire: authParams.expire,
        signature: authParams.signature,
        publicKey: process.env.IMAGEKIT_PUBLIC_KEY || 'dummy_public_key',
        urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT || 'https://ik.imagekit.io/dummy_id',
        uploadEndpoint: 'https://upload.imagekit.io/api/v1/files/upload',
      },
      params: {
        fileName: uniqueFileName,
        folder: tenantFolderPath,
        isPrivateFile: Boolean(config.isPrivateFile),
        tags: [`tenant:${organizationId}`, `cat:${category}`, `user:${req.user._id}`],
      },
      constraints: {
        maxSizeBytes: config.maxSizeBytes,
        allowedMimeTypes: config.allowedMimes,
      },
    });
  } catch (error) {
    console.error('[Upload:Authorize] Error generating direct upload authorization:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Confirm successful upload and update media reference atomically
// @route   POST /api/upload/confirm
// @access  Private (Authenticated users)
const confirmUpload = async (req, res) => {
  try {
    const {
      fileId,
      url,
      thumbnailUrl,
      fileName,
      size = 0,
      mimeType,
      category = 'PROFILE_PHOTO',
      resourceId,
    } = req.body;

    if (!fileId || !url) {
      return res.status(400).json({ success: false, message: 'fileId and url are required to confirm upload' });
    }

    if (typeof fileId !== 'string' || !/^[a-zA-Z0-9_.-]{4,128}$/.test(fileId.trim())) {
      return res.status(400).json({ success: false, message: 'Invalid fileId format' });
    }

    // 1. Resolve & Validate Tenant
    const organizationId = resolveUploadTenant(req);
    if (!organizationId && !req.tenant?.isSuperAdmin) {
      return res.status(403).json({ success: false, message: 'Active organization context is required' });
    }

    const urlCheck = isAllowedImageKitUrl(url, organizationId);
    if (!urlCheck.valid) {
      return res.status(urlCheck.status || 400).json({ success: false, message: urlCheck.reason });
    }
    if (thumbnailUrl) {
      const thumbCheck = isAllowedImageKitUrl(thumbnailUrl, organizationId);
      if (!thumbCheck.valid) {
        return res.status(thumbCheck.status || 400).json({ success: false, message: thumbCheck.reason });
      }
    }

    const config = UPLOAD_CATEGORIES[category];
    if (!config) {
      return res.status(400).json({
        success: false,
        message: `Invalid upload category. Allowed categories: ${Object.keys(UPLOAD_CATEGORIES).join(', ')}`,
      });
    }

    const confirmPermission = checkUploadCategoryPermission(req, category);
    if (!confirmPermission.ok) {
      return res.status(403).json({
        success: false,
        message: confirmPermission.message,
      });
    }

    if (mimeType && !config.allowedMimes.includes(String(mimeType).toLowerCase().trim())) {
      return res.status(400).json({
        success: false,
        message: `MIME type '${mimeType}' is not allowed for category ${category}`,
      });
    }

    if (fileName) {
      const ext = getSafeExtension(fileName);
      if (ext && !config.allowedExtensions.includes(ext)) {
        return res.status(400).json({
          success: false,
          message: `File extension '${ext}' is not allowed for category ${category}`,
        });
      }
    }

    if (size && Number(size) > config.maxSizeBytes) {
      return res.status(400).json({
        success: false,
        message: `File size exceeds maximum limit for category ${category}`,
      });
    }

    // Prevent claiming an existing fileId from another tenant
    const existingMeta = await MediaMetadata.findOne({ fileId: fileId.trim() }).select('organizationId').lean();
    if (
      existingMeta &&
      !req.tenant?.isSuperAdmin &&
      String(existingMeta.organizationId) !== String(organizationId)
    ) {
      return res.status(403).json({
        success: false,
        message: 'Tenant boundary violation: fileId is already registered to another organization',
      });
    }

    const mediaCategory = config.mediaCategory || category;

    // 2. Persist MediaMetadata
    const mediaDoc = await MediaMetadata.create({
      organizationId,
      hostelId: req.user?.hostelId || null,
      uploadedBy: req.user._id,
      fileId: fileId.trim(),
      url,
      thumbnailUrl: thumbnailUrl || url,
      fileName: path.basename(String(fileName || `${fileId.trim()}.jpg`)),
      size,
      mimeType,
      category: mediaCategory,
      ownerId: resourceId || req.user._id,
      ownerModel: config.ownerModel,
      status: 'CONFIRMED',
      confirmedAt: new Date(),
    });

    // 3. Handle Atomic Replacement for Profile Photos
    let replacedFileId = null;
    if (category === 'PROFILE_PHOTO') {
      const studentQuery = { organizationId };
      if (req.user.role === 'student') {
        studentQuery.userId = req.user._id;
      } else if (resourceId) {
        studentQuery._id = resourceId;
      }

      const existingStudent = await Student.findOne(studentQuery);
      if (existingStudent) {
        if (existingStudent.profilePhotoFileId && existingStudent.profilePhotoFileId !== fileId) {
          replacedFileId = existingStudent.profilePhotoFileId;
        }

        // Save new asset first!
        existingStudent.profilePhoto = url;
        existingStudent.profilePhotoFileId = fileId;
        await existingStudent.save();

        // Also update User picture
        if (existingStudent.userId) {
          await User.findByIdAndUpdate(existingStudent.userId, { picture: url });
        }
      } else if (req.user._id) {
        await User.findByIdAndUpdate(req.user._id, { picture: url });
      }

      // If replacement occurred, mark old metadata and delete from ImageKit
      if (replacedFileId) {
        await MediaMetadata.updateOne(
          { fileId: replacedFileId },
          { $set: { status: 'REPLACED', replacedAt: new Date() } }
        );
        // Delete old asset asynchronously
        if (process.env.IMAGEKIT_PUBLIC_KEY !== 'dummy_public_key' && process.env.NODE_ENV !== 'test') {
          deleteImageKitFile(replacedFileId).catch((delErr) => {
            console.warn(`[Upload:Confirm] Background cleanup of replaced file ${replacedFileId} failed:`, delErr.message);
          });
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Upload confirmed successfully',
      data: {
        fileId: mediaDoc.fileId,
        url: mediaDoc.url,
        thumbnailUrl: mediaDoc.thumbnailUrl,
        category: mediaDoc.category,
        confirmedAt: mediaDoc.confirmedAt,
      },
    });
  } catch (error) {
    console.error('[Upload:Confirm] Error confirming upload:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Get ImageKit auth params (backward compatible endpoint)
// @route   GET /api/upload/auth
// @access  Private
const getUploadAuth = (req, res) => {
  try {
    const authParams = getImageKitAuthParams();
    return res.status(200).json({
      success: true,
      ...authParams,
      publicKey: process.env.IMAGEKIT_PUBLIC_KEY || 'dummy_public_key',
      urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT || 'https://ik.imagekit.io/dummy_id',
    });
  } catch (error) {
    console.error('ImageKit auth error:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Memory-Safe server-proxied upload fallback (Streams from disk temp, zero Base64)
// @route   POST /api/upload/file
// @access  Private
const uploadFile = async (req, res) => {
  const tempPath = req.file?.path;

  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file provided' });
    }

    const organizationId = resolveUploadTenant(req);
    if (!organizationId && !req.tenant?.isSuperAdmin) {
      return res.status(403).json({ success: false, message: 'Active organization context is required' });
    }

    // Validate extension, declared MIME, and actual magic bytes against MIME
    const ext = getSafeExtension(req.file.originalname);
    const declaredMime = String(req.file.mimetype || '').toLowerCase().trim();
    if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext) || !ALLOWED_UPLOAD_MIMES.has(declaredMime)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid file type. Only JPEG, PNG, WebP images and PDF documents are allowed.',
      });
    }

    const detectedMime = detectFileMimeFromMagicBytes(tempPath);
    if (!detectedMime) {
      return res.status(415).json({
        success: false,
        message: 'Unsupported or corrupted file content (magic bytes validation failed).',
      });
    }
    if (detectedMime !== declaredMime) {
      return res.status(400).json({
        success: false,
        message: 'File content does not match declared MIME type.',
      });
    }

    // Strictly derive folder from authoritative tenant context (ignore req.body.folder)
    const requestedCategory = String(req.body?.category || 'GENERAL_MEDIA').trim();
    const uploadPermission = checkUploadCategoryPermission(req, requestedCategory);
    if (!uploadPermission.ok) {
      return res.status(403).json({
        success: false,
        message: uploadPermission.message,
      });
    }
    const safeOrgId = String(organizationId || 'global').replace(/[^a-zA-Z0-9_-]/g, '');
    const categoryConfig = UPLOAD_CATEGORIES[req.body?.category];
    if (categoryConfig) {
      if (Number(req.file.size || 0) > categoryConfig.maxSizeBytes) {
        return res.status(400).json({
          success: false,
          message: `File size exceeds maximum allowed limit of ${(categoryConfig.maxSizeBytes / 1024 / 1024).toFixed(1)} MB for category ${req.body.category}.`,
        });
      }
      if (!categoryConfig.allowedMimes.includes(detectedMime) || !categoryConfig.allowedExtensions.includes(ext)) {
        return res.status(400).json({
          success: false,
          message: `File type '${detectedMime}' is not allowed for category ${req.body.category}.`,
        });
      }
    }
    const mediaCategory = categoryConfig ? (categoryConfig.mediaCategory || req.body.category) : 'GENERAL_MEDIA';
    const isPrivateFile = Boolean(categoryConfig?.isPrivateFile);
    const safeFolderPrefix = categoryConfig ? categoryConfig.folderPrefix : 'uploads';
    const folder = `/q2-connect/orgs/${safeOrgId}/${safeFolderPrefix}`;
    const rawBaseName = path.basename(String(req.body?.fileName || req.file.originalname || `upload${ext}`));
    const cleanBaseName = rawBaseName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileName = `${Date.now()}_${cleanBaseName}`;

    if (process.env.IMAGEKIT_PUBLIC_KEY === 'dummy_public_key' || process.env.NODE_ENV === 'test') {
      const mockResult = {
        success: true,
        url: `https://ik.imagekit.io/dummy_id/${fileName}`,
        fileId: 'mock_file_id_' + Date.now(),
        name: fileName,
        size: req.file.size,
      };

      if (organizationId) {
        await MediaMetadata.create({
          organizationId: req.tenant?.organizationId || organizationId,
          uploadedBy: req.user._id,
          fileId: mockResult.fileId,
          url: mockResult.url,
          filePath: `${folder}/${fileName}`,
          fileName,
          mimeType: detectedMime,
          size: req.file.size,
          category: mediaCategory,
          ownerModel: categoryConfig?.ownerModel || undefined,
          status: 'CONFIRMED',
          confirmedAt: new Date(),
        }).catch(() => {});
      }

      return res.status(200).json(mockResult);
    }

    // Memory-Safe Stream Pipeline: Stream directly from temporary disk file to ImageKit
    const fileStream = fs.createReadStream(tempPath);

    const uploadPayload = {
      file: fileStream,
      fileName,
      folder,
      useUniqueFileName: true,
    };
    if (isPrivateFile) {
      uploadPayload.isPrivateFile = true;
    }

    const result = await uploadToImageKit(uploadPayload);

    if (organizationId) {
      await MediaMetadata.create({
        organizationId: req.tenant?.organizationId || organizationId,
        uploadedBy: req.user._id,
        fileId: result.fileId,
        url: result.url,
        filePath: result.filePath || `${folder}/${result.name || fileName}`,
        fileName: result.name,
        mimeType: detectedMime,
        size: result.size,
        category: mediaCategory,
        ownerModel: categoryConfig?.ownerModel || undefined,
        status: 'CONFIRMED',
        confirmedAt: new Date(),
      }).catch(() => {});
    }

    return res.status(200).json({
      success: true,
      url: result.url,
      fileId: result.fileId,
      name: result.name,
      size: result.size,
    });
  } catch (error) {
    console.error('ImageKit upload file error:', error);
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    // Crucial Cleanup: Always remove temporary file from disk immediately
    if (tempPath && fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch (unlinkErr) {
        console.warn(`[Upload:Cleanup] Could not unlink temp file ${tempPath}:`, unlinkErr.message);
      }
    }
  }
};

// @desc    Delete a file from ImageKit with strict tenant ownership validation
// @route   DELETE /api/upload/file/:fileId
// @access  Private (Admin / SuperAdmin)
const deleteFile = async (req, res) => {
  try {
    const { fileId } = req.params;
    const organizationId = resolveUploadTenant(req);

    if (!organizationId && !req.tenant?.isSuperAdmin) {
      return res.status(403).json({ success: false, message: 'Active organization context is required' });
    }

    // 1. Fail closed when MediaMetadata record is absent or belongs to another tenant
    const mediaRecord = await MediaMetadata.findOne({ fileId });
    if (!mediaRecord) {
      return res.status(404).json({
        success: false,
        message: 'Media resource not found',
      });
    }

    if (
      !req.tenant?.isSuperAdmin &&
      (!organizationId || mediaRecord.organizationId.toString() !== organizationId.toString())
    ) {
      return res.status(403).json({
        success: false,
        message: 'Tenant boundary violation: you do not own this media resource',
      });
    }

    if (process.env.IMAGEKIT_PUBLIC_KEY === 'dummy_public_key' || process.env.NODE_ENV === 'test') {
      mediaRecord.status = 'DELETED';
      mediaRecord.deletedAt = new Date();
      await mediaRecord.save();
      return res.status(200).json({ success: true, message: 'File deleted from ImageKit' });
    }

    await deleteImageKitFile(fileId);

    mediaRecord.status = 'DELETED';
    mediaRecord.deletedAt = new Date();
    await mediaRecord.save();

    return res.status(200).json({ success: true, message: 'File deleted from ImageKit' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  UPLOAD_CATEGORIES,
  upload,
  authorizeUpload,
  confirmUpload,
  getUploadAuth,
  uploadFile,
  deleteFile,
};
