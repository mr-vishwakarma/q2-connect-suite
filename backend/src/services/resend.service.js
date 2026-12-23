/**
 * Hosteliq — Enterprise Resend Mail Service
 *
 * Provides:
 * - Resend SDK client initialization with RESEND_API_KEY
 * - Transactional email delivery with bounded in-flight retries
 * - Safe custom-domain sender resolution (retains verified fallback until hosteliq.in is verified)
 * - Official Hosteliq Reply-To alignment (hosteliq6@gmail.com)
 * - Domain verification status helper & safe structured logging
 */

const { Resend } = require('resend');
const {
  DEFAULT_SUPPORT_EMAIL,
  DEFAULT_VERIFIED_SENDER,
} = require('../config/domains');

// Singleton client cache & lightweight circuit breaker
let resendInstance = null;
let lastApiKeyHash = '';
const resendBreaker = {
  consecutiveFailures: 0,
  openUntil: 0,
  threshold: 5,
  cooldownMs: 60000,
};

function isResendCircuitOpen() {
  return resendBreaker.openUntil > Date.now();
}

function recordResendSuccess() {
  resendBreaker.consecutiveFailures = 0;
  resendBreaker.openUntil = 0;
}

function recordResendFailure() {
  resendBreaker.consecutiveFailures++;
  if (resendBreaker.consecutiveFailures >= resendBreaker.threshold) {
    resendBreaker.openUntil = Date.now() + resendBreaker.cooldownMs;
    console.warn(`[resend] Circuit breaker OPEN for ${resendBreaker.cooldownMs / 1000}s after ${resendBreaker.consecutiveFailures} transient failures.`);
  }
}

/**
 * Masks an email address for safe diagnostic logging (e.g. j***n@gmail.com)
 */
function maskEmail(email) {
  if (!email || typeof email !== 'string') return 'unknown';
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [name, domain] = parts;
  const maskedName = name.length > 2 
    ? `${name[0]}***${name[name.length - 1]}`
    : `${name[0]}***`;
  return `${maskedName}@${domain}`;
}

/**
 * Masks an API key for safe diagnostics (e.g. re_abc***123)
 */
function maskApiKey(key) {
  if (!key || typeof key !== 'string') return 'NOT_CONFIGURED';
  const trimmed = key.trim();
  if (trimmed.length < 8) return '***';
  return `${trimmed.slice(0, 5)}...${trimmed.slice(-4)}`;
}

/**
 * Retrieves the Resend client instance if configured.
 * Fails closed with null if RESEND_API_KEY is missing.
 */
function getResendClient() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) return null;

  if (resendInstance && lastApiKeyHash === apiKey) {
    return resendInstance;
  }

  resendInstance = new Resend(apiKey);
  lastApiKeyHash = apiKey;
  return resendInstance;
}

const BLOCKED_SENDER_DOMAINS = [
  '@gmail.com',
  '@yahoo.com',
  '@hotmail.com',
  '@outlook.com',
  '@q2connect.com',
  '@mrvishwakarma.in',
];

function isAllowedCustomSender(addr) {
  const clean = (addr || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) return false;
  return !BLOCKED_SENDER_DOMAINS.some((domain) => clean.includes(domain));
}

/**
 * Resolves authoritative sender identity matching the verified Hosteliq domain.
 * NEVER sends from @gmail.com, @q2connect.com, or legacy @mrvishwakarma.in.
 *
 * Priority:
 * 1. Validated explicit override (when authorized caller supplies custom sender)
 * 2. Explicit RESEND_FROM_EMAIL (if valid verified custom domain)
 * 3. Explicit EMAIL_FROM (if valid verified custom domain)
 * 4. Canonical verified sender: Hosteliq <no-reply@hosteliq.in>
 *
 * Fails closed with CONFIGURATION_UNVERIFIED_SENDER if HOSTELIQ_EMAIL_DOMAIN_VERIFIED === 'false'
 * and no other valid custom RESEND_FROM_EMAIL is explicitly configured.
 */
