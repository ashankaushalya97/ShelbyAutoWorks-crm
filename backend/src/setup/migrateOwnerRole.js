require('dotenv').config({ path: '.env' });
const mongoose = require('mongoose');

mongoose.connect(process.env.DATABASE);

async function migrate() {
  try {
    const Admin = require('../models/coreModels/Admin');

    const { modifiedCount } = await Admin.updateMany({ role: 'owner' }, { role: 'admin' });

    console.log(`✅ Converted ${modifiedCount} owner account(s) to admin`);
    console.log('🥳 Role migration complete');
    process.exit(0);
  } catch (e) {
    console.error('🚫 Migration failed:', e.message);
    process.exit(1);
  }
}

migrate();
