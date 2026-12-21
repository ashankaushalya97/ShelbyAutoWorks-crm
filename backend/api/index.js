// Vercel entry point: the same Express app as src/server.js, exported as a
// serverless function instead of listening on a port. Local dev still uses
// `npm run dev` (src/server.js).
require('module-alias/register');
const path = require('path');
const mongoose = require('mongoose');
const { globSync } = require('glob');

// Runs once per cold start; warm invocations reuse this connection
mongoose.connect(process.env.DATABASE);
mongoose.connection.on('error', (error) => console.error(`MongoDB error → ${error.message}`));

for (const filePath of globSync('./src/models/**/*.js')) {
  require(path.resolve(filePath));
}

module.exports = require('../src/app');
