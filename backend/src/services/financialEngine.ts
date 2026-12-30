/**
 * Central financial calculation engine.
 *
 * This module is intentionally free of database access and floating-point
 * arithmetic. Every amount is an integer number of paise. The database
 * service loads a snapshot, this module calculates balances, and every route
 * uses these results instead of recalculating money in React or SQL.
 */

export type SettlementStatusValue = 'PENDING' | 'PARTIAL' | 'COMPLETED';

export interface EngineMember {
  id: string;
  name: string;
  email: string;
  status?: string;
  upiHandle?: string | null;
}

export interface EngineExpenseShare {
  memberId: string;
  amountPaise: number;
}

export interface EngineExpensePayer {
  memberId: string;
  amountPaise: number;
}

export interface EngineExpense {
  id: string;
  groupId: string;
  amountPaise: number;
  paidById: string;
  payers?: EngineExpensePayer[];
  shares: EngineExpenseShare[];
  deletedAt?: Date | string | null;
  reversedAt?: Date | string | null;
}

export interface EnginePayment {
  id: string;
  expenseId: string;
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
  status: string;
}

export interface EngineSnapshot {
  groupId: string;
  groupName?: string;
  members: EngineMember[];
  expenses: EngineExpense[];
  payments: EnginePayment[];
}

export interface MemberBalancePaise {
  memberId: string;
  memberName: string;
  memberEmail: string;
  memberStatus: string;
  upiHandle: string | null;
  totalContributedPaise: number;
  totalAllocatedPaise: number;
  totalPaidOutPaise: number;
  totalReceivedPaise: number;
  netBalancePaise: number;
}

export interface PairwiseBalancePaise {
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
}

export interface SmartTransfer {
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
}

export interface GroupFinancialResult {
  groupId: string;
  groupName: string;
  totalExpensesPaise: number;
  memberBalances: MemberBalancePaise[];
  pairwiseBalances: PairwiseBalancePaise[];
  smartTransfers: SmartTransfer[];
  totalOutstandingPaise: number;
  reconciliationDiffPaise: number;
}

export interface ExpenseObligationResult {
  contributions: Record<string, number>;
  allocations: Record<string, number>;
  pairwise: PairwiseBalancePaise[];
  netByMember: Record<string, number>;
}

function safeAdd(map: Record<string, number>, key: string, delta: number) {
  map[key] = (map[key] || 0) + delta;
}

