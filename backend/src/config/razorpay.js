/**
 * Razorpay Configuration & Cryptographic Verification Utility (Phase F/G Reconciliation)
 *
 * Provides:
 * - Razorpay SDK client initialization
 * - SaaS Subscription Plan & Subscription creation
 * - Fail-closed HMAC-SHA256 signature verification for Orders, Subscriptions & Webhooks
 * - Explicit test-mode mock fallback strictly isolated to test env
 */

const crypto = require('crypto');
const Razorpay = require('razorpay');

const DISALLOWED_PLACEHOLDER_SECRETS = new Set([
  'dummy_key_secret_123456',
  'dummy_webhook_secret_123456',
  'rzp_test_dummy_key_id',
]);

let razorpayInstance = null;
let razorpayInstanceKey = '';

function getKeyId() {
  return (process.env.RAZORPAY_KEY_ID || '').trim();
}

function getKeySecret() {
  return (process.env.RAZORPAY_KEY_SECRET || '').trim();
}

function getWebhookSecretEnv() {
  return (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
}

function isUsableSecret(secret) {
  if (!secret || typeof secret !== 'string') return false;
  const trimmed = secret.trim();
  if (!trimmed) return false;
  return !DISALLOWED_PLACEHOLDER_SECRETS.has(trimmed);
}

function isExplicitMockMode() {
  return process.env.NODE_ENV === 'test' && process.env.RAZORPAY_MOCK_MODE === 'true';
}

function isConfigured() {
  const keyId = getKeyId();
  const keySecret = getKeySecret();
  return Boolean(
    isUsableSecret(keyId) &&
      isUsableSecret(keySecret) &&
      process.env.NODE_ENV !== 'test'
  );
}

function getClient() {
  const keyId = getKeyId();
  const keySecret = getKeySecret();
  if (!isUsableSecret(keyId) || !isUsableSecret(keySecret)) {
    throw new Error('Razorpay API credentials are not configured');
  }
  const cacheKey = `${keyId}:${keySecret.length}`;
  if (!razorpayInstance || razorpayInstanceKey !== cacheKey) {
    razorpayInstance = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
    razorpayInstanceKey = cacheKey;
  }
  return razorpayInstance;
}

/**
 * Creates a Razorpay Subscription Plan.
 */
async function createPlan({ period = 'monthly', interval = 1, item }) {
  if (isConfigured()) {
    const client = getClient();
    return await client.plans.create({
      period,
      interval,
      item: {
        name: item.name,
        amount: item.amount,
        currency: item.currency || 'INR',
        description: item.description,
      },
    });
  }

  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Razorpay payment gateway is not configured');
  }

  const planId = `plan_test_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  return {
    id: planId,
    entity: 'plan',
    interval,
    period,
    item: {
      id: `item_${Date.now()}`,
      active: true,
      name: item.name,
      description: item.description,
      amount: item.amount,
      unit_amount: item.amount,
      currency: item.currency || 'INR',
    },
    created_at: Math.floor(Date.now() / 1000),
  };
}

/**
 * Creates a Razorpay Subscription for an Organization.
 */
async function createSubscription({
  planId,
  totalCount = 12,
  quantity = 1,
  customerNotify = 1,
  startAt,
  notes = {},
}) {
  if (isConfigured()) {
    const client = getClient();
    const params = {
      plan_id: planId,
      total_count: totalCount,
      quantity,
      customer_notify: customerNotify,
      notes,
    };
    if (startAt) params.start_at = Math.floor(new Date(startAt).getTime() / 1000);
    return await client.subscriptions.create(params);
  }

  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Razorpay payment gateway is not configured');
  }

  const subscriptionId = `sub_test_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    id: subscriptionId,
    entity: 'subscription',
    plan_id: planId,
    status: 'created',
    current_start: nowSec,
    current_end: nowSec + 30 * 24 * 3600,
    ended_at: null,
    quantity,
    charge_at: nowSec,
    start_at: nowSec,
    end_at: nowSec + totalCount * 30 * 24 * 3600,
    total_count: totalCount,
    paid_count: 0,
    remaining_count: totalCount,
    customer_notify: Boolean(customerNotify),
    created_at: nowSec,
    notes,
    short_url: `https://rzp.io/i/sub_${subscriptionId}`,
  };
}

/**
 * Fetches Razorpay Subscription details from provider.
 */
async function fetchSubscription(subscriptionId) {
  if (isConfigured()) {
    const client = getClient();
    return await client.subscriptions.fetch(subscriptionId);
  }

  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Razorpay payment gateway is not configured');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  return {
    id: subscriptionId,
    entity: 'subscription',
    status: 'active',
    current_start: nowSec,
    current_end: nowSec + 30 * 24 * 3600,
    paid_count: 1,
    remaining_count: 11,
  };
}

/**
 * Cancels a Razorpay Subscription.
 */
