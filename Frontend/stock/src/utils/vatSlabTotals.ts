/** Amt. Ex. VAT of the lines, added up per VAT Slab (NT, S, Z) */
export const getVatSlabTotals = (
  rows: { vatSlab: string; amountExclVat: string }[],
) => {
  const sumOf = (slab: string) => {
    const total = rows.reduce((t, r) => {
      const amount = Number(r.amountExclVat);
      return r.vatSlab === slab && Number.isFinite(amount)
        ? t + Math.round((amount + Number.EPSILON) * 100) / 100
        : t;
    }, 0);
    return Math.round((total + Number.EPSILON) * 100) / 100;
  };

  return { TotNtAmt: sumOf("NT"), TotSAmt: sumOf("S"), TotZAmt: sumOf("Z") };
};

export type VatSlabTotals = ReturnType<typeof getVatSlabTotals>;
