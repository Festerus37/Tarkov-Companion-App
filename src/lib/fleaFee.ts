// Flea market listing fee (same formula as tarkov.dev / the wiki), without
// Intelligence Center or Hideout Management discounts.
export function fleaFee(basePrice: number, price: number, count = 1): number {
  if (!basePrice || !price) return 0;
  const Ti = 0.03;
  const Tr = 0.03;
  let p0 = Math.log10(basePrice / price);
  let pr = Math.log10(price / basePrice);
  if (price < basePrice) p0 = Math.pow(p0, 1.08);
  else pr = Math.pow(pr, 1.08);
  return Math.ceil(basePrice * Ti * Math.pow(4, p0) * count + price * Tr * Math.pow(4, pr) * count);
}
