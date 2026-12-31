/* Amt. Ex. VAT of the lines, added up per VAT Slab (NT, S, Z) -> tblinvoice ftotntamt / ftotsamt / ftotzamt */
export const getVatSlabTotals = (lines: { vatSlab: string; excl: number }[]) => {
  const sumOf = (slab: string) => {
    const total = lines.reduce((t, l) => (l.vatSlab === slab ? t + l.excl : t), 0);
    return Math.round((total + Number.EPSILON) * 100) / 100;
  };

  return { TotNtAmt: sumOf("NT"), TotSAmt: sumOf("S"), TotZAmt: sumOf("Z") };
};

export type VatSlabTotals = ReturnType<typeof getVatSlabTotals>;

/* the totals the screen sent must agree with its lines */
export const sameVatSlabTotals = (
  sent: { [K in keyof VatSlabTotals]?: unknown },
  calculated: VatSlabTotals,
) =>
  (Object.keys(calculated) as (keyof VatSlabTotals)[]).every(
    (k) => sent[k] !== undefined && Math.abs(Number(sent[k]) - calculated[k]) < 0.005,
  );
