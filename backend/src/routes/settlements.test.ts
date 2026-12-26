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
});
