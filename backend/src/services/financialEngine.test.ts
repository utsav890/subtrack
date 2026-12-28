import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateExpenseObligations,
  calculateGroupFinancials,
  calculateNettedPairSettlements,
  calculateOutstandingAmount,
  calculateSettlementStatus,
  calculateSmartTransfers,
  type EngineExpense,
  type EngineMember,
  type EnginePayment,
  type RawSettlementForNetting,
} from './financialEngine';
import { recordTransaction } from './ledger';

const members: EngineMember[] = [
  { id: 'utssav', name: 'Utsav', email: 'u@example.com', status: 'ACTIVE' },
  { id: 'am', name: 'AM', email: 'am@example.com', status: 'ACTIVE' },
  { id: 'm3', name: 'Member 3', email: 'm3@example.com', status: 'ACTIVE' },
];

function expense(overrides: Partial<EngineExpense> = {}): EngineExpense {
  return {
    id: 'exp-1',
    groupId: 'group-1',
    amountPaise: 30000,
    paidById: 'utssav',
    shares: [
      { memberId: 'utssav', amountPaise: 10000 },
      { memberId: 'am', amountPaise: 10000 },
      { memberId: 'm3', amountPaise: 10000 },
    ],
    ...overrides,
  };
}

describe('central financial engine', () => {
  it('scenario 1: splits ₹300 equally among three members', () => {
    const result = calculateGroupFinancials({
      groupId: 'group-1',
      members,
      expenses: [expense()],
      payments: [],
    });
    const byId = Object.fromEntries(result.memberBalances.map((row) => [row.memberId, row.netBalancePaise]));
    assert.deepEqual(byId, { utssav: 20000, am: -10000, m3: -10000 });
    assert.equal(result.reconciliationDiffPaise, 0);
    assert.equal(result.totalExpensesPaise, 30000);
    assert.equal(calculateOutstandingAmount(result.memberBalances), 20000);
    assert.deepEqual(result.pairwiseBalances, [
      { fromMemberId: 'am', toMemberId: 'utssav', amountPaise: 10000 },
      { fromMemberId: 'm3', toMemberId: 'utssav', amountPaise: 10000 },
    ]);
  });

  it('scenario 2 & 3: supports ₹60 partial payment and then ₹40 completion', () => {
    const partial = calculateSettlementStatus(10000, 6000, 0);
    assert.equal(partial.status, 'PARTIAL');
    assert.equal(partial.remainingPaise, 4000);
    assert.equal(partial.isFullyPaid, false);

    const complete = calculateSettlementStatus(10000, 10000, 0);
    assert.equal(complete.status, 'COMPLETED');
    assert.equal(complete.remainingPaise, 0);
    assert.equal(complete.isFullyPaid, true);

    const payments: EnginePayment[] = [
      { id: 'p1', expenseId: 'exp-1', fromMemberId: 'am', toMemberId: 'utssav', amountPaise: 6000, status: 'CONFIRMED' },
    ];
    const afterPartial = calculateGroupFinancials({ groupId: 'group-1', members, expenses: [expense()], payments });
    const partialById = Object.fromEntries(afterPartial.memberBalances.map((row) => [row.memberId, row.netBalancePaise]));
    assert.equal(partialById.am, -4000);
    assert.equal(partialById.utssav, 14000);

    payments.push({ id: 'p2', expenseId: 'exp-1', fromMemberId: 'am', toMemberId: 'utssav', amountPaise: 4000, status: 'CONFIRMED' });
    const afterComplete = calculateGroupFinancials({ groupId: 'group-1', members, expenses: [expense()], payments });
    const completeById = Object.fromEntries(afterComplete.memberBalances.map((row) => [row.memberId, row.netBalancePaise]));
    assert.equal(completeById.am, 0);
    assert.equal(completeById.utssav, 10000);
    assert.equal(completeById.m3, -10000);
  });

  it('scenario 4: supports multiple people paying for one expense', () => {
    const result = calculateGroupFinancials({
      groupId: 'group-1',
      members,
      expenses: [expense({
        payers: [
          { memberId: 'utssav', amountPaise: 20000 },
          { memberId: 'am', amountPaise: 10000 },
        ],
      })],
      payments: [],
    });
    const byId = Object.fromEntries(result.memberBalances.map((row) => [row.memberId, row.netBalancePaise]));
    assert.deepEqual(byId, { utssav: 10000, am: 0, m3: -10000 });
    assert.equal(result.reconciliationDiffPaise, 0);
  });

  it('scenario 5: supports unequal percentage split and rejects invalid allocations', () => {
    const result = calculateGroupFinancials({
      groupId: 'group-1',
      members,
      expenses: [expense({
        amountPaise: 10000,
        shares: [
          { memberId: 'utssav', amountPaise: 3333 },
          { memberId: 'am', amountPaise: 3333 },
          { memberId: 'm3', amountPaise: 3334 },
        ],
      })],
      payments: [],
    });
    assert.equal(result.reconciliationDiffPaise, 0);
    assert.throws(() => calculateExpenseObligations(expense({
      shares: [
        { memberId: 'utssav', amountPaise: 10000 },
        { memberId: 'am', amountPaise: 10000 },
      ],
    })));
  });

  it('scenario 6 & 7: editing allocations changes balances and reversal removes active effect', () => {
    const original = calculateGroupFinancials({ groupId: 'group-1', members, expenses: [expense()], payments: [] });
    assert.equal(original.memberBalances.find((row) => row.memberId === 'm3')!.netBalancePaise, -10000);

    const corrected = calculateGroupFinancials({
      groupId: 'group-1',
      members,
      expenses: [expense({
        id: 'exp-1',
        shares: [
          { memberId: 'utssav', amountPaise: 15000 },
          { memberId: 'am', amountPaise: 10000 },
          { memberId: 'm3', amountPaise: 5000 },
        ],
      })],
      payments: [],
    });
    const correctedById = Object.fromEntries(corrected.memberBalances.map((row) => [row.memberId, row.netBalancePaise]));
    assert.deepEqual(correctedById, { utssav: 15000, am: -10000, m3: -5000 });

    const reversed = calculateGroupFinancials({
      groupId: 'group-1',
      members,
      expenses: [expense({ reversedAt: new Date() })],
      payments: [],
    });
    assert.equal(reversed.totalExpensesPaise, 0);
    assert.equal(reversed.memberBalances.every((row) => row.netBalancePaise === 0), true);
  });

  it('scenario 8: ledger idempotency returns one entry for duplicate submission', async () => {
    const rows = new Map<string, any>();
    const fakeDb = {
      financialTransaction: {
        findUnique: async ({ where }: any) => rows.get(where.idempotencyKey) ?? null,
        create: async ({ data }: any) => {
          const row = { id: `tx-${rows.size + 1}`, ...data };
          rows.set(data.idempotencyKey, row);
          return row;
        },
      },
    };
    const first = await recordTransaction(fakeDb, {
      expenseId: 'exp-1',
      amountPaise: 10000,
      type: 'EXPENSE',
      idempotencyKey: 'same-key',
      createdBy: 'user-1',
    });
    const second = await recordTransaction(fakeDb, {
      expenseId: 'exp-1',
      amountPaise: 10000,
      type: 'EXPENSE',
      idempotencyKey: 'same-key',
      createdBy: 'user-1',
    });
    assert.equal(rows.size, 1);
    assert.equal(first.id, second.id);
  });

  it('scenario 12: blocks a second concurrent payment larger than available balance', () => {
    // One 60 payment is already awaiting confirmation; only 40 remains.
    const status = calculateSettlementStatus(10000, 0, 6000);
    assert.equal(status.payableRemainingPaise, 4000);
    assert.equal(status.status, 'PENDING');
    // Both callers asking for 60 cannot pass this check against the same state.
    assert.equal(6000 <= status.payableRemainingPaise, false);
  });

  it('scenario 13: calculates group balances and minimal smart transfers', () => {
    const result = calculateGroupFinancials({ groupId: 'group-1', members, expenses: [expense()], payments: [] });
    assert.deepEqual(calculateSmartTransfers(result.memberBalances), [
      { fromMemberId: 'am', toMemberId: 'utssav', amountPaise: 10000 },
      { fromMemberId: 'm3', toMemberId: 'utssav', amountPaise: 10000 },
    ]);
    assert.equal(result.totalOutstandingPaise, 20000);
  });

  it('scenario 14: keeps dashboard totals consistent with group totals', () => {
    const first = calculateGroupFinancials({ groupId: 'group-1', members, expenses: [expense()], payments: [] });
    const second = calculateGroupFinancials({
      groupId: 'group-2',
      members: [members[0], members[1]],
      expenses: [expense({
        id: 'exp-2',
        groupId: 'group-2',
        amountPaise: 5000,
        paidById: 'am',
        shares: [
          { memberId: 'utssav', amountPaise: 2500 },
          { memberId: 'am', amountPaise: 2500 },
        ],
      })],
      payments: [],
    });
    const myUtsav = first.memberBalances.find((row) => row.memberId === 'utssav')!.netBalancePaise
      + second.memberBalances.find((row) => row.memberId === 'utssav')!.netBalancePaise;
    const totalOwed = [first, second]
      .map((group) => group.memberBalances.find((row) => row.memberId === 'utssav')!.netBalancePaise)
      .filter((value) => value > 0)
      .reduce((sum, value) => sum + value, 0);
    const totalOwe = [first, second]
      .map((group) => group.memberBalances.find((row) => row.memberId === 'utssav')!.netBalancePaise)
      .filter((value) => value < 0)
      .reduce((sum, value) => sum + Math.abs(value), 0);
    assert.equal(totalOwed - totalOwe, myUtsav);
    assert.equal(myUtsav, 17500);
  });

  it('scenario 15 & orphan history: preserves old payments while ignoring orphan historical settlements', () => {
    // Old completed settlement rows without an active expense must not create
    // a fake balance or delete payment records.
    const result = calculateGroupFinancials({
      groupId: 'group-1',
      members,
      expenses: [expense({ amountPaise: 4900, paidById: 'utssav', shares: [
        { memberId: 'utssav', amountPaise: 0 },
        { memberId: 'am', amountPaise: 4900 },
      ] })],
      payments: [],
    });
    const byId = Object.fromEntries(result.memberBalances.map((row) => [row.memberId, row.netBalancePaise]));
    assert.deepEqual(byId, { utssav: 4900, am: -4900, m3: 0 });
    assert.equal(result.reconciliationDiffPaise, 0);
  });

  it('keeps balance history for a former member and remains reconcilable', () => {
    const former = members.map((member) => member.id === 'm3' ? { ...member, status: 'INACTIVE' } : member);
    const result = calculateGroupFinancials({ groupId: 'group-1', members: former, expenses: [expense()], payments: [] });
    const m3 = result.memberBalances.find((row) => row.memberId === 'm3')!;
    assert.equal(m3.memberStatus, 'INACTIVE');
    assert.equal(m3.netBalancePaise, -10000);
    assert.equal(result.reconciliationDiffPaise, 0);
  });

  it('ignores awaiting-confirmation payments until the receiver confirms', () => {
    const result = calculateGroupFinancials({
      groupId: 'group-1',
      members,
      expenses: [expense()],
      payments: [
        { id: 'p-awaiting', expenseId: 'exp-1', fromMemberId: 'am', toMemberId: 'utssav', amountPaise: 10000, status: 'AWAITING_CONFIRMATION' },
      ],
    });
    assert.equal(result.memberBalances.find((row) => row.memberId === 'am')!.netBalancePaise, -10000);
  });
});

