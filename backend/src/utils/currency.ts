import { Decimal } from '@prisma/client/runtime/library';

export function toDecimal(value: number | string | Decimal): Decimal {
  return new Decimal(value.toString());
}

export function calculateEqualShares(amount: Decimal, participantCount: number): Decimal[] {
  const base = amount.div(participantCount).toDecimalPlaces(2, Decimal.ROUND_FLOOR);
  const remainder = amount.minus(base.mul(participantCount));
  const shares = Array(participantCount).fill(base);
  
  // Distribute remainder (in paise) to first participants
  const remainderPaise = remainder.mul(100).toNumber();
  for (let i = 0; i < Math.round(remainderPaise); i++) {
    shares[i] = shares[i].add(0.01);
  }
  return shares;
}

export function validateCustomShares(shares: Record<string, Decimal>, total: Decimal): { valid: boolean; diff: Decimal } {
  const sum = Object.values(shares).reduce((acc, val) => acc.add(val), new Decimal(0));
  const diff = sum.minus(total);
  return { valid: diff.abs().lessThanOrEqualTo(0.01), diff };
}

export function formatCurrency(amount: Decimal | number | string): string {
  const dec = toDecimal(amount);
  return `₹${dec.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

export function parseCurrency(value: string): Decimal {
  return new Decimal(value.replace(/[₹,]/g, ''));
}