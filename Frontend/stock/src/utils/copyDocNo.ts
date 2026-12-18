/* Document number rule for the Copy dialogs (Receipt / Payment / Journal):
   the whole number must be exactly `fdocnolen` characters, the length returned
   together with the number by the existing GetNextDocNo call. */

export interface NextDocNo {
  docNo: string;
  docNoLen: number;
}

export const validateCopyDocNo = (
  value: string,
  requiredLength: number,
  label: string,
): string => {
  const no = value.trim();
  if (!no) return `${label} is required`;
  if (requiredLength > 0 && no.length !== requiredLength) {
    return `${label} must be exactly ${requiredLength} characters`;
  }
  return "";
};