async function cancelSubscription({ subscriptionId, cancelAtCycleEnd = false }) {
  if (isConfigured()) {
    const client = getClient();
    return await client.subscriptions.cancel(subscriptionId, cancelAtCycleEnd);
  }

  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Razorpay payment gateway is not configured');
  }

  return {
    id: subscriptionId,
    status: 'cancelled',
    ended_at: Math.floor(Date.now() / 1000),
  };
}

/**
 * Generates an HMAC-SHA256 Subscription Checkout Signature.
 * Formula: HMAC-SHA256(payment_id + "|" + subscription_id, secret)
 */
function generateSubscriptionSignature(subscriptionId, paymentId, secret = getKeySecret()) {
  if (!isUsableSecret(secret)) {
    throw new Error('RAZORPAY_KEY_SECRET is not configured');
  }
  const body = `${paymentId}|${subscriptionId}`;
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

/**
 * Verifies Razorpay Subscriptions Checkout signature.
 * Fails closed whenever secret is unset or placeholder.
 */
function verifySubscriptionSignature({
  subscriptionId,
  paymentId,
  signature,
  secret = getKeySecret(),
}) {
  if (!subscriptionId || !paymentId || !signature || !isUsableSecret(secret)) {
    if (isExplicitMockMode() && isUsableSecret(secret)) {
      // Fall through to HMAC verification with configured test secret
    } else {
      return false;
    }
  }

  try {
    const expectedSignature = generateSubscriptionSignature(subscriptionId, paymentId, secret);
    const sigBuf = Buffer.from(String(signature), 'utf8');
    const expBuf = Buffer.from(expectedSignature, 'utf8');
    return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
  } catch (err) {
    return false;
  }
}

/**
 * Creates a Razorpay Order (One-Time).
 */
async function createOrder({ amountPaise, currency = 'INR', receipt, notes = {} }) {
  if (isConfigured()) {
    const client = getClient();
    return await client.orders.create({
      amount: amountPaise,
      currency,
      receipt: String(receipt || Date.now()),
      notes,
    });
  }

  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Razorpay payment gateway is not configured');
  }

  const orderId = `order_test_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  return {
    id: orderId,
    entity: 'order',
    amount: amountPaise,
    amount_paid: 0,
    amount_due: amountPaise,
    currency,
    receipt: receipt || String(Date.now()),
    status: 'created',
    attempts: 0,
    notes,
    created_at: Math.floor(Date.now() / 1000),
  };
}

/**
 * Generates an HMAC-SHA256 payment signature for one-time orders.
 * Formula: HMAC-SHA256(order_id + "|" + payment_id, secret)
 */
function generatePaymentSignature(orderId, paymentId, secret = getKeySecret()) {
  if (!isUsableSecret(secret)) {
    throw new Error('RAZORPAY_KEY_SECRET is not configured');
  }
  const body = `${orderId}|${paymentId}`;
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

/**
 * Verifies Razorpay Checkout payment response signature for one-time orders.
 * Fails closed whenever secret is unset or placeholder.
 */
function verifyPaymentSignature({ orderId, paymentId, signature, secret = getKeySecret() }) {
  if (!orderId || !paymentId || !signature || !isUsableSecret(secret)) {
    if (isExplicitMockMode() && isUsableSecret(secret)) {
      // Proceed to verify with configured test secret
    } else {
      return false;
    }
  }

  try {
    const expectedSignature = generatePaymentSignature(orderId, paymentId, secret);
    const sigBuf = Buffer.from(String(signature), 'utf8');
    const expBuf = Buffer.from(expectedSignature, 'utf8');
    return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
  } catch (err) {
    return false;
  }
}

/**
 * Generates an HMAC-SHA256 webhook signature against a raw payload buffer or string.
 */
function generateWebhookSignature(rawBody, secret = getWebhookSecretEnv()) {
  if (!isUsableSecret(secret)) {
    throw new Error('RAZORPAY_WEBHOOK_SECRET is not configured');
  }
  const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
  return crypto.createHmac('sha256', secret).update(bodyBuffer).digest('hex');
}

/**
 * Verifies Razorpay Webhook signature against the raw request body.
 * Fails closed whenever secret is unset or placeholder.
 */
function verifyWebhookSignature({ rawBody, signature, secret = getWebhookSecretEnv() }) {
  if (!rawBody || !signature || !isUsableSecret(secret)) {
    if (isExplicitMockMode() && isUsableSecret(secret)) {
      // Proceed to verify with configured test secret
    } else {
      return false;
    }
  }

  try {
    const expectedSignature = generateWebhookSignature(rawBody, secret);
    const sigBuf = Buffer.from(String(signature), 'utf8');
    const expBuf = Buffer.from(expectedSignature, 'utf8');
    return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
  } catch (err) {
    return false;
  }
}

module.exports = {
  isConfigured,
  getClient,
  createPlan,
  createSubscription,
  fetchSubscription,
  cancelSubscription,
  generateSubscriptionSignature,
  verifySubscriptionSignature,
  createOrder,
  generatePaymentSignature,
  verifyPaymentSignature,
  generateWebhookSignature,
  verifyWebhookSignature,
  getPublicKey: () => getKeyId(),
  getWebhookSecret: () => getWebhookSecretEnv(),
};
