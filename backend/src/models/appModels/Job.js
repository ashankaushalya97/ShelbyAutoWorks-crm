const mongoose = require('mongoose');

// One vehicle visit: opened when the vehicle arrives, billed once when done.
const serviceSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  quantity: { type: Number, default: 1 },
  price: { type: Number, required: true },
});

const jobSchema = new mongoose.Schema({
  removed: { type: Boolean, default: false },

  jobNumber: { type: String, required: true },
  client: { type: mongoose.Schema.ObjectId, ref: 'Client', required: true, autopopulate: true },
  vehicle: { type: mongoose.Schema.ObjectId, ref: 'Vehicle', required: true, autopopulate: true },
  status: {
    type: String,
    enum: ['open', 'waiting_parts', 'completed', 'billed', 'cancelled'],
    default: 'open',
  },
  openedAt: { type: Date, default: Date.now },
  completedAt: { type: Date, default: null },
  mileage: { type: Number },
  complaint: { type: String, trim: true },
  services: [serviceSchema],
  notes: { type: String, trim: true },
  // Set by "Create bill" — at most one bill per job
  invoice: { type: mongoose.Schema.ObjectId, ref: 'Invoice', default: null },
  createdBy: { type: mongoose.Schema.ObjectId, ref: 'Admin' },
  updated: { type: Date, default: Date.now },
  created: { type: Date, default: Date.now },
});

// Two jobs opened at the same moment must not share a number
jobSchema.index({ jobNumber: 1 }, { unique: true });

jobSchema.plugin(require('mongoose-autopopulate'));
module.exports = mongoose.model('Job', jobSchema);
