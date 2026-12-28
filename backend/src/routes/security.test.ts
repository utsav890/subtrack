import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { Decimal } from '@prisma/client/runtime/library';
import { afterEach, describe, it } from 'node:test';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { errorHandler } from '../utils/errors';
import expensesRouter from './expenses';
import groupsRouter from './groups';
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

function authUser(id: string, email: string, name: string) {
  return {
    id,
    email,
    name,
    role: 'MEMBER',
    avatarUrl: null,
    emailVerified: true,
    tokenVersion: 0,
    themePreference: 'LIGHT',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function tokenFor(user: { id: string; email: string; role: string }) {
  return jwt.sign(
    { userId: user.id, email: user.email, role: user.role, tokenVersion: 0 },
    config.jwtSecret,
    { expiresIn: '1m' },
  );
}

async function startApp(path: string, router: any) {
  const app = express();
  app.use(express.json());
  app.use(path, router);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port');
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    }),
  };
}

describe('financial API security and membership', () => {
  it('scenario 11: blocks a non-member from reading another group expense', async () => {
    const outsider = authUser('outsider-user', 'outsider@example.com', 'Outsider');
    let memberLookup = 0;

    replaceMethod(prisma.user, 'findUnique', async () => outsider);
    replaceMethod(prisma.expense, 'findUniqueOrThrow', async () => ({
      id: 'expense-1',
      groupId: 'group-1',
      deletedAt: null,
      reversedAt: null,
      shares: [],
    }));
    replaceMethod(prisma.groupMember, 'findUnique', async () => {
      memberLookup += 1;
      return null;
    });

    const { baseUrl, close } = await startApp('/expenses', expensesRouter);
    try {
      const response = await fetch(`${baseUrl}/expenses/expense-1`, {
        headers: { Authorization: `Bearer ${tokenFor(outsider)}` },
      });
      const body = await response.json() as { error?: string };
      assert.equal(response.status, 403);
      assert.equal(body.error, 'Not a member of this group');
      assert.equal(memberLookup, 1);
    } finally {
      await close();
    }
  });

  it('scenario 10: lets a settled member leave without deleting their history', async () => {
    const leaver = authUser('leaver-user', 'leaver@example.com', 'Leaver');
    const membership = {
      id: 'leaver-member',
      groupId: 'group-1',
      userId: leaver.id,
      name: leaver.name,
      email: leaver.email,
      role: 'MEMBER',
      status: 'ACTIVE',
      upiHandle: null,
    };
    let updatedData: Record<string, unknown> | undefined;

    replaceMethod(prisma.user, 'findUnique', async () => leaver);
    replaceMethod(prisma.groupMember, 'findUnique', async () => membership);
    replaceMethod(prisma.group, 'findUniqueOrThrow', async () => ({
      id: 'group-1',
      name: 'Flat',
      ownerId: 'owner-user',
    }));
    replaceMethod(prisma.groupMember, 'findMany', async () => [membership]);
    replaceMethod(prisma.expense, 'findMany', async () => []);
    replaceMethod(prisma.payment, 'findMany', async () => []);
    replaceMethod(prisma.groupMember, 'update', async ({ data }: any) => {
      updatedData = data;
      return { ...membership, ...data };
    });
    replaceMethod(prisma.activity, 'create', async () => ({}));

    const { baseUrl, close } = await startApp('/groups', groupsRouter);
    try {
      const response = await fetch(`${baseUrl}/groups/group-1/members/me`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenFor(leaver)}` },
      });
      assert.equal(response.status, 200);
      assert.deepEqual(updatedData, { status: 'INACTIVE' });
    } finally {
      await close();
    }
  });

  it('scenario 12: rejects an overpayment against the remaining balance', async () => {
    const payer = authUser('payer-user', 'payer@example.com', 'Payer');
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
    const receiverMember = {
      ...payerMember,
      id: 'receiver-member',
      userId: 'receiver-user',
      name: 'Receiver',
      email: 'receiver@example.com',
    };

    replaceMethod(prisma.user, 'findUnique', async () => payer);
    replaceMethod(prisma.groupMember, 'findUnique', async () => payerMember);
    replaceMethod(prisma.settlement, 'findUniqueOrThrow', async () => ({
      id: 'settlement-1',
      groupId: 'group-1',
      expenseId: 'expense-1',
      fromMemberId: payerMember.id,
      toMemberId: receiverMember.id,
      amount: new Decimal(100),
      status: 'PENDING',
      fromMember: payerMember,
      toMember: receiverMember,
      expense: { title: 'Dinner', deletedAt: null, reversedAt: null },
      payments: [
        {
          amount: new Decimal(60),
          status: 'AWAITING_CONFIRMATION',
        },
      ],
    }));
    replaceMethod(prisma.payment, 'findUnique', async () => null);

    const { baseUrl, close } = await startApp('/settlements', settlementsRouter);
    try {
      const form = new FormData();
      form.set('settlementId', 'settlement-1');
      form.set('amount', '60');
      form.set('method', 'CASH');
      const response = await fetch(`${baseUrl}/settlements/group-1/report-payment`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenFor(payer)}` },
        body: form,
      });
      const body = await response.json() as { error?: string };
      assert.equal(response.status, 400);
      assert.match(body.error || '', /exceeds available balance of 40\.00/);
    } finally {
      await close();
    }
  });
});
