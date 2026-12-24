const dns = require('dns');
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const express = require('express');
const http = require('http');
const cors = require('cors');
const connectDB = require('./config/db');
const { disconnectRedis } = require('./config/redis');
const initSocket = require('./socket');
const { initBackgroundSystem, shutdownBackgroundSystem } = require('./jobs');
const compression = require('compression');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const mongoSanitize = require('express-mongo-sanitize');

// Route imports
const authRoutes = require('./routes/auth.routes');
const studentsRoutes = require('./routes/students.routes');
const roomsRoutes = require('./routes/rooms.routes');
const feesRoutes = require('./routes/fees.routes');
const attendanceRoutes = require('./routes/attendance.routes');
const messRequestsRoutes = require('./routes/messRequests.routes');
const feedbackRoutes = require('./routes/feedback.routes');
const notificationsRoutes = require('./routes/notifications.routes');
const uploadRoutes = require('./routes/upload.routes');
const chatRoutes = require('./routes/chat.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const analyticsRoutes = require('./routes/analytics.routes');
const laundryRoutes = require('./routes/laundry.routes');
const ratingRoutes = require('./routes/rating.routes');
const settingsRoutes = require('./routes/settings.routes');
const superAdminRoutes = require('./routes/superAdmin.routes');
const expensesRoutes = require('./routes/expenses.routes');
const paymentRoutes = require('./routes/payment.routes');
const webhookRoutes = require('./routes/webhook.routes');
const healthRoutes = require('./routes/health.routes');
const billingRoutes = require('./routes/billing.routes');
const hostelsRoutes = require('./routes/hostels.routes');
const adminManagementRoutes = require('./routes/adminManagement.routes');
const receiptRoutes = require('./routes/receipt.routes');
const policiesRoutes = require('./routes/policies.routes');
const studentDocumentsRoutes = require('./routes/studentDocuments.routes');
const supportTicketRoutes = require('./routes/supportTicket.routes');
const featureUsageRoutes = require('./routes/featureUsage.routes');
const registrationFormRoutes = require('./routes/registrationForm.routes');
const courseCatalogRoutes = require('./routes/courseCatalog.routes');
const customizationRequestRoutes = require('./routes/customizationRequest.routes');
const enquiryRoutes = require('./routes/enquiry.routes');
const publicDirectoryRoutes = require('./routes/publicDirectory.routes');
const { getDynamicSitemapXml } = require('./controllers/publicDirectory.controller');
const { verifyPolicyGate } = require('./middleware/policyGate.middleware');
const { superAdminVoucherRoutes, checkoutVoucherRoutes } = require('./routes/voucher.routes');
const { requestLogger } = require('./middleware/requestLogger.middleware');
const { requestIdMiddleware } = require('./middleware/requestId.middleware');

// Connect to MongoDB
connectDB();

const app = express();
let io = null;

// Trust proxy required for express-rate-limit behind a reverse proxy (like Render)
app.set('trust proxy', 1);

// Correlation ID middleware (Phase G observability & AsyncLocalStorage propagation)
app.use(requestIdMiddleware);

// Compress all responses
app.use(compression());

// Set security HTTP headers (enforce long-lived HSTS for hosteliq.in / API)
app.use(
  helmet({
    hsts: {
      maxAge: 63072000,
      includeSubDomains: true,
      preload: true,
    },
  })
);

// Global rate limiting (1000 requests per 15 minutes to prevent DoS)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: { success: false, message: 'Too many requests from this IP, please try again after 15 minutes.' },
});
app.use('/api', limiter);

// CORS configuration - production domain hosteliq.in, Vercel, Render, and local environments
const { corsOptions } = require('./config/cors');
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Analytics Logger Middleware
app.use(requestLogger);

// Larger 10mb body limits strictly scoped to policy and registration-form routes
const largeJsonParser = express.json({ limit: '10mb' });
const largeUrlEncodedParser = express.urlencoded({ extended: true, limit: '10mb' });
app.use('/api/policies', largeJsonParser, largeUrlEncodedParser);
app.use('/api/registration-forms', largeJsonParser, largeUrlEncodedParser);

