// Vercel entry point: the same Express app as src/server.js, exported as a
// serverless function instead of listening on a port. Local dev still uses
// `npm run dev` (src/server.js).
// The code finds models/controllers with paths like './src/...', relative to the
// working directory, and on Vercel that is the repo root, so start from backend/
const path = require('path');
process.chdir(path.join(__dirname, '..'));
// '@/' means src/. Set here rather than read from package.json, which Vercel may not ship
require('module-alias').addAlias('@', path.join(__dirname, '../src'));
const mongoose = require('mongoose');
const { attachDatabasePool } = require('@vercel/functions');
const { globSync } = require('glob');

// Runs once per cold start; warm invocations reuse this connection.
// A failed connection must not crash the function: log it, and requests then fail with an error
mongoose
  .connect(process.env.DATABASE, { maxIdleTimeMS: 5000, minPoolSize: 0 })
  .catch((error) => console.error(`MongoDB connection failed → ${error.message}`));
// Vercel freezes the function between requests and connections left open go stale
// ("connection timed out"). This closes idle ones before the instance is suspended.
attachDatabasePool(mongoose.connection.getClient());
mongoose.connection.on('error', (error) => console.error(`MongoDB error → ${error.message}`));

for (const filePath of globSync('./src/models/**/*.js')) {
  require(path.resolve(filePath));
}

module.exports = require('../src/app');
