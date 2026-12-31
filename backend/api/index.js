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

const { createConnector } = require('./_connect');

// Connect on the first request (and again after a failure or a drop), not once at
// cold start: a failed start-up connection used to leave the instance broken, every
// query then failing with "buffering timed out after 10000ms".
const ensureConnected = createConnector(
  async () => {
    await mongoose.connect(process.env.DATABASE, {
      maxIdleTimeMS: 5000,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 10000,
    });
    // Vercel freezes the function between requests and connections left open go stale
    // ("connection timed out"). This closes idle ones before the instance is suspended.
    attachDatabasePool(mongoose.connection.getClient());
  },
  () => mongoose.connection.readyState === 1
);
mongoose.connection.on('error', (error) => console.error(`MongoDB error → ${error.message}`));

for (const filePath of globSync('./src/models/**/*.js')) {
  require(path.resolve(filePath));
}

const app = require('../src/app');

module.exports = async (req, res) => {
  // CORS preflights don't need the database
  if (req.method !== 'OPTIONS') {
    try {
      await ensureConnected();
    } catch (error) {
      console.error(`MongoDB connection failed → ${error.message}`);
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      if (req.headers.origin) {
        // so the browser shows this message, not a CORS error
        res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
      }
      res.end(
        JSON.stringify({
          success: false,
          result: null,
          message: 'Could not reach the database. Please try again.',
        })
      );
      return;
    }
  }
  return app(req, res);
};