function getResendSenderAddress(explicitOverride = null) {
  if (explicitOverride !== null && explicitOverride !== undefined && String(explicitOverride).trim() !== '') {
    const trimmedOverride = String(explicitOverride).trim();
    if (!isAllowedCustomSender(trimmedOverride)) {
      const err = new Error('Sender override rejected: unverified or disallowed sender domain.');
      err.status = 'CONFIGURATION_UNVERIFIED_SENDER';
      err.code = 'UNVERIFIED_SENDER';
      throw err;
    }
    return trimmedOverride;
  }

  const explicitResendFrom = (process.env.RESEND_FROM_EMAIL || '').trim();
  if (isAllowedCustomSender(explicitResendFrom)) {
    return explicitResendFrom;
  }

  const configuredFrom = (process.env.EMAIL_FROM || '').trim();
  if (isAllowedCustomSender(configuredFrom)) {
    return configuredFrom;
  }

  if (process.env.HOSTELIQ_EMAIL_DOMAIN_VERIFIED === 'false') {
    const err = new Error('Hosteliq sending domain is marked unverified (HOSTELIQ_EMAIL_DOMAIN_VERIFIED=false) and no valid RESEND_FROM_EMAIL is set.');
    err.status = 'CONFIGURATION_UNVERIFIED_SENDER';
    err.code = 'UNVERIFIED_SENDER';
    throw err;
  }

  return DEFAULT_VERIFIED_SENDER;
}

/**
 * Validates sender & reply-to configuration safely at startup (never logs secrets).
 */
function validateResendStartupConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  let senderAddress = null;
  let senderValid = false;
  let errorMessage = null;

  try {
    senderAddress = getResendSenderAddress();
    senderValid = true;
  } catch (err) {
    errorMessage = err.message;
  }

  const replyTo = getEffectiveReplyTo();
  const status = {
    provider: apiKey ? 'resend' : 'smtp_or_unconfigured',
    apiKeyConfigured: Boolean(apiKey),
    apiKeyMasked: maskApiKey(apiKey),
    senderValid,
    senderAddress,
    replyTo,
    domainVerified: process.env.HOSTELIQ_EMAIL_DOMAIN_VERIFIED !== 'false',
    error: errorMessage,
  };

  if (process.env.NODE_ENV !== 'test') {
    if (!senderValid) {
      console.error(`[mail:startup] ❌ Invalid sender configuration: ${errorMessage}`);
    } else if (!apiKey) {
      console.warn(`[mail:startup] ⚠️ RESEND_API_KEY not set. Configured fallback sender="${senderAddress}", replyTo="${replyTo}"`);
    } else {
      console.log(`[mail:startup] ✅ Authoritative Resend transport ready: key=${status.apiKeyMasked}, from="${senderAddress}", replyTo="${replyTo}"`);
    }
  }

  return status;
}

/**
 * Returns safe diagnostic status of Resend configuration (NO SECRETS EXPOSED).
 */
function getResendStatus() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const sender = getResendSenderAddress();
  const isConfigured = Boolean(apiKey && apiKey.startsWith('re_'));

  return {
    provider: 'resend',
    configured: isConfigured,
    apiKeyConfigured: Boolean(apiKey),
    apiKeyMasked: maskApiKey(apiKey),
    senderAddress: sender,
    domain: sender.includes('@') ? sender.split('@')[1].replace('>', '').trim() : 'hosteliq.in',
    hosteliqDomainVerifiedFlag: process.env.HOSTELIQ_EMAIL_DOMAIN_VERIFIED === 'true',
  };
}

/**
 * Queries Resend API for verification status of a specific custom domain (e.g. hosteliq.in).
 */
async function checkResendDomainStatus(targetDomain = 'hosteliq.in') {
  const client = getResendClient();
  if (!client || typeof client.domains?.list !== 'function') {
    return { configured: false, domain: targetDomain, verified: false, status: 'RESEND_NOT_CONFIGURED' };
  }
  const response = await client.domains.list();
  if (response?.error) {
    return { configured: true, domain: targetDomain, verified: false, status: 'RESEND_API_ERROR', error: response.error.message };
  }
  const domainsList = response?.data?.data || response?.data || [];
  const match = Array.isArray(domainsList)
    ? domainsList.find((d) => String(d.name || '').toLowerCase() === targetDomain.toLowerCase())
    : null;
  return {
    configured: true,
    domain: targetDomain,
    found: Boolean(match),
    verified: match?.status === 'verified',
    status: match?.status || 'NOT_FOUND',
  };
}

