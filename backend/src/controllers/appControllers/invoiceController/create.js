const schema = require('./schemaValidate');
const createInvoiceRecord = require('./createInvoiceRecord');

const create = async (req, res) => {
  let body = req.body;

  const { error, value } = schema.validate(body);
  if (error) {
    const { details } = error;
    return res.status(400).json({
      success: false,
      result: null,
      message: details[0]?.message,
    });
  }

  const { items = [], taxRate = 0, discount = 0 } = value;

  const finalInvoice = await createInvoiceRecord({
    body: { ...body, items, taxRate, discount },
    adminId: req.admin._id,
  });

  return res.status(200).json({
    success: true,
    result: finalInvoice,
    message: 'Invoice created successfully',
  });
};

module.exports = create;
