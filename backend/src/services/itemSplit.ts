import { ApiError } from '../utils/errors';
import { distributePaise, percentageToBasisPoints } from '../utils/currency';

export interface ItemSplitAssignmentInput {
  memberId: string;
  sharePaise?: number | null;
}

export interface ItemSplitItemInput {
  name: string;
  quantity: number;
  unitPricePaise: number;
  assignments: ItemSplitAssignmentInput[];
}

export interface ItemSplitChargesInput {
  taxPercent?: string | number;
  taxPaise?: number;
  discountPercent?: string | number;
  discountPaise?: number;
  tipPercent?: string | number;
  tipPaise?: number;
  additionalChargePaise?: number;
}

export interface ItemSplitResult {
  subtotalPaise: number;
  taxPaise: number;
  discountPaise: number;
  tipPaise: number;
  additionalChargePaise: number;
  totalPaise: number;
  participants: string[];
  items: Array<{
    name: string;
    quantity: number;
    unitPricePaise: number;
    totalPaise: number;
    assignments: Array<{ memberId: string; sharePaise: number }>;
  }>;
  shares: Array<{ memberId: string; amountPaise: number }>;
}

function assertNonNegativeSafeInteger(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw ApiError.badRequest(`${label} must be a non-negative amount in paise`);
  }
}

function resolveChargePaise(params: {
  percent?: string | number;
  fixedPaise?: number;
  label: string;
  subtotalPaise: number;
}): number {
  if (params.fixedPaise !== undefined && params.fixedPaise !== null) {
    assertNonNegativeSafeInteger(params.fixedPaise, params.label);
    return params.fixedPaise;
  }
  if (params.percent === undefined || params.percent === null || String(params.percent).trim() === '') {
    return 0;
  }
  let basisPoints: number;
  try {
    basisPoints = percentageToBasisPoints(params.percent);
  } catch {
    throw ApiError.badRequest(`${params.label} percentage must have at most two decimal places`);
  }
  if (!Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 10000) {
    throw ApiError.badRequest(`${params.label} percentage must be between 0 and 100`);
  }
  if (basisPoints === 0) return 0;
  if (basisPoints === 10000) return params.subtotalPaise;
  return distributePaise(params.subtotalPaise, [basisPoints, 10000 - basisPoints])[0];
}

/**
 * Calculate an item-level split using integer paise only.
 *
 * - Each item is split equally across its assigned members unless explicit
 *   per-member shares are supplied; explicit shares must sum to the item total.
 * - Tax, tip and additional charges are allocated proportionally to each
 *   member's item value using the largest-remainder method.
 * - Discounts are allocated proportionally in the same way.
 * - The final member shares always sum exactly to the final expense total.
 */
