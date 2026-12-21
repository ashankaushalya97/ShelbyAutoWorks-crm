// A bill's status follows its payments: fully paid → 'paid'; a 'paid' bill that is
// no longer fully paid (payment deleted or reduced) → back to 'pending'.
// Cancelled and refunded bills are left as they are.
const statusAfterPayment = (currentStatus, paymentStatus) => {
  if (['cancelled', 'refunded'].includes(currentStatus)) return currentStatus;
  if (paymentStatus === 'paid') return 'paid';
  if (currentStatus === 'paid') return 'pending';
  return currentStatus;
};

module.exports = { statusAfterPayment };
