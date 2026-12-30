import { distributePaise, percentageToBasisPoints, toPaise } from './money';

export interface ItemDraftAssignmentOverride {
  memberId: string;
  share?: string;
}

export interface ItemDraft {
  id: string;
  name: string;
  quantity: string;
  unitPrice: string;
  assignedMemberIds: string[];
}

export interface ItemChargeDraft {
  tax: string;
  discount: string;
  tip: string;
  additionalCharge: string;
}

export interface ItemSplitPreviewItem {
  id: string;
  name: string;
  quantity: number;
  unitPricePaise: number;
  totalPaise: number;
  assignments: Array<{ memberId: string; sharePaise: number }>;
}

export interface ItemSplitPreview {
  subtotalPaise: number;
  taxPaise: number;
  discountPaise: number;
  tipPaise: number;
  additionalChargePaise: number;
  totalPaise: number;
  participants: string[];
  items: ItemSplitPreviewItem[];
  shares: Record<string, number>;
  errors: string[];
  sharesMatch: boolean;
}

function parseChargePaise(value: string, label: string, errors: string[]): number {
  const text = String(value ?? '').trim();
  if (!text) return 0;
  const paise = toPaise(text);
  if (paise === null) {
    errors.push(`${label} must be a valid amount with at most two decimals.`);
    return 0;
  }
  return paise;
}

export function previewItemSplit(
  items: ItemDraft[],
  charges: ItemChargeDraft,
): ItemSplitPreview {
  const errors: string[] = [];
  const memberBase = new Map<string, number>();
  const processedItems: ItemSplitPreviewItem[] = [];
  let subtotalPaise = 0;

  items.forEach((item, index) => {
    const name = item.name.trim();
    if (!name) {
      errors.push(`Item ${index + 1} needs a name.`);
    }
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      errors.push(`Item ${index + 1} quantity must be a whole number of at least 1.`);
    }
    const unitPricePaise = toPaise(item.unitPrice);
    if (unitPricePaise === null || unitPricePaise <= 0) {
      errors.push(`Item ${index + 1} needs a valid unit price.`);
    }
    if (!Number.isInteger(quantity) || quantity < 1 || unitPricePaise === null || unitPricePaise <= 0) {
      return;
    }
    if (item.assignedMemberIds.length === 0) {
      errors.push(`Item ${index + 1} must be assigned to at least one member.`);
      return;
    }
    const itemTotalPaise = quantity * unitPricePaise;
    const shares = distributePaise(itemTotalPaise, Array(item.assignedMemberIds.length).fill(1));
    const assignments = item.assignedMemberIds.map((memberId, shareIndex) => {
      memberBase.set(memberId, (memberBase.get(memberId) ?? 0) + shares[shareIndex]);
      return { memberId, sharePaise: shares[shareIndex] };
    });
    subtotalPaise += itemTotalPaise;
    processedItems.push({
      id: item.id,
      name,
      quantity,
      unitPricePaise,
      totalPaise: itemTotalPaise,
      assignments,
    });
  });

  const taxPaise = parseChargePaise(charges.tax, 'Tax', errors);
  const tipPaise = parseChargePaise(charges.tip, 'Tip', errors);
  const additionalChargePaise = parseChargePaise(charges.additionalCharge, 'Additional charge', errors);
  const discountPaise = parseChargePaise(charges.discount, 'Discount', errors);
  if (discountPaise > subtotalPaise) {
    errors.push('Discount cannot exceed the item subtotal.');
  }

  const effectiveDiscount = Math.min(discountPaise, subtotalPaise);
  const totalPaise = subtotalPaise + taxPaise + tipPaise + additionalChargePaise - effectiveDiscount;
  if (items.length > 0 && subtotalPaise > 0 && totalPaise <= 0) {
    errors.push('Expense total must be positive after discounts.');
  }

  const participantIds = Array.from(memberBase.keys()).sort((a, b) => a.localeCompare(b));
  const weights = participantIds.map((id) => memberBase.get(id) ?? 0);
  const positiveChargesPaise = taxPaise + tipPaise + additionalChargePaise;
  const positiveShares = positiveChargesPaise > 0
    ? distributePaise(positiveChargesPaise, weights)
    : participantIds.map(() => 0);
  const discountShares = effectiveDiscount > 0
    ? distributePaise(effectiveDiscount, weights)
    : participantIds.map(() => 0);

  const shares: Record<string, number> = {};
  participantIds.forEach((memberId, i) => {
    shares[memberId] = (memberBase.get(memberId) ?? 0) + positiveShares[i] - discountShares[i];
  });
  const totalShares = Object.values(shares).reduce((sum, amount) => sum + amount, 0);
  const sharesMatch = totalPaise > 0 && totalShares === totalPaise;

  return {
    subtotalPaise,
    taxPaise,
    discountPaise: effectiveDiscount,
    tipPaise,
    additionalChargePaise,
    totalPaise: Math.max(0, totalPaise),
    participants: participantIds,
    items: processedItems,
    shares,
    errors,
    sharesMatch,
  };
}

/** Parse a percentage string to basis points (100 = 1%). Returns null when invalid. */
export function parsePercent(value: string): number | null {
  if (!value.trim()) return 0;
  const bps = percentageToBasisPoints(value);
  if (bps === null || bps < 0 || bps > 10000) return null;
  return bps;
}
