export const getLoginYear = (): string => {
  const loginYear = localStorage.getItem("PstrYear")?.trim();
  if (loginYear && /^\d{4}$/.test(loginYear)) {
    return loginYear;
  }
  return String(new Date().getFullYear());
};

export const getLoginYearDate = (separator: "-" | "/" = "-"): string => {
  const today = new Date();
  const day = String(today.getDate()).padStart(2, "0");
  const month = String(today.getMonth() + 1).padStart(2, "0");
  return `${day}${separator}${month}${separator}${getLoginYear()}`;
};

export const getLoginYearMonth = (separator: "-" | "/" = "-"): string => {
  const month = String(new Date().getMonth() + 1).padStart(2, "0");
  return `${month}${separator}${getLoginYear()}`;
};

export const getLoginYearDateLimits = () => {
  const year = getLoginYear();
  return {
    minDate: `${year}-01-01`,
    maxDate: `${year}-12-31`,
  };
};
