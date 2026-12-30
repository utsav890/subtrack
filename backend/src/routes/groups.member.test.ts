import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterEach, describe, it } from 'node:test';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { errorHandler } from '../utils/errors';
import groupsRouter from './groups';

const restorers: Array<() => void> = [];

function replaceMethod(target: object, key: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    writable: true,
    value,
  });
  restorers.push(() => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  });
}

function restoreMethods() {
  while (restorers.length > 0) restorers.pop()?.();
}

interface RequestOptions {
  callerRole?: 'ADMIN' | 'MEMBER';
  account?: typeof existingAccount | null;
  existing?: ReturnType<typeof makeMembership> | null;
  createFailure?: unknown;
  updateCount?: number;
  email?: string;
}

interface UpdateMemberArgs {
  where: { id: string; status: 'INACTIVE' };
  data: {
    status: 'ACTIVE';
    joinedAt: Date;
    name: string;
    email: string;
    avatarUrl: string | null;
  };
}

const existingAccount = {
  id: 'target-user',
  name: 'Existing Person',
  email: 'added@example.com',
  avatarUrl: null,
};

function makeMembership(
  userId: string,
  role: 'ADMIN' | 'MEMBER',
  status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE'
) {
  return {
    id: `${userId}-membership`,
    groupId: 'group-1',
    userId,
    name: userId === 'admin-user' ? 'Group Admin' : existingAccount.name,
    email: userId === 'admin-user' ? 'admin@example.com' : existingAccount.email,
    avatarUrl: null,
    role,
    status,
    upiHandle: null,
    joinedAt: new Date('2026-01-01T00:00:00Z'),
  };
}

async function postAddMember(options: RequestOptions = {}) {
  let membershipLookupCount = 0;
  let accountLookupCount = 0;
  let accountLookupArgs: unknown;
  let createdMembership: unknown;
  let updatedMembership: UpdateMemberArgs | undefined;
  let activity: unknown;
  let notification: unknown;

  const authUser = {
    id: 'admin-user',
    email: 'admin@example.com',
    name: 'Group Admin',
    role: 'MEMBER',
    avatarUrl: null,
    emailVerified: true,
    tokenVersion: 0,
    themePreference: 'LIGHT',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };
  const newMembership = makeMembership('target-user', 'MEMBER');

  replaceMethod(prisma.user, 'findUnique', async () => authUser);
  replaceMethod(prisma.user, 'findFirst', async (...args: unknown[]) => {
    accountLookupCount += 1;
    accountLookupArgs = args[0];
    return options.account === undefined ? existingAccount : options.account;
  });
  replaceMethod(prisma.groupMember, 'findUnique', async () => {
    membershipLookupCount += 1;
    if (membershipLookupCount === 1) {
      return makeMembership('admin-user', options.callerRole ?? 'ADMIN');
    }
    return options.existing ?? null;
  });
  replaceMethod(prisma.group, 'findUniqueOrThrow', async () => ({ name: 'Flatmates' }));
  replaceMethod(prisma.groupMember, 'create', async (...args: unknown[]) => {
    if (options.createFailure) throw options.createFailure;
    createdMembership = args[0];
    return newMembership;
  });
  replaceMethod(prisma.groupMember, 'updateMany', async (args: UpdateMemberArgs) => {
    updatedMembership = args;
    return { count: options.updateCount ?? 1 };
  });
  replaceMethod(prisma.groupMember, 'findUniqueOrThrow', async () => ({
    ...makeMembership('target-user', 'MEMBER'),
    status: 'ACTIVE',
  }));
  replaceMethod(prisma.activity, 'create', async (...args: unknown[]) => {
    activity = args[0];
    return {};
  });
  replaceMethod(prisma.notification, 'create', async (...args: unknown[]) => {
    notification = args[0];
    return {};
  });

  const app = express();
  app.use(express.json());
  app.use('/groups', groupsRouter);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port');

  try {
    const token = jwt.sign(
      { userId: authUser.id, email: authUser.email, role: authUser.role, tokenVersion: 0 },
      config.jwtSecret,
      { expiresIn: '1m' }
    );
    const response = await fetch(`http://127.0.0.1:${address.port}/groups/group-1/members`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: options.email ?? 'added@example.com' }),
    });
    const body = await response.json() as {
      error?: string;
      member?: { id: string; userId: string; status: string };
    };

    return {
      status: response.status,
      body,
      accountLookupCount,
      accountLookupArgs,
      createdMembership,
      updatedMembership,
      activity,
      notification,
    };
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    restoreMethods();
  }
}

