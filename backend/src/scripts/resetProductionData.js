#!/usr/bin/env node
/**
 * Hosteliq — Controlled Production Data Reset Script (`reset-production-data`)
 *
 * Clears all testing and hostel operational data for first production launch
 * while preserving:
 *   - The uniquely identified existing Hosteliq Super Admin account (email,
 *     password hash, _id, role, isSuperAdmin, activation/status, auth/MFA fields)
 *   - Essential platform configuration (`plans`, `features`, `platformsettings`,
 *     system default `coursecatalogs`, domain `emailsuppressions`)
 *   - All MongoDB indexes, collection validators, and database infrastructure
 *   - Unrelated Redis keys and external ImageKit / Resend / Razorpay assets
 *
 * SAFETY GUARANTEES:
 *   1. DRY-RUN BY DEFAULT — zero writes to MongoDB or Redis unless `--execute` is set.
 *   2. NEVER drops the database or removes indexes/validators.
 *   3. NEVER runs `FLUSHALL` or `FLUSHDB` on Redis.
 *   4. NEVER resets, regenerates, or prints passwords, password hashes, tokens, or URIs.
 *   5. Fails closed if Super Admin cannot be uniquely identified or if unknown
 *      collections contain documents.
 *   6. Requires explicit confirmation phrase, matching `--expected-db` AND
 *      `--confirm-db`, and verified outside-repo backup before `--execute`.
 *   7. Performs comprehensive post-reset validation (including in-memory hash
 *      invariance check and index-count invariance check).
 *
 * Usage (dry-run, default — no writes):
 *   npm run reset-production-data -- --expected-db <db_name>
 *
 * Usage (explicit execute — ONLY after backup & approval):
 *   npm run reset-production-data -- \
 *     --execute \
 *     --expected-db <db_name> \
 *     --confirm-db <db_name> \
 *     --confirm-reset RESET_HOSTELIQ_PRODUCTION_DATA \
 *     --create-backup \
 *     --backup-dir <path-outside-git-repo> \
 *     --include-redis
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const dns = require('dns');
const mongoose = require('mongoose');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const DEFAULT_ENV_PATH = path.join(__dirname, '../../.env');
const CONFIRM_PHRASE = 'RESET_HOSTELIQ_PRODUCTION_DATA';

// ---------------------------------------------------------------------------
// Explicit Collection Classification Manifest
// All actual DB collections are discovered dynamically via listCollections()
// and matched against this manifest. Unknown non-empty collections fail closed.
// ---------------------------------------------------------------------------

const PRESERVE_ALL_COLLECTIONS = Object.freeze([
  'plans',
  'features',
  'platformsettings',
]);

const SELECTIVE_PRESERVE_COLLECTIONS = Object.freeze({
  users: 'Preserve uniquely identified Super Admin; delete all other users.',
  coursecatalogs: 'Preserve system defaults ({ isSystemDefault: true, organizationId: null }); delete org-custom rows.',
  emailsuppressions: 'Preserve domain sender-reputation suppressions by default (opt-in --delete-email-suppressions).',
  vouchers: 'Delete org-restricted test vouchers; preserve global vouchers by default (opt-in --purge-global-vouchers) and reset redemption count.',
  promotioncampaigns: 'Preserve global promo campaigns by default (opt-in --purge-global-promos) and reset usedCount.',
  auditlogs: 'Delete tenant audit logs (organizationId != null); preserve platform logs (organizationId == null) unless --purge-global-audit-logs.',
  mediametadatas: 'Export ImageKit inventory for review; delete tenant records (organizationId != null); preserve global records (organizationId == null).',
});

const DELETE_ALL_COLLECTIONS = Object.freeze([
  // Tenant organizations, branches & settings
  'organizations',
  'hostels',
  'memberships',
  'organizationfeatures',
  'settings',
  // Billing, SaaS & financial records
  'subscriptions',
  'payments',
  'paymentattempts',
  'refunds',
  'invoices',
  'invoicesequences',
  'ledgerentries',
  'voucherredemptions',
  'voucherreservations',
  // Residents & hostel operations
  'students',
  'studentroomhistories',
  'rooms',
  'fees',
  'feepayments',
  'securitydeposits',
  'expenses',
  'attendances',
  'messrequests',
  'menuratings',
  'laundryslots',
  'complaints',
  'suggestions',
  'notifications',
  // Registration forms & policy documents/acceptances
  'registrationforms',
  'customizationrequests',
  'hostelpolicydocuments',
  'hostelpolicyversions',
  'hostelpolicyacceptances',
  // Support & public enquiries
  'supporttickets',
  'supportticketmessages',
  'enquiries',
  // Auth sessions, OTPs, logs & telemetry
  'adminotps',
  'authsessions',
  'impersonationsessions',
  'emaillogs',
  'webhookevents',
  'featureusageevents',
  'featureusagedailies',
  // Raw MongoDB scheduler locks
  'distributed_cron_locks',
]);

// Known Hosteliq Redis cache key patterns and exact keys (NO FLUSHALL/FLUSHDB!)
const REDIS_CACHE_SCAN_PATTERNS = Object.freeze([
  'policy:meta:*',
  'plan:entitlements:*',
  'regform:effective:*',
  'org:branch:cfg:*',
]);

const REDIS_EXACT_CACHE_KEYS = Object.freeze([
  'public:dir:eligible_orgs:v1',
  'public:dir:facets:v1',
  'public:dir:sitemap:xml:v1',
  'plan:catalog:public:v1',
]);

const BULLMQ_QUEUE_NAMES = Object.freeze([
  'email-queue',
  'scheduled-queue',
]);

// External asset references to inventory (never auto-deleted from ImageKit)
const EXTERNAL_ASSET_PROJECTIONS = Object.freeze({
  mediametadatas: {
    fileId: 1, filePath: 1, fileName: 1, url: 1, category: 1,
    ownerModel: 1, ownerId: 1, organizationId: 1, hostelId: 1, status: 1,
  },
  organizations: {
    slug: 1, name: 1,
    logo: 1, logoFileId: 1,
    coverImage: 1, coverImageFileId: 1,
    aboutImage: 1, aboutImageFileId: 1, aboutVideoUrl: 1,
    amenitiesBgImage: 1, amenitiesBgImageFileId: 1,
    locationMapImage: 1, locationMapImageFileId: 1,
    aadhaarDocument: 1,
    'accommodationCards.imageUrl': 1, 'accommodationCards.imageFileId': 1,
    'galleryImages.url': 1, 'galleryImages.fileId': 1,
  },
  hostels: { organizationId: 1, code: 1, name: 1, logo: 1 },
  students: {
    organizationId: 1, hostelId: 1, profilePhoto: 1, profilePhotoFileId: 1,
    'customFieldFiles.fileId': 1, 'customFieldFiles.filePath': 1,
    'customFieldFiles.fileName': 1, 'customFieldFiles.url': 1,
  },
  users: { role: 1, 'registrationDetails.picture': 1 },
  messrequests: { organizationId: 1, hostelId: 1, documentUrl: 1, documentName: 1, documentFileId: 1 },
  complaints: {
    organizationId: 1, hostelId: 1,
    'attachments.mediaId': 1, 'attachments.fileId': 1,
    'attachments.filePath': 1, 'attachments.fileName': 1,
  },
  hostelpolicyversions: {
    organizationId: 1, hostelId: 1, documentId: 1, versionNumber: 1,
    originalAssetReferences: 1, 'file.fileUrl': 1, 'file.fileKey': 1, 'file.originalFileName': 1,
  },
  supporttickets: {
    organizationId: 1, hostelId: 1, ticketNumber: 1,
    'attachments.mediaId': 1, 'attachments.fileId': 1,
    'attachments.filePath': 1, 'attachments.fileName': 1, 'attachments.isPrivate': 1,
  },
  supportticketmessages: {
    organizationId: 1, ticketId: 1,
    'attachments.mediaId': 1, 'attachments.fileId': 1,
    'attachments.filePath': 1, 'attachments.fileName': 1, 'attachments.isPrivate': 1,
  },
  feepayments: { organizationId: 1, hostelId: 1, receiptUrl: 1 },
  expenses: { organizationId: 1, hostelId: 1, receiptUrl: 1 },
  invoices: { organizationId: 1, hostelId: 1, invoiceNumber: 1, pdfUrl: 1 },
});

// ---------------------------------------------------------------------------
// Utility & Safety Helpers
// ---------------------------------------------------------------------------

function parseArgs(argv = process.argv.slice(2)) {
  const args = {
    execute: false,
    expectedDb: process.env.EXPECTED_DB_NAME || '',
    confirmDb: process.env.CONFIRM_DB_NAME || '',
    confirmReset: process.env.CONFIRM_RESET || '',
    superAdminEmail: process.env.SUPER_ADMIN_EMAIL || '',
    createBackup: false,
    backupDir: '',
    backupConfirmedPath: '',
    includeRedis: false,
    skipRedis: false,
    purgeGlobalVouchers: false,
    purgeGlobalPromos: false,
    purgeGlobalAuditLogs: false,
    deleteEmailSuppressions: false,
    keepTokenVersion: false,
    allowUnknownCollections: false,
    reportJsonPath: '',
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const next = () => (i + 1 < argv.length ? argv[++i] : '');
    switch (token) {
      case '--execute': args.execute = true; break;
      case '--dry-run': args.execute = false; break;
      case '--expected-db': args.expectedDb = next(); break;
      case '--confirm-db': args.confirmDb = next(); break;
      case '--confirm-reset': args.confirmReset = next(); break;
      case '--super-admin-email': args.superAdminEmail = next(); break;
      case '--create-backup': args.createBackup = true; break;
      case '--backup-dir': args.backupDir = next(); break;
      case '--backup-confirmed-path': args.backupConfirmedPath = next(); break;
      case '--include-redis': args.includeRedis = true; break;
      case '--skip-redis': args.skipRedis = true; break;
      case '--purge-global-vouchers': args.purgeGlobalVouchers = true; break;
      case '--purge-global-promos': args.purgeGlobalPromos = true; break;
      case '--purge-global-audit-logs': args.purgeGlobalAuditLogs = true; break;
      case '--delete-email-suppressions': args.deleteEmailSuppressions = true; break;
      case '--keep-token-version': args.keepTokenVersion = true; break;
      case '--allow-unknown-collections': args.allowUnknownCollections = true; break;
      case '--report-json': args.reportJsonPath = next(); break;
      case '-h':
      case '--help': args.help = true; break;
      default:
        throw new Error(`Unknown CLI argument: ${token}`);
    }
  }

  return args;
}

function getHelpText() {
  return [
    'Hosteliq Controlled Production Reset (`reset-production-data`)',
    '',
    'Default mode is DRY-RUN (zero writes to MongoDB or Redis).',
    '',
    'Options:',
    '  --dry-run                       Read-only inspection & manifests (default)',
    '  --execute                       Execute destructive reset (requires all guards below)',
    '  --expected-db <name>            Expected database name (or EXPECTED_DB_NAME env)',
    '  --confirm-db <name>             Second explicit DB confirmation (required for --execute)',
    `  --confirm-reset <phrase>        Must equal ${CONFIRM_PHRASE} for --execute`,
    '  --super-admin-email <email>     Explicitly verify/disambiguate target Super Admin',
    '  --create-backup                 Create & verify EJSON + index backup outside Git repo',
    '  --backup-dir <dir>              Backup destination (must be outside Git repo)',
    '  --backup-confirmed-path <dir>   Existing verified outside-repo backup directory',
    '  --include-redis                 Inspect (dry-run) or clean (execute) Hosteliq Redis/BullMQ keys',
    '  --skip-redis                    Skip Redis inspection/cleanup entirely',
    '  --purge-global-vouchers         Also delete non-restricted global vouchers',
    '  --purge-global-promos           Also delete global promotion campaigns',
    '  --purge-global-audit-logs       Also delete audit logs where organizationId is null',
    '  --delete-email-suppressions     Also delete Resend bounce/complaint suppressions',
    '  --keep-token-version            Do not increment Super Admin tokenVersion',
    '  --allow-unknown-collections     Permit reset while leaving unknown collections untouched',
    '  --report-json <path>            Write redacted summary JSON (must be outside Git repo)',
  ].join('\n');
}

/**
 * Returns non-secret MongoDB URI diagnostics. NEVER returns credentials or raw URI.
 */
