/**
 * Request Correlation ID & Structured Observability Middleware (Phase G)
 *
 * Provides:
 * - Correlation ID injection (X-Request-ID) propagated across async call chains via AsyncLocalStorage
 * - Structured JSON request execution timing + slow-request warnings (>1000ms)
 * - Expanded credential/PII redaction for safe logging
 */

const { AsyncLocalStorage } = require('async_hooks');
const { v4: uuidv4 } = require('uuid');

const SLOW_REQUEST_THRESHOLD_MS = Number(process.env.SLOW_REQUEST_THRESHOLD_MS || 1000);
const requestContext = new AsyncLocalStorage();

const SENSITIVE_KEYS = new Set([
  'password',
  'token',
  'refreshtoken',
  'accesstoken',
  'activationtoken',
  'resetpasswordtoken',
  'secret',
  'adminsecret',
  'keysecret',
  'webhooksecret',
  'authorization',
  'cookie',
  'set-cookie',
  'creditcard',
  'cardnumber',
  'cvv',
  'cvc',
  'otp',
  'pin',
  'code',
  'x-admin-otp',
  'razorpay_signature',
  'signature',
]);

/**
 * Retrieves the active request correlation ID from AsyncLocalStorage (if inside a request).
 */
function getRequestId() {
  return requestContext.getStore()?.requestId || null;
}

/**
 * Sanitizes object keys to prevent accidental logging of sensitive credentials or OTPs.
 */
function sanitizeLogData(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 3) {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.slice(0, 10).map((item) => sanitizeLogData(item, depth + 1));
  }

  const clean = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      clean[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      clean[key] = sanitizeLogData(value, depth + 1);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

const requestIdMiddleware = (req, res, next) => {
  // 1. Resolve or generate unique correlation ID
  const incomingId = req.headers?.['x-request-id'] || req.headers?.['x-correlation-id'];
  const requestId =
    incomingId && typeof incomingId === 'string' && incomingId.length < 100
      ? incomingId
      : `req_${Date.now().toString(36)}_${uuidv4().slice(0, 8)}`;

  req.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);

  const startHrTime = process.hrtime();

  // 2. Log structured JSON record upon response finish (including slow-request warnings > 1000ms)
  res.on('finish', () => {
    const elapsedHr = process.hrtime(startHrTime);
    const durationMs = Number((elapsedHr[0] * 1000 + elapsedHr[1] / 1e6).toFixed(2));
    const isSlow = durationMs > SLOW_REQUEST_THRESHOLD_MS;

    const shouldLog =
      req.originalUrl?.startsWith('/api') &&
      (process.env.NODE_ENV !== 'test' || res.statusCode >= 400 || isSlow);

    if (shouldLog) {
      const logRecord = {
        timestamp: new Date().toISOString(),
        requestId,
        method: req.method,
        path: req.originalUrl?.split('?')[0],
        statusCode: res.statusCode,
        durationMs,
        slowRequest: isSlow || undefined,
        ip: req.ip || req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress,
        organizationId: req.tenant?.organizationId ? String(req.tenant.organizationId) : undefined,
        userId: req.user?._id ? String(req.user._id) : undefined,
        role: req.user?.role || undefined,
      };

      if (res.statusCode >= 500) {
        console.error(JSON.stringify({ level: 'ERROR', ...logRecord }));
      } else if (res.statusCode >= 400 || isSlow) {
        console.warn(JSON.stringify({ level: 'WARN', ...logRecord }));
      } else if (process.env.NODE_ENV === 'development' || process.env.ENABLE_ACCESS_LOGS === 'true') {
        console.log(JSON.stringify({ level: 'INFO', ...logRecord }));
      }
    }
  });

  // 3. Run downstream middleware & handlers inside AsyncLocalStorage context
  requestContext.run({ requestId }, () => next());
};

module.exports = {
  requestIdMiddleware,
  sanitizeLogData,
  getRequestId,
  requestContext,
  SENSITIVE_KEYS,
};