afterEach(restoreMethods);

describe('POST /groups/:groupId/members', () => {
  it('denies a non-admin group member before looking up the submitted email', async () => {
    const result = await postAddMember({ callerRole: 'MEMBER' });

    assert.equal(result.status, 403);
    assert.equal(result.accountLookupCount, 0);
  });

  it('normalizes the email and creates a member with activity and notification', async () => {
    const result = await postAddMember({ email: '  ADDED@EXAMPLE.COM  ' });

    assert.equal(result.status, 201);
    assert.deepEqual(result.accountLookupArgs, {
      where: { email: { equals: 'added@example.com', mode: 'insensitive' } },
      select: { id: true, name: true, email: true, avatarUrl: true },
    });
    assert.deepEqual(result.createdMembership, {
      data: {
        groupId: 'group-1',
        userId: 'target-user',
        name: 'Existing Person',
        email: 'added@example.com',
        avatarUrl: null,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
    assert.equal(result.body.member?.status, 'ACTIVE');
    assert.deepEqual(result.activity, {
      data: {
        actorId: 'admin-user',
        actorName: 'Group Admin',
        action: 'added member',
        target: 'Existing Person to Flatmates',
        category: 'MEMBER',
        groupId: 'group-1',
      },
    });
    assert.deepEqual(result.notification, {
      data: {
        userId: 'target-user',
        title: 'Added to group: Flatmates',
        body: 'Group Admin added you to "Flatmates"',
        type: 'INFO',
        relatedId: 'group-1',
        eventType: 'group_invitation',
        actionUrl: '/member/groups/group-1',
        groupId: 'group-1',
        dedupeKey: 'group-invitation:group-1:target-user',
      },
    });
  });

  it('returns not found for an email without a SubTrack account', async () => {
    const result = await postAddMember({ account: null });

    assert.equal(result.status, 404);
    assert.equal(result.body.error, 'No SubTrack account found with that email');
  });

  it('rejects active duplicates and handles a concurrent create as a conflict', async () => {
    const duplicate = await postAddMember({
      existing: makeMembership('target-user', 'MEMBER', 'ACTIVE'),
    });
    const concurrent = await postAddMember({
      createFailure: Object.assign(new Error('duplicate membership'), { code: 'P2002' }),
    });
    const concurrentReactivation = await postAddMember({
      existing: makeMembership('target-user', 'MEMBER', 'INACTIVE'),
      updateCount: 0,
    });

    assert.equal(duplicate.status, 409);
    assert.equal(concurrent.status, 409);
    assert.equal(concurrentReactivation.status, 409);
  });

  it('reactivates an inactive membership and notifies the account', async () => {
    const result = await postAddMember({
      existing: makeMembership('target-user', 'MEMBER', 'INACTIVE'),
    });

    assert.equal(result.status, 200);
    assert.equal(result.updatedMembership?.where.id, 'target-user-membership');
    assert.equal(result.updatedMembership?.where.status, 'INACTIVE');
    assert.equal(result.updatedMembership?.data.status, 'ACTIVE');
    assert.ok(result.updatedMembership?.data.joinedAt instanceof Date);
    assert.equal(result.updatedMembership?.data.name, 'Existing Person');
    assert.equal(result.updatedMembership?.data.email, 'added@example.com');
    assert.equal(result.body.member?.status, 'ACTIVE');
    assert.ok(result.notification);
  });
});
