/** Delivery address fields: [key, label, autocomplete]. Shared by checkout and saved addresses. */
export const ADDRESS_FIELDS = [
  ['fullName', 'Full name', 'name'],
  ['phone', 'Mobile number', 'tel'],
  ['line1', 'House no., street, barangay', 'address-line1'],
  ['city', 'City / municipality', 'address-level2'],
  ['province', 'Province', 'address-level1'],
  ['postalCode', 'Postal code', 'postal-code'],
];

export const PH_MOBILE = /^(\+63|0)9\d{9}$/;
export const normalisePhone = (s) => s.replace(/[\s-]/g, '');

/** Same rules the server applies, so most mistakes show before submitting. */
export function validateAddress(form) {
  const errors = {};
  for (const [key, label] of ADDRESS_FIELDS) if (!form[key]?.trim()) errors[key] = `Enter your ${label.toLowerCase()}.`;
  if (form.phone && !PH_MOBILE.test(normalisePhone(form.phone))) errors.phone = 'Use a PH mobile number like 0917 123 4567.';
  if (form.postalCode && !/^\d{4}$/.test(form.postalCode.trim())) errors.postalCode = 'Postal codes have 4 digits.';
  return errors;
}

/** The address fields of a saved address, ready for a form. */
export const addressOnly = (a) => Object.fromEntries(ADDRESS_FIELDS.map(([key]) => [key, a?.[key] ?? '']));
