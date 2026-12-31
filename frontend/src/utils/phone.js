// Sri Lankan numbers: 077 123 4567, 011 234 5678, +94 77 123 4567 (spaces and dashes allowed)
const SRI_LANKA_PHONE = /^(?:\+94|94|0)\d{9}$/;

export const isSriLankanPhone = (value) => SRI_LANKA_PHONE.test(String(value).replace(/[\s-]/g, ''));

// Empty is left to the `required` rule
export const sriLankanPhoneRule = {
  validator: (_, value) =>
    !value || isSriLankanPhone(value)
      ? Promise.resolve()
      : Promise.reject(new Error('Enter a Sri Lankan number, e.g. 077 123 4567')),
};
