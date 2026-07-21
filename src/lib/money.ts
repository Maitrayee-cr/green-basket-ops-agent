export const toPaise = (rupees: number) => Math.round(rupees * 100);
export const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`;
export const toMilli = (quantity: number) => Math.round(quantity * 1000);
export const fromMilli = (quantityMilli: number) => quantityMilli / 1000;

export function taxInclusiveBreakdown(totalPaise: number, gstRateBps: number) {
  const taxablePaise = Math.round((totalPaise * 10_000) / (10_000 + gstRateBps));
  const taxPaise = totalPaise - taxablePaise;
  const cgstPaise = Math.floor(taxPaise / 2);
  const sgstPaise = taxPaise - cgstPaise;
  return { taxablePaise, cgstPaise, sgstPaise, totalPaise };
}
