const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const app = require('../src/app');

// Vercel serverless export: src/app guards listen(), Socket.io, and BullMQ workers
// behind `if (require.main === module)`, so this handler only exports the Express app.
module.exports = app;