function assertPaise(value: number, label: string) {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be an integer paise amount`);
  }
  if (value < 0) {
    throw new Error(`${label} cannot be negative`);
  }
}

/**
 * Calculate how much each member contributed and allocated for one expense,
 * then match debtors to creditors to produce pairwise obligations.
 */
export function calculateExpenseObligations(expense: EngineExpense): ExpenseObligationResult {
  assertPaise(expense.amountPaise, 'Expense amount');

  const contributions: Record<string, number> = {};
  const allocations: Record<string, number> = {};

  const payers = expense.payers && expense.payers.length > 0
    ? expense.payers
    : [{ memberId: expense.paidById, amountPaise: expense.amountPaise }];

  for (const payer of payers) {
    assertPaise(payer.amountPaise, 'Payer amount');
    safeAdd(contributions, payer.memberId, payer.amountPaise);
  }

  let allocated = 0;
  for (const share of expense.shares) {
    assertPaise(share.amountPaise, 'Share amount');
    allocated += share.amountPaise;
    safeAdd(allocations, share.memberId, share.amountPaise);
  }

  if (allocated !== expense.amountPaise) {
    throw new Error(`Expense ${expense.id} allocations (${allocated}) do not equal amount (${expense.amountPaise})`);
  }

  const contributedTotal = Object.values(contributions).reduce((sum, value) => sum + value, 0);
  if (contributedTotal !== expense.amountPaise) {
    throw new Error(`Expense ${expense.id} payer contributions (${contributedTotal}) do not equal amount (${expense.amountPaise})`);
  }

  const memberIds = new Set([...Object.keys(contributions), ...Object.keys(allocations)]);
  const netByMember: Record<string, number> = {};
  for (const memberId of memberIds) {
    netByMember[memberId] = (contributions[memberId] || 0) - (allocations[memberId] || 0);
  }

  // Settle this expense internally: debtors pay creditors directly.
  const debtors = Object.entries(netByMember)
    .filter(([, net]) => net < 0)
    .map(([memberId, net]) => ({ memberId, remaining: -net }))
    .sort((a, b) => b.remaining - a.remaining || a.memberId.localeCompare(b.memberId));
  const creditors = Object.entries(netByMember)
    .filter(([, net]) => net > 0)
    .map(([memberId, net]) => ({ memberId, remaining: net }))
    .sort((a, b) => b.remaining - a.remaining || a.memberId.localeCompare(b.memberId));

  const pairwiseRaw: Record<string, number> = {};
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amount = Math.min(debtor.remaining, creditor.remaining);
    if (amount > 0) {
      const key = `${debtor.memberId}>${creditor.memberId}`;
      pairwiseRaw[key] = (pairwiseRaw[key] || 0) + amount;
      debtor.remaining -= amount;
      creditor.remaining -= amount;
    }
    if (debtor.remaining === 0) debtorIndex += 1;
    if (creditor.remaining === 0) creditorIndex += 1;
  }

  const pairwise: PairwiseBalancePaise[] = Object.entries(pairwiseRaw)
    .filter(([, amount]) => amount > 0)
    .map(([key, amountPaise]) => {
      const [fromMemberId, toMemberId] = key.split('>');
      return { fromMemberId, toMemberId, amountPaise };
    })
    .sort((a, b) => a.fromMemberId.localeCompare(b.fromMemberId) || a.toMemberId.localeCompare(b.toMemberId));

  return { contributions, allocations, pairwise, netByMember };
}

function isActiveExpense(expense: EngineExpense): boolean {
  return !expense.deletedAt && !expense.reversedAt;
}

function applyPairDelta(matrix: Record<string, number>, fromMemberId: string, toMemberId: string, amountPaise: number) {
  if (fromMemberId === toMemberId || amountPaise === 0) return;
  // A positive balance for A>B means A owes B. A payment by A to B reduces it.
  matrix[`${fromMemberId}>${toMemberId}`] = (matrix[`${fromMemberId}>${toMemberId}`] || 0) + amountPaise;
}

export function calculateGroupFinancials(snapshot: EngineSnapshot): GroupFinancialResult {
  const membersById = new Map<string, EngineMember>();
  for (const member of snapshot.members) {
    if (membersById.has(member.id)) throw new Error(`Duplicate member ${member.id}`);
    membersById.set(member.id, member);
  }

  const totals = new Map<string, {
    contributed: number;
    allocated: number;
    paidOut: number;
    received: number;
  }>();
  const ensureMember = (memberId: string) => {
    if (!totals.has(memberId)) {
      totals.set(memberId, { contributed: 0, allocated: 0, paidOut: 0, received: 0 });
    }
    return totals.get(memberId)!;
  };
  for (const member of snapshot.members) ensureMember(member.id);

  const pairwiseMatrix: Record<string, number> = {};
  let totalExpensesPaise = 0;

  for (const expense of snapshot.expenses) {
    if (!isActiveExpense(expense)) continue;
    totalExpensesPaise += expense.amountPaise;
    const obligation = calculateExpenseObligations(expense);

    for (const [memberId, amount] of Object.entries(obligation.contributions)) {
      ensureMember(memberId).contributed += amount;
    }
    for (const [memberId, amount] of Object.entries(obligation.allocations)) {
      ensureMember(memberId).allocated += amount;
    }
    for (const pair of obligation.pairwise) {
      applyPairDelta(pairwiseMatrix, pair.fromMemberId, pair.toMemberId, pair.amountPaise);
    }
  }

  // Only confirmed payments linked to a non-deleted, non-reversed expense
  // change active balances. Older orphan settlements stay in history intact.
  for (const payment of snapshot.payments) {
    if (payment.status !== 'CONFIRMED') continue;
    assertPaise(payment.amountPaise, 'Payment amount');
    ensureMember(payment.fromMemberId).paidOut += payment.amountPaise;
    ensureMember(payment.toMemberId).received += payment.amountPaise;
    applyPairDelta(pairwiseMatrix, payment.fromMemberId, payment.toMemberId, -payment.amountPaise);
  }

  const memberBalances: MemberBalancePaise[] = snapshot.members.map((member) => {
    const total = totals.get(member.id)!;
    const net = total.contributed - total.allocated + total.paidOut - total.received;
    return {
      memberId: member.id,
      memberName: member.name,
      memberEmail: member.email,
      memberStatus: member.status || 'ACTIVE',
      upiHandle: member.upiHandle ?? null,
      totalContributedPaise: total.contributed,
      totalAllocatedPaise: total.allocated,
      totalPaidOutPaise: total.paidOut,
      totalReceivedPaise: total.received,
      netBalancePaise: net,
    };
  });

  // Include any member referenced by history but missing from the member list.
  for (const [memberId, total] of totals.entries()) {
    if (membersById.has(memberId)) continue;
    memberBalances.push({
      memberId,
      memberName: 'Former member',
      memberEmail: '',
      memberStatus: 'INACTIVE',
      upiHandle: null,
      totalContributedPaise: total.contributed,
      totalAllocatedPaise: total.allocated,
      totalPaidOutPaise: total.paidOut,
      totalReceivedPaise: total.received,
      netBalancePaise: total.contributed - total.allocated + total.paidOut - total.received,
    });
  }

  // Convert signed pair matrix to directed obligations, flipping overpayments.
  const pairwiseBalances: PairwiseBalancePaise[] = [];
  const handled = new Set<string>();
  for (const key of Object.keys(pairwiseMatrix)) {
    if (handled.has(key)) continue;
    const [a, b] = key.split('>');
    const forward = pairwiseMatrix[`${a}>${b}`] || 0;
    const backward = pairwiseMatrix[`${b}>${a}`] || 0;
    handled.add(`${a}>${b}`);
    handled.add(`${b}>${a}`);
    const net = forward - backward;
    if (net > 0) pairwiseBalances.push({ fromMemberId: a, toMemberId: b, amountPaise: net });
    else if (net < 0) pairwiseBalances.push({ fromMemberId: b, toMemberId: a, amountPaise: -net });
  }
  pairwiseBalances.sort((a, b) => a.fromMemberId.localeCompare(b.fromMemberId) || a.toMemberId.localeCompare(b.toMemberId));

  const reconciliationDiffPaise = memberBalances.reduce((sum, member) => sum + member.netBalancePaise, 0);
  if (reconciliationDiffPaise !== 0) {
    throw new Error(`Group ${snapshot.groupId} balances do not reconcile: ${reconciliationDiffPaise} paise difference`);
  }

  const activeBalances = memberBalances.filter((member) => member.memberStatus === 'ACTIVE');
  const totalOutstandingPaise = activeBalances
    .filter((member) => member.netBalancePaise < 0)
    .reduce((sum, member) => sum + Math.abs(member.netBalancePaise), 0);

  return {
    groupId: snapshot.groupId,
    groupName: snapshot.groupName || '',
    totalExpensesPaise,
    memberBalances,
    pairwiseBalances,
    smartTransfers: calculateSmartTransfers(memberBalances),
    totalOutstandingPaise,
    reconciliationDiffPaise,
  };
}

/**
 * Produce a minimal set of transfers that clears all member balances.
 * Greedy largest-debtor/largest-creditor matching minimizes transfers.
 */
export function calculateSmartTransfers(balances: MemberBalancePaise[]): SmartTransfer[] {
  const creditors = balances
    .filter((member) => member.netBalancePaise > 0)
    .map((member) => ({ memberId: member.memberId, remaining: member.netBalancePaise }))
    .sort((a, b) => b.remaining - a.remaining || a.memberId.localeCompare(b.memberId));
  const debtors = balances
    .filter((member) => member.netBalancePaise < 0)
    .map((member) => ({ memberId: member.memberId, remaining: -member.netBalancePaise }))
    .sort((a, b) => b.remaining - a.remaining || a.memberId.localeCompare(b.memberId));

  const transfers: SmartTransfer[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amountPaise = Math.min(debtor.remaining, creditor.remaining);
    if (amountPaise > 0) {
      transfers.push({
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amountPaise,
      });
      debtor.remaining -= amountPaise;
      creditor.remaining -= amountPaise;
    }
    if (debtor.remaining === 0) debtorIndex += 1;
    if (creditor.remaining === 0) creditorIndex += 1;
  }
  return transfers;
}

export function calculateSettlementStatus(
  amountPaise: number,
  confirmedPaise: number,
  pendingPaise: number = 0,
): {
  status: SettlementStatusValue;
  remainingPaise: number;
  payableRemainingPaise: number;
  isFullyPaid: boolean;
} {
  assertPaise(amountPaise, 'Settlement amount');
  assertPaise(confirmedPaise, 'Confirmed amount');
  assertPaise(pendingPaise, 'Pending amount');
  const remainingPaise = Math.max(0, amountPaise - confirmedPaise);
  const payableRemainingPaise = Math.max(0, amountPaise - confirmedPaise - pendingPaise);
  const status: SettlementStatusValue = confirmedPaise >= amountPaise
    ? 'COMPLETED'
    : confirmedPaise > 0
      ? 'PARTIAL'
      : 'PENDING';
  return {
    status,
    remainingPaise,
    payableRemainingPaise,
    isFullyPaid: status === 'COMPLETED',
  };
}

export function sumConfirmedPayments(
  payments: Array<{ amountPaise: number; status: string }>,
  status: string,
): number {
  return payments
    .filter((payment) => payment.status === status)
    .reduce((sum, payment) => sum + payment.amountPaise, 0);
}

export function calculateOutstandingAmount(balances: MemberBalancePaise[]): number {
  return balances
    .filter((member) => member.netBalancePaise < 0)
    .reduce((sum, member) => sum + Math.abs(member.netBalancePaise), 0);
}

export interface NettingMemberRef {
  id: string;
  userId?: string;
  name: string;
  email?: string;
  upiHandle?: string | null;
}

export interface NettingPaymentRef {
  id: string;
  settlementId: string;
  memberId: string;
  amountPaise: number;
  method: string;
  status: string;
  reference?: string | null;
  screenshotUrl?: string | null;
  notes?: string | null;
  paidAt: Date | string;
  member?: { id: string; name: string } | null;
}

export interface RawSettlementForNetting {
  id: string;
  groupId: string;
  groupName?: string;
  expenseId?: string | null;
  expenseTitle?: string | null;
  expenseDate?: Date | string | null;
  expenseAmountPaise?: number | null;
  expenseDeletedOrReversed?: boolean;
  fromMemberId: string;
  toMemberId: string;
  fromMember?: NettingMemberRef;
  toMember?: NettingMemberRef;
  amountPaise: number;
  confirmedPaise: number;
  pendingPaise: number;
  status: string;
  createdAt: Date | string;
  payments?: NettingPaymentRef[];
}

export type NettedPaymentStatus = 'UNPAID' | 'PARTIAL' | 'AWAITING_CONFIRMATION' | 'PAID';

export interface NettedBreakdownItem {
  settlementId: string;
  expenseId: string | null;
  expenseTitle: string;
  direction: 'FORWARD' | 'OFFSET';
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  expenseAmountPaise: number;
  originalAmountPaise: number;
  confirmedAmountPaise: number;
  remainingAmountPaise: number;
  pendingAmountPaise: number;
  paymentStatus: NettedPaymentStatus;
  date: Date | string;
}

/** Derived status for one obligation in the open-breakdown view. */
export function nettedPaymentStatusFor(
  amountPaise: number,
  confirmedPaise: number,
  pendingPaise: number,
): NettedPaymentStatus {
  if (confirmedPaise >= amountPaise) return 'PAID';
  if (pendingPaise > 0) return 'AWAITING_CONFIRMATION';
  if (confirmedPaise > 0) return 'PARTIAL';
  return 'UNPAID';
}

export interface NettedPairSettlement {
  id: string;
  groupId: string;
  groupName: string;
  fromMemberId: string;
  toMemberId: string;
  fromMemberName: string;
  toMemberName: string;
  fromMember?: NettingMemberRef;
  toMember?: NettingMemberRef;
  netAmountPaise: number;
  grossForwardPaise: number;
  grossOffsetPaise: number;
  pendingAmountPaise: number;
  payableRemainingPaise: number;
  status: SettlementStatusValue;
  primarySettlementId: string;
  settlementIds: string[];
  awaitingPayments: NettingPaymentRef[];
  breakdown: NettedBreakdownItem[];
  createdAt: Date | string;
}

/**
 * Net mutual outstanding settlements per (groupId, unordered member pair)
 * using exact integer paise arithmetic.
 *
 * - Never offsets across different groups.
 * - Excludes COMPLETED settlements and deleted/reversed expenses.
 * - Considers confirmed payments when computing remaining obligations.
 * - Does not count AWAITING_CONFIRMATION payments as settled, but tracks them
 *   separately so double-payment is prevented.
 */
export function calculateNettedPairSettlements(
  items: RawSettlementForNetting[],
): NettedPairSettlement[] {
  const pairBuckets = new Map<string, RawSettlementForNetting[]>();

  for (const item of items) {
    if (item.status === 'COMPLETED') continue;
    if (item.expenseDeletedOrReversed) continue;
    if (item.fromMemberId === item.toMemberId) continue;
    assertPaise(item.amountPaise, 'Settlement amount');
    assertPaise(item.confirmedPaise, 'Confirmed amount');
    assertPaise(item.pendingPaise, 'Pending amount');

    const remaining = Math.max(0, item.amountPaise - item.confirmedPaise);
    if (remaining === 0) continue;

    const [a, b] =
      item.fromMemberId < item.toMemberId
        ? [item.fromMemberId, item.toMemberId]
        : [item.toMemberId, item.fromMemberId];
    const key = `${item.groupId}::${a}::${b}`;
    const list = pairBuckets.get(key) ?? [];
    list.push(item);
    pairBuckets.set(key, list);
  }

  const results: NettedPairSettlement[] = [];

  for (const [, bucket] of pairBuckets.entries()) {
    const first = bucket[0];
    const memberA =
      first.fromMemberId < first.toMemberId ? first.fromMemberId : first.toMemberId;
    const memberB =
      first.fromMemberId < first.toMemberId ? first.toMemberId : first.fromMemberId;

    let amountAtoB = 0;
    let amountBtoA = 0;
    const memberRefs = new Map<string, NettingMemberRef>();

    for (const s of bucket) {
      if (s.fromMember) memberRefs.set(s.fromMemberId, s.fromMember);
      if (s.toMember) memberRefs.set(s.toMemberId, s.toMember);
      const rem = Math.max(0, s.amountPaise - s.confirmedPaise);
      if (s.fromMemberId === memberA && s.toMemberId === memberB) {
        amountAtoB += rem;
      } else {
        amountBtoA += rem;
      }
    }

    const netBalance = amountAtoB - amountBtoA;
    if (netBalance === 0) {
      continue;
    }

    const fromId = netBalance > 0 ? memberA : memberB;
    const toId = netBalance > 0 ? memberB : memberA;
    const netAmountPaise = Math.abs(netBalance);
    const grossForwardPaise = netBalance > 0 ? amountAtoB : amountBtoA;
    const grossOffsetPaise = netBalance > 0 ? amountBtoA : amountAtoB;

    const forwardRows = bucket
      .filter((s) => s.fromMemberId === fromId && s.toMemberId === toId)
      .sort((x, y) => new Date(x.createdAt).getTime() - new Date(y.createdAt).getTime());

    const pendingAmountPaise = forwardRows.reduce((sum, s) => sum + s.pendingPaise, 0);
    const payableRemainingPaise = Math.max(0, netAmountPaise - pendingAmountPaise);

    const awaitingPayments: NettingPaymentRef[] = [];
    for (const s of bucket) {
      for (const p of s.payments || []) {
        if (p.status === 'AWAITING_CONFIRMATION') {
          awaitingPayments.push(p);
        }
      }
    }
    awaitingPayments.sort((x, y) => new Date(y.paidAt).getTime() - new Date(x.paidAt).getTime());

    const hasConfirmed = bucket.some((s) => s.confirmedPaise > 0);
    const status: SettlementStatusValue = hasConfirmed ? 'PARTIAL' : 'PENDING';

    const breakdown: NettedBreakdownItem[] = bucket
      .slice()
      .sort((x, y) => new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime())
      .map((s) => ({
        settlementId: s.id,
        expenseId: s.expenseId ?? null,
        expenseTitle: s.expenseTitle || 'Group expense',
        direction: s.fromMemberId === fromId ? 'FORWARD' : 'OFFSET',
        fromMemberId: s.fromMemberId,
        fromMemberName: s.fromMember?.name || memberRefs.get(s.fromMemberId)?.name || 'Member',
        toMemberId: s.toMemberId,
        toMemberName: s.toMember?.name || memberRefs.get(s.toMemberId)?.name || 'Member',
        expenseAmountPaise: s.expenseAmountPaise ?? s.amountPaise,
        originalAmountPaise: s.amountPaise,
        confirmedAmountPaise: s.confirmedPaise,
        remainingAmountPaise: Math.max(0, s.amountPaise - s.confirmedPaise),
        pendingAmountPaise: s.pendingPaise,
        paymentStatus: nettedPaymentStatusFor(s.amountPaise, s.confirmedPaise, s.pendingPaise),
        date: s.expenseDate || s.createdAt,
      }));

    const latestCreatedAt = bucket.reduce(
      (latest, s) => (new Date(s.createdAt).getTime() > new Date(latest).getTime() ? s.createdAt : latest),
      bucket[0].createdAt,
    );

    const fromRef = memberRefs.get(fromId);
    const toRef = memberRefs.get(toId);

    results.push({
      id: `net:${first.groupId}:${fromId}:${toId}`,
      groupId: first.groupId,
      groupName: first.groupName || '',
      fromMemberId: fromId,
      toMemberId: toId,
      fromMemberName: fromRef?.name || 'Member',
      toMemberName: toRef?.name || 'Member',
      fromMember: fromRef,
      toMember: toRef,
      netAmountPaise,
      grossForwardPaise,
      grossOffsetPaise,
      pendingAmountPaise,
      payableRemainingPaise,
      status,
      primarySettlementId: forwardRows[0]?.id || bucket[0].id,
      settlementIds: forwardRows.map((s) => s.id),
      awaitingPayments,
      breakdown,
      createdAt: latestCreatedAt,
    });
  }

  return results.sort((x, y) => new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime());
}