// Global body parsing (2mb limit); capture rawBody ONLY for webhook cryptographic signature checks
app.use(
  express.json({
    limit: '2mb',
    verify: (req, res, buf) => {
      if (req.originalUrl && req.originalUrl.startsWith('/api/webhooks')) {
        req.rawBody = buf;
      }
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Data sanitization against NoSQL query injection
app.use(mongoSanitize());

// Anti-caching header middleware for private dynamic API routes (public directory sets edge/browser caching)
app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/public')) {
    return next();
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Attach io to every request (null in serverless mode where Socket.io server isn't started)
app.use((req, res, next) => {
  req.io = io;
  next();
});

// Health check & diagnostic routes (Phase G: Liveness & Readiness Probes)
app.use('/api/health', healthRoutes);
app.use('/health', healthRoutes);

// Public SEO Directory & Dynamic XML Sitemap (before verifyPolicyGate)
app.get('/sitemap.xml', getDynamicSitemapXml);
app.use('/api/public', publicDirectoryRoutes);

// Mount auth routes (supports both direct domain /auth/google/callback and /api/auth/google/callback)
app.use('/auth', authRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/policies', policiesRoutes);
app.use('/api/student/documents', studentDocumentsRoutes);

// Mandatory Student Policy Acceptance Gate: Blocks protected student endpoints when policy acceptance is pending
app.use('/api', verifyPolicyGate);
app.use('/api/students', studentsRoutes);
app.use('/api/registration-forms', registrationFormRoutes);
app.use('/api/course-catalog', courseCatalogRoutes);
app.use('/api/customization-requests', customizationRequestRoutes);
app.use('/api/support-tickets', supportTicketRoutes);
app.use('/api/rooms', roomsRoutes);
app.use('/api/fees', feesRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/mess-requests', messRequestsRoutes);
app.use('/api', feedbackRoutes); // /api/complaints, /api/suggestions
app.use('/api/notifications', notificationsRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/feature-usage', featureUsageRoutes);
app.use('/api/laundry', laundryRoutes);
app.use('/api/rating', ratingRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/super-admin', superAdminRoutes);
app.use('/api/super-admin/vouchers', superAdminVoucherRoutes);
app.use('/api/expenses', expensesRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/billing/vouchers', checkoutVoucherRoutes);
app.use('/api/subscriptions', billingRoutes);
app.use('/api/hostels', hostelsRoutes);
app.use('/api/admins', adminManagementRoutes);
app.use('/api/admin-management', adminManagementRoutes);
app.use('/api/receipts', receiptRoutes);
app.use('/api/webhooks', webhookRoutes);
app.use('/api/enquiries', enquiryRoutes);
app.use('/api/connect', enquiryRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Route ${req.originalUrl} not found`,
    },
    message: `Route ${req.originalUrl} not found`,
    requestId: req.requestId,
  });
});

// Centralized Global Error Handler
app.use((err, req, res, next) => {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal Server Error';
  let errorCode = err.errorCode || 'INTERNAL_ERROR';

  // Handle Mongoose cast errors (invalid ObjectId)
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid format for parameter '${err.path}'`;
    errorCode = 'INVALID_ID_FORMAT';
  }

  // Handle Mongoose duplicate key
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    message = `Duplicate entry: '${field}' must be unique`;
    errorCode = 'DUPLICATE_ENTRY';
  }

  // Handle Mongoose validation errors
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
    errorCode = 'VALIDATION_ERROR';
  }

  if (process.env.NODE_ENV !== 'production' && statusCode === 500) {
    console.error(`[UNHANDLED ERROR][${req.requestId || 'no_req_id'}]`, err.stack);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code: errorCode,
      message,
      ...(process.env.NODE_ENV === 'development' && statusCode === 500 ? { stack: err.stack } : {}),
    },
    message, // Backwards compatibility with existing frontends checking res.data.message
    requestId: req.requestId,
  });
});

function validateStartupJwtConfig() {
  if (process.env.NODE_ENV === 'test') return;
  for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
    const val = (process.env[key] || '').trim();
    if (!val || val.length < 32) {
      const msg = `${key} is missing or shorter than 32 characters. Configure a strong random ${key} before serving traffic.`;
      if (process.env.NODE_ENV === 'production') {
        console.error(`[startup:security] FATAL: ${msg}`);
        process.exit(1);
      } else {
        console.warn(`[startup:security] WARNING: ${msg}`);
      }
    }
  }
}

if (require.main === module) {
  validateStartupJwtConfig();

  const httpServer = http.createServer(app);
  io = initSocket(httpServer);

  let isShuttingDown = false;
  const gracefulShutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`\n🛑 Received ${signal}. Starting graceful shutdown...`);

    const forceTimer = setTimeout(() => {
      console.error('⏰ Forcefully shutting down due to timeout.');
      process.exit(1);
    }, 10000);
    if (typeof forceTimer.unref === 'function') forceTimer.unref();

    try {
      if (io && typeof io.close === 'function') {
        io.close();
      }
      if (typeof httpServer.closeIdleConnections === 'function') {
        httpServer.closeIdleConnections();
      }

      await new Promise((resolve) => {
        httpServer.close(() => {
          console.log('🚪 HTTP server closed.');
          resolve();
        });
      });

      await shutdownBackgroundSystem();
      await disconnectRedis();

      const mongoose = require('mongoose');
      await mongoose.connection.close(false);
      console.log('📦 MongoDB connection closed cleanly.');

      clearTimeout(forceTimer);
      process.exit(0);
    } catch (err) {
      console.error('❌ Error during graceful shutdown:', err);
      clearTimeout(forceTimer);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    console.error(
      JSON.stringify({
        level: 'ERROR',
        event: 'UNHANDLED_REJECTION',
        timestamp: new Date().toISOString(),
        message: reason instanceof Error ? reason.message : String(reason),
        stack: process.env.NODE_ENV !== 'production' && reason instanceof Error ? reason.stack : undefined,
      })
    );
  });

  process.on('uncaughtException', (err) => {
    console.error(
      JSON.stringify({
        level: 'FATAL',
        event: 'UNCAUGHT_EXCEPTION',
        timestamp: new Date().toISOString(),
        message: err?.message || String(err),
        stack: err?.stack,
      })
    );
    gracefulShutdown('UNCAUGHT_EXCEPTION');
  });

  const PORT = process.env.PORT || 5000;
  httpServer.listen(PORT, async () => {
    console.log(`\n🚀 Hosteliq Backend running on port ${PORT}`);
    console.log(`📡 Socket.io enabled`);
    console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}\n`);

    // Validate centralized email transport & verified sender on startup
    try {
      const { validateResendStartupConfig } = require('./services/resend.service');
      validateResendStartupConfig();
    } catch (mailStartupErr) {
      console.warn('[mail:startup] Notice:', mailStartupErr.message);
    }

    // Initialize distributed background job system & repeatable schedules
    initBackgroundSystem().catch((err) =>
      console.error('❌ Failed to initialize background system:', err)
    );

    // Seed admin automatically on startup using environment variables
    const User = require('./models/User');
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (adminEmail && adminPassword) {
      User.findOne({ email: adminEmail })
        .then((admin) => {
          if (!admin) {
            console.log('⏳ Seeding admin user automatically...');
            new User({
              name: 'Admin',
              email: adminEmail,
              username: adminEmail.split('@')[0],
              password: adminPassword,
              role: 'admin',
              hostels: ['Q2', 'Q2.0', 'Q2.1'],
            })
              .save()
              .then(() => console.log('✅ Admin user seeded successfully!'))
              .catch((err) => console.error('❌ Error seeding admin:', err));
          } else {
            console.log('✅ Admin user already exists.');
          }
        })
        .catch((err) => console.error('❌ Error checking admin:', err));
    }
  });
}

module.exports = app;
