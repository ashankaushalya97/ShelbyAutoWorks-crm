const useAppSettings = () => {
  let settings = {};
  settings['idurar_app_email'] = 'noreply@shelbyauto.com';
  settings['idurar_base_url'] = 'https://shelby-crm.vercel.app';
  return settings;
};

module.exports = useAppSettings;
