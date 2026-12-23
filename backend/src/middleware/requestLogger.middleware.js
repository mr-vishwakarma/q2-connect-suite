const { getRequestId } = require('./requestId.middleware');

const SLOW_REQUEST_THRESHOLD_MS = Number(process.env.SLOW_REQUEST_THRESHOLD_MS || 1000);

const requestCounts = {
  total: 0,
  byMethod: {},
  byEndpoint: {},
  errors: 0,
  slowRequests: 0,
  lastSlowRequest: null,
};

const startTime = Date.now();

const requestLogger = (req, res, next) => {
  // Count only API requests
  if (!req.originalUrl || !req.originalUrl.startsWith('/api')) {
    return next();
  }

  requestCounts.total++;

  const method = req.method;
  requestCounts.byMethod[method] = (requestCounts.byMethod[method] || 0) + 1;

  // Normalize endpoint to prevent unbounded memory leak from raw IDs
  let endpoint = req.originalUrl.split('?')[0];
  endpoint = endpoint
    .replace(/\/[0-9a-fA-F]{24}(\/|$)/g, '/:id$1')
    .replace(/\/[0-9a-fA-F-]{36}(\/|$)/g, '/:id$1')
    .replace(/\/\d+(\/|$)/g, '/:id$1');

  // Hard cap to ensure bounded memory usage
  if (Object.keys(requestCounts.byEndpoint).length < 500 || requestCounts.byEndpoint[endpoint]) {
    requestCounts.byEndpoint[endpoint] = (requestCounts.byEndpoint[endpoint] || 0) + 1;
  } else {
    requestCounts.byEndpoint['/api/other'] = (requestCounts.byEndpoint['/api/other'] || 0) + 1;
  }

  const reqStart = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - reqStart) / 1e6;
    if (res.statusCode >= 400) {
      requestCounts.errors++;
    }
    if (durationMs > SLOW_REQUEST_THRESHOLD_MS) {
      requestCounts.slowRequests++;
      requestCounts.lastSlowRequest = {
        requestId: req.requestId || getRequestId(),
        method,
        endpoint,
        statusCode: res.statusCode,
        durationMs: Number(durationMs.toFixed(2)),
        timestamp: new Date().toISOString(),
      };
    }
  });

  next();
};

const getStats = () => {
  return {
    ...requestCounts,
    uptimeSeconds: Math.floor((Date.now() - startTime) / 1000),
  };
};

module.exports = { requestLogger, getStats };
