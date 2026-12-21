const pug = require('pug');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const moment = require('moment');

// Renders a printable garage document (bill or quotation) as branded HTML.
// `doc` is 'invoice' or 'quote'; `sections` optionally splits items into Services/Parts.
const renderGarageDoc = async ({ doc, model, sections = null }) => {
  const settingsList = await mongoose.model('Setting').find({ removed: false });
  const settings = {};
  settingsList.forEach((s) => {
    settings[s.settingKey] = s.settingValue;
  });
  settings.public_server_file = process.env.PUBLIC_SERVER_FILE || 'http://localhost:8888/';

  const currencySymbol = settings.currency_symbol || settings.default_currency_code || 'LKR';
  const moneyFormatter = ({ amount }) =>
    `${currencySymbol} ${Number(amount || 0).toLocaleString('en-LK', { minimumFractionDigits: 2 })}`;

  const dateFormat = settings.idurar_app_date_format || 'DD/MM/YYYY';

  // Embed Shelby logo as base64 so it renders correctly in the print page. The
  // backend keeps its own copy so it works when deployed without the frontend.
  const logoPath = path.join(__dirname, 'shelbylogo.png');
  let logoBase64 = null;
  if (fs.existsSync(logoPath)) {
    logoBase64 = `data:image/png;base64,${fs.readFileSync(logoPath).toString('base64')}`;
  }

  return pug.renderFile(path.join(__dirname, 'GarageInvoice.pug'), {
    doc,
    model,
    sections,
    settings,
    moment,
    moneyFormatter,
    dateFormat,
    logoBase64,
  });
};

module.exports = renderGarageDoc;
