const mongoose = require('mongoose');

// An outside part bought on credit from a parts shop for a job. The customer pays
// for it on the job's bill; the garage owes the shop until it is settled.
// Not an expense: never shown in Expenses or summed by the P&L.
const vendorBillSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },

  job: { type: mongoose.Schema.ObjectId, ref: 'Job', required: true },
  vendor: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  amount: { type: Number, required: true },
  billDate: { type: Date, default: Date.now },
  reference: { type: String, trim: true },
  status: { type: String, enum: ['unsettled', 'settled'], default: 'unsettled' },
  settledAt: { type: Date, default: null },
  settledBy: { type: mongoose.Schema.ObjectId, ref: 'Admin', default: null },
  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin' },
  updated: { type: Date, default: Date.now },
  created: { type: Date, default: Date.now },
});

module.exports = mongoose.model('VendorBill', vendorBillSchema);
