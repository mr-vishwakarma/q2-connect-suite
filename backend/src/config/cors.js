/**
 * Hosteliq — Production CORS Configuration
 *
 * Supports:
 * - Primary production domain: https://hosteliq.in (and https://www.hosteliq.in)
 * - Transitional legacy domain: https://mrvishwakarma.in (and www) during cutover
 * - Explicit environment-configured origins: FRONTEND_URL, CLIENT_URL, CORS_ORIGIN, CORS_ORIGINS, ALLOWED_ORIGINS, SITE_URL
 * - Local development & preview wildcards strictly restricted to non-production (or explicit opt-in)
 */

const {
  CANONICAL_FRONTEND_URL,
  CANONICAL_WWW_FRONTEND_URL,
  APEX_FRONTEND_URL,
  LEGACY_FRONTEND_URL,
  LEGACY_WWW_FRONTEND_URL,
  getConfiguredAllowedOrigins,
} = require('./domains');

function isLocalhostOrigin(cleanOrigin) {
  return (
    cleanOrigin === 'http://localhost' ||
    cleanOrigin.startsWith('http://localhost:') ||
    cleanOrigin === 'http://127.0.0.1' ||
    cleanOrigin.startsWith('http://127.0.0.1:')
  );
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  const cleanOrigin = String(origin).trim().replace(/\/+$/, '').toLowerCase();
  if (!cleanOrigin || cleanOrigin === 'null') return false;

  // 1. Canonical Hosteliq domain (www + apex) & transitional cutover origin
  if (
    cleanOrigin === CANONICAL_FRONTEND_URL ||
    cleanOrigin === CANONICAL_WWW_FRONTEND_URL ||
    cleanOrigin === APEX_FRONTEND_URL ||
    cleanOrigin === LEGACY_FRONTEND_URL ||
    cleanOrigin === LEGACY_WWW_FRONTEND_URL
  ) {
    return true;
  }

  // 2. Explicit environment configured origins (exact match only)
  const envOrigins = getConfiguredAllowedOrigins();
  if (envOrigins.includes(cleanOrigin)) {
    return true;
  }

  const isProduction = process.env.NODE_ENV === 'production';

  // 3. Localhost and loopback (only in non-production or explicit ALLOW_LOCALHOST_CORS=true)
  if ((!isProduction || process.env.ALLOW_LOCALHOST_CORS === 'true') && isLocalhostOrigin(cleanOrigin)) {
    return true;
  }

  // 4. Preview/staging wildcards strictly disabled in production
  if (!isProduction) {
    if (
      cleanOrigin.endsWith('.vercel.app') ||
      cleanOrigin.endsWith('.onrender.com') ||
      cleanOrigin.endsWith('.lovable.app') ||
      cleanOrigin.endsWith('.lovableproject.com')
    ) {
      return true;
    }
  }

  return false;
}

const corsOptions = {
  origin: function (origin, callback) {
    if (isAllowedOrigin(origin)) {
      callback(null, origin || true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'x-hostel-id',
    'x-organization-id',
    'x-request-id',
    'x-client-version',
  ],
  exposedHeaders: ['x-request-id'],
};

module.exports = {
  isAllowedOrigin,
  corsOptions,
};
