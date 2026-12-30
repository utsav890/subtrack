import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterEach, describe, it } from 'node:test';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { errorHandler } from '../utils/errors';
import notificationsRouter from './notifications';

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

const user = {
  id: 'user-a',
  email: 'a@example.com',
  name: 'User A',
  role: 'MEMBER',
  avatarUrl: null,
  emailVerified: true,
  tokenVersion: 0,
  themePreference: 'LIGHT',
  createdAt: new Date(),
  updatedAt: new Date(),
};

const token = jwt.sign(
  { userId: user.id, email: user.email, role: user.role, tokenVersion: 0 },
  config.jwtSecret,
  { expiresIn: '5m' },
);

async function withServer(run: (port: number) => Promise<void>) {
  replaceMethod(prisma.user, 'findUnique', async () => user);
  const app = express();
  app.use(express.json());
  app.use('/notifications', notificationsRouter);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port');
  try {
    await run(address.port);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

const headers = { Authorization: `Bearer ${token}` };

describe('notification routes', () => {
  it('lists only the current user notifications with unread count and authorized navigation', async () => {
    const rows = [
      {
        id: 'n1', userId: 'user-a', title: 'Expense added', body: 'Dinner', read: false,
        type: 'EXPENSE', eventType: 'expense_added', relatedId: 'exp-1', groupId: 'group-1',
        actionUrl: '/member/expenses/exp-1', createdAt: new Date(),
      },
      {
        id: 'n2', userId: 'user-a', title: 'Other group', body: 'Secret', read: false,
        type: 'INFO', eventType: 'expense_added', relatedId: 'exp-2', groupId: 'group-2',
        actionUrl: '/member/expenses/exp-2', createdAt: new Date(),
      },
      {
        id: 'n3', userId: 'user-a', title: 'External link', body: 'Bad', read: false,
        type: 'INFO', eventType: 'welcome', relatedId: null, groupId: null,
        actionUrl: 'https://evil.example/steal', createdAt: new Date(),
      },
    ];
    let listWhere: any = null;
    replaceMethod(prisma.notification, 'findMany', async ({ where }: any) => {
      listWhere = where;
      return rows;
    });
    replaceMethod(prisma.notification, 'count', async ({ where }: any) =>
      where.read === false && where.userId === 'user-a' && !where.type ? 3 : rows.length);
    replaceMethod(prisma.groupMember, 'findMany', async () => [{ groupId: 'group-1' }]);

    await withServer(async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/notifications?type=EXPENSE`, { headers });
      assert.equal(response.status, 200);
      const body = await response.json() as any;
      assert.equal(listWhere.userId, 'user-a');
      assert.equal(listWhere.type, 'EXPENSE');
      assert.equal(body.unread_count, 3);
      assert.equal(body.notifications[0].actionUrl, '/member/expenses/exp-1');
      assert.equal(body.notifications[1].actionUrl, null);
      assert.equal(body.notifications[2].actionUrl, null);
    });
  });

  it('rejects unsupported type filters', async () => {
    await withServer(async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/notifications?type=HACK`, { headers });
      assert.equal(response.status, 400);
    });
  });

  it('enforces ownership when marking a notification as read', async () => {
    let lastWhere: any = null;
    replaceMethod(prisma.notification, 'updateMany', async ({ where }: any) => {
      lastWhere = where;
      return { count: where.id === 'own-n1' ? 1 : 0 };
    });

    await withServer(async (port) => {
      const own = await fetch(`http://127.0.0.1:${port}/notifications/own-n1/read`, { method: 'PATCH', headers });
      assert.equal(own.status, 200);
      assert.deepEqual(lastWhere, { id: 'own-n1', userId: 'user-a' });

      const other = await fetch(`http://127.0.0.1:${port}/notifications/other-user-n/read`, { method: 'PATCH', headers });
      assert.equal(other.status, 404);
    });
  });

  it('marks only the current user notifications as read', async () => {
    let lastWhere: any = null;
    replaceMethod(prisma.notification, 'updateMany', async ({ where, data }: any) => {
      lastWhere = where;
      return { count: data.read ? 2 : 0 };
    });
    await withServer(async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/notifications/read-all`, { method: 'PATCH', headers });
      assert.equal(response.status, 200);
      assert.deepEqual(lastWhere, { userId: 'user-a', read: false });
    });
  });

  it('returns unread count only for the current user', async () => {
    let lastWhere: any = null;
    replaceMethod(prisma.notification, 'count', async ({ where }: any) => {
      lastWhere = where;
      return 4;
    });
    await withServer(async (port) => {
      const response = await fetch(`http://127.0.0.1:${port}/notifications/unread-count`, { headers });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { count: 4 });
      assert.deepEqual(lastWhere, { userId: 'user-a', read: false });
    });
  });

  it('deletes only the current user notification and returns 404 otherwise', async () => {
    let lastWhere: any = null;
    replaceMethod(prisma.notification, 'deleteMany', async ({ where }: any) => {
      lastWhere = where;
      return { count: where.id === 'own-n1' ? 1 : 0 };
    });
    await withServer(async (port) => {
      const own = await fetch(`http://127.0.0.1:${port}/notifications/own-n1`, { method: 'DELETE', headers });
      assert.equal(own.status, 200);
      assert.deepEqual(lastWhere, { id: 'own-n1', userId: 'user-a' });

      const other = await fetch(`http://127.0.0.1:${port}/notifications/other-n`, { method: 'DELETE', headers });
      assert.equal(other.status, 404);
    });
  });
});
