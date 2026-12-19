const JOB_STATUSES = ['open', 'waiting_parts', 'completed', 'billed', 'cancelled'];

// 'billed' is only ever set by the billing action; 'billed' and 'cancelled' are final.
const TRANSITIONS = {
  open: ['waiting_parts', 'completed', 'cancelled'],
  waiting_parts: ['open', 'completed', 'cancelled'],
  completed: ['open'],
  billed: [],
  cancelled: [],
};

const canTransition = (from, to) => Boolean(TRANSITIONS[from]?.includes(to));

// 'JOB-YYYYMM-NNN', sequence restarting each month (same scheme as INV- numbers)
const nextJobNumber = (lastNumber, date) => {
  const prefix = `JOB-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`;
  const lastSeq =
    lastNumber && lastNumber.startsWith(`${prefix}-`) ? parseInt(lastNumber.split('-')[2], 10) : 0;
  return `${prefix}-${String((lastSeq || 0) + 1).padStart(3, '0')}`;
};

module.exports = { JOB_STATUSES, canTransition, nextJobNumber };