function sanitizeUriForDisplay(rawUri) {
  if (!rawUri || typeof rawUri !== 'string') {
    return { scheme: 'unknown', host: '(missing)', databaseName: null, isAtlasLike: false };
  }
  try {
    const trimmed = rawUri.trim();
    const isSrv = trimmed.startsWith('mongodb+srv://');
    const scheme = isSrv ? 'mongodb+srv' : trimmed.startsWith('mongodb://') ? 'mongodb' : 'invalid';
    const pseudo = trimmed.replace(/^mongodb(\+srv)?:\/\//, 'https://');
    const parsed = new URL(pseudo);
    const dbName = (parsed.pathname || '').replace(/^\//, '').split('/')[0].split('?')[0].trim() || null;
    const host = parsed.host || '(unknown)';
    return {
      scheme,
      host,
      databaseName: dbName,
      isAtlasLike: isSrv || host.toLowerCase().includes('mongodb.net'),
    };
  } catch {
    return { scheme: 'unparseable', host: '(redacted)', databaseName: null, isAtlasLike: false };
  }
}

function isPathInsideDir(targetPath, parentDir) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedParent = path.resolve(parentDir);
  const rel = path.relative(resolvedParent, resolvedTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function assertOutsideRepo(targetPath, label) {
  if (!targetPath) {
    throw new Error(`${label} is required.`);
  }
  if (isPathInsideDir(targetPath, REPO_ROOT)) {
    throw new Error(`${label} must be OUTSIDE the Git repository (${REPO_ROOT}). Received: ${path.resolve(targetPath)}`);
  }
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256Text(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

function formatTimestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function redactErrorMessage(err) {
  const msg = String(err && err.message ? err.message : err);
  return msg
    .replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, '[REDACTED_MONGODB_URI]')
    .replace(/rediss?:\/\/[^\s'"]+/gi, '[REDACTED_REDIS_URI]');
}

// ---------------------------------------------------------------------------
// Collection Classification & Super Admin Identification
// ---------------------------------------------------------------------------

function classifyCollections(collectionNames) {
  const preserveAll = [];
  const selectivePreserve = [];
  const deleteAll = [];
  const unknown = [];

  const preserveSet = new Set(PRESERVE_ALL_COLLECTIONS);
  const deleteSet = new Set(DELETE_ALL_COLLECTIONS);

  for (const name of [...collectionNames].sort()) {
    if (name.startsWith('system.')) continue;
    if (preserveSet.has(name)) {
      preserveAll.push(name);
    } else if (Object.prototype.hasOwnProperty.call(SELECTIVE_PRESERVE_COLLECTIONS, name)) {
      selectivePreserve.push(name);
    } else if (deleteSet.has(name)) {
      deleteAll.push(name);
    } else {
      unknown.push(name);
    }
  }

  return { preserveAll, selectivePreserve, deleteAll, unknown };
}

/**
 * Uniquely identifies the platform-level Super Admin account without ever
 * exposing password hashes or secrets. Fails closed on 0, ambiguous (>1), or
 * half-flagged accounts.
 */
async function identifySuperAdmin(db, explicitEmail = '') {
  const usersColl = db.collection('users');
  const candidates = await usersColl
    .find(
      { $or: [{ role: 'super_admin' }, { isSuperAdmin: true }] },
      {
        projection: {
          _id: 1,
          name: 1,
          email: 1,
          username: 1,
          usernameLower: 1,
          role: 1,
          isSuperAdmin: 1,
          isActive: 1,
          status: 1,
          authProvider: 1,
          googleId: 1,
          mustChangePassword: 1,
          tokenVersion: 1,
          activeOrganizationId: 1,
          activeHostelId: 1,
          hostels: 1,
          failedLoginAttempts: 1,
          lockUntil: 1,
          password: 1,
          mfaEnabled: 1,
          mfaSecret: 1,
          twoFactorEnabled: 1,
        },
      }
    )
    .toArray();

  if (candidates.length === 0) {
    throw new Error('SUPER_ADMIN_NOT_FOUND: No Super Admin account (role: "super_admin" or isSuperAdmin: true) found. Aborting reset.');
  }

  const normalizedFilter = explicitEmail ? explicitEmail.trim().toLowerCase() : '';
  let matched = candidates;
  if (normalizedFilter) {
    matched = candidates.filter((u) => String(u.email || '').trim().toLowerCase() === normalizedFilter);
    if (matched.length === 0) {
      throw new Error(`SUPER_ADMIN_EMAIL_MISMATCH: Provided email "${normalizedFilter}" did not match any Super Admin candidate (${candidates.length} candidate(s) exist). Aborting reset.`);
    }
  }

  if (matched.length !== 1) {
    const candidateEmails = matched.map((u) => u.email || String(u._id)).join(', ');
    throw new Error(`SUPER_ADMIN_AMBIGUOUS: Found ${matched.length} Super Admin candidates (${candidateEmails}). Re-run with --super-admin-email <email> to uniquely identify the intended account. Aborting reset.`);
  }

  const account = matched[0];
  if (account.role !== 'super_admin' || account.isSuperAdmin !== true) {
    throw new Error(
      `SUPER_ADMIN_FLAGS_INCOMPLETE: Candidate account "${account.email || account._id}" has role="${account.role}" and isSuperAdmin=${String(account.isSuperAdmin)}. Both role="super_admin" and isSuperAdmin=true are required. Aborting reset.`
    );
  }

  const hasPasswordHash = typeof account.password === 'string' && account.password.length >= 20;
  const hasGoogleAuth = Boolean(account.googleId);
  if (!hasPasswordHash && !hasGoogleAuth) {
    throw new Error(`SUPER_ADMIN_NO_AUTH_METHOD: Account "${account.email}" has neither a valid password hash nor googleId. Aborting reset.`);
  }

  // Return safe summary + in-memory integrity snapshot (NEVER log passwordHashDigest or password!)
  return {
    _id: account._id,
    idString: String(account._id),
    name: account.name || '',
    email: account.email || '',
    username: account.username || null,
    role: account.role,
    isSuperAdmin: account.isSuperAdmin,
    isActive: account.isActive,
    status: account.status || null,
    authProvider: account.authProvider || 'local',
    hasGoogleId: hasGoogleAuth,
    hasPasswordHash,
    mustChangePassword: Boolean(account.mustChangePassword),
    tokenVersion: Number(account.tokenVersion || 0),
    activeOrganizationId: account.activeOrganizationId ? String(account.activeOrganizationId) : null,
    activeHostelId: account.activeHostelId ? String(account.activeHostelId) : null,
    hostelsCount: Array.isArray(account.hostels) ? account.hostels.length : 0,
    failedLoginAttempts: Number(account.failedLoginAttempts || 0),
    isLocked: Boolean(account.lockUntil && new Date(account.lockUntil).getTime() > Date.now()),
    hasMfaFields: Boolean(account.mfaEnabled || account.mfaSecret || account.twoFactorEnabled),
    _integrity: {
      passwordHashDigest: hasPasswordHash ? sha256Text(account.password) : null,
      googleIdDigest: hasGoogleAuth ? sha256Text(account.googleId) : null,
      mfaSecretDigest: account.mfaSecret ? sha256Text(String(account.mfaSecret)) : null,
      mfaEnabled: Boolean(account.mfaEnabled),
      twoFactorEnabled: Boolean(account.twoFactorEnabled),
    },
  };
}

// ---------------------------------------------------------------------------
// Selective Filter Definitions
// ---------------------------------------------------------------------------

function buildSelectiveFilters(superAdminId, options) {
  return {
    users: {
      preserveFilter: { _id: superAdminId },
      deleteFilter: { _id: { $ne: superAdminId } },
    },
    coursecatalogs: {
      preserveFilter: { isSystemDefault: true, organizationId: null },
      deleteFilter: { $nor: [{ isSystemDefault: true, organizationId: null }] },
    },
    emailsuppressions: options.deleteEmailSuppressions
      ? { preserveFilter: { _id: null }, deleteFilter: {} }
      : { preserveFilter: {}, deleteFilter: { _id: null } },
    vouchers: options.purgeGlobalVouchers
      ? { preserveFilter: { _id: null }, deleteFilter: {} }
      : {
          preserveFilter: {
            scope: { $ne: 'ORGANIZATION' },
            'restrictedToOrgIds.0': { $exists: false },
          },
          deleteFilter: {
            $or: [
              { scope: 'ORGANIZATION' },
              { 'restrictedToOrgIds.0': { $exists: true } },
            ],
          },
        },
    promotioncampaigns: options.purgeGlobalPromos
      ? { preserveFilter: { _id: null }, deleteFilter: {} }
      : { preserveFilter: {}, deleteFilter: { _id: null } },
    auditlogs: options.purgeGlobalAuditLogs
      ? { preserveFilter: { _id: null }, deleteFilter: {} }
      : {
          preserveFilter: { organizationId: null },
          deleteFilter: { organizationId: { $ne: null } },
        },
    mediametadatas: {
      preserveFilter: { organizationId: null },
      deleteFilter: { organizationId: { $ne: null } },
    },
  };
}

// ---------------------------------------------------------------------------
// Backup Creation & Verification (Node/Mongoose EJSON + Indexes + SHA-256)
// ---------------------------------------------------------------------------

function hasNonEmptyAssetData(doc) {
  for (const [key, value] of Object.entries(doc)) {
    if (key === '_id' || key === 'organizationId' || key === 'hostelId' || key === 'role' || key === 'slug' || key === 'name' || key === 'code' || key === 'ticketNumber' || key === 'invoiceNumber' || key === 'documentId' || key === 'versionNumber' || key === 'ticketId') {
      continue;
    }
    if (Array.isArray(value) && value.length > 0) return true;
    if (typeof value === 'string' && value.trim().length > 0) return true;
    if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0) return true;
  }
  return false;
}

async function buildExternalAssetInventory(db, existingCollectionNames) {
  const inventory = {};
  let totalFlaggedDocs = 0;

  for (const [collName, projection] of Object.entries(EXTERNAL_ASSET_PROJECTIONS)) {
    if (!existingCollectionNames.includes(collName)) continue;
    const docs = await db.collection(collName).find({}, { projection }).toArray();
    const flagged = docs.filter((doc) => {
      if (collName === 'mediametadatas') return true;
      return hasNonEmptyAssetData(doc);
    });
    if (flagged.length > 0) {
      inventory[collName] = flagged.map((doc) => JSON.parse(mongoose.mongo.BSON.EJSON.stringify(doc)));
      totalFlaggedDocs += flagged.length;
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    note: 'Review externally hosted ImageKit/file assets separately. This reset script does NOT delete files from ImageKit.',
    totalFlaggedDocs,
    collections: inventory,
  };
}

async function createAndVerifyBackup(db, collectionNames, backupDir, dbName) {
  assertOutsideRepo(backupDir, '--backup-dir');

  const resolvedDir = path.resolve(backupDir);
  if (fs.existsSync(resolvedDir) && fs.readdirSync(resolvedDir).length > 0) {
    throw new Error(`BACKUP_DIR_NOT_EMPTY: Backup directory already contains files: ${resolvedDir}`);
  }
  fs.mkdirSync(resolvedDir, { recursive: true, mode: 0o700 });

  const { EJSON } = mongoose.mongo.BSON;
  const collectionsMeta = {};

  for (const collName of [...collectionNames].sort()) {
    if (collName.startsWith('system.')) continue;
    const coll = db.collection(collName);
    const docs = await coll.find({}).toArray();
    const indexes = await coll.indexes();

    const dataFile = `${collName}.ejson.json`;
    const indexesFile = `${collName}.indexes.json`;

    const serializedDocs = EJSON.stringify(docs, { relaxed: false });
    const serializedIndexes = JSON.stringify(indexes, null, 2);

    const dataBuf = Buffer.from(serializedDocs, 'utf8');
    const idxBuf = Buffer.from(serializedIndexes, 'utf8');

    fs.writeFileSync(path.join(resolvedDir, dataFile), dataBuf, { mode: 0o600 });
    fs.writeFileSync(path.join(resolvedDir, indexesFile), idxBuf, { mode: 0o600 });

    // Immediate read-back verification
    const readBackData = fs.readFileSync(path.join(resolvedDir, dataFile));
    const readBackIdx = fs.readFileSync(path.join(resolvedDir, indexesFile));
    const dataSha = sha256Buffer(readBackData);
    const idxSha = sha256Buffer(readBackIdx);
    const parsedDocs = EJSON.parse(readBackData.toString('utf8'), { relaxed: false });
    if (!Array.isArray(parsedDocs) || parsedDocs.length !== docs.length) {
      throw new Error(`BACKUP_VERIFY_FAILED: Document count mismatch in backup for collection "${collName}".`);
    }

    collectionsMeta[collName] = {
      documentCount: docs.length,
      indexCount: indexes.length,
      dataFile,
      dataBytes: readBackData.length,
      dataSha256: dataSha,
      indexesFile,
      indexesBytes: readBackIdx.length,
      indexesSha256: idxSha,
    };
  }

  const assetInventory = await buildExternalAssetInventory(db, collectionNames);
  const assetsFile = 'external-assets-review.json';
  const assetsBuf = Buffer.from(JSON.stringify(assetInventory, null, 2), 'utf8');
  fs.writeFileSync(path.join(resolvedDir, assetsFile), assetsBuf, { mode: 0o600 });

  const manifest = {
    formatVersion: 1,
    createdAt: new Date().toISOString(),
    databaseName: dbName,
    collectionCount: Object.keys(collectionsMeta).length,
    totalDocuments: Object.values(collectionsMeta).reduce((sum, c) => sum + c.documentCount, 0),
    assetsFile,
    assetsSha256: sha256Buffer(assetsBuf),
    flaggedExternalAssetDocs: assetInventory.totalFlaggedDocs,
    collections: collectionsMeta,
  };

  fs.writeFileSync(path.join(resolvedDir, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  return { backupDir: resolvedDir, manifest };
}

function verifyBackupDirectory(backupDir, expectedDbName) {
  assertOutsideRepo(backupDir, '--backup-confirmed-path');
  const resolvedDir = path.resolve(backupDir);
  const manifestPath = path.join(resolvedDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`BACKUP_MANIFEST_MISSING: Could not find ${manifestPath}`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (!manifest || !manifest.collections || typeof manifest.collections !== 'object') {
    throw new Error('BACKUP_MANIFEST_INVALID: manifest.json missing collections map.');
  }
  if (expectedDbName && manifest.databaseName && manifest.databaseName !== expectedDbName) {
    throw new Error(`BACKUP_DB_MISMATCH: Backup database "${manifest.databaseName}" does not match target "${expectedDbName}".`);
  }

  for (const [collName, meta] of Object.entries(manifest.collections)) {
    const dataPath = path.join(resolvedDir, meta.dataFile);
    const idxPath = path.join(resolvedDir, meta.indexesFile);
    if (!fs.existsSync(dataPath) || !fs.existsSync(idxPath)) {
      throw new Error(`BACKUP_FILE_MISSING: Missing backup file(s) for collection "${collName}".`);
    }
    const dataSha = sha256Buffer(fs.readFileSync(dataPath));
    const idxSha = sha256Buffer(fs.readFileSync(idxPath));
    if (dataSha !== meta.dataSha256) {
      throw new Error(`BACKUP_CHECKSUM_MISMATCH: Data checksum failed for "${collName}".`);
    }
    if (idxSha !== meta.indexesSha256) {
      throw new Error(`BACKUP_CHECKSUM_MISMATCH: Index checksum failed for "${collName}".`);
    }
  }

  return { backupDir: resolvedDir, manifest };
}

// ---------------------------------------------------------------------------
// Redis & BullMQ Selective Inspection & Cleanup (NO FLUSHALL / NO FLUSHDB)
// ---------------------------------------------------------------------------

async function scanKeysByPattern(redisClient, pattern, maxIterations = 200) {
  const found = [];
  let cursor = '0';
  let iterations = 0;
  do {
    const [nextCursor, batch] = await redisClient.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
    cursor = nextCursor;
    if (Array.isArray(batch)) found.push(...batch);
    iterations++;
  } while (cursor !== '0' && iterations < maxIterations);
  return [...new Set(found)];
}

async function inspectOrCleanRedis({ execute, redisClientFactory, queueFactory, logger }) {
  const summary = {
    configured: false,
    reachable: false,
    skippedReason: null,
    cacheKeysFound: [],
    cacheKeysDeleted: 0,
    queues: {},
    warning: null,
  };

  const hasRedisConfig = Boolean(redisClientFactory || (process.env.REDIS_URL || '').trim() || (process.env.REDIS_HOST || '').trim());
  if (!hasRedisConfig) {
    summary.skippedReason = 'REDIS_NOT_CONFIGURED';
    return summary;
  }

  summary.configured = true;
  let client = null;
  const openQueues = [];

  try {
    if (redisClientFactory) {
      client = await redisClientFactory();
    } else {
      const Redis = require('ioredis');
      const { getRedisOptions } = require('../config/redis');
      const { redisUrl, baseOptions } = getRedisOptions();
      const opts = {
        ...baseOptions,
        maxRetriesPerRequest: 2,
        retryStrategy: () => null,
        connectTimeout: 5000,
      };
      client = redisUrl
        ? new Redis(redisUrl, opts)
        : new Redis({
            host: process.env.REDIS_HOST || '127.0.0.1',
            port: parseInt(process.env.REDIS_PORT || '6379', 10),
            password: process.env.REDIS_PASSWORD || undefined,
            ...opts,
          });
      client.on('error', () => {});
    }

    await client.ping();
    summary.reachable = true;

    // 1. Deterministic Hosteliq cache keys & scoped prefixes (NEVER FLUSHALL/FLUSHDB)
    const keysToCheck = new Set();
    for (const pattern of REDIS_CACHE_SCAN_PATTERNS) {
      const matched = await scanKeysByPattern(client, pattern);
      for (const k of matched) keysToCheck.add(k);
    }
    for (const exactKey of REDIS_EXACT_CACHE_KEYS) {
      const exists = await client.exists(exactKey);
      if (exists) keysToCheck.add(exactKey);
    }
    summary.cacheKeysFound = [...keysToCheck].sort();

    if (execute && summary.cacheKeysFound.length > 0) {
      if (typeof client.unlink === 'function') {
        summary.cacheKeysDeleted = await client.unlink(...summary.cacheKeysFound);
      } else {
        summary.cacheKeysDeleted = await client.del(...summary.cacheKeysFound);
      }
    }

    // 2. BullMQ Queues
    const QueueCtor = queueFactory
      ? null
      : require('bullmq').Queue;

    for (const queueName of BULLMQ_QUEUE_NAMES) {
      const queue = queueFactory
        ? await queueFactory(queueName, client)
        : new QueueCtor(queueName, { connection: client });
      openQueues.push(queue);

      const counts = await queue.getJobCounts('wait', 'active', 'delayed', 'paused', 'prioritized', 'completed', 'failed');
      const queueReport = {
        before: counts,
        pausedForReset: false,
        drained: false,
        cleanedCompleted: 0,
        cleanedFailed: 0,
        cleanedDelayed: 0,
        cleanedPaused: 0,
        after: counts,
        schedulersCount: 0,
      };

      if (typeof queue.getJobSchedulers === 'function') {
        try {
          const schedulers = await queue.getJobSchedulers();
          queueReport.schedulersCount = Array.isArray(schedulers) ? schedulers.length : 0;
        } catch {
          // Optional API across BullMQ versions
        }
      }

      if (execute) {
        if ((counts.active || 0) > 0) {
          summary.warning = `Queue "${queueName}" has ${counts.active} active job(s). Stop workers before running cleanup to avoid processing stale jobs.`;
        }
        await queue.pause();
        queueReport.pausedForReset = true;

        await queue.drain(true);
        queueReport.drained = true;

        const cleanedCompleted = await queue.clean(0, 10000, 'completed');
        const cleanedFailed = await queue.clean(0, 10000, 'failed');
        const cleanedDelayed = await queue.clean(0, 10000, 'delayed');
        const cleanedPaused = await queue.clean(0, 10000, 'paused');

        queueReport.cleanedCompleted = Array.isArray(cleanedCompleted) ? cleanedCompleted.length : 0;
        queueReport.cleanedFailed = Array.isArray(cleanedFailed) ? cleanedFailed.length : 0;
        queueReport.cleanedDelayed = Array.isArray(cleanedDelayed) ? cleanedDelayed.length : 0;
        queueReport.cleanedPaused = Array.isArray(cleanedPaused) ? cleanedPaused.length : 0;

        queueReport.after = await queue.getJobCounts('wait', 'active', 'delayed', 'paused', 'prioritized', 'completed', 'failed');
      }

      summary.queues[queueName] = queueReport;
    }
  } catch (err) {
    summary.warning = `Redis inspection/cleanup warning: ${redactErrorMessage(err)}`;
    if (logger && typeof logger.warn === 'function') {
      logger.warn(`⚠️ ${summary.warning}`);
    }
  } finally {
    for (const q of openQueues) {
      if (q && typeof q.close === 'function') {
        try { await q.close(); } catch { /* ignore */ }
      }
    }
    if (client && !redisClientFactory) {
      try { await client.quit(); } catch { try { client.disconnect(); } catch { /* ignore */ } }
    }
  }

  return summary;
}

// ---------------------------------------------------------------------------
// Core Production Reset Orchestrator
// ---------------------------------------------------------------------------

async function runProductionReset(options = {}) {
  const logger = options.logger || console;
  const execute = Boolean(options.execute);
  const mongoUri = options.mongoUri || process.env.MONGODB_URI || '';
  const expectedDb = String(options.expectedDb || '').trim();
  const confirmDb = String(options.confirmDb || '').trim();
  const confirmReset = String(options.confirmReset || '').trim();
  const useExternalConnection = Boolean(options.db);

  // Pre-connection validation
  if (!useExternalConnection && !mongoUri.trim()) {
    throw new Error('MONGODB_URI_MISSING: MONGODB_URI environment variable is required.');
  }
  if (!expectedDb) {
    throw new Error('EXPECTED_DB_MISSING: Specify --expected-db <dbName> (or EXPECTED_DB_NAME env).');
  }
  if (options.reportJsonPath) {
    assertOutsideRepo(options.reportJsonPath, '--report-json');
  }

  if (execute) {
    if (!confirmDb) {
      throw new Error('CONFIRM_DB_MISSING: --confirm-db <dbName> is required when using --execute.');
    }
    if (confirmDb !== expectedDb) {
      throw new Error(`CONFIRM_DB_MISMATCH: --confirm-db ("${confirmDb}") does not match --expected-db ("${expectedDb}").`);
    }
    if (confirmReset !== CONFIRM_PHRASE) {
      throw new Error(`CONFIRM_RESET_INVALID: --confirm-reset must equal "${CONFIRM_PHRASE}".`);
    }
    if (!options.createBackup && !options.backupConfirmedPath) {
      throw new Error('BACKUP_REQUIRED: --execute requires either --create-backup (with outside-repo --backup-dir) or --backup-confirmed-path <dir>.');
    }
    if (options.backupDir) {
      assertOutsideRepo(options.backupDir, '--backup-dir');
    }
    if (options.backupConfirmedPath) {
      assertOutsideRepo(options.backupConfirmedPath, '--backup-confirmed-path');
    }
  }

  const uriInfo = useExternalConnection
    ? { scheme: 'injected', host: '(injected-db)', databaseName: expectedDb, isAtlasLike: false }
    : sanitizeUriForDisplay(mongoUri);

  let managedConnection = null;
  let db = options.db || null;

  try {
    if (!db) {
      if (uriInfo.scheme === 'mongodb+srv') {
        try { dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']); } catch { /* ignore */ }
      }
      managedConnection = await mongoose.createConnection(mongoUri, {
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
        autoIndex: false,
        autoCreate: false,
      }).asPromise();
      db = managedConnection.db;
    }

    const actualDbName = db.databaseName;
    if (actualDbName !== expectedDb) {
      throw new Error(`TARGET_DB_MISMATCH: Connected database "${actualDbName}" does not match expected "${expectedDb}". Aborting.`);
    }

    logger.log('================================================================');
    logger.log(`Hosteliq Production Data Reset — Mode: ${execute ? 'EXECUTE (DESTRUCTIVE)' : 'DRY-RUN (READ-ONLY)'}`);
    logger.log(`Environment : NODE_ENV=${process.env.NODE_ENV || '(unset)'}`);
    logger.log(`Cluster Host: ${uriInfo.host} (${uriInfo.scheme})`);
    logger.log(`Database    : ${actualDbName}`);
    logger.log('================================================================');

    // 1. Dynamically discover all collections & index counts
    const rawCollections = await db.listCollections({}, { nameOnly: true }).toArray();
    const collectionNames = rawCollections.map((c) => c.name).filter((n) => !n.startsWith('system.')).sort();
    const classification = classifyCollections(collectionNames);

    const preIndexCounts = {};
    const preDocCounts = {};
    for (const collName of collectionNames) {
      preDocCounts[collName] = await db.collection(collName).countDocuments();
      preIndexCounts[collName] = (await db.collection(collName).indexes()).length;
    }

    // 2. Safety check on unknown collections
    const nonEmptyUnknown = classification.unknown.filter((name) => preDocCounts[name] > 0);
    if (execute && nonEmptyUnknown.length > 0 && !options.allowUnknownCollections) {
      throw new Error(
        `UNKNOWN_COLLECTIONS_PRESENT: Refusing to execute while unclassified non-empty collections exist: ${nonEmptyUnknown.join(', ')}. Review and re-run with --allow-unknown-collections to leave them untouched.`
      );
    }

    // 3. Uniquely identify Super Admin BEFORE any backup/delete decision
    const superAdmin = await identifySuperAdmin(db, options.superAdminEmail);
    const selectiveFilters = buildSelectiveFilters(superAdmin._id, options);

    // 4. Build Preservation & Deletion Manifests
    const preservationManifest = {};
    const deletionManifest = {};

    for (const name of classification.preserveAll) {
      preservationManifest[name] = {
        rule: 'PRESERVE_ALL',
        count: preDocCounts[name],
        indexCount: preIndexCounts[name],
      };
    }

    for (const name of classification.selectivePreserve) {
      const { preserveFilter, deleteFilter } = selectiveFilters[name];
      const preserveCount = await db.collection(name).countDocuments(preserveFilter);
      const deleteCount = await db.collection(name).countDocuments(deleteFilter);
      preservationManifest[name] = {
        rule: 'SELECTIVE_PRESERVE',
        count: preserveCount,
        note: SELECTIVE_PRESERVE_COLLECTIONS[name],
      };
      deletionManifest[name] = {
        rule: 'SELECTIVE_DELETE',
        count: deleteCount,
        note: SELECTIVE_PRESERVE_COLLECTIONS[name],
      };
    }

    for (const name of classification.deleteAll) {
      deletionManifest[name] = {
        rule: 'DELETE_ALL',
        count: preDocCounts[name],
        indexCount: preIndexCounts[name],
      };
    }

    const unknownSummary = {};
    for (const name of classification.unknown) {
      const sample = preDocCounts[name] > 0 ? await db.collection(name).findOne({}, { sort: { _id: -1 } }) : null;
      unknownSummary[name] = {
        count: preDocCounts[name],
        indexCount: preIndexCounts[name],
        sampleKeys: sample ? Object.keys(sample).sort() : [],
        action: 'PRESERVE_UNTOUCHED',
      };
    }

    // 5. External asset inventory count (read-only)
    const assetInventorySummary = await buildExternalAssetInventory(db, collectionNames);

    // 6. Redis inspection (read-only in dry-run)
    const redisSummary = options.skipRedis
      ? { configured: false, reachable: false, skippedReason: 'SKIPPED_BY_FLAG', cacheKeysFound: [], cacheKeysDeleted: 0, queues: {} }
      : await inspectOrCleanRedis({
          execute: false, // Always read-only pre-flight first!
          redisClientFactory: options.redisClientFactory,
          queueFactory: options.queueFactory,
          logger,
        });

    const summary = {
      mode: execute ? 'EXECUTE' : 'DRY_RUN',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || '(unset)',
      host: uriInfo.host,
      databaseName: actualDbName,
      totalCollectionsDiscovered: collectionNames.length,
      superAdmin: {
        id: superAdmin.idString,
        email: superAdmin.email,
        username: superAdmin.username,
        role: superAdmin.role,
        isSuperAdmin: superAdmin.isSuperAdmin,
        isActive: superAdmin.isActive,
        status: superAdmin.status,
        authProvider: superAdmin.authProvider,
        hasPasswordHash: superAdmin.hasPasswordHash,
        hasGoogleId: superAdmin.hasGoogleId,
        hasMfaFields: superAdmin.hasMfaFields,
        danglingRefsToClear: {
          activeOrganizationId: Boolean(superAdmin.activeOrganizationId),
          activeHostelId: Boolean(superAdmin.activeHostelId),
          hostelsCount: superAdmin.hostelsCount,
          failedLoginAttempts: superAdmin.failedLoginAttempts,
          isLocked: superAdmin.isLocked,
        },
      },
      preservationManifest,
      deletionManifest,
      unknownCollections: unknownSummary,
      flaggedExternalAssetDocs: assetInventorySummary.totalFlaggedDocs,
      flaggedExternalAssetsByCollection: Object.fromEntries(
        Object.entries(assetInventorySummary.collections).map(([k, v]) => [k, v.length])
      ),
      redis: redisSummary,
      backup: null,
      deletedCounts: {},
      postResetValidation: null,
    };

    // DRY-RUN exits cleanly here — ZERO writes!
    if (!execute) {
      if (options.reportJsonPath) {
        fs.mkdirSync(path.dirname(path.resolve(options.reportJsonPath)), { recursive: true });
        fs.writeFileSync(path.resolve(options.reportJsonPath), JSON.stringify(summary, null, 2), { mode: 0o600 });
      }
      printSummary(summary, logger);
      return summary;
    }

    // 7. Backup verification / creation BEFORE any delete
    if (options.createBackup) {
      const targetDir = options.backupDir || path.join(os.homedir(), 'hosteliq-backups', `pre-reset-${formatTimestampForPath()}`);
      logger.log(`\n📦 Creating and verifying backup outside repo: ${path.resolve(targetDir)}`);
      const { backupDir, manifest } = await createAndVerifyBackup(db, collectionNames, targetDir, actualDbName);
      summary.backup = {
        verified: true,
        source: 'CREATED',
        backupDir,
        totalDocuments: manifest.totalDocuments,
        collectionCount: manifest.collectionCount,
        assetsFile: manifest.assetsFile,
      };
      logger.log(`✅ Backup verified (${manifest.collectionCount} collections, ${manifest.totalDocuments} docs).`);
    } else {
      logger.log(`\n📦 Verifying existing backup directory: ${path.resolve(options.backupConfirmedPath)}`);
      const { backupDir, manifest } = verifyBackupDirectory(options.backupConfirmedPath, actualDbName);
      summary.backup = {
        verified: true,
        source: 'CONFIRMED_EXISTING',
        backupDir,
        totalDocuments: manifest.totalDocuments,
        collectionCount: manifest.collectionCount,
      };
      logger.log(`✅ Existing backup checksums verified (${manifest.collectionCount} collections).`);
    }

    // 8. Pause/clean Redis BEFORE deleting DB records (only when explicitly requested via --include-redis)
    if (!options.skipRedis && options.includeRedis) {
      summary.redis = await inspectOrCleanRedis({
        execute: true,
        redisClientFactory: options.redisClientFactory,
        queueFactory: options.queueFactory,
        logger,
      });
    } else if (!options.skipRedis && redisSummary.reachable) {
      summary.redis.warning = [
        summary.redis.warning,
        'Redis cleanup skipped during execute (pass --include-redis after stopping workers to pause/drain queues and delete scoped cache keys).',
      ].filter(Boolean).join(' ');
    }

    // 9. Execute deletions in dependency order (NEVER drop database, NEVER remove indexes)
    logger.log('\n🧹 Executing controlled deletions...');
    for (const collName of classification.deleteAll) {
      const res = await db.collection(collName).deleteMany({});
      summary.deletedCounts[collName] = res.deletedCount || 0;
    }

    for (const collName of classification.selectivePreserve) {
      const { deleteFilter } = selectiveFilters[collName];
      const res = await db.collection(collName).deleteMany(deleteFilter);
      summary.deletedCounts[collName] = res.deletedCount || 0;
    }

    // Reset redemption counters on any preserved global vouchers / promo campaigns
    if (classification.selectivePreserve.includes('vouchers') && !options.purgeGlobalVouchers) {
      await db.collection('vouchers').updateMany(
        selectiveFilters.vouchers.preserveFilter,
        { $set: { currentRedemptionCount: 0 } }
      );
    }
    if (classification.selectivePreserve.includes('promotioncampaigns') && !options.purgeGlobalPromos) {
      await db.collection('promotioncampaigns').updateMany(
        selectiveFilters.promotioncampaigns.preserveFilter,
        { $set: { usedCount: 0 } }
      );
    }

    // 10. Sanitize ONLY dangling tenant/lockout refs on the preserved Super Admin
    // Credentials, email, _id, role, isSuperAdmin, activation/status, auth & MFA are untouched!
    const superAdminUpdate = {
      $set: {
        activeOrganizationId: null,
        activeHostelId: null,
        hostels: [],
        failedLoginAttempts: 0,
        lockUntil: null,
        refreshTokens: [],
      },
    };
    if (!options.keepTokenVersion) {
      superAdminUpdate.$inc = { tokenVersion: 1 };
    }
    await db.collection('users').updateOne({ _id: superAdmin._id }, superAdminUpdate);

    // 11. Post-reset validation
    const checks = [];
    const check = (name, ok, detail) => {
      checks.push({ name, ok: Boolean(ok), detail });
    };

    const postSuperAdmin = await db.collection('users').findOne({ _id: superAdmin._id });
    check('super_admin_exists', Boolean(postSuperAdmin), postSuperAdmin ? 'Present' : 'MISSING!');
    if (postSuperAdmin) {
      check('super_admin_email_unchanged', postSuperAdmin.email === superAdmin.email, postSuperAdmin.email);
      check('super_admin_role_unchanged', postSuperAdmin.role === 'super_admin' && postSuperAdmin.isSuperAdmin === true, `role=${postSuperAdmin.role}, isSuperAdmin=${postSuperAdmin.isSuperAdmin}`);
      check('super_admin_status_unchanged', postSuperAdmin.isActive === superAdmin.isActive && (postSuperAdmin.status || null) === superAdmin.status, `isActive=${postSuperAdmin.isActive}, status=${postSuperAdmin.status}`);
      check('super_admin_password_hash_unchanged',
        superAdmin._integrity.passwordHashDigest
          ? sha256Text(postSuperAdmin.password) === superAdmin._integrity.passwordHashDigest
          : true,
        'Compared in-memory via SHA-256 digest (never printed)'
      );
      check('super_admin_google_id_unchanged',
        superAdmin._integrity.googleIdDigest
          ? sha256Text(postSuperAdmin.googleId) === superAdmin._integrity.googleIdDigest
          : !postSuperAdmin.googleId,
        'Checked in-memory'
      );
      check('super_admin_mfa_unchanged',
        Boolean(postSuperAdmin.mfaEnabled) === superAdmin._integrity.mfaEnabled &&
        Boolean(postSuperAdmin.twoFactorEnabled) === superAdmin._integrity.twoFactorEnabled &&
        (superAdmin._integrity.mfaSecretDigest
          ? sha256Text(String(postSuperAdmin.mfaSecret || '')) === superAdmin._integrity.mfaSecretDigest
          : !postSuperAdmin.mfaSecret),
        'Checked in-memory'
      );
      check('super_admin_tenant_refs_cleared',
        postSuperAdmin.activeOrganizationId === null &&
        postSuperAdmin.activeHostelId === null &&
        Array.isArray(postSuperAdmin.hostels) && postSuperAdmin.hostels.length === 0 &&
        postSuperAdmin.failedLoginAttempts === 0 &&
        postSuperAdmin.lockUntil === null,
        'Dangling tenant refs & lockouts cleared'
      );
    }

    const totalUsersAfter = await db.collection('users').countDocuments();
    check('only_super_admin_user_remains', totalUsersAfter === 1, `users=${totalUsersAfter}`);

    for (const collName of classification.preserveAll) {
      const afterCount = await db.collection(collName).countDocuments();
      check(`preserved_${collName}`, afterCount === preDocCounts[collName], `before=${preDocCounts[collName]}, after=${afterCount}`);
    }

    for (const collName of classification.deleteAll) {
      const afterCount = await db.collection(collName).countDocuments();
      check(`cleared_${collName}`, afterCount === 0, `after=${afterCount}`);
    }

    if (classification.selectivePreserve.includes('coursecatalogs')) {
      const customCoursesAfter = await db.collection('coursecatalogs').countDocuments(selectiveFilters.coursecatalogs.deleteFilter);
      const systemCoursesAfter = await db.collection('coursecatalogs').countDocuments(selectiveFilters.coursecatalogs.preserveFilter);
      check('cleared_custom_courses', customCoursesAfter === 0, `customAfter=${customCoursesAfter}`);
      check('preserved_system_courses', systemCoursesAfter === preservationManifest.coursecatalogs.count, `before=${preservationManifest.coursecatalogs.count}, after=${systemCoursesAfter}`);
    }

    if (classification.selectivePreserve.includes('emailsuppressions') && !options.deleteEmailSuppressions) {
      const suppAfter = await db.collection('emailsuppressions').countDocuments();
      check('preserved_emailsuppressions', suppAfter === preservationManifest.emailsuppressions.count, `before=${preservationManifest.emailsuppressions.count}, after=${suppAfter}`);
    }

    if (classification.selectivePreserve.includes('auditlogs') && !options.purgeGlobalAuditLogs) {
      const tenantAuditAfter = await db.collection('auditlogs').countDocuments(selectiveFilters.auditlogs.deleteFilter);
      check('cleared_tenant_auditlogs', tenantAuditAfter === 0, `tenantAfter=${tenantAuditAfter}`);
    }

    let indexesIntact = true;
    const indexDrift = [];
    for (const collName of collectionNames) {
      const afterIdx = (await db.collection(collName).indexes()).length;
      if (afterIdx !== preIndexCounts[collName]) {
        indexesIntact = false;
        indexDrift.push(`${collName}: ${preIndexCounts[collName]}->${afterIdx}`);
      }
    }
    check('all_indexes_intact', indexesIntact, indexesIntact ? `${collectionNames.length} collections verified` : indexDrift.join(', '));

    const allPassed = checks.every((c) => c.ok);
    summary.postResetValidation = {
      passed: allPassed,
      checksPassed: checks.filter((c) => c.ok).length,
      checksFailed: checks.filter((c) => !c.ok).length,
      failedChecks: checks.filter((c) => !c.ok),
      checks,
    };

    if (summary.backup && summary.backup.backupDir) {
      fs.writeFileSync(
        path.join(summary.backup.backupDir, 'post-reset-summary.json'),
        JSON.stringify(summary, null, 2),
        { mode: 0o600 }
      );
    }
    if (options.reportJsonPath) {
      fs.mkdirSync(path.dirname(path.resolve(options.reportJsonPath)), { recursive: true });
      fs.writeFileSync(path.resolve(options.reportJsonPath), JSON.stringify(summary, null, 2), { mode: 0o600 });
    }

    printSummary(summary, logger);

    if (!allPassed) {
      const detail = summary.postResetValidation.failedChecks.map((f) => `${f.name} (${f.detail})`).join('; ');
      throw new Error(`POST_RESET_VALIDATION_FAILED: ${summary.postResetValidation.checksFailed} check(s) failed: ${detail}`);
    }

    return summary;
  } finally {
    if (managedConnection) {
      try { await managedConnection.close(); } catch { /* ignore */ }
    }
  }
}

function printSummary(summary, logger = console) {
  logger.log('\n--- Super Admin Preservation Check ---');
  logger.log(`  ID            : ${summary.superAdmin.id}`);
  logger.log(`  Email         : ${summary.superAdmin.email}`);
  logger.log(`  Username      : ${summary.superAdmin.username || '(none)'}`);
  logger.log(`  Role / Flag   : ${summary.superAdmin.role} / isSuperAdmin=${summary.superAdmin.isSuperAdmin}`);
  logger.log(`  Status        : isActive=${summary.superAdmin.isActive}, status=${summary.superAdmin.status}`);
  logger.log(`  Auth          : provider=${summary.superAdmin.authProvider}, hasPassword=${summary.superAdmin.hasPasswordHash}, hasGoogle=${summary.superAdmin.hasGoogleId}, hasMFA=${summary.superAdmin.hasMfaFields}`);
  logger.log(`  Refs to clear : activeOrg=${summary.superAdmin.danglingRefsToClear.activeOrganizationId}, activeHostel=${summary.superAdmin.danglingRefsToClear.activeHostelId}, hostels=${summary.superAdmin.danglingRefsToClear.hostelsCount}, failedAttempts=${summary.superAdmin.danglingRefsToClear.failedLoginAttempts}, locked=${summary.superAdmin.danglingRefsToClear.isLocked}`);

  const totalPreserve = Object.values(summary.preservationManifest).reduce((s, v) => s + v.count, 0);
  const totalDelete = Object.values(summary.deletionManifest).reduce((s, v) => s + v.count, 0);

  logger.log(`\n--- Preservation Manifest (${totalPreserve} docs) ---`);
  for (const [name, info] of Object.entries(summary.preservationManifest)) {
    logger.log(`  [KEEP]   ${name.padEnd(28)} ${String(info.count).padStart(6)} doc(s) (${info.rule})`);
  }

  logger.log(`\n--- Deletion Manifest (${totalDelete} docs) ---`);
  for (const [name, info] of Object.entries(summary.deletionManifest)) {
    if (info.count > 0 || summary.mode === 'EXECUTE') {
      logger.log(`  [DELETE] ${name.padEnd(28)} ${String(info.count).padStart(6)} doc(s) (${info.rule})`);
    }
  }
  const zeroCountDeletes = Object.entries(summary.deletionManifest).filter(([, v]) => v.count === 0).length;
  if (summary.mode === 'DRY_RUN' && zeroCountDeletes > 0) {
    logger.log(`  (plus ${zeroCountDeletes} empty collection(s) classified for DELETE_ALL)`);
  }

  const unknownEntries = Object.entries(summary.unknownCollections);
  if (unknownEntries.length > 0) {
    logger.log('\n--- Unknown Collections (Review Required — Never Auto-Deleted) ---');
    for (const [name, info] of unknownEntries) {
      logger.log(`  [REVIEW] ${name.padEnd(28)} ${String(info.count).padStart(6)} doc(s) keys=[${info.sampleKeys.slice(0, 8).join(', ')}]`);
    }
  }

  logger.log(`\n--- External Assets Flagged for Manual Review (ImageKit untouched) ---`);
  logger.log(`  Total flagged docs: ${summary.flaggedExternalAssetDocs}`);
  for (const [name, count] of Object.entries(summary.flaggedExternalAssetsByCollection)) {
    logger.log(`  [REVIEW] ${name.padEnd(28)} ${String(count).padStart(6)} doc(s)`);
  }

  logger.log('\n--- Redis & BullMQ ---');
  if (summary.redis.skippedReason) {
    logger.log(`  Skipped: ${summary.redis.skippedReason}`);
  } else if (!summary.redis.reachable) {
    logger.log(`  Configured but unreachable. ${summary.redis.warning || ''}`);
  } else {
    logger.log(`  Cache keys matched: ${summary.redis.cacheKeysFound.length} (deleted: ${summary.redis.cacheKeysDeleted})`);
    for (const [qName, qInfo] of Object.entries(summary.redis.queues)) {
      logger.log(`  Queue ${qName}: before=${JSON.stringify(qInfo.before)}, schedulers=${qInfo.schedulersCount}${qInfo.drained ? `, drained=true, after=${JSON.stringify(qInfo.after)}` : ''}`);
    }
    if (summary.redis.warning) logger.log(`  ⚠️ ${summary.redis.warning}`);
  }

  if (summary.mode === 'EXECUTE') {
    const totalDeletedActual = Object.values(summary.deletedCounts).reduce((s, n) => s + n, 0);
    logger.log(`\n--- Execution Result ---`);
    logger.log(`  Total documents deleted: ${totalDeletedActual}`);
    if (summary.backup) {
      logger.log(`  Backup verified        : ${summary.backup.backupDir} (${summary.backup.source})`);
    }
    if (summary.postResetValidation) {
      logger.log(`  Post-reset validation  : ${summary.postResetValidation.passed ? 'PASSED' : 'FAILED'} (${summary.postResetValidation.checksPassed} passed, ${summary.postResetValidation.checksFailed} failed)`);
      for (const f of summary.postResetValidation.failedChecks) {
        logger.log(`    ❌ ${f.name}: ${f.detail}`);
      }
    }
  } else {
    logger.log('\n✅ DRY-RUN COMPLETE — NO DATA WAS MODIFIED IN MONGODB OR REDIS.');
  }
  logger.log('================================================================\n');
}

async function main() {
  if (fs.existsSync(DEFAULT_ENV_PATH)) {
    require('dotenv').config({ path: DEFAULT_ENV_PATH });
  }
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(getHelpText());
    return;
  }
  await runProductionReset(args);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`\n❌ RESET ABORTED: ${redactErrorMessage(err)}`);
    process.exit(1);
  });
}

module.exports = {
  CONFIRM_PHRASE,
  PRESERVE_ALL_COLLECTIONS,
  SELECTIVE_PRESERVE_COLLECTIONS,
  DELETE_ALL_COLLECTIONS,
  REDIS_CACHE_SCAN_PATTERNS,
  REDIS_EXACT_CACHE_KEYS,
  BULLMQ_QUEUE_NAMES,
  parseArgs,
  sanitizeUriForDisplay,
  assertOutsideRepo,
  classifyCollections,
  identifySuperAdmin,
  buildSelectiveFilters,
  buildExternalAssetInventory,
  createAndVerifyBackup,
  verifyBackupDirectory,
  inspectOrCleanRedis,
  runProductionReset,
  redactErrorMessage,
};
