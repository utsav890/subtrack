import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { afterEach, describe, it } from 'node:test';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { errorHandler } from '../utils/errors';
import usersRouter from './users';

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

function authUser(role: 'MEMBER' | 'SUPER_ADMIN' = 'MEMBER', id = 'user-1') {
  return {
    id,
    email: 'member@example.com',
    name: 'Member',
    role,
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
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

function defaultCounts(overrides: Partial<Record<string, number>> = {}) {
  const counts: Record<string, number> = {
    ownedGroups: 0,
    openSettlements: 0,
    createdExpenses: 0,
    paidExpenses: 0,
    settlements: 0,
    payments: 0,
    expensePayers: 0,
    createdSubscriptions: 0,
    financialTransactions: 0,
    auditLogs: 0,
    ...overrides,
  };
  let settlementCalls = 0;
  let expenseCalls = 0;
  replaceMethod(prisma.group, 'count', async () => counts.ownedGroups);
  replaceMethod(prisma.settlement, 'count', async () => {
    settlementCalls += 1;
    return settlementCalls === 1 ? counts.openSettlements : counts.settlements;
  });
  replaceMethod(prisma.expense, 'count', async () => {
    expenseCalls += 1;
    return expenseCalls === 1 ? counts.createdExpenses : counts.paidExpenses;
  });
  replaceMethod(prisma.payment, 'count', async () => counts.payments);
  replaceMethod(prisma.expensePayer, 'count', async () => counts.expensePayers);
  replaceMethod(prisma.subscription, 'count', async () => counts.createdSubscriptions);
  replaceMethod(prisma.financialTransaction, 'count', async () => counts.financialTransactions);
  replaceMethod(prisma.auditLog, 'count', async () => counts.auditLogs);
}

describe('profile, preferences and account deletion routes', () => {
  it('refuses to delete the protected Super Admin account on the server', async () => {
    const admin = authUser('SUPER_ADMIN', 'super-admin');
    const passwordHash = bcrypt.hashSync('secret123', 4);
    replaceMethod(prisma.user, 'findUnique', async () => ({ ...admin, passwordHash }));
    let deleteCalled = 0;
    replaceMethod(prisma.user, 'delete', async () => {
      deleteCalled += 1;
      return admin;
    });

    const { baseUrl, close } = await startApp('/users', usersRouter);
    try {
      const response = await fetch(`${baseUrl}/users/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${tokenFor(admin)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: 'secret123', confirmation: 'DELETE' }),
      });
      const body = (await response.json()) as { error?: string };
      assert.equal(response.status, 403);
      assert.match(body.error ?? '', /Super Admin account cannot be deleted/i);
      assert.equal(deleteCalled, 0);
    } finally {
      await close();
    }
  });

  it('requires the DELETE confirmation text and the correct password', async () => {
    const member = authUser();
    const passwordHash = bcrypt.hashSync('secret123', 4);
    replaceMethod(prisma.user, 'findUnique', async () => ({ ...member, passwordHash }));
    let deleteCalled = 0;
    replaceMethod(prisma.user, 'delete', async () => {
      deleteCalled += 1;
      return member;
    });

    const { baseUrl, close } = await startApp('/users', usersRouter);
    try {
      const badText = await fetch(`${baseUrl}/users/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${tokenFor(member)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: 'secret123', confirmation: 'delete' }),
      });
      assert.equal(badText.status, 400);

      const wrongPassword = await fetch(`${baseUrl}/users/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${tokenFor(member)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: 'not-the-password', confirmation: 'DELETE' }),
      });
      const body = (await wrongPassword.json()) as { error?: string };
      assert.equal(wrongPassword.status, 403);
      assert.match(body.error ?? '', /password is incorrect/i);
      assert.equal(deleteCalled, 0);
    } finally {
      await close();
    }
  });

  it('blocks deletion for owned groups, open settlements and group financial history', async () => {
    const member = authUser();
    const passwordHash = bcrypt.hashSync('secret123', 4);
    replaceMethod(prisma.user, 'findUnique', async () => ({ ...member, passwordHash }));
    let deleteCalled = 0;
    replaceMethod(prisma.user, 'delete', async () => {
      deleteCalled += 1;
      return member;
    });

    const { baseUrl, close } = await startApp('/users', usersRouter);
    const attempt = () =>
      fetch(`${baseUrl}/users/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${tokenFor(member)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: 'secret123', confirmation: 'DELETE' }),
      });

    try {
      defaultCounts({ ownedGroups: 1 });
      let response = await attempt();
      let body = (await response.json()) as { error?: string };
      assert.equal(response.status, 409);
      assert.match(body.error ?? '', /own groups/i);
      restoreMethods();

      replaceMethod(prisma.user, 'findUnique', async () => ({ ...member, passwordHash }));
      replaceMethod(prisma.user, 'delete', async () => {
        deleteCalled += 1;
        return member;
      });
      defaultCounts({ openSettlements: 2 });
      response = await attempt();
      body = (await response.json()) as { error?: string };
      assert.equal(response.status, 409);
      assert.match(body.error ?? '', /outstanding settlements/i);
      restoreMethods();

      replaceMethod(prisma.user, 'findUnique', async () => ({ ...member, passwordHash }));
      replaceMethod(prisma.user, 'delete', async () => {
        deleteCalled += 1;
        return member;
      });
      defaultCounts({ createdExpenses: 1 });
      response = await attempt();
      body = (await response.json()) as { error?: string };
      assert.equal(response.status, 409);
      assert.match(body.error ?? '', /financial history|group expense|history/i);
      restoreMethods();

      replaceMethod(prisma.user, 'findUnique', async () => ({ ...member, passwordHash }));
      replaceMethod(prisma.user, 'delete', async () => {
        deleteCalled += 1;
        return member;
      });
      defaultCounts({ auditLogs: 1 });
      response = await attempt();
      assert.equal(response.status, 409);
      assert.equal(deleteCalled, 0);
    } finally {
      await close();
    }
  });

  it('deletes a clean account after password re-authentication', async () => {
    const member = authUser();
    const passwordHash = bcrypt.hashSync('secret123', 4);
    replaceMethod(prisma.user, 'findUnique', async () => ({ ...member, passwordHash }));
    let deletedId: string | null = null;
    replaceMethod(prisma.user, 'delete', async ({ where }: any) => {
      deletedId = where.id;
      return member;
    });
    defaultCounts();

    const { baseUrl, close } = await startApp('/users', usersRouter);
    try {
      const response = await fetch(`${baseUrl}/users/me`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${tokenFor(member)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: 'secret123', confirmation: 'DELETE' }),
      });
      const body = (await response.json()) as { success?: boolean };
      assert.equal(response.status, 200);
      assert.equal(body.success, true);
      assert.equal(deletedId, member.id);
    } finally {
      await close();
    }
  });

  it('persists notification preferences and rejects invalid payloads', async () => {
    const member = authUser();
    replaceMethod(prisma.user, 'findUnique', async () => member);
    let savedData: Record<string, unknown> | undefined;
    replaceMethod(prisma.user, 'update', async ({ data }: any) => {
      savedData = data;
      return {
        notifyPush: data.notifyPush,
        notifyWeeklyEmail: data.notifyWeeklyEmail,
        notifySettlementReminders: data.notifySettlementReminders,
      };
    });
    replaceMethod(prisma.activity, 'create', async () => ({}));

    const { baseUrl, close } = await startApp('/users', usersRouter);
    try {
      const response = await fetch(`${baseUrl}/users/me/notification-preferences`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${tokenFor(member)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          pushNotifications: false,
          weeklyEmailSummaries: true,
          settlementReminders: false,
        }),
      });
      const body = (await response.json()) as { preferences?: Record<string, boolean> };
      assert.equal(response.status, 200);
      assert.deepEqual(savedData, {
        notifyPush: false,
        notifyWeeklyEmail: true,
        notifySettlementReminders: false,
      });
      assert.deepEqual(body.preferences, {
        pushNotifications: false,
        weeklyEmailSummaries: true,
        settlementReminders: false,
      });

      const invalid = await fetch(`${baseUrl}/users/me/notification-preferences`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${tokenFor(member)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ pushNotifications: 'yes' }),
      });
      assert.equal(invalid.status, 400);
    } finally {
      await close();
    }
  });

  it('accepts the SYSTEM theme preference in profile updates', async () => {
    const member = authUser();
    replaceMethod(prisma.user, 'findUnique', async () => member);
    let savedData: Record<string, unknown> | undefined;
    replaceMethod(prisma.user, 'update', async ({ data }: any) => {
      savedData = data;
      return {
        id: member.id,
        email: member.email,
        name: member.name,
        role: member.role,
        avatarUrl: null,
        themePreference: data.themePreference ?? 'LIGHT',
      };
    });
    replaceMethod(prisma.activity, 'create', async () => ({}));

    const { baseUrl, close } = await startApp('/users', usersRouter);
    try {
      const response = await fetch(`${baseUrl}/users/me/profile`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${tokenFor(member)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ themePreference: 'SYSTEM' }),
      });
      assert.equal(response.status, 200);
      assert.equal(savedData?.themePreference, 'SYSTEM');
    } finally {
      await close();
    }
  });
});
