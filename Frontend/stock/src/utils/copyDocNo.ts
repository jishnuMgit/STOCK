/* Document number rules for the Copy dialogs (Receipt / Payment / Journal).
   The whole number is editable; no length rule. Digits only when the generated
   number is numeric (so a non-numeric format is never broken). */

export const isNumericNo = (value: string): boolean => /^\d+$/.test(value.trim());

export const validateCopyDocNo = (
  value: string,
  numericOnly: boolean,
  label: string,
): string => {
  const no = value.trim();
  if (!no) return `${label} is required`;
  if (numericOnly && !isNumericNo(no)) return `${label} must contain digits only`;
  return "";
};
