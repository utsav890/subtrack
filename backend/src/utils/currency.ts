import { Decimal } from '@prisma/client/runtime/library';

/**
 * All financial calculations use integer paise.
 * Existing database columns store rupee amounts as Decimal for backward
 * compatibility. Convert at the boundary with toPaise()/fromPaise().
 */
export type MoneyInput = number | string | Decimal | bigint;

export function toPaise(value: MoneyInput): number {
  if (typeof value === 'bigint') {
    const converted = Number(value);
    if (!Number.isSafeInteger(converted)) throw new Error('Amount is too large');
    return converted;
  }

  let text: string;
  if (value instanceof Decimal) {
    text = value.toFixed(2);
  } else if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Amount must be a finite number');
    text = String(value);
  } else {
    text = value.trim().replace(/[₹,\s]/g, '');
  }

  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) {
    throw new Error('Amount must be a valid number with at most two decimal places');
  }
  const sign = match[1] === '-' ? -1 : 1;
  const whole = Number(match[2]);
  const fraction = Number((match[3] || '').padEnd(2, '0'));
  const paise = sign * (whole * 100 + fraction);
  if (!Number.isSafeInteger(paise)) throw new Error('Amount is too large');
  return paise;
}

export function tryToPaise(value: MoneyInput): number | null {
  try {
    return toPaise(value);
  } catch {
    return null;
  }
}

export function fromPaise(paise: number): Decimal {
  if (!Number.isSafeInteger(paise)) throw new Error('Paise amount must be an integer');
  return new Decimal(paise).div(100);
}

export function formatPaise(paise: number): string {
  if (!Number.isSafeInteger(paise)) throw new Error('Paise amount must be an integer');
  const sign = paise < 0 ? '-' : '';
  const absolute = Math.abs(paise);
  const whole = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, '0');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}₹${grouped}.${fraction}`;
}

export function formatCurrency(amount: MoneyInput): string {
  return formatPaise(toPaise(amount));
}

export function parseCurrency(value: string): Decimal {
  return fromPaise(toPaise(value));
}

/**
 * Distribute an integer paise total using integer weights.
 * Uses the largest-remainder method so the parts sum to the total exactly.
 */
export function distributePaise(totalPaise: number, weights: number[]): number[] {
  if (!Number.isSafeInteger(totalPaise)) throw new Error('Paise amount must be an integer');
  if (weights.length === 0) throw new Error('At least one share is required');
  if (weights.some((weight) => !Number.isInteger(weight) || weight < 0)) {
    throw new Error('Weights must be non-negative integers');
  }
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (totalWeight <= 0) throw new Error('Total weight must be positive');

  const sign = totalPaise < 0 ? -1 : 1;
  const absolute = Math.abs(totalPaise);
  const shares = weights.map((weight) => Math.floor((absolute * weight) / totalWeight));
  const remainders = weights
    .map((weight, index) => ({
      index,
      remainder: (absolute * weight) % totalWeight,
      weight,
    }))
    .filter((item) => item.weight > 0)
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  let leftover = absolute - shares.reduce((sum, share) => sum + share, 0);
  for (let i = 0; leftover > 0; i = (i + 1) % remainders.length) {
    shares[remainders[i].index] += 1;
    leftover -= 1;
  }
  return shares.map((share) => share * sign);
}

export function calculateEqualShares(amount: MoneyInput, participantCount: number): Decimal[] {
  if (!Number.isInteger(participantCount) || participantCount <= 0) {
    throw new Error('Participant count must be positive');
  }
  return distributePaise(toPaise(amount), Array(participantCount).fill(1)).map(fromPaise);
}

/** Convert a decimal percentage (for example 33.33) to integer basis points. */
export function percentageToBasisPoints(percentage: number | string): number {
  const text = String(percentage).trim().replace(/%$/, '');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new Error('Percentage must have at most two decimal places');
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
}

export function splitPaiseByPercentages(
  totalPaise: number,
  entries: Array<{ key: string; percentage: number | string }>,
): Record<string, number> {
  if (entries.length === 0) throw new Error('At least one participant is required');
  const basisPoints = entries.map((entry) => percentageToBasisPoints(entry.percentage));
  const totalBasisPoints = basisPoints.reduce((sum, value) => sum + value, 0);
  if (totalBasisPoints !== 10000) {
    throw new Error('Percentages must add up to exactly 100%');
  }
  const shares = distributePaise(totalPaise, basisPoints);
  return Object.fromEntries(entries.map((entry, index) => [entry.key, shares[index]]));
}

/** Convert a decimal weight (for example 1.5) to a scaled integer (x10000). */
export function weightToUnits(weight: number | string): number {
  const text = String(weight).trim();
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(text);
  if (!match) throw new Error('Weight must be a positive number with at most four decimal places');
  const units = Number(match[1]) * 10000 + Number((match[2] || '').padEnd(4, '0'));
  if (units <= 0) throw new Error('Weight must be positive');
  return units;
}

export function splitPaiseByWeights(
  totalPaise: number,
  entries: Array<{ key: string; weight: number | string }>,
): Record<string, number> {
  if (entries.length === 0) throw new Error('At least one participant is required');
  const weights = entries.map((entry) => weightToUnits(entry.weight));
  const shares = distributePaise(totalPaise, weights);
  return Object.fromEntries(entries.map((entry, index) => [entry.key, shares[index]]));
}

export function validateCustomShares(
  shares: Record<string, MoneyInput>,
  total: MoneyInput,
): { valid: boolean; diff: Decimal } {
  let sum = 0;
  for (const value of Object.values(shares)) {
    sum += toPaise(value);
  }
  const diffPaise = sum - toPaise(total);
  return { valid: diffPaise === 0, diff: fromPaise(diffPaise) };
}

export function validatePaiseShares(
  shares: Record<string, number>,
  totalPaise: number,
): { valid: boolean; diffPaise: number } {
  let sum = 0;
  for (const value of Object.values(shares)) {
    if (!Number.isSafeInteger(value) || value < 0) {
      return { valid: false, diffPaise: Number.NaN };
    }
    sum += value;
  }
  return { valid: sum === totalPaise, diffPaise: sum - totalPaise };
}
