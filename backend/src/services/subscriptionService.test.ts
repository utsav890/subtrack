import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { prisma } from '../config/prisma';
import { addBillingPeriod, normalizeBillingCycle, renewSubscription } from './subscriptionService';

const restorers: Array<() => void> = [];

function replaceMethod(target: object, key: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, enumerable: true, writable: true, value });
  restorers.push(() => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  });
}

afterEach(() => {
  while (restorers.length > 0) restorers.pop()?.();
});

describe('subscription billing cycles', () => {
  it('advances monthly, quarterly, and yearly cycles with end-of-month clamping', () => {
    assert.equal(addBillingPeriod(new Date('2026-01-31T00:00:00Z'), 'monthly').toISOString().slice(0, 10), '2026-02-28');
    assert.equal(addBillingPeriod(new Date('2026-11-30T00:00:00Z'), 'quarterly').toISOString().slice(0, 10), '2027-02-28');
    assert.equal(addBillingPeriod(new Date('2024-02-29T00:00:00Z'), 'yearly').toISOString().slice(0, 10), '2025-02-28');
    assert.equal(normalizeBillingCycle('Monthly'), 'monthly');
    assert.throws(() => normalizeBillingCycle('weekly'));
  });

  it('scenario 9: duplicate renewal returns the same billing cycle expense', async () => {
    const subscription = {
      id: 'sub-1',
      groupId: 'group-1',
      name: 'Netflix',
      amount: '649',
      billingCycle: 'monthly',
      nextRenewalDate: new Date('2026-12-01T00:00:00Z'),
      isActive: true,
      ownerMemberId: 'member-1',
      createdBy: 'user-1',
      group: { id: 'group-1', name: 'Flat', ownerId: 'user-1' },
      members: [{ memberId: 'member-1', sharePaise: BigInt(64900) }],
    };
    let cycle: any = null;
    let expense: any = null;
    let cycleCreates = 0;
    let expenseCreates = 0;
    let settlementCreates = 0;
    const memberRows = [
      { id: 'member-1', userId: 'user-1', role: 'ADMIN', name: 'Owner', email: 'o@example.com' },
    ];

    const tx = {
      subscription: {
        findUnique: async () => subscription,
        update: async () => subscription,
      },
      billingCycle: {
        findUnique: async ({ where }: any) =>
          cycle && where.subscriptionId_cycleStart.cycleStart.getTime() === cycle.cycleStart.getTime() ? cycle : null,
        create: async ({ data }: any) => {
          cycleCreates += 1;
          cycle = { id: 'cycle-1', ...data };
          return cycle;
        },
        update: async ({ data }: any) => {
          cycle = { ...cycle, ...data };
          return cycle;
        },
      },
      groupMember: {
        findMany: async () => memberRows,
      },
      expense: {
        findUnique: async ({ where }: any) => (where.id === expense?.id ? expense : null),
        create: async ({ data }: any) => {
          expenseCreates += 1;
          expense = {
            id: 'exp-1',
            ...data,
            shares: (data.shares?.create || []).map((share: any, index: number) => ({
              id: `share-${index}`,
              expenseId: 'exp-1',
              ...share,
            })),
            payers: (data.payers?.create || []).map((payer: any, index: number) => ({
              id: `payer-${index}`,
              expenseId: 'exp-1',
              ...payer,
            })),
            settlements: [],
          };
          return expense;
        },
        findUniqueOrThrow: async () => expense,
      },
      expenseShare: {
        deleteMany: async () => ({ count: 0 }),
        createMany: async () => ({ count: 1 }),
      },
      expensePayer: {
        deleteMany: async () => ({ count: 0 }),
        createMany: async () => ({ count: 1 }),
      },
      settlement: {
        deleteMany: async () => ({ count: 0 }),
        create: async () => {
          settlementCreates += 1;
          return {};
        },
      },
      financialTransaction: {
        findUnique: async () => null,
        create: async () => ({}),
      },
      auditLog: {
        create: async () => ({}),
      },
    };

    replaceMethod(prisma, '$transaction', async (operation: (client: any) => Promise<unknown>) => operation(tx));

    const first = await renewSubscription('sub-1', { id: 'user-1', name: 'Owner' });
    const second = await renewSubscription('sub-1', { id: 'user-1', name: 'Owner' });

    assert.equal(first.success, true);
    assert.equal(first.alreadyProcessed, false);
    assert.equal(second.success, true);
    assert.equal(second.alreadyProcessed, true);
    assert.equal(cycleCreates, 1);
    assert.equal(expenseCreates, 1);
    assert.equal(settlementCreates, 0, 'single member owes only their own share');
    assert.equal(first.expense.id, second.expense.id);
    assert.equal(cycle.expenseId, 'exp-1');
  });
});
