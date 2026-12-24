/**
 * Safe, Idempotent, Non-Destructive MongoDB Index Synchronization Script
 *
 * Calls Model.createIndexes() across all Mongoose models to ensure optimized
 * ESR, sparse, partial-unique, collation, and transient TTL indexes exist.
 *
 * SAFETY GUARANTEES:
 * - Never drops collections or documents
 * - Never calls syncIndexes() (does not drop existing production indexes automatically)
 * - Supports --dry-run to inspect declared indexes without connecting to MongoDB
 */

const fs = require('fs');
const path = require('path');
const dns = require('dns');

const isDryRun = process.argv.includes('--dry-run');

const envCandidates = [
  process.env.DOTENV_CONFIG_PATH,
  path.resolve(__dirname, '../../.env'),
].filter(Boolean);

for (const candidate of envCandidates) {
  if (fs.existsSync(candidate)) {
    require('dotenv').config({ path: candidate });
    break;
  }
}
require('dotenv').config();

try {
  dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
} catch {
  // Non-fatal DNS fallback
}

const mongoose = require('mongoose');
mongoose.set('autoIndex', false);

const REQUIRED_ANALYTICS_MODELS = ['FeatureUsageEvent', 'FeatureUsageDaily'];

function loadAllModels() {
  const modelsDir = path.resolve(__dirname, '../models');
  const files = fs
    .readdirSync(modelsDir)
    .filter((f) => f.endsWith('.js'))
    .sort();

  const models = [];
  for (const file of files) {
    const exported = require(path.join(modelsDir, file));
    if (exported && exported.modelName && exported.schema) {
      models.push(exported);
    }
  }

  for (const modelName of REQUIRED_ANALYTICS_MODELS) {
    if (!models.some((m) => m.modelName === modelName)) {
      const fallbackModel = require(path.join(modelsDir, `${modelName}.js`));
      if (fallbackModel && fallbackModel.modelName && fallbackModel.schema) {
        models.push(fallbackModel);
      }
    }
  }

  return models;
}

async function main() {
  const models = loadAllModels();
  console.log(`[IndexSync] Loaded ${models.length} Mongoose models.`);

  if (isDryRun) {
    let totalIndexes = 0;
    for (const model of models) {
      const idxs = model.schema.indexes();
      totalIndexes += idxs.length;
      console.log(`  - ${model.modelName}: ${idxs.length} schema-declared index(es)`);
    }
    console.log(`[IndexSync] Dry-run complete (${totalIndexes} declared compound/custom indexes). No DB writes performed.`);
    return;
  }

  const mongoUri = (process.env.MONGODB_URI || '').trim();
  if (!mongoUri) {
    console.error('[IndexSync] MONGODB_URI is required unless running with --dry-run.');
    process.exit(1);
  }

  let connected = false;
  try {
    console.log('[IndexSync] Connecting to MongoDB with autoIndex=false...');
    await mongoose.connect(mongoUri, {
      autoIndex: false,
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 20000,
      connectTimeoutMS: 20000,
      socketTimeoutMS: 60000,
    });
    connected = true;
    console.log(`[IndexSync] Connected to ${mongoose.connection.host} (db: ${mongoose.connection.name})`);

    const summary = [];
    for (const model of models) {
      try {
        await model.createIndexes();
        const declared = model.schema.indexes().length;
        summary.push({ model: model.modelName, status: 'OK', declared });
        console.log(`  ✓ ${model.modelName}: createIndexes() succeeded (${declared} schema indexes)`);
      } catch (err) {
        summary.push({ model: model.modelName, status: 'ERROR', error: err.message });
        console.error(`  ✗ ${model.modelName}: createIndexes() failed: ${err.message}`);
      }
    }

    const failed = summary.filter((s) => s.status === 'ERROR');
    console.log(
      `[IndexSync] Completed: ${summary.length - failed.length} succeeded, ${failed.length} failed.`
    );
    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (connected || mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error('[IndexSync] Fatal error:', err.message);
  process.exit(1);
});
