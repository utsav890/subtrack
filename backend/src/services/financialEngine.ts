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