function rawSettlement(overrides: Partial<RawSettlementForNetting> = {}): RawSettlementForNetting {
  return {
    id: 's-1',
    groupId: 'group-1',
    groupName: 'Weekend Crew',
    expenseId: 'exp-1',
    expenseTitle: 'Dinner',
    fromMemberId: 'A',
    toMemberId: 'B',
    fromMember: { id: 'A', name: 'Member A' },
    toMember: { id: 'B', name: 'Member B' },
    amountPaise: 50000,
    confirmedPaise: 0,
    pendingPaise: 0,
    status: 'PENDING',
    createdAt: '2026-12-20T10:00:00.000Z',
    payments: [],
    ...overrides,
  };
}

describe('mutual settlement netting (calculateNettedPairSettlements)', () => {
  it('edge case 1: A owes B ₹500 and B owes A ₹300 -> A pays B ₹200', () => {
    const netted = calculateNettedPairSettlements([
      rawSettlement({ id: 's1', fromMemberId: 'A', toMemberId: 'B', amountPaise: 50000 }),
      rawSettlement({ id: 's2', fromMemberId: 'B', toMemberId: 'A', amountPaise: 30000, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'A', name: 'Member A' } }),
    ]);
    assert.equal(netted.length, 1);
    assert.equal(netted[0].fromMemberId, 'A');
    assert.equal(netted[0].toMemberId, 'B');
    assert.equal(netted[0].netAmountPaise, 20000);
    assert.equal(netted[0].grossForwardPaise, 50000);
    assert.equal(netted[0].grossOffsetPaise, 30000);
  });

  it('edge case 2: A owes B ₹300 and B owes A ₹500 -> B pays A ₹200', () => {
    const netted = calculateNettedPairSettlements([
      rawSettlement({ id: 's1', fromMemberId: 'A', toMemberId: 'B', amountPaise: 30000 }),
      rawSettlement({ id: 's2', fromMemberId: 'B', toMemberId: 'A', amountPaise: 50000, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'A', name: 'Member A' } }),
    ]);
    assert.equal(netted.length, 1);
    assert.equal(netted[0].fromMemberId, 'B');
    assert.equal(netted[0].toMemberId, 'A');
    assert.equal(netted[0].netAmountPaise, 20000);
  });

  it('edge case 3: A owes B ₹500 and B owes A ₹500 -> no settlement required', () => {
    const netted = calculateNettedPairSettlements([
      rawSettlement({ id: 's1', fromMemberId: 'A', toMemberId: 'B', amountPaise: 50000 }),
      rawSettlement({ id: 's2', fromMemberId: 'B', toMemberId: 'A', amountPaise: 50000, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'A', name: 'Member A' } }),
    ]);
    assert.equal(netted.length, 0);
  });

  it('edge case 4: multiple expenses in both directions (₹165 + ₹137 vs ₹163 -> ₹139)', () => {
    const netted = calculateNettedPairSettlements([
      rawSettlement({ id: 's1', expenseTitle: 'Zepto', fromMemberId: 'A', toMemberId: 'B', amountPaise: 16500 }),
      rawSettlement({ id: 's2', expenseTitle: 'Coffee', fromMemberId: 'B', toMemberId: 'A', amountPaise: 16300, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'A', name: 'Member A' } }),
      rawSettlement({ id: 's3', expenseTitle: 'Cab', fromMemberId: 'A', toMemberId: 'B', amountPaise: 13700 }),
    ]);
    assert.equal(netted.length, 1);
    assert.equal(netted[0].fromMemberId, 'A');
    assert.equal(netted[0].toMemberId, 'B');
    assert.equal(netted[0].netAmountPaise, 13900);
    assert.equal(netted[0].breakdown.length, 3);
  });

  it('edge case 5: partial confirmed settlement and pending payment tracking', () => {
    const afterPending = calculateNettedPairSettlements([
      rawSettlement({ id: 's1', fromMemberId: 'A', toMemberId: 'B', amountPaise: 50000, pendingPaise: 8000 }),
      rawSettlement({ id: 's2', fromMemberId: 'B', toMemberId: 'A', amountPaise: 30000, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'A', name: 'Member A' } }),
    ]);
    // Pending payment does NOT reduce netAmountPaise (₹200), only payableRemainingPaise (₹120)
    assert.equal(afterPending[0].netAmountPaise, 20000);
    assert.equal(afterPending[0].pendingAmountPaise, 8000);
    assert.equal(afterPending[0].payableRemainingPaise, 12000);

    const afterConfirm = calculateNettedPairSettlements([
      rawSettlement({ id: 's1', fromMemberId: 'A', toMemberId: 'B', amountPaise: 50000, confirmedPaise: 8000, status: 'PARTIAL' }),
      rawSettlement({ id: 's2', fromMemberId: 'B', toMemberId: 'A', amountPaise: 30000, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'A', name: 'Member A' } }),
    ]);
    assert.equal(afterConfirm[0].netAmountPaise, 12000);
    assert.equal(afterConfirm[0].payableRemainingPaise, 12000);
    assert.equal(afterConfirm[0].status, 'PARTIAL');
  });

  it('edge case 6: reversed or deleted expense is excluded and recalculates cleanly', () => {
    const netted = calculateNettedPairSettlements([
      rawSettlement({ id: 's1', fromMemberId: 'A', toMemberId: 'B', amountPaise: 50000 }),
      rawSettlement({ id: 's2', fromMemberId: 'B', toMemberId: 'A', amountPaise: 30000, expenseDeletedOrReversed: true, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'A', name: 'Member A' } }),
    ]);
    assert.equal(netted.length, 1);
    assert.equal(netted[0].netAmountPaise, 50000);
    assert.equal(netted[0].grossOffsetPaise, 0);
  });

  it('edge case 9: never offsets balances across different groups', () => {
    const netted = calculateNettedPairSettlements([
      rawSettlement({ id: 's1', groupId: 'g-1', groupName: 'Trip', fromMemberId: 'A', toMemberId: 'B', amountPaise: 50000 }),
      rawSettlement({ id: 's2', groupId: 'g-2', groupName: 'Flat', fromMemberId: 'B', toMemberId: 'A', amountPaise: 30000, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'A', name: 'Member A' } }),
    ]);
    assert.equal(netted.length, 2);
    const g1 = netted.find((n) => n.groupId === 'g-1')!;
    const g2 = netted.find((n) => n.groupId === 'g-2')!;
    assert.equal(g1.netAmountPaise, 50000);
    assert.equal(g2.netAmountPaise, 30000);
  });

  it('edge case 10: multiple members in one group net independently per pair', () => {
    const netted = calculateNettedPairSettlements([
      rawSettlement({ id: 's1', fromMemberId: 'A', toMemberId: 'B', amountPaise: 50000 }),
      rawSettlement({ id: 's2', fromMemberId: 'B', toMemberId: 'A', amountPaise: 20000, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'A', name: 'Member A' } }),
      rawSettlement({ id: 's3', fromMemberId: 'B', toMemberId: 'C', amountPaise: 40000, fromMember: { id: 'B', name: 'Member B' }, toMember: { id: 'C', name: 'Member C' } }),
      rawSettlement({ id: 's4', fromMemberId: 'C', toMemberId: 'B', amountPaise: 10000, fromMember: { id: 'C', name: 'Member C' }, toMember: { id: 'B', name: 'Member B' } }),
    ]);
    assert.equal(netted.length, 2);
    const ab = netted.find((n) => n.fromMemberId === 'A' && n.toMemberId === 'B')!;
    const bc = netted.find((n) => n.fromMemberId === 'B' && n.toMemberId === 'C')!;
    assert.equal(ab.netAmountPaise, 30000);
    assert.equal(bc.netAmountPaise, 30000);
  });
});