/**
 * Explicit verification probe for Resend API configuration.
 */
async function verifyResendConnection() {
  const status = getResendStatus();
  if (!status.configured) {
    return {
      success: false,
      status: 'CONFIGURATION_MISSING',
      error: 'RESEND_API_KEY is not configured or does not start with re_',
      details: {
        provider: 'resend',
        keyPresent: status.apiKeyConfigured,
      },
    };
  }

  const client = getResendClient();
  if (!client) {
    return {
      success: false,
      status: 'CLIENT_INITIALIZATION_FAILED',
      error: 'Failed to initialize Resend client',
    };
  }

  try {
    // Probe API using domains list or api-keys list if permitted, or validate key format
    if (typeof client.domains?.list === 'function') {
      const response = await client.domains.list();
      if (response.error) {
        return {
          success: false,
          status: 'RESEND_API_ERROR',
          error: response.error.message || 'Error communicating with Resend API',
        };
      }
    }

    return {
      success: true,
      status: 'RESEND_READY',
      details: {
        provider: 'resend',
        senderAddress: status.senderAddress,
        domain: status.domain,
      },
    };
  } catch (err) {
    return {
      success: false,
      status: 'RESEND_VERIFICATION_FAILED',
      error: err.message || 'Failed to verify Resend credentials',
    };
  }
}

/**
 * Resolves authoritative Reply-To address for Hosteliq support.
 * Uses EMAIL_REPLY_TO, REPLY_TO_EMAIL, or SUPPORT_EMAIL; defaults to hosteliq6@gmail.com.
 */
function getEffectiveReplyTo(customReplyTo = null) {
  if (customReplyTo && typeof customReplyTo === 'string' && customReplyTo.includes('@')) {
    return customReplyTo.trim();
  }
  const configuredReplyTo = (
    process.env.EMAIL_REPLY_TO ||
    process.env.REPLY_TO_EMAIL ||
    process.env.SUPPORT_EMAIL ||
    ''
  ).trim();
  if (configuredReplyTo && configuredReplyTo.includes('@') && !configuredReplyTo.includes('@q2connect.com')) {
    return configuredReplyTo;
  }
  return `Hosteliq Support <${DEFAULT_SUPPORT_EMAIL}>`;
}

/**
 * Dispatches a transactional email via Resend with bounded in-flight retries.
 * 
 * @param {object} options
 * @param {string} options.to - Recipient email address
 * @param {string} options.subject - Email subject line
 * @param {string} options.html - HTML body
 * @param {string} [options.text] - Plain text alternative
 * @param {string} [options.correlationId] - Tracing / request identifier
 * @param {string} [options.replyTo] - Reply-to address
 * @param {string} [options.listUnsubscribe] - Optional List-Unsubscribe header for announcements
 * @param {object} [options.metadata] - Key-value metadata
 */
