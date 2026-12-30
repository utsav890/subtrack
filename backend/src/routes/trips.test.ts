import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterEach, describe, it } from 'node:test';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { errorHandler } from '../utils/errors';
import tripsRouter from './trips';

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

const userA = {
  id: 'user-a', email: 'a@example.com', name: 'Asha', role: 'MEMBER', avatarUrl: null,
  emailVerified: true, tokenVersion: 0, themePreference: 'LIGHT', createdAt: new Date(), updatedAt: new Date(),
};
const userB = { ...userA, id: 'user-b', email: 'b@example.com', name: 'Rahul' };

function tokenFor(user: typeof userA) {
  return jwt.sign({ userId: user.id, email: user.email, role: user.role, tokenVersion: 0 }, config.jwtSecret, { expiresIn: '1m' });
}

async function startServer() {
  const app = express();
  app.use(express.json());
  app.use('/trips', tripsRouter);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind');
  return { server, port: address.port };
}

describe('trip routes', () => {
  it('rejects invalid date ranges and creates a trip backed by an isolated group', async () => {
    const trips: any[] = [];
    replaceMethod(prisma.user, 'findUnique', async ({ where }: any) => (where.id === userA.id ? userA : null));
    replaceMethod(prisma.groupMember, 'findMany', async () => []);
    replaceMethod(prisma.notification, 'create', async () => ({}));
    replaceMethod(prisma.activity, 'create', async () => ({}));
    replaceMethod(prisma, '$transaction', async (op: any) => op({
      group: {
        create: async ({ data }: any) => ({ id: 'group-trip-1', ...data }),
      },
      trip: {
        create: ({ data }: any) => {
          const trip = {
            id: 'trip-1', ...data, createdAt: new Date(), updatedAt: new Date(),
            creator: { id: userA.id, name: userA.name, email: userA.email },
          };
          trips.push(trip);
          return trip;
        },
      },
    }));

    const app = express();
    app.use(express.json());
    app.use('/trips', tripsRouter);
    app.use(errorHandler);
    const server = app.listen(0);
    await once(server, 'listening');
    const port = (server.address() as any).port;

    try {
      const invalid = await fetch(`http://127.0.0.1:${port}/trips`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenFor(userA)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Goa', destination: 'Goa', startDate: '2026-12-10', endDate: '2026-12-01',
        }),
      });
      assert.equal(invalid.status, 400);

      const created = await fetch(`http://127.0.0.1:${port}/trips`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenFor(userA)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Goa', destination: 'Goa', startDate: '2026-12-10', endDate: '2026-12-15', budget: '12000',
        }),
      });
      assert.equal(created.status, 201);
      const body = await created.json() as any;
      assert.equal(body.trip.id, 'trip-1');
      assert.equal(body.trip.groupId, 'group-trip-1');
      assert.equal(trips[0].budgetPaise, BigInt(1200000));
      assert.equal(trips[0].creatorId, userA.id);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    }
  });

  it('blocks non-members from trip detail and enforces admin-only lifecycle updates', async () => {
    const trip = {
      id: 'trip-1', groupId: 'group-trip-1', creatorId: userA.id, name: 'Goa', destination: 'Goa',
      description: null, startDate: new Date('2026-12-10'), endDate: new Date('2026-12-15'),
      coverImageUrl: null, budgetPaise: BigInt(1200000), currency: 'INR', status: 'UPCOMING',
      createdAt: new Date(), updatedAt: new Date(),
      group: { id: 'group-trip-1', name: 'Goa', currency: 'INR', ownerId: userA.id },
      creator: { id: userA.id, name: userA.name, email: userA.email },
    };
    const memberA = { id: 'mem-a', groupId: 'group-trip-1', userId: userA.id, name: userA.name, email: userA.email, role: 'ADMIN', status: 'ACTIVE' };
    const memberB = { ...memberA, id: 'mem-b', userId: userB.id, name: userB.name, email: userB.email, role: 'MEMBER' };
    let updatedStatus: string | undefined;

    replaceMethod(prisma.user, 'findUnique', async ({ where }: any) => (where.id === userA.id ? userA : where.id === userB.id ? userB : null));
    replaceMethod(prisma.trip, 'findUnique', async () => trip);
    replaceMethod(prisma.groupMember, 'findUnique', async ({ where }: any) =>
      where.groupId_userId?.userId === userA.id ? memberA : null);
    replaceMethod(prisma.groupMember, 'findMany', async () => [memberA]);
    replaceMethod(prisma.group, 'update', async () => ({}));
    replaceMethod(prisma.trip, 'update', async ({ data }: any) => {
      updatedStatus = data.status;
      return { ...trip, ...data };
    });
    replaceMethod(prisma.notification, 'create', async () => ({}));
    replaceMethod(prisma.activity, 'create', async () => ({}));

    const { server, port } = await startServer();
    try {
      const forbidden = await fetch(`http://127.0.0.1:${port}/trips/trip-1`, {
        headers: { Authorization: `Bearer ${tokenFor(userB)}` },
      });
      assert.equal(forbidden.status, 403);

      // A member cannot archive the trip.
      replaceMethod(prisma.groupMember, 'findUnique', async ({ where }: any) =>
        where.groupId_userId?.userId === userB.id ? memberB : memberA);
      const memberPatch = await fetch(`http://127.0.0.1:${port}/trips/trip-1`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenFor(userB)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ARCHIVED' }),
      });
      assert.equal(memberPatch.status, 403);

      // The admin can archive it.
      const adminPatch = await fetch(`http://127.0.0.1:${port}/trips/trip-1`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenFor(userA)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'ARCHIVED' }),
      });
      assert.equal(adminPatch.status, 200);
      assert.equal(updatedStatus, 'ARCHIVED');
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    }
  });

  it('lets members add itinerary entries but only the creator or admin can delete them', async () => {
    const trip = {
      id: 'trip-1', groupId: 'group-trip-1', creatorId: userA.id, name: 'Goa', destination: 'Goa',
      description: null, startDate: new Date('2026-12-10'), endDate: new Date('2026-12-15'),
      coverImageUrl: null, budgetPaise: null, currency: 'INR', status: 'ACTIVE',
      createdAt: new Date(), updatedAt: new Date(),
      group: { id: 'group-trip-1', name: 'Goa', currency: 'INR', ownerId: userA.id },
      creator: { id: userA.id, name: userA.name, email: userA.email },
    };
    const memberB = { id: 'mem-b', groupId: 'group-trip-1', userId: userB.id, name: userB.name, email: userB.email, role: 'MEMBER', status: 'ACTIVE' };
    const item = {
      id: 'item-1', tripId: 'trip-1', title: 'Sunset cruise', date: new Date('2026-12-11'),
      time: null, location: null, description: null, estimatedCostPaise: null, notes: null,
      createdById: userA.id, createdAt: new Date(), updatedAt: new Date(),
    };

    replaceMethod(prisma.user, 'findUnique', async ({ where }: any) => (where.id === userB.id ? userB : userA));
    replaceMethod(prisma.trip, 'findUnique', async () => trip);
    replaceMethod(prisma.groupMember, 'findUnique', async () => memberB);
    replaceMethod(prisma.tripItineraryItem, 'create', async ({ data }: any) => ({ id: 'item-2', ...data }));
    replaceMethod(prisma.tripItineraryItem, 'findUnique', async () => item);
    replaceMethod(prisma.tripItineraryItem, 'delete', async () => item);

    const { server, port } = await startServer();
    try {
      const add = await fetch(`http://127.0.0.1:${port}/trips/trip-1/itinerary`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenFor(userB)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Beach day', date: '2026-12-11', time: '09:30' }),
      });
      assert.equal(add.status, 201);

      const remove = await fetch(`http://127.0.0.1:${port}/trips/trip-1/itinerary/item-1`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenFor(userB)}` },
      });
      assert.equal(remove.status, 403);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    }
  });
});
