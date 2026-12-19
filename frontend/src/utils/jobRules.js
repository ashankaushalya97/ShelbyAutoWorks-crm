// UI mirror of backend/src/controllers/appControllers/jobController/jobRules.js.
// The backend enforces these; the UI only uses them to offer valid choices.

export const JOB_STATUS = {
  open: { label: 'Open', color: 'blue' },
  waiting_parts: { label: 'Waiting parts', color: 'orange' },
  completed: { label: 'Completed', color: 'green' },
  billed: { label: 'Billed', color: 'purple' },
  cancelled: { label: 'Cancelled', color: 'default' },
};

export const ACTIVE_JOB_STATUSES = ['open', 'waiting_parts', 'completed'];

const TRANSITIONS = {
  open: ['waiting_parts', 'completed', 'cancelled'],
  waiting_parts: ['open', 'completed', 'cancelled'],
  completed: ['open'],
  billed: [],
  cancelled: [],
};

export const nextStatuses = (status) => TRANSITIONS[status] || [];

export const formatLKR = (n) =>
  `LKR ${Number(n || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 })}`;