async function sendViaResend({
  to,
  subject,
  html,
  text,
  from: fromOverride = null,
  correlationId = null,
  replyTo = null,
  listUnsubscribe = null,
  metadata = {},
  skipSuppressionCheck = false,
}) {
  const cleanTo = (to || '').trim().toLowerCase();
  const maskedTo = maskEmail(cleanTo);
  const effectiveCid = correlationId || `resend-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
  const logPrefix = `[resend][${effectiveCid}]`;

  // Check EmailSuppression list unless caller already verified it
  if (!skipSuppressionCheck) {
    try {
      const mongoose = require('mongoose');
      if (mongoose.connection && mongoose.connection.readyState === 1) {
        const EmailSuppression = require('../models/EmailSuppression');
        const suppression = await EmailSuppression.findOne({ email: cleanTo }).lean();
        if (suppression) {
          console.warn(`${logPrefix} 🛡️ Email delivery suppressed: ${maskedTo} is on the suppression list (Reason: ${suppression.reason}). Suppressing to protect domain reputation.`);
          return {
            success: true,
            suppressed: true,
            reason: suppression.reason,
            provider: 'resend',
            messageId: `suppressed-${Date.now()}`,
            status: 'EMAIL_SUPPRESSED_BOUNCED',
            correlationId: effectiveCid,
          };
        }
      }
    } catch (suppressErr) {
      // Non-fatal suppression check
    }
  }

  // Simulation mode check for automated unit test runs
  if (process.env.NODE_ENV === 'test' || process.env.MOCK_EMAIL === 'true') {
    console.log(`${logPrefix} 📧 [Simulated Resend] Delivered to: ${maskedTo} (Subject: ${subject})`);
    return {
      success: true,
      provider: 'resend',
      messageId: `mock-resend-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      simulated: true,
      status: 'EMAIL_ACCEPTED_BY_RESEND',
      correlationId: effectiveCid,
    };
  }

  const client = getResendClient();
  if (!client) {
    const error = new Error('RESEND_API_KEY is not configured on the backend.');
    error.status = 'CONFIGURATION_MISSING';
    error.code = 'CONFIG_MISSING';
    throw error;
  }

  const from = getResendSenderAddress(fromOverride);
  const plainText = text || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const effectiveReplyTo = getEffectiveReplyTo(replyTo);

  const isTransactional = ['PASSWORD_RESET', 'STUDENT_WELCOME_ACTIVATION', 'ADMIN_ACTION_OTP', 'SECONDARY_ADMIN_WELCOME'].includes(metadata?.purpose);

  const headers = {
    'X-Entity-Ref-ID': effectiveCid,
  };

  if (isTransactional) {
    headers['Auto-Submitted'] = 'auto-generated';
    headers['X-Auto-Response-Suppress'] = 'OOF, AutoReply';
  }

  if (listUnsubscribe) {
    headers['List-Unsubscribe'] = listUnsubscribe;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  const payload = {
    from,
    to: [cleanTo],
    subject,
    html,
    text: plainText,
    reply_to: effectiveReplyTo,
    headers,
    tags: [
      { name: 'correlation_id', value: effectiveCid.slice(0, 60) },
      ...(metadata?.purpose ? [{ name: 'purpose', value: String(metadata.purpose).slice(0, 60) }] : []),
    ],
  };

  if (isResendCircuitOpen()) {
    const err = new Error('Resend provider temporarily unavailable (circuit open).');
    err.statusCode = 503;
    err.code = 'CIRCUIT_OPEN';
    throw err;
  }

  let result = null;
  let lastErr = null;

  // Bounded retry loop: max 2 attempts with 8s timeout per attempt for transient errors
  for (let attempt = 1; attempt <= 2; attempt++) {
    let timer = null;
    try {
      const response = await Promise.race([
        client.emails.send(payload),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            const timeoutErr = new Error('Resend API request timed out after 8000ms');
            timeoutErr.statusCode = 504;
            reject(timeoutErr);
          }, 8000);
          if (typeof timer.unref === 'function') timer.unref();
        }),
      ]);

      if (response.error) {
        const error = new Error(response.error.message || 'Resend delivery rejected by provider');
        error.name = response.error.name || 'ResendDeliveryError';
        error.statusCode = response.error.statusCode || 500;
        throw error;
      }

      result = response.data;
      lastErr = null;
      recordResendSuccess();
      break;
    } catch (err) {
      lastErr = err;
      const isTransient =
        err.statusCode === 429 ||
        err.statusCode >= 500 ||
        /timeout|network|econnreset/i.test(err.message || '');

      if (isTransient) {
        recordResendFailure();
      }

      if (isTransient && !isResendCircuitOpen() && attempt < 2) {
        console.warn(`${logPrefix} ⚠️ Resend attempt ${attempt} encountered transient error (${err.message}). Retrying in 1000ms...`);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      } else {
        break;
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (!result && lastErr) {
    console.error(`${logPrefix} ❌ Resend dispatch failed for ${maskedTo}: ${lastErr.message}`);
    throw lastErr;
  }

  const messageId = result?.id || `resend-${Date.now()}`;
  console.log(`${logPrefix} 📧 Resend accepted delivery for ${maskedTo} (MessageId: ${messageId})`);

  return {
    success: true,
    provider: 'resend',
    messageId,
    accepted: true,
    status: 'EMAIL_ACCEPTED_BY_RESEND',
    correlationId: effectiveCid,
  };
}

module.exports = {
  getResendClient,
  getResendSenderAddress,
  isAllowedCustomSender,
  validateResendStartupConfig,
  getEffectiveReplyTo,
  getResendStatus,
  checkResendDomainStatus,
  verifyResendConnection,
  sendViaResend,
  maskEmail,
  maskApiKey,
};
