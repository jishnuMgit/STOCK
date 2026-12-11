// Customer lookup order.
// The Customer ID box keeps its ID order; the Customer Name box lists the same records alphabetically (A-Z) by name.
// (Same idea as utils/itemSort.ts for items. Not used for suppliers or items.)

export const sortCustomersByName = <T>(
  customers: T[],
  getName: (customer: T) => string | null | undefined,
): T[] =>
  [...customers].sort((a, b) =>
    (getName(a) ?? "").localeCompare(getName(b) ?? "", undefined, {
      numeric: true,
      sensitivity: "base",
    }),
  );
