/**
 * Centralized Production & Development Domain Configuration (Hosteliq)
 *
 * Canonical Production Website: https://www.hosteliq.in (verified apex -> www redirect)
 * Apex Website Origin: https://hosteliq.in
 * Render Backend Origin: https://q2-connect-api.onrender.com
 * Official Verified Sender: Hosteliq <no-reply@hosteliq.in>
 * Official Support / Reply-To Email: hosteliq6@gmail.com
 */

const CANONICAL_FRONTEND_URL = 'https://www.hosteliq.in';
const CANONICAL_WWW_FRONTEND_URL = 'https://www.hosteliq.in';
const APEX_FRONTEND_URL = 'https://hosteliq.in';
const LEGACY_FRONTEND_URL = 'https://mrvishwakarma.in';
const LEGACY_WWW_FRONTEND_URL = 'https://www.mrvishwakarma.in';
const CANONICAL_BACKEND_URL = 'https://q2-connect-api.onrender.com';

const DEFAULT_SUPPORT_EMAIL = 'hosteliq6@gmail.com';
const DEFAULT_VERIFIED_SENDER = 'Hosteliq <no-reply@hosteliq.in>';

function stripTrailingSlash(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function getConfiguredFrontendUrl() {
  const candidates = [
    process.env.FRONTEND_URL,
    process.env.CLIENT_URL,
    process.env.SITE_URL,
  ];
  for (const val of candidates) {
    const clean = stripTrailingSlash(val);
    if (clean && !clean.includes('localhost') && !clean.includes('127.0.0.1')) {
      return clean;
    }
  }
  return CANONICAL_FRONTEND_URL;
}

function getBackendBaseUrl() {
  const candidates = [
    process.env.BACKEND_URL,
    process.env.API_BASE_URL,
    process.env.RENDER_EXTERNAL_URL,
  ];
  for (const val of candidates) {
    const clean = stripTrailingSlash(val);
    if (clean) return clean;
  }
  if (process.env.NODE_ENV === 'production') {
    return CANONICAL_BACKEND_URL;
  }
  return `http://localhost:${process.env.PORT || 5000}`;
}

function getConfiguredAllowedOrigins() {
  return [
    process.env.FRONTEND_URL,
    process.env.CLIENT_URL,
    process.env.CORS_ORIGIN,
    process.env.CORS_ORIGINS,
    process.env.ALLOWED_ORIGINS,
    process.env.SITE_URL,
  ]
    .filter(Boolean)
    .flatMap((val) =>
      val.split(',').map((v) => stripTrailingSlash(v).toLowerCase())
    )
    .filter(Boolean);
}

module.exports = {
  CANONICAL_FRONTEND_URL,
  CANONICAL_WWW_FRONTEND_URL,
  APEX_FRONTEND_URL,
  LEGACY_FRONTEND_URL,
  LEGACY_WWW_FRONTEND_URL,
  CANONICAL_BACKEND_URL,
  DEFAULT_SUPPORT_EMAIL,
  DEFAULT_VERIFIED_SENDER,
  stripTrailingSlash,
  getConfiguredFrontendUrl,
  getBackendBaseUrl,
  getConfiguredAllowedOrigins,
};
