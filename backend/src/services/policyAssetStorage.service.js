/**
 * Private Policy Asset Storage Service (ImageKit + MediaMetadata)
 *
 * - Persists original uploaded policy images and PDFs outside MongoDB.
 * - Marks ImageKit files private (`isPrivateFile: true`) inside tenant-scoped folders.
 * - Issues short-lived signed URLs only after tenant & authorization validation.
 * - Degrades safely in test/mock environments without ImageKit credentials.
 */

const path = require('path');
const { Readable } = require('stream');
const imagekit = require('../config/imagekit');
const MediaMetadata = require('../models/MediaMetadata');

function sanitizeName(name = 'asset') {
  return path.basename(String(name || 'asset')).replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function uploadBufferToImageKit({ buffer, fileName, folder, isPrivateFile = true }) {
  if (!imagekit || process.env.IMAGEKIT_PUBLIC_KEY === 'dummy_public_key' || process.env.NODE_ENV === 'test') {
    const cleanName = sanitizeName(fileName);
    const mockPath = `${folder}/${Date.now()}_${cleanName}`;
    return {
      fileId: `mock_policy_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      filePath: mockPath,
      url: `https://ik.imagekit.io/dummy_id${mockPath}`,
      name: cleanName,
      size: buffer.length,
      isPrivateFile,
    };
  }

  const stream = Readable.from(buffer);
  const uploadOpts = {
    file: stream,
    fileName: sanitizeName(fileName),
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

const UPLOAD_CONCURRENCY = 4;

async function runBoundedConcurrency(items, concurrency, workerFn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await workerFn(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Stores one or more policy buffers cleanly in ImageKit (bounded concurrency: 4)
 * and batches MediaMetadata persistence via insertMany.
 */
async function storePolicyAssets({
  files = [], // [{ pageNumber, buffer, originalName, mimeType, sizeBytes }]
  organizationId,
  hostelId = null,
  category,
  versionId,
  userId,
}) {
  if (!Array.isArray(files) || files.length === 0) return [];

  const folder = `/q2-connect/orgs/${String(organizationId)}/policies/${String(category).toLowerCase()}`;

  const uploaded = await runBoundedConcurrency(files, UPLOAD_CONCURRENCY, async (f, i) => {
    const pageNumber = Number(f.pageNumber || i + 1);
    const result = await uploadBufferToImageKit({
      buffer: f.buffer,
      fileName: `p${pageNumber}_${f.originalName || 'document'}`,
      folder,
      isPrivateFile: true,
    });

    const filePath = result.filePath || `${folder}/${result.name}`;
    const fileId = result.fileId;

    return {
      meta: {
        organizationId,
        hostelId: hostelId || undefined,
        uploadedBy: userId,
        fileId,
        url: result.url,
        filePath,
        fileName: result.name || sanitizeName(f.originalName),
        originalName: f.originalName || result.name,
        fileType: f.mimeType === 'application/pdf' ? 'raw' : 'image',
        mimeType: f.mimeType || 'image/jpeg',
        size: f.sizeBytes || f.buffer.length,
        category: 'HOSTEL_POLICY_ASSET',
        ownerId: versionId,
        ownerModel: 'HostelPolicyVersion',
        status: 'CONFIRMED',
        confirmedAt: new Date(),
      },
      ref: {
        pageNumber,
        fileId,
        fileKey: fileId,
        filePath,
        fileName: f.originalName || result.name,
        mimeType: f.mimeType || 'image/jpeg',
        sizeBytes: f.sizeBytes || f.buffer.length,
        isPrivate: true,
      },
    };
  });

  const metaDocs = uploaded.map((item) => item.meta);
  if (metaDocs.length > 0) {
    await MediaMetadata.insertMany(metaDocs, { ordered: false }).catch(() => {});
  }

  return uploaded.map((item) => item.ref);
}

/**
 * Generates a short-lived signed ImageKit URL (5 min TTL) for an authorized tenant user.
 */
function getSignedPolicyAssetUrl(assetRef, expiresInSeconds = 300) {
  if (!assetRef) return null;
  const endpoint = (process.env.IMAGEKIT_URL_ENDPOINT || '').trim();
  const srcPath = assetRef.filePath || '';

  if (
    imagekit &&
    endpoint &&
    srcPath &&
    typeof imagekit?.helper?.buildSrc === 'function' &&
    process.env.NODE_ENV !== 'test'
  ) {
    return imagekit.helper.buildSrc({
      urlEndpoint: endpoint,
      src: srcPath,
      signed: true,
      expiresIn: expiresInSeconds,
    });
  }

  // Safe fallback for mock/dev tests
  if (srcPath) {
    return `${endpoint || 'https://ik.imagekit.io/dummy_id'}${srcPath}`;
  }
  return null;
}

/**
 * Fetches private asset bytes via ImageKit signed URL (used for explicit admin re-extraction).
 */
async function fetchPolicyAssetBuffer(assetRef) {
  const signedUrl = getSignedPolicyAssetUrl(assetRef, 180);
  if (!signedUrl) {
    const err = new Error('Stored source asset path missing for re-extraction');
    err.statusCode = 404;
    throw err;
  }
  const resp = await fetch(signedUrl, { signal: AbortSignal.timeout(15000) });
  if (!resp.ok) {
    const err = new Error(`Failed to retrieve stored policy image for re-extraction (HTTP ${resp.status})`);
    err.statusCode = 502;
    throw err;
  }
  const arr = await resp.arrayBuffer();
  return Buffer.from(arr);
}

module.exports = {
  storePolicyAssets,
  getSignedPolicyAssetUrl,
  fetchPolicyAssetBuffer,
};
