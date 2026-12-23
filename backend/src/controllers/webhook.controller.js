/**
 * Webhook Controller (Phase F/G Reconciliation)
 *
 * Handles incoming Razorpay webhooks:
 * - Requires raw Buffer req.rawBody and validates HMAC-SHA256 signature (fail closed)
 * - Enforces durable idempotency via WebhookEvent collection (x-razorpay-event-id or SHA-256 of rawBody)
 * - Marks failed attempts as FAILED so Razorpay retries are processed instead of suppressed
 * - Runs subscription.charged & voucher commits inside ACID transactions via runInTransaction
 * - Dedupes refund events per refundEntity.id and binds voucher commits to checkoutSessionId
 */

const crypto = require('crypto');
const WebhookEvent = require('../models/WebhookEvent');
const Subscription = require('../models/Subscription');
const Organization = require('../models/Organization');
const Payment = require('../models/Payment');
const Fee = require('../models/Fee');
const Student = require('../models/Student');
const Invoice = require('../models/Invoice');
const InvoiceSequence = require('../models/InvoiceSequence');
const LedgerEntry = require('../models/LedgerEntry');
const PaymentAttempt = require('../models/PaymentAttempt');
const Refund = require('../models/Refund');
const Voucher = require('../models/Voucher');
const VoucherReservation = require('../models/VoucherReservation');
const VoucherRedemption = require('../models/VoucherRedemption');
const { verifyWebhookSignature } = require('../config/razorpay');
const { startSafeTransaction } = require('../utils/transaction');
const {
  finalizeOnlinePaymentActivation,
  recordOnlinePaymentFailure,
  runInTransaction,
} = require('../services/subscriptionLifecycle.service');

/**
 * @desc    Handle Razorpay Webhook Events
 * @route   POST /api/webhooks/razorpay
 * @access  Public (Guarded cryptographically by HMAC-SHA256 signature)
 */
