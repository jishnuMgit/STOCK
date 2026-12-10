// Item lookup order (Sales Invoice / Purchase Invoice).
// The Item ID box lists the items by ID (numeric order: 2 before 10), the Item Name box by name (A-Z).
// Both boxes get the same records; only the order differs.

export const sortItemsById = <T extends { id: string }>(items: T[]): T[] =>
  [...items].sort((a, b) =>
    a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: "base" }),
  );

export const sortItemsByName = <T extends { id: string; name: string }>(
  items: T[],
): T[] =>
  [...items].sort(
    (a, b) =>
      (a.name ?? "").localeCompare(b.name ?? "", undefined, {
        numeric: true,
        sensitivity: "base",
      }) || a.id.localeCompare(b.id, undefined, { numeric: true }),
  );
