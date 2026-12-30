import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { Decimal } from '@prisma/client/runtime/library';
import { afterEach, describe, it } from 'node:test';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { errorHandler } from '../utils/errors';
import settlementsRouter from './settlements';

const restorers: Array<() => void> = [];

function replaceMethod(target: object, key: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, enumerable: true, writable: true, value });
  restorers.push(() => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  });
}

function restoreMethods() {
  while (restorers.length > 0) restorers.pop()?.();
}

afterEach(restoreMethods);

describe('settlement payment confirmation', () => {
  it('keeps reported payments open until the receiver confirms them', async () => {
    const payer = {
      id: 'payer-user',
      email: 'payer@example.com',
      name: 'Payer',
      role: 'MEMBER',
      avatarUrl: null,
      emailVerified: true,
      tokenVersion: 0,
      themePreference: 'LIGHT',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const receiver = { ...payer, id: 'receiver-user', email: 'receiver@example.com', name: 'Receiver' };
    const payerMember = {
      id: 'payer-member',
      groupId: 'group-1',
      userId: payer.id,
      name: payer.name,
      email: payer.email,
      role: 'MEMBER',
      status: 'ACTIVE',
      upiHandle: null,
    };
    const receiverMember = { ...payerMember, id: 'receiver-member', userId: receiver.id, name: receiver.name };
    const settlement = {
      id: 'settlement-1',
      groupId: 'group-1',
      fromMemberId: payerMember.id,
      toMemberId: receiverMember.id,
      amount: new Decimal(100),
      status: 'PENDING',
      completedAt: null,
      expenseId: 'expense-1',
      fromMember: payerMember,
      toMember: receiverMember,
      expense: { title: 'Dinner' },
      payments: [],
    };
    let payment: Record<string, any> | undefined;
    let settlementStatus: string = settlement.status;
    let paidShare = false;

    replaceMethod(prisma.user, 'findUnique', async ({ where }: { where: { id: string } }) =>
      where.id === receiver.id ? receiver : payer);
    replaceMethod(prisma.groupMember, 'findUnique', async ({ where }: { where: { userId?: string; groupId_userId?: { userId: string } } }) =>
      (where.groupId_userId?.userId || where.userId) === receiver.id ? receiverMember : payerMember);
    replaceMethod(prisma.settlement, 'findUniqueOrThrow', async () => settlement);
    replaceMethod(prisma.payment, 'findUniqueOrThrow', async () => ({
      ...payment,
      settlement: { ...settlement, status: settlementStatus },
    }));
    replaceMethod(prisma, '$transaction', async (operation: (tx: Record<string, any>) => Promise<unknown>) => operation({
        payment: {
          create: async ({ data }: { data: Record<string, any> }) => {
            payment = { ...data, id: 'payment-1', member: payerMember };
            return payment;
          },
          update: async ({ data }: { data: Record<string, any> }) => {
            payment = { ...payment, ...data };
            return payment;
          },
          findMany: async ({ where }: { where: { status: string } }) =>
            where.status === 'CONFIRMED' && payment?.status === 'CONFIRMED' ? [payment] : [],
        },
        settlement: {
          update: async ({ data }: { data: { status: string } }) => {
            settlementStatus = data.status;
            return { ...settlement, ...data };
          },
          findUnique: async () => ({ ...settlement, status: settlementStatus }),
        },
        expenseShare: {
          updateMany: async ({ data }: { data: { paid: boolean } }) => {
            paidShare = data.paid;
            return { count: 1 };
          },
        },
      }));
    replaceMethod(prisma.notification, 'create', async () => ({}));
    replaceMethod(prisma.activity, 'create', async () => ({}));

    const app = express();
    app.use(express.json());
    app.use('/settlements', settlementsRouter);
    app.use(errorHandler);
    const server = app.listen(0);
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port');

    const tokenFor = (user: typeof payer) => jwt.sign(
      { userId: user.id, email: user.email, role: user.role, tokenVersion: 0 },
      config.jwtSecret,
      { expiresIn: '1m' },
    );

    try {
      const report = new FormData();
      report.set('settlementId', settlement.id);
      report.set('amount', '100');
      report.set('method', 'CASH');
      const reportResponse = await fetch(`http://127.0.0.1:${address.port}/settlements/group-1/report-payment`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenFor(payer)}` },
        body: report,
      });
      assert.equal(reportResponse.status, 201);
      assert.equal(payment?.method, 'CASH');
      assert.equal(settlementStatus, 'PENDING');

      const confirmResponse = await fetch(`http://127.0.0.1:${address.port}/settlements/payments/payment-1/confirm`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenFor(receiver)}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });
      assert.equal(confirmResponse.status, 200);
      assert.equal(settlementStatus, 'COMPLETED');
      assert.equal(paidShare, true);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      restoreMethods();
    }
  });

  it('returns nettedSettlements on GET /settlements and prevents concurrent double netted payment', async () => {
    const userA = {
      id: 'user-a',
      email: 'a@example.com',
      name: 'Member A',
      role: 'MEMBER',
      avatarUrl: null,
      emailVerified: true,
      tokenVersion: 0,
      themePreference: 'LIGHT',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const memberA = { id: 'mem-a', groupId: 'group-1', userId: 'user-a', name: 'Member A', email: 'a@example.com', role: 'MEMBER', status: 'ACTIVE', upiHandle: null };
    const memberB = { id: 'mem-b', groupId: 'group-1', userId: 'user-b', name: 'Member B', email: 'b@example.com', role: 'MEMBER', status: 'ACTIVE', upiHandle: 'b@upi' };

    const openRows: any[] = [
      {
        id: 'set-1',
        groupId: 'group-1',
        expenseId: 'exp-1',
        fromMemberId: 'mem-a',
        toMemberId: 'mem-b',
        amount: new Decimal('302.00'),
        status: 'PENDING',
        createdAt: new Date('2026-12-20T10:00:00Z'),
        group: { id: 'group-1', name: 'Weekend Crew' },
        expense: { id: 'exp-1', title: 'Groceries', amount: new Decimal('302.00'), date: new Date('2026-12-20T10:00:00Z'), deletedAt: null, reversedAt: null },
        fromMember: memberA,
        toMember: memberB,
        payments: [],
      },
      {
        id: 'set-2',
        groupId: 'group-1',
        expenseId: 'exp-2',
        fromMemberId: 'mem-b',
        toMemberId: 'mem-a',
        amount: new Decimal('163.00'),
        status: 'PENDING',
        createdAt: new Date('2026-12-21T10:00:00Z'),
        group: { id: 'group-1', name: 'Weekend Crew' },
        expense: { id: 'exp-2', title: 'Coffee', amount: new Decimal('163.00'), date: new Date('2026-12-21T10:00:00Z'), deletedAt: null, reversedAt: null },
        fromMember: memberB,
        toMember: memberA,
        payments: [],
      },
    ];

    const createdPayments: any[] = [];

    replaceMethod(prisma.user, 'findUnique', async ({ where }: any) => {
      if (where.id === userA.id) return userA;
      return null;
    });
    replaceMethod(prisma.groupMember, 'findMany', async () => [memberA]);
    replaceMethod(prisma.groupMember, 'findUnique', async ({ where }: any) => {
      if (where.groupId_userId?.userId === userA.id) return memberA;
      return null;
    });
    replaceMethod(prisma.settlement, 'findMany', async () => openRows);
    replaceMethod(prisma.payment, 'findUnique', async () => null);
    // Serialize transactions like PostgreSQL Serializable isolation does:
    // the second concurrent transaction sees the first transaction's payments.
    let transactionQueue: Promise<unknown> = Promise.resolve();
    replaceMethod(prisma, '$transaction', (callback: any) => {
      const run = () => (async () => {
        const tx = {
          settlement: {
            findMany: async ({ where }: any) => {
              if (where?.id?.in) return openRows.filter((r) => where.id.in.includes(r.id));
              return openRows;
            },
            update: async () => ({}),
          },
          payment: {
            create: async ({ data }: any) => {
              const p = { id: `pay-${createdPayments.length + 1}`, ...data, paidAt: new Date(), member: memberA };
              createdPayments.push(p);
              openRows[0].payments.push(p);
              return p;
            },
          },
          financialTransaction: {
            findUnique: async () => null,
            create: async () => ({}),
          },
          auditLog: { create: async () => ({}) },
        };
        return callback(tx);
      })();
      const next = transactionQueue.then(run, run);
      transactionQueue = next.then(() => undefined, () => undefined);
      return next;
    });
    replaceMethod(prisma.notification, 'create', async () => ({}));
    replaceMethod(prisma.activity, 'create', async () => ({}));

    const app = express();
    app.use(express.json());
    app.use('/settlements', settlementsRouter);
    app.use(errorHandler);
    const server = app.listen(0);
    await once(server, 'listening');

    try {
      const address = server.address() as { port: number };
      const token = jwt.sign({ userId: userA.id, tokenVersion: 0 }, config.jwtSecret);

      const getRes = await fetch(`http://127.0.0.1:${address.port}/settlements?groupId=group-1`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(getRes.status, 200);
      const getBody = await getRes.json() as any;
      assert.equal(getBody.nettedSettlements.length, 1);
      assert.equal(getBody.nettedSettlements[0].amount, 139);
      assert.equal(getBody.nettedSettlements[0].fromMemberId, 'mem-a');
      assert.equal(getBody.nettedSettlements[0].toMemberId, 'mem-b');
      assert.equal(getBody.nettedSettlements[0].breakdown.length, 2);
      const groceries = getBody.nettedSettlements[0].breakdown.find((item: any) => item.settlementId === 'set-1');
      assert.equal(groceries.direction, 'FORWARD');
      assert.equal(groceries.expenseAmount, 302);
      assert.equal(groceries.originalAmount, 302);
      assert.equal(groceries.remainingAmount, 302);
      assert.equal(groceries.paymentStatus, 'UNPAID');
      const coffee = getBody.nettedSettlements[0].breakdown.find((item: any) => item.settlementId === 'set-2');
      assert.equal(coffee.direction, 'OFFSET');
      assert.equal(coffee.remainingAmount, 163);

      // Two concurrent netted payments for the full ₹139: only one succeeds.
      const requestPayment = () => fetch(`http://127.0.0.1:${address.port}/settlements/group-1/report-netted-payment`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ toMemberId: 'mem-b', amount: 139, method: 'CASH' }),
      });
      const responses = await Promise.all([requestPayment(), requestPayment()]);
      const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
      assert.deepEqual(statuses, [201, 400]);
      assert.equal(createdPayments.length, 1);
      assert.equal(createdPayments[0].amount.toString(), '139');
      assert.equal(createdPayments[0].status, 'AWAITING_CONFIRMATION');

      // After the reported payment, the net balance is reserved and cannot be reported again.
      const payAgain = await requestPayment();
      assert.equal(payAgain.status, 400);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      restoreMethods();
    }
  });

  it('marks all opposing netted settlements COMPLETED when the net payment is confirmed', async () => {
    const userA = { id: 'user-a', email: 'a@example.com', name: 'Member A', role: 'MEMBER', tokenVersion: 0 };
    const userB = { id: 'user-b', email: 'b@example.com', name: 'Member B', role: 'MEMBER', tokenVersion: 0 };
    const memA = { id: 'mem-a', groupId: 'group-1', userId: 'user-a', name: 'Member A', email: 'a@example.com', status: 'ACTIVE', upiHandle: null };
    const memB = { id: 'mem-b', groupId: 'group-1', userId: 'user-b', name: 'Member B', email: 'b@example.com', status: 'ACTIVE', upiHandle: null };

    const s1 = {
      id: 's1',
      groupId: 'group-1',
      expenseId: 'exp-1',
      fromMemberId: 'mem-a',
      toMemberId: 'mem-b',
      amount: new Decimal(302),
      status: 'PARTIAL',
      completedAt: null as Date | null,
      createdAt: new Date('2026-01-01'),
      group: { id: 'group-1', name: 'Crew' },
      expense: { id: 'exp-1', title: 'Rent', date: new Date('2026-01-01'), deletedAt: null, reversedAt: null },
      fromMember: memA,
      toMember: memB,
      payments: [] as any[],
    };
    const s2 = {
      id: 's2',
      groupId: 'group-1',
      expenseId: 'exp-2',
      fromMemberId: 'mem-b',
      toMemberId: 'mem-a',
      amount: new Decimal(163),
      status: 'PENDING',
      completedAt: null as Date | null,
      createdAt: new Date('2026-01-02'),
      group: { id: 'group-1', name: 'Crew' },
      expense: { id: 'exp-2', title: 'Snacks', date: new Date('2026-01-02'), deletedAt: null, reversedAt: null },
      fromMember: memB,
      toMember: memA,
      payments: [] as any[],
    };

    const payment = {
      id: 'pay-net-1',
      settlementId: 's1',
      memberId: 'mem-a',
      amount: new Decimal(139),
      method: 'UPI',
      status: 'AWAITING_CONFIRMATION',
      paidAt: new Date(),
      settlement: s1,
    };
    s1.payments = [payment];

    const paidShareUpdates: Array<{ expenseId: string; memberId: string; paid: boolean }> = [];

    replaceMethod(prisma.user, 'findUnique', async ({ where }: { where: { id: string } }) =>
      where.id === userB.id ? userB : userA);
    replaceMethod(prisma.groupMember, 'findUnique', async ({ where }: { where: { groupId_userId?: { userId: string } } }) =>
      where.groupId_userId?.userId === userB.id ? memB : memA);
    replaceMethod(prisma.payment, 'findUniqueOrThrow', async () => ({
      ...payment,
      settlement: s1,
    }));
    replaceMethod(prisma, '$transaction', async (op: (tx: Record<string, any>) => Promise<unknown>) =>
      op({
        payment: {
          update: async ({ data }: any) => {
            Object.assign(payment, data);
            const { settlement: _s, ...plainPayment } = payment;
            return plainPayment;
          },
          findMany: async ({ where }: any) =>
            where.settlementId === 's1' && where.status === 'CONFIRMED' && payment.status === 'CONFIRMED'
              ? [payment]
              : [],
        },
        settlement: {
          findUnique: async ({ where }: any) => (where.id === 's1' ? s1 : s2),
          findMany: async () => [s1, s2].filter((s) => s.status !== 'COMPLETED'),
          update: async ({ where, data }: any) => {
            const target = where.id === 's1' ? s1 : s2;
            Object.assign(target, data);
            return target;
          },
        },
        expenseShare: {
          updateMany: async ({ where, data }: any) => {
            paidShareUpdates.push({
              expenseId: where.expenseId,
              memberId: where.memberId,
              paid: data.paid,
            });
            return { count: 1 };
          },
        },
        transaction: {
          findUnique: async () => null,
          create: async () => ({}),
        },
        auditLog: {
          create: async () => ({}),
        },
      }),
    );
    replaceMethod(prisma.notification, 'create', async () => ({}));
    replaceMethod(prisma.activity, 'create', async () => ({}));

    const app = express();
    app.use(express.json());
    app.use('/settlements', settlementsRouter);
    app.use(errorHandler);
    const server = app.listen(0);
    await once(server, 'listening');

    try {
      const address = server.address() as { port: number };
      const tokenB = jwt.sign({ userId: userB.id, tokenVersion: 0 }, config.jwtSecret);

      const res = await fetch(`http://127.0.0.1:${address.port}/settlements/payments/pay-net-1/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(res.status, 200);
      const body = await res.json() as any;
      assert.equal(body.settlementCompleted, true);
      assert.equal(s1.status, 'COMPLETED');
      assert.equal(s2.status, 'COMPLETED');
      assert.ok(s1.completedAt instanceof Date);
      assert.ok(s2.completedAt instanceof Date);
      assert.ok(paidShareUpdates.some((u) => u.expenseId === 'exp-1' && u.memberId === 'mem-a' && u.paid === true));
      assert.ok(paidShareUpdates.some((u) => u.expenseId === 'exp-2' && u.memberId === 'mem-b' && u.paid === true));
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      restoreMethods();
    }
  });

  it('keeps partial settlement PARTIAL until final payment is confirmed, and handles duplicate confirmation idempotently', async () => {
    const userA = { id: 'user-a', email: 'a@example.com', name: 'Member A', role: 'MEMBER', tokenVersion: 0 };
    const userB = { id: 'user-b', email: 'b@example.com', name: 'Member B', role: 'MEMBER', tokenVersion: 0 };
    const memA = { id: 'mem-a', groupId: 'group-1', userId: 'user-a', name: 'Member A', email: 'a@example.com', status: 'ACTIVE', upiHandle: null };
    const memB = { id: 'mem-b', groupId: 'group-1', userId: 'user-b', name: 'Member B', email: 'b@example.com', status: 'ACTIVE', upiHandle: null };

    const s1 = {
      id: 's1',
      groupId: 'group-1',
      expenseId: 'exp-1',
      fromMemberId: 'mem-a',
      toMemberId: 'mem-b',
      amount: new Decimal(500),
      status: 'PENDING',
      completedAt: null as Date | null,
      createdAt: new Date('2026-01-01'),
      expense: { id: 'exp-1', title: 'Dinner', date: new Date('2026-01-01'), deletedAt: null, reversedAt: null },
      fromMember: memA,
      toMember: memB,
      payments: [] as any[],
    };

    const p1 = {
      id: 'pay-part-1',
      settlementId: 's1',
      memberId: 'mem-a',
      amount: new Decimal(300),
      method: 'UPI',
      status: 'AWAITING_CONFIRMATION',
      paidAt: new Date(),
      settlement: s1,
    };
    const p2 = {
      id: 'pay-part-2',
      settlementId: 's1',
      memberId: 'mem-a',
      amount: new Decimal(200),
      method: 'UPI',
      status: 'AWAITING_CONFIRMATION',
      paidAt: new Date(),
      settlement: s1,
    };
    s1.payments = [p1, p2];

    replaceMethod(prisma.user, 'findUnique', async ({ where }: { where: { id: string } }) =>
      where.id === userB.id ? userB : userA);
    replaceMethod(prisma.groupMember, 'findUnique', async ({ where }: { where: { groupId_userId?: { userId: string } } }) =>
      where.groupId_userId?.userId === userB.id ? memB : memA);
    replaceMethod(prisma.payment, 'findUniqueOrThrow', async ({ where }: { where: { id: string } }) => ({
      ...(where.id === 'pay-part-1' ? p1 : p2),
      settlement: { ...s1, payments: [] },
    }));
    replaceMethod(prisma, '$transaction', async (op: (tx: Record<string, any>) => Promise<unknown>) =>
      op({
        payment: {
          update: async ({ where, data }: any) => {
            const target = where.id === 'pay-part-1' ? p1 : p2;
            Object.assign(target, data);
            const { settlement: _s, ...plain } = target;
            return plain;
          },
          findMany: async ({ where }: any) =>
            [p1, p2].filter((p) => p.settlementId === where.settlementId && p.status === where.status),
        },
        settlement: {
          findUnique: async () => s1,
          findMany: async () => (s1.status === 'COMPLETED' ? [] : [s1]),
          update: async ({ data }: any) => {
            Object.assign(s1, data);
            return s1;
          },
        },
        expenseShare: {
          updateMany: async () => ({ count: 1 }),
        },
        transaction: {
          findUnique: async () => null,
          create: async () => ({}),
        },
        auditLog: {
          create: async () => ({}),
        },
      }),
    );
    replaceMethod(prisma.notification, 'create', async () => ({}));
    replaceMethod(prisma.activity, 'create', async () => ({}));

    const app = express();
    app.use(express.json());
    app.use('/settlements', settlementsRouter);
    app.use(errorHandler);
    const server = app.listen(0);
    await once(server, 'listening');

    try {
      const address = server.address() as { port: number };
      const tokenB = jwt.sign({ userId: userB.id, tokenVersion: 0 }, config.jwtSecret);

      // Step 1: confirm ₹300 partial payment -> PARTIAL, not COMPLETED
      const res1 = await fetch(`http://127.0.0.1:${address.port}/settlements/payments/pay-part-1/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(res1.status, 200);
      const body1 = await res1.json() as any;
      assert.equal(body1.settlementCompleted, false);
      assert.equal(s1.status, 'PARTIAL');
      assert.equal(s1.completedAt, null);

      // Step 2: confirm ₹200 final payment -> COMPLETED
      const res2 = await fetch(`http://127.0.0.1:${address.port}/settlements/payments/pay-part-2/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(res2.status, 200);
      const body2 = await res2.json() as any;
      assert.equal(body2.settlementCompleted, true);
      assert.equal(s1.status, 'COMPLETED');
      assert.ok(s1.completedAt instanceof Date);

      // Step 3: duplicate confirmation is idempotent
      const resDup = await fetch(`http://127.0.0.1:${address.port}/settlements/payments/pay-part-2/confirm`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(resDup.status, 200);
      const bodyDup = await resDup.json() as any;
      assert.equal(bodyDup.idempotent, true);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      restoreMethods();
    }
  });

  it('does not complete settlement when a payment is rejected', async () => {
    const userA = { id: 'user-a', email: 'a@example.com', name: 'Member A', role: 'MEMBER', tokenVersion: 0 };
    const userB = { id: 'user-b', email: 'b@example.com', name: 'Member B', role: 'MEMBER', tokenVersion: 0 };
    const memA = { id: 'mem-a', groupId: 'group-1', userId: 'user-a', name: 'Member A', email: 'a@example.com', status: 'ACTIVE', upiHandle: null };
    const memB = { id: 'mem-b', groupId: 'group-1', userId: 'user-b', name: 'Member B', email: 'b@example.com', status: 'ACTIVE', upiHandle: null };

    const s1 = {
      id: 's1',
      groupId: 'group-1',
      expenseId: 'exp-1',
      fromMemberId: 'mem-a',
      toMemberId: 'mem-b',
      amount: new Decimal(500),
      status: 'PENDING',
      completedAt: null as Date | null,
      expense: { id: 'exp-1', title: 'Dinner' },
      fromMember: memA,
      toMember: memB,
      group: { id: 'group-1', name: 'Crew' },
    };

    const p1 = {
      id: 'pay-rej-1',
      settlementId: 's1',
      memberId: 'mem-a',
      amount: new Decimal(500),
      method: 'UPI',
      status: 'AWAITING_CONFIRMATION',
      paidAt: new Date(),
      settlement: s1,
    };

    replaceMethod(prisma.user, 'findUnique', async ({ where }: { where: { id: string } }) =>
      where.id === userB.id ? userB : userA);
    replaceMethod(prisma.groupMember, 'findUnique', async ({ where }: { where: { groupId_userId?: { userId: string } } }) =>
      where.groupId_userId?.userId === userB.id ? memB : memA);
    replaceMethod(prisma.payment, 'findUniqueOrThrow', async () => ({
      ...p1,
      settlement: s1,
    }));
    replaceMethod(prisma, '$transaction', async (op: (tx: Record<string, any>) => Promise<unknown>) =>
      op({
        payment: {
          update: async ({ data }: any) => {
            Object.assign(p1, data);
            const { settlement: _s, ...plain } = p1;
            return plain;
          },
          findMany: async () => [],
        },
        settlement: {
          update: async ({ data }: any) => {
            Object.assign(s1, data);
            return s1;
          },
        },
        transaction: {
          findUnique: async () => null,
          create: async () => ({}),
        },
        auditLog: {
          create: async () => ({}),
        },
      }),
    );
    replaceMethod(prisma.notification, 'create', async () => ({}));
    replaceMethod(prisma.activity, 'create', async () => ({}));

    const app = express();
    app.use(express.json());
    app.use('/settlements', settlementsRouter);
    app.use(errorHandler);
    const server = app.listen(0);
    await once(server, 'listening');

    try {
      const address = server.address() as { port: number };
      const tokenB = jwt.sign({ userId: userB.id, tokenVersion: 0 }, config.jwtSecret);

      const res = await fetch(`http://127.0.0.1:${address.port}/settlements/payments/pay-rej-1/reject`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Not received' }),
      });
      assert.equal(res.status, 200);
      assert.equal(p1.status, 'REJECTED');
      assert.equal(s1.status, 'PENDING');
      assert.equal(s1.completedAt, null);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      restoreMethods();
    }
  });
});