const handleRazorpayWebhook = async (req, res) => {
  let webhookRecord = null;

  try {
    const signature = req.headers['x-razorpay-signature'];
    const rawHeaderEventId = req.headers['x-razorpay-event-id'] || req.body?.event_id || req.body?.id;

    if (!signature) {
      return res.status(400).json({ success: false, message: 'Missing x-razorpay-signature header' });
    }

    // 1. Fail closed if raw body Buffer was not captured
    if (!Buffer.isBuffer(req.rawBody)) {
      return res.status(400).json({
        success: false,
        message: 'Raw request body buffer is required for webhook signature verification',
      });
    }

    // 2. Verify Webhook Signature against Raw Buffer
    const isValid = verifyWebhookSignature({ rawBody: req.rawBody, signature });

    if (!isValid) {
      console.warn('[Webhook:Razorpay] Signature verification failed');
      return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
    }

    const event = req.body?.event;
    const trimmedEventId = typeof rawHeaderEventId === 'string' ? rawHeaderEventId.trim() : '';
    const providerEventId =
      trimmedEventId ||
      `sha256:${crypto.createHash('sha256').update(req.rawBody).digest('hex')}`;

    // 3. Durable Webhook Idempotency Check (MongoDB source of truth)
    const existingEvent = await WebhookEvent.findOne({
      provider: 'RAZORPAY',
      providerEventId,
    });

    if (existingEvent) {
      if (existingEvent.status === 'FAILED') {
        // Retry previously failed webhook execution
        existingEvent.status = 'RECEIVED';
        existingEvent.processingAttempts = (existingEvent.processingAttempts || 0) + 1;
        existingEvent.errorMessage = undefined;
        await existingEvent.save();
        webhookRecord = existingEvent;
      } else {
        // Event already processed or currently processing; suppress duplicate side-effects
        return res.status(200).json({
          success: true,
          duplicate: true,
          message: 'Duplicate webhook event received and safely suppressed without duplicate side-effects',
          eventId: providerEventId,
        });
      }
    } else {
      // 4. Durably Persist Webhook Event in RECEIVED State
      try {
        webhookRecord = await WebhookEvent.create({
          provider: 'RAZORPAY',
          providerEventId,
          eventType: event || 'unknown',
          payload: req.body,
          status: 'RECEIVED',
          processingAttempts: 1,
        });
      } catch (insertErr) {
        if (insertErr.code === 11000) {
          return res.status(200).json({
            success: true,
            duplicate: true,
            message: 'Duplicate webhook event caught by unique constraint',
          });
        }
        throw insertErr;
      }
    }

    // 5. Process Financial & Subscription Events Monotonically
    const payload = req.body?.payload;

    if (event && event.startsWith('subscription.')) {
      const subscriptionEntity = payload?.subscription?.entity;
      const paymentEntity = payload?.payment?.entity;
      await processSubscriptionEvent(event, subscriptionEntity, paymentEntity);
    } else if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = payload?.payment?.entity;
      const orderId = paymentEntity?.order_id || payload?.order?.entity?.id;
      const paymentId = paymentEntity?.id;

      if (orderId) {
        await processPaymentCapturedEvent(orderId, paymentId, paymentEntity);
      }
    } else if (event === 'payment.failed') {
      const paymentEntity = payload?.payment?.entity;
      const orderId = paymentEntity?.order_id;
      if (orderId) {
        await processPaymentFailedEvent(orderId, paymentEntity);
      }
    } else if (event === 'refund.processed' || event === 'refund.created') {
      const refundEntity = payload?.refund?.entity;
      const paymentId = refundEntity?.payment_id;
      if (paymentId) {
        await processRefundEvent(paymentId, refundEntity);
      }
    }

    // 6. Mark Event PROCESSED
    webhookRecord.status = 'PROCESSED';
    webhookRecord.processedAt = new Date();
    await webhookRecord.save();

    return res.status(200).json({
      success: true,
      processed: true,
      eventId: providerEventId,
    });
  } catch (error) {
    console.error('[Webhook:Razorpay] Error processing webhook event:', error);
    if (webhookRecord) {
      webhookRecord.status = 'FAILED';
      webhookRecord.errorMessage = String(error.message || 'Processing error').slice(0, 500);
      await webhookRecord.save().catch(() => {});
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Handles all Razorpay Subscription lifecycle events.
 */
async function processSubscriptionEvent(event, subscriptionEntity, paymentEntity) {
  const subscriptionId = subscriptionEntity?.id;
  if (!subscriptionId) return;

  if (event === 'subscription.charged') {
    await runInTransaction(async (session) => {
      const sessionOpts = session ? { session } : {};
      const sessionOrderedOpts = session ? { session, ordered: true } : { ordered: true };
      const withSession = (q) => (session ? q.session(session) : q);

      const subscription = await withSession(
        Subscription.findOne({ razorpaySubscriptionId: subscriptionId }).populate('planId')
      );
      if (!subscription) {
        console.warn(`[Webhook:Subscription] Subscription ${subscriptionId} not found in database.`);
        return;
      }

      subscription.status = 'ACTIVE';
      subscription.paidCount = (subscription.paidCount || 0) + 1;
      if (subscriptionEntity?.current_start) {
        subscription.currentPeriodStart = new Date(subscriptionEntity.current_start * 1000);
      }
      if (subscriptionEntity?.current_end) {
        subscription.currentPeriodEnd = new Date(subscriptionEntity.current_end * 1000);
      }
      if (subscriptionEntity?.charge_at) {
        subscription.nextChargeAt = new Date(subscriptionEntity.charge_at * 1000);
      }
      await subscription.save(sessionOpts);

      const paymentId = paymentEntity?.id;
      if (paymentId) {
        const existingPayment = await withSession(Payment.findOne({ paymentId }));
        if (!existingPayment) {
          const amountPaise = paymentEntity.amount || subscription.amountPaise || 0;
          const amountRupees = amountPaise / 100;

          const createdPayments = await Payment.create(
            [
              {
                organizationId: subscription.organizationId,
                billingDomain: 'SAAS',
                subscriptionId: subscription._id,
                planId: subscription.planId?._id || subscription.planId,
                razorpaySubscriptionId: subscription.razorpaySubscriptionId,
                orderId: `order_sub_${paymentId}`,
                amountPaise,
                amountRupees,
                currency: paymentEntity.currency || subscription.currency || 'INR',
                provider: 'RAZORPAY',
                paymentId,
                status: 'CAPTURED',
                paymentMethod: paymentEntity.method || 'subscription_recurring',
                capturedAt: new Date(),
              },
            ],
            sessionOrderedOpts
          );
          const payment = createdPayments[0];

          const invoiceNumber = await InvoiceSequence.getNextInvoiceNumber(
            subscription.organizationId,
            'Q2-INV',
            new Date().getFullYear(),
            session
          );
          const createdInvoices = await Invoice.create(
            [
              {
                organizationId: subscription.organizationId,
                paymentId: payment._id,
                subscriptionId: subscription._id,
                invoiceNumber,
                invoiceType: 'SAAS_INVOICE',
                subtotalRupees: amountRupees,
                taxRupees: 0,
                totalRupees: amountRupees,
                currency: payment.currency,
                status: 'ISSUED',
                issuedAt: new Date(),
                paidAt: new Date(),
              },
            ],
            sessionOrderedOpts
          );
          const invoice = createdInvoices[0];

          payment.invoiceId = invoice._id;
          await payment.save(sessionOpts);

          await LedgerEntry.create(
            [
              {
                organizationId: subscription.organizationId,
                subscriptionId: subscription._id,
                paymentId: payment._id,
                invoiceId: invoice._id,
                amountPaise: payment.amountPaise,
                amountRupees: payment.amountRupees,
                currency: payment.currency,
                type: 'CREDIT',
                source: 'SAAS_SUBSCRIPTION',
                externalReference: paymentId,
                description: `SaaS Subscription Recurring Charge - ${subscription.planId?.name || 'Plan'} (${invoiceNumber})`,
              },
            ],
            sessionOrderedOpts
          );
        }
      }
    });
    return;
  }

  const subscription = await Subscription.findOne({
    razorpaySubscriptionId: subscriptionId,
  }).populate('planId');

  if (!subscription) {
    console.warn(`[Webhook:Subscription] Subscription ${subscriptionId} not found in database.`);
    return;
  }

  switch (event) {
    case 'subscription.authenticated':
      subscription.status = 'AUTHENTICATED';
      await subscription.save();
      break;

    case 'subscription.activated':
      subscription.status = 'ACTIVE';
      subscription.startedAt = subscription.startedAt || new Date();
      await subscription.save();
      await Organization.findByIdAndUpdate(subscription.organizationId, {
        subscriptionId: subscription._id,
        status: 'ACTIVE',
      });
      break;

    case 'subscription.pending':
      subscription.status = 'PENDING';
      await subscription.save();
      break;

    case 'subscription.halted':
      subscription.status = 'HALTED';
      await subscription.save();
      break;

    case 'subscription.paused':
      subscription.status = 'PAUSED';
      subscription.pausedAt = new Date();
      await subscription.save();
      break;

    case 'subscription.resumed':
      subscription.status = 'ACTIVE';
      await subscription.save();
      break;

    case 'subscription.cancelled':
      subscription.status = 'CANCELLED';
      subscription.cancelledAt = new Date();
      await subscription.save();
      break;

    case 'subscription.completed':
      subscription.status = 'COMPLETED';
      subscription.endedAt = new Date();
      await subscription.save();
      break;

    case 'subscription.updated':
      if (subscriptionEntity?.current_start) {
        subscription.currentPeriodStart = new Date(subscriptionEntity.current_start * 1000);
      }
      if (subscriptionEntity?.current_end) {
        subscription.currentPeriodEnd = new Date(subscriptionEntity.current_end * 1000);
      }
      await subscription.save();
      break;

    default:
      console.log(`[Webhook:Subscription] Unhandled subscription event: ${event}`);
  }
}

/**
 * Handles payment captured event for SaaS orders or legacy orders idempotently.
 */
async function processPaymentCapturedEvent(orderId, paymentId, paymentEntity) {
  const payment = await Payment.findOne({ orderId });
  if (payment && payment.status === 'CAPTURED') return;

  // Check if this order corresponds to a SaaS subscription checkout
  const isStudentFeePayment = Boolean(payment?.feeId && !payment?.subscriptionId);
  const subscription = !isStudentFeePayment
    ? (payment?.subscriptionId ? await Subscription.findById(payment.subscriptionId) : null) ||
      (await Subscription.findOne({
        $or: [{ 'pendingCheckout.orderId': orderId }, { orderId }],
      }))
    : null;

  if (subscription && (!payment || payment.billingDomain === 'SAAS')) {
    if (!paymentId) return;

    const checkoutSessionId =
      payment?.planSnapshot?.checkoutSessionId ||
      paymentEntity?.notes?.checkoutSessionId ||
      subscription.pendingCheckout?.checkoutSessionId ||
      null;
    const pendingVoucherId = subscription.pendingCheckout?.voucherId;

    const finalized = await finalizeOnlinePaymentActivation({
      subscription,
      orderId,
      paymentId,
      paymentMethod: paymentEntity?.method || 'webhook_captured',
    });

    // Commit matching partial-discount voucher reservation atomically inside transaction
    if (pendingVoucherId && checkoutSessionId) {
      await runInTransaction(async (session) => {
        const sessionOpts = session ? { session } : {};
        const sessionOrderedOpts = session ? { session, ordered: true } : { ordered: true };
        const withSession = (q) => (session ? q.session(session) : q);

        const heldReservation = await withSession(
          VoucherReservation.findOne({
            organizationId: subscription.organizationId,
            voucherId: pendingVoucherId,
            checkoutSessionId,
            status: 'HELD',
          }).populate('voucherId planId')
        );

        if (!heldReservation) return;

        const voucherId = heldReservation.voucherId?._id || heldReservation.voucherId;
        const limit = heldReservation.voucherId?.globalRedemptionLimit || 1000000;

        const updatedVoucher = await Voucher.findOneAndUpdate(
          {
            _id: voucherId,
            currentRedemptionCount: { $lt: limit },
          },
          { $inc: { currentRedemptionCount: 1 } },
          { new: true, ...sessionOpts }
        );

        heldReservation.status = 'COMMITTED';
        await heldReservation.save(sessionOpts);

        if (updatedVoucher && updatedVoucher.currentRedemptionCount >= updatedVoucher.globalRedemptionLimit) {
          await Voucher.findByIdAndUpdate(
            updatedVoucher._id,
            { status: 'EXHAUSTED' },
            sessionOpts
          );
        }

        const existingRedemption = await withSession(
          VoucherRedemption.findOne({
            idempotencyKey: heldReservation.checkoutSessionId,
            status: 'COMPLETED',
          })
        );

        if (!existingRedemption && finalized?.subscription) {
          const createdRedemptions = await VoucherRedemption.create(
            [
              {
                voucherId: updatedVoucher?._id || voucherId,
                organizationId: subscription.organizationId,
                subscriptionId: finalized.subscription._id,
                paymentId: finalized.payment?._id,
                invoiceId: finalized.invoice?._id,
                planId:
                  heldReservation.planId?._id ||
                  finalized.subscription.planId?._id ||
                  finalized.subscription.planId,
                billingCycle: heldReservation.billingCycle,
                benefitType: 'DISCOUNT',
                originalAmountRupees: heldReservation.originalAmountRupees,
                discountAmountRupees: heldReservation.discountAmountRupees,
                finalPayableRupees: heldReservation.finalPayableRupees,
                isZeroPayable: false,
                status: 'COMPLETED',
                idempotencyKey: heldReservation.checkoutSessionId,
                redeemedBy: heldReservation.heldBy,
                redeemedAt: new Date(),
              },
            ],
            sessionOrderedOpts
          );
          const redemption = createdRedemptions[0];

          await Subscription.findByIdAndUpdate(
            finalized.subscription._id,
            {
              activationMethod: 'VOUCHER',
              lastVoucherId: updatedVoucher?._id || voucherId,
              lastVoucherReference:
                updatedVoucher?.reference || subscription.pendingCheckout?.voucherReference,
            },
            sessionOpts
          );

          if (finalized.payment) {
            await Payment.findByIdAndUpdate(
              finalized.payment._id,
              {
                voucherRedemptionId: redemption._id,
                discountRupees: heldReservation.discountAmountRupees,
                paymentMethod: 'subscription_discounted_online',
              },
              sessionOpts
            );
          }

          if (finalized.invoice) {
            await Invoice.findByIdAndUpdate(
              finalized.invoice._id,
              {
                voucherRedemptionId: redemption._id,
                subtotalRupees: heldReservation.originalAmountRupees,
                originalAmountRupees: heldReservation.originalAmountRupees,
                discountRupees: heldReservation.discountAmountRupees,
                totalRupees: heldReservation.finalPayableRupees,
              },
              sessionOpts
            );
          }
        }
      });
    }
    return;
  }

  if (!payment) return;

  const tx = await startSafeTransaction();
  const session = tx.session;
  const sessionOpts = session ? { session } : {};
  const sessionOrderedOpts = session ? { session, ordered: true } : { ordered: true };
  const withSession = (q) => (session ? q.session(session) : q);

  try {
    const txPayment = await withSession(Payment.findOne({ orderId }));
    if (!txPayment || txPayment.status === 'CAPTURED') {
      await tx.commit();
      return;
    }

    txPayment.status = 'CAPTURED';
    txPayment.paymentId = paymentId || txPayment.paymentId;
    txPayment.capturedAt = new Date();
    if (paymentEntity?.method) {
      txPayment.paymentMethod = paymentEntity.method;
    }

    if (txPayment.feeId) {
      const fee = await withSession(Fee.findById(txPayment.feeId));
      if (fee) {
        let invoiceNumber = txPayment.receiptNo;
        if (!txPayment.invoiceId) {
          invoiceNumber = await InvoiceSequence.getNextInvoiceNumber(
            txPayment.organizationId,
            'Q2-INV',
            new Date().getFullYear(),
            session
          );
          txPayment.receiptNo = invoiceNumber;

          const createdInvoices = await Invoice.create(
            [
              {
                organizationId: txPayment.organizationId,
                hostelId: txPayment.hostelId || null,
                studentId: txPayment.studentId,
                paymentId: txPayment._id,
                feeId: fee._id,
                invoiceNumber,
                subtotalRupees: txPayment.amountRupees,
                totalRupees: txPayment.amountRupees,
                status: 'PAID',
                issuedAt: new Date(),
                paidAt: new Date(),
                notes: `Razorpay Webhook Captured (${paymentId || orderId})`,
              },
            ],
            sessionOrderedOpts
          );
          txPayment.invoiceId = createdInvoices[0]._id;

          await LedgerEntry.create(
            [
              {
                organizationId: txPayment.organizationId,
                hostelId: txPayment.hostelId || null,
                studentId: txPayment.studentId,
                feeId: fee._id,
                paymentId: txPayment._id,
                invoiceId: createdInvoices[0]._id,
                amountPaise: txPayment.amountPaise,
                amountRupees: txPayment.amountRupees,
                currency: txPayment.currency || 'INR',
                type: 'CREDIT',
                source: 'ONLINE_PAYMENT',
                externalReference: paymentId || txPayment.orderId,
                description: `Razorpay Webhook Online Payment for ${fee.month}`,
                metadata: { orderId, receiptNo: invoiceNumber },
              },
            ],
            sessionOrderedOpts
          );

          await PaymentAttempt.create(
            [
              {
                organizationId: txPayment.organizationId,
                paymentId: txPayment._id,
                providerOrderId: orderId,
                providerPaymentId: paymentId,
                status: 'CAPTURED',
                metadata: { invoiceNumber, source: 'webhook' },
              },
            ],
            sessionOrderedOpts
          );
        } else {
          await Invoice.findByIdAndUpdate(
            txPayment.invoiceId,
            { status: 'PAID', paidAt: new Date() },
            sessionOpts
          );
        }

        fee.paidAmount = (fee.paidAmount || 0) + txPayment.amountRupees;
        const totalDue = (fee.amount || 0) + (fee.lateFee || 0) - (fee.discount || 0);
        if (fee.paidAmount >= totalDue) {
          fee.status = 'paid';
        } else if (fee.paidAmount > 0) {
          fee.status = 'partial';
        }
        fee.paidDate = new Date();
        fee.paymentMode = paymentEntity?.method === 'upi' ? 'upi' : 'online';
        if (invoiceNumber) {
          fee.receiptNo = invoiceNumber;
        }
        await fee.save(sessionOpts);

        if (fee.status === 'paid' && txPayment.studentId) {
          const student = await withSession(Student.findById(txPayment.studentId));
          if (student && student.validDate) {
            const nextValid = new Date(student.validDate);
            nextValid.setMonth(nextValid.getMonth() + 1);
            await Student.findByIdAndUpdate(student._id, { validDate: nextValid }, sessionOpts);
          }
        }
      }
    } else if (txPayment.invoiceId) {
      await Invoice.findByIdAndUpdate(
        txPayment.invoiceId,
        { status: 'ISSUED', paidAt: new Date() },
        sessionOpts
      );
    }

    await txPayment.save(sessionOpts);
    await tx.commit();
  } catch (err) {
    await tx.abort();
    throw err;
  }
}

/**
 * Handles payment failure event without corrupting active subscription state.
 */
async function processPaymentFailedEvent(orderId, paymentEntity) {
  await recordOnlinePaymentFailure({
    orderId,
    code: paymentEntity?.error_code || 'PAYMENT_FAILED',
    reason: paymentEntity?.error_description || 'Payment failed at provider',
  });
}

/**
 * Handles refund processed/created event idempotently per refundEntity.id.
 */
async function processRefundEvent(paymentId, refundEntity) {
  const refundId = refundEntity?.id ? String(refundEntity.id).trim() : null;
  const payment = await Payment.findOne({ paymentId });
  if (!payment) return;

  if (refundId) {
    if (payment.refundId === refundId) {
      return;
    }
    const [existingRefund, existingLedger] = await Promise.all([
      Refund.findOne({
        organizationId: payment.organizationId,
        providerRefundId: refundId,
        status: 'REFUNDED',
      }).lean(),
      LedgerEntry.findOne({
        organizationId: payment.organizationId,
        source: 'REFUND',
        externalReference: refundId,
      }).lean(),
    ]);
    if (existingRefund || existingLedger) {
      return;
    }
  }

  const refundPaise = refundEntity?.amount || payment.amountPaise;
  const refundRupees = refundPaise / 100;

  await runInTransaction(async (session) => {
    const sessionOpts = session ? { session } : {};
    const sessionOrderedOpts = session ? { session, ordered: true } : { ordered: true };
    const withSession = (q) => (session ? q.session(session) : q);

    const txPayment = await withSession(Payment.findById(payment._id));
    if (!txPayment) return;
    if (refundId && txPayment.refundId === refundId) return;

    const newRefundedPaise = Math.min(
      txPayment.amountPaise,
      (txPayment.refundedAmountPaise || 0) + refundPaise
    );
    const newRefundedRupees = newRefundedPaise / 100;

    txPayment.refundedAt = new Date();
    if (refundId) txPayment.refundId = refundId;
    txPayment.refundedAmountPaise = newRefundedPaise;
    txPayment.refundedAmountRupees = newRefundedRupees;
    if (newRefundedPaise >= txPayment.amountPaise) {
      txPayment.status = 'REFUNDED';
    }
    await txPayment.save(sessionOpts);

    if (txPayment.status === 'REFUNDED' && txPayment.invoiceId) {
      await Invoice.findByIdAndUpdate(txPayment.invoiceId, { status: 'REFUNDED' }, sessionOpts);
    }

    if (refundId) {
      await Refund.create(
        [
          {
            organizationId: txPayment.organizationId,
            hostelId: txPayment.hostelId || null,
            paymentId: txPayment._id,
            feeId: txPayment.feeId || null,
            invoiceId: txPayment.invoiceId || null,
            amountPaise: refundPaise,
            amountRupees: refundRupees,
            currency: txPayment.currency || 'INR',
            providerRefundId: refundId,
            status: 'REFUNDED',
            reason: 'Razorpay webhook refund',
            processedAt: new Date(),
          },
        ],
        sessionOrderedOpts
      ).catch(() => {});
    }

    await LedgerEntry.create(
      [
        {
          organizationId: txPayment.organizationId,
          subscriptionId: txPayment.subscriptionId,
          paymentId: txPayment._id,
          invoiceId: txPayment.invoiceId,
          amountPaise: refundPaise,
          amountRupees: refundRupees,
          currency: txPayment.currency || 'INR',
          type: 'DEBIT',
          source: 'REFUND',
          externalReference: refundId || `rfnd_${txPayment._id}`,
          description: `Razorpay Webhook Refund Processed (${refundId || 'webhook'})`,
        },
      ],
      sessionOrderedOpts
    ).catch((e) => console.warn('[Webhook:Refund] LedgerEntry notice:', e.message));
  });
}

module.exports = {
  handleRazorpayWebhook,
};