export function calculateItemSplit(params: {
  items: ItemSplitItemInput[];
  charges?: ItemSplitChargesInput;
  validMemberIds?: Iterable<string>;
}): ItemSplitResult {
  if (!Array.isArray(params.items) || params.items.length === 0) {
    throw ApiError.badRequest('Item-level split requires at least one item');
  }
  const validMembers = params.validMemberIds ? new Set(params.validMemberIds) : null;
  const memberBase = new Map<string, number>();
  const processedItems: ItemSplitResult['items'] = [];
  let subtotalPaise = 0;

  params.items.forEach((item, itemIndex) => {
    const label = `Item ${itemIndex + 1}`;
    const name = String(item.name ?? '').trim();
    if (!name || name.length > 120) {
      throw ApiError.badRequest(`${label} name must be between 1 and 120 characters`);
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100000) {
      throw ApiError.badRequest(`${label} quantity must be a positive whole number`);
    }
    if (!Number.isSafeInteger(item.unitPricePaise) || item.unitPricePaise <= 0) {
      throw ApiError.badRequest(`${label} unit price must be a positive amount`);
    }
    const itemTotalPaise = item.quantity * item.unitPricePaise;
    if (!Number.isSafeInteger(itemTotalPaise)) {
      throw ApiError.badRequest(`${label} total is too large`);
    }
    if (!Array.isArray(item.assignments) || item.assignments.length === 0) {
      throw ApiError.badRequest(`${label} must be assigned to at least one member`);
    }
    const seen = new Set<string>();
    for (const assignment of item.assignments) {
      if (!assignment.memberId) throw ApiError.badRequest(`${label} has an invalid member`);
      if (seen.has(assignment.memberId)) {
        throw ApiError.badRequest(`${label} assigns the same member more than once`);
      }
      seen.add(assignment.memberId);
      if (validMembers && !validMembers.has(assignment.memberId)) {
        throw ApiError.badRequest(`Invalid group member for ${label}: ${assignment.memberId}`);
      }
    }

    const hasAnyOverride = item.assignments.some(
      (assignment) => assignment.sharePaise !== undefined && assignment.sharePaise !== null,
    );
    let assignmentShares: number[];
    if (hasAnyOverride) {
      if (item.assignments.some((assignment) => assignment.sharePaise === undefined || assignment.sharePaise === null)) {
        throw ApiError.badRequest(`${label} must provide shares for every assigned member or for none`);
      }
      assignmentShares = item.assignments.map((assignment) => Number(assignment.sharePaise));
      assignmentShares.forEach((share) => assertNonNegativeSafeInteger(share, `${label} share`));
      const total = assignmentShares.reduce((sum, share) => sum + share, 0);
      if (total !== itemTotalPaise) {
        throw ApiError.badRequest(`${label} member shares must add up to the item total`);
      }
    } else {
      assignmentShares = distributePaise(itemTotalPaise, Array(item.assignments.length).fill(1));
    }

    const assignments = item.assignments.map((assignment, index) => {
      const sharePaise = assignmentShares[index];
      memberBase.set(assignment.memberId, (memberBase.get(assignment.memberId) ?? 0) + sharePaise);
      return { memberId: assignment.memberId, sharePaise };
    });

    subtotalPaise += itemTotalPaise;
    processedItems.push({
      name,
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      totalPaise: itemTotalPaise,
      assignments,
    });
  });

  const charges = params.charges ?? {};
  const taxPaise = resolveChargePaise({ percent: charges.taxPercent, fixedPaise: charges.taxPaise, label: 'Tax', subtotalPaise });
  const tipPaise = resolveChargePaise({ percent: charges.tipPercent, fixedPaise: charges.tipPaise, label: 'Tip', subtotalPaise });
  const discountPaise = resolveChargePaise({ percent: charges.discountPercent, fixedPaise: charges.discountPaise, label: 'Discount', subtotalPaise });
  const additionalChargePaise = charges.additionalChargePaise ?? 0;
  assertNonNegativeSafeInteger(additionalChargePaise, 'Additional charge');
  if (discountPaise > subtotalPaise) {
    throw ApiError.badRequest('Discount cannot exceed the item subtotal');
  }

  const totalPaise = subtotalPaise + taxPaise + tipPaise + additionalChargePaise - discountPaise;
  if (totalPaise <= 0) {
    throw ApiError.badRequest('Expense total must be positive after discounts');
  }

  // Sorted member IDs keep rounding deterministic on both server and client.
  const participantIds = Array.from(memberBase.keys()).sort((a, b) => a.localeCompare(b));
  const weights = participantIds.map((id) => memberBase.get(id) ?? 0);
  const positiveChargesPaise = taxPaise + tipPaise + additionalChargePaise;
  const positiveShares = positiveChargesPaise > 0
    ? distributePaise(positiveChargesPaise, weights)
    : participantIds.map(() => 0);
  const discountShares = discountPaise > 0
    ? distributePaise(discountPaise, weights)
    : participantIds.map(() => 0);

  const shares = participantIds.map((memberId, index) => {
    const base = memberBase.get(memberId) ?? 0;
    const amountPaise = base + positiveShares[index] - discountShares[index];
    if (amountPaise < 0) {
      throw ApiError.badRequest('Calculated member share cannot be negative');
    }
    return { memberId, amountPaise };
  });

  const shareTotal = shares.reduce((sum, share) => sum + share.amountPaise, 0);
  if (shareTotal !== totalPaise) {
    throw new Error(`Item split shares (${shareTotal}) do not equal total (${totalPaise})`);
  }

  return {
    subtotalPaise,
    taxPaise,
    discountPaise,
    tipPaise,
    additionalChargePaise,
    totalPaise,
    participants: participantIds,
    items: processedItems,
    shares,
  };
}
