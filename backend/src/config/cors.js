/**
 * Hosteliq — Production CORS Configuration
 *
 * Supports:
 * - Primary production domain: https://hosteliq.in (and https://www.hosteliq.in)
 * - Transitional legacy domain: https://mrvishwakarma.in (and www) during cutover
 * - Render backend origin: https://q2-connect-api.onrender.com
 * - Environment-configured origins: FRONTEND_URL, CLIENT_URL, CORS_ORIGIN, CORS_ORIGINS, ALLOWED_ORIGINS, SITE_URL
 * - Local development: http://localhost:*, http://127.0.0.1:*
 * - Staging & Preview: *.vercel.app, *.lovable.app, *.lovableproject.com
 */

const {
  CANONICAL_FRONTEND_URL,
  CANONICAL_WWW_FRONTEND_URL,
  APEX_FRONTEND_URL,
  LEGACY_FRONTEND_URL,
  LEGACY_WWW_FRONTEND_URL,
  getConfiguredAllowedOrigins,
} = require('./domains');

function isAllowedOrigin(origin) {
  if (!origin) return true;
  const cleanOrigin = origin.trim().replace(/\/$/, '').toLowerCase();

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

  // 2. Environment configured origins (supports comma-separated values)
  const envOrigins = getConfiguredAllowedOrigins();
  if (envOrigins.includes(cleanOrigin)) {
    return true;
  }

  // 3. Localhost and loopback development
  if (
    cleanOrigin.startsWith('http://localhost') ||
    cleanOrigin.startsWith('http://127.0.0.1')
  ) {
    return true;
  }

  // 4. Vercel deployments (production alias & previews)
  if (cleanOrigin.endsWith('.vercel.app')) {
    return true;
  }

  // 5. Render service hostings
  if (cleanOrigin.endsWith('.onrender.com')) {
    return true;
  }

  // 6. Lovable development environments
  if (
    cleanOrigin.endsWith('.lovable.app') ||
    cleanOrigin.endsWith('.lovableproject.com')
  ) {
    return true;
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
