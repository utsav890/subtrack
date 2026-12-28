/** Frontend money helpers. Financial math uses integer paise, never floats. */
export function toPaise(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}

export function paiseToNumber(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

/** Distribute integer paise with largest remainder so shares sum exactly. */
export function distributePaise(totalPaise: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (totalWeight <= 0) return weights.map(() => 0);
  const shares = weights.map((weight) => Math.floor((totalPaise * weight) / totalWeight));
  const remainders = weights
    .map((weight, index) => ({ index, remainder: (totalPaise * weight) % totalWeight, weight }))
    .filter((item) => item.weight > 0)
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  let leftover = totalPaise - shares.reduce((sum, share) => sum + share, 0);
  for (let i = 0; leftover > 0 && remainders.length > 0; i = (i + 1) % remainders.length) {
    shares[remainders[i].index] += 1;
    leftover -= 1;
  }
  return shares;
}

/** Convert a decimal percentage string to integer basis points (100 = 1%). */
export function percentageToBasisPoints(value: string | number): number | null {
  const text = String(value).trim().replace(/%$/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function weightToUnits(value: string | number): number | null {
  const text = String(value).trim();
  if (!/^\d+(\.\d{1,4})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const units = Number(whole) * 10000 + Number(fraction.padEnd(4, '0'));
  return units > 0 ? units : null;
}
