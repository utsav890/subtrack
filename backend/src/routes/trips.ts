import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware/index';
import { ApiError } from '../utils/errors';
import { fromPaise, toPaise, tryToPaise } from '../utils/currency';
import { getGroupBalanceSummary, loadGroupFinancialResult } from '../services/balance';
import { loadNettedSettlements } from '../services/settlementNetting';
import { createNotification, getActiveGroupRecipients } from '../services/notifications';
import { logActivity } from '../services/activity';
import { computeTripBudget, resolveTripStatus, type TripStatusValue } from '../services/tripService';

const router = Router();

const dateString = z.string().min(1).refine((value) => !Number.isNaN(new Date(value).getTime()), 'Invalid date');
const moneyValue = z.union([z.number(), z.string()]);

const createTripSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(100),
    destination: z.string().trim().min(1).max(100),
    description: z.string().trim().max(1000).optional(),
    startDate: dateString,
    endDate: dateString,
    budget: moneyValue.optional(),
    currency: z.string().trim().min(3).max(3).optional(),
    coverImageUrl: z.string().trim().url().max(1000).optional().or(z.literal('')),
    memberIds: z.array(z.string()).max(30).optional(),
  }),
});

const updateTripSchema = z.object({
  params: z.object({ tripId: z.string() }),
  body: z.object({
    name: z.string().trim().min(1).max(100).optional(),
    destination: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    startDate: dateString.optional(),
    endDate: dateString.optional(),
    budget: moneyValue.nullable().optional(),
    currency: z.string().trim().min(3).max(3).optional(),
    coverImageUrl: z.string().trim().url().max(1000).nullable().optional().or(z.literal('')),
    status: z.enum(['UPCOMING', 'ACTIVE', 'COMPLETED', 'ARCHIVED']).optional(),
  }),
});

const inviteMemberSchema = z.object({
  params: z.object({ tripId: z.string() }),
  body: z.object({ email: z.string().trim().toLowerCase().email().max(254) }),
});

const itinerarySchema = z.object({
  params: z.object({ tripId: z.string() }),
  body: z.object({
    title: z.string().trim().min(1).max(120),
    date: dateString,
    time: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().or(z.literal('')),
    location: z.string().trim().max(200).optional(),
    description: z.string().trim().max(1000).optional(),
    estimatedCost: moneyValue.optional(),
    notes: z.string().trim().max(500).optional(),
  }),
});

const itineraryUpdateSchema = z.object({
  params: z.object({ tripId: z.string(), itemId: z.string() }),
  body: z.object({
    title: z.string().trim().min(1).max(120).optional(),
    date: dateString.optional(),
    time: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().or(z.literal('')),
    location: z.string().trim().max(200).optional(),
    description: z.string().trim().max(1000).optional(),
    estimatedCost: moneyValue.nullable().optional(),
    notes: z.string().trim().max(500).optional(),
  }),
});

function parseBudgetPaise(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const paise = tryToPaise(value as any);
  if (paise === null || paise < 0) {
    throw ApiError.badRequest('Budget must be zero or a positive amount with at most two decimal places');
  }
  return paise;
}

function parseDate(value: string, label: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw ApiError.badRequest(`Invalid ${label}`);
  return date;
}

function assertDateRange(start: Date, end: Date) {
  if (end.getTime() < start.getTime()) {
    throw ApiError.badRequest('End date must be on or after the start date');
  }
}

function normalizeStatus(value: unknown): TripStatusValue {
  const status = String(value || 'UPCOMING').toUpperCase();
  return ['UPCOMING', 'ACTIVE', 'COMPLETED', 'ARCHIVED'].includes(status)
    ? (status as TripStatusValue)
    : 'UPCOMING';
}

async function getTripAndMembership(tripId: string, userId: string, userRole?: string) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      group: { select: { id: true, name: true, currency: true, ownerId: true } },
      creator: { select: { id: true, name: true, email: true } },
    },
  });
  if (!trip) throw ApiError.notFound('Trip not found');
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: trip.groupId, userId } },
  });
  if (!membership || membership.status !== 'ACTIVE') {
    throw ApiError.forbidden('You are not a member of this trip');
  }
  const isAdmin = membership.role === 'ADMIN' || userRole === 'SUPER_ADMIN' || trip.creatorId === userId;
  return { trip, membership, isAdmin };
}

async function notifyTripMembers(params: {
  groupId: string;
  tripId: string;
  title: string;
  body: string;
  eventType: string;
  dedupePrefix: string;
  excludeUserId?: string;
}) {
  try {
    const recipients = await getActiveGroupRecipients(params.groupId, params.excludeUserId);
    for (const userId of recipients) {
      await createNotification({
        userId,
        title: params.title,
        body: params.body,
        type: 'INFO',
        eventType: params.eventType,
        relatedId: params.tripId,
        actionUrl: `/member/trips/${params.tripId}`,
        groupId: params.groupId,
        dedupeKey: `${params.dedupePrefix}:${userId}`,
      });
    }
  } catch (error) {
    console.error('Trip notification failed:', error);
  }
}

function serializeTripSummary(trip: any, stats: {
  totalSpentPaise: number;
  myContributionPaise: number;
  myNetBalancePaise: number;
  memberCount: number;
  myRole: string;
}) {
  return {
    id: trip.id,
    groupId: trip.groupId,
    name: trip.name,
    destination: trip.destination,
    description: trip.description,
    startDate: trip.startDate,
    endDate: trip.endDate,
    coverImageUrl: trip.coverImageUrl,
    budgetPaise: trip.budgetPaise === null || trip.budgetPaise === undefined ? null : Number(trip.budgetPaise),
    currency: trip.currency,
    status: resolveTripStatus(trip.status as TripStatusValue, trip.startDate, trip.endDate).toLowerCase(),
    storedStatus: trip.status,
    creatorId: trip.creatorId,
    creator: trip.creator,
    createdAt: trip.createdAt,
    updatedAt: trip.updatedAt,
    ...stats,
  };
}

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user!.id, status: 'ACTIVE', group: { isTrip: true } },
    include: {
      group: {
        include: {
          trip: true,
          _count: { select: { members: { where: { status: 'ACTIVE' } } } },
        },
      },
    },
    orderBy: { joinedAt: 'asc' },
  });

  // ponytail: one financial snapshot per visible trip. Fine for a user's small
  // trip list; batch into a single SQL rollup if lists ever reach hundreds.
  const trips = [];
  for (const membership of memberships) {
    const trip = membership.group.trip;
    if (!trip) continue;
    let totalSpentPaise = 0;
    let myContributionPaise = 0;
    let myNetBalancePaise = 0;
    try {
      const financials = await loadGroupFinancialResult(membership.groupId);
      totalSpentPaise = financials.totalExpensesPaise;
      const mine = financials.memberBalances.find((row) => row.memberId === membership.id);
      myContributionPaise = mine?.totalContributedPaise ?? 0;
      myNetBalancePaise = mine?.netBalancePaise ?? 0;
    } catch (error) {
      console.error(`Trip financial calculation failed for ${trip.id}:`, error);
    }
    trips.push(serializeTripSummary(trip, {
      totalSpentPaise,
      myContributionPaise,
      myNetBalancePaise,
      memberCount: membership.group._count.members,
      myRole: membership.role,
    }));
  }

  const active = trips.filter((trip) => trip.status === 'active');
  const upcoming = trips.filter((trip) => trip.status === 'upcoming');
  const completed = trips.filter((trip) => trip.status === 'completed' || trip.status === 'archived');
  const totalTripSpendingPaise = trips.reduce((sum, trip) => sum + trip.totalSpentPaise, 0);
  const totalContributionPaise = trips.reduce((sum, trip) => sum + trip.myContributionPaise, 0);
  const outstandingTripBalancePaise = trips.reduce((sum, trip) => sum + trip.myNetBalancePaise, 0);

  res.json({
    trips,
    sections: { active, upcoming, completed },
    totals: {
      totalTrips: trips.length,
      totalTripSpendingPaise,
      totalContributionPaise,
      outstandingTripBalancePaise,
    },
  });
}));

router.post('/', authenticate, validate(createTripSchema), asyncHandler(async (req: Request, res: Response) => {
  const { name, destination, description, startDate, endDate, budget, currency, coverImageUrl, memberIds = [] } = req.body;
  const start = parseDate(startDate, 'start date');
  const end = parseDate(endDate, 'end date');
  assertDateRange(start, end);
  const budgetPaise = parseBudgetPaise(budget);

  const inviteIds = Array.from(new Set<string>(memberIds)).filter((id) => id !== req.user!.id);
  const invitees = inviteIds.length > 0
    ? await prisma.user.findMany({
      where: { id: { in: inviteIds } },
      select: { id: true, name: true, email: true, avatarUrl: true },
    })
    : [];
  if (invitees.length !== inviteIds.length) {
    throw ApiError.badRequest('Some invited members were not found');
  }

  const storedStatus = resolveTripStatus(
    'UPCOMING',
    start,
    end,
    new Date(),
  ) as TripStatusValue;

  const result = await prisma.$transaction(async (tx: any) => {
    const group = await tx.group.create({
      data: {
        name,
        description: description || null,
        currency: (currency || 'INR').toUpperCase(),
        ownerId: req.user!.id,
        isTrip: true,
        members: {
          create: [
            {
              userId: req.user!.id,
              name: req.user!.name,
              email: req.user!.email,
              avatarUrl: req.user!.avatarUrl ?? null,
              role: 'ADMIN',
              status: 'ACTIVE',
            },
            ...invitees.map((user) => ({
              userId: user.id,
              name: user.name,
              email: user.email,
              avatarUrl: user.avatarUrl ?? null,
              role: 'MEMBER',
              status: 'ACTIVE',
            })),
          ],
        },
      },
    });

    const trip = await tx.trip.create({
      data: {
        groupId: group.id,
        creatorId: req.user!.id,
        name,
        destination,
        description: description || null,
        startDate: start,
        endDate: end,
        coverImageUrl: coverImageUrl || null,
        budgetPaise: budgetPaise === null || budgetPaise === undefined ? null : BigInt(budgetPaise),
        currency: (currency || 'INR').toUpperCase(),
        status: storedStatus,
      },
      include: { creator: { select: { id: true, name: true, email: true } } },
    });

    return { group, trip, memberCount: invitees.length + 1 };
  });

  for (const invitee of invitees) {
    try {
      await createNotification({
        userId: invitee.id,
        title: `Trip invitation: ${name}`,
        body: `${req.user!.name} invited you to the trip "${name}" in ${destination}.`,
        type: 'INFO',
        eventType: 'trip_invited',
        relatedId: result.trip.id,
        actionUrl: `/member/trips/${result.trip.id}`,
        groupId: result.group.id,
        dedupeKey: `trip-invited:${result.trip.id}:${invitee.id}`,
      });
    } catch (error) {
      console.error('Failed to notify trip invitee:', error);
    }
  }

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'created trip',
    target: `${name} (${destination})`,
    category: 'GROUP',
    groupId: result.group.id,
  }).catch(() => undefined);

  res.status(201).json({
    trip: serializeTripSummary(result.trip, {
      totalSpentPaise: 0,
      myContributionPaise: 0,
      myNetBalancePaise: 0,
      memberCount: result.memberCount,
      myRole: 'ADMIN',
    }),
  });
}));

router.get('/:tripId', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const { trip, membership, isAdmin } = await getTripAndMembership(
    req.params.tripId,
    req.user!.id,
    req.user!.role,
  );

  const [members, financials, nettedSettlements, expenses, settlementRows] = await Promise.all([
    prisma.groupMember.findMany({
      where: { groupId: trip.groupId, status: 'ACTIVE' },
      select: {
        id: true, userId: true, name: true, email: true, avatarUrl: true,
        role: true, status: true, upiHandle: true, joinedAt: true,
      },
      orderBy: { joinedAt: 'asc' },
    }),
    getGroupBalanceSummary(trip.groupId),
    loadNettedSettlements({ groupIds: [trip.groupId] }).catch(() => []),
    prisma.expense.findMany({
      where: { groupId: trip.groupId, deletedAt: null, reversedAt: null },
      orderBy: { date: 'desc' },
      include: {
        paidBy: { select: { id: true, name: true, email: true } },
        creator: { select: { id: true, name: true } },
        shares: {
          include: { member: { select: { id: true, name: true, email: true } } },
          orderBy: { amount: 'desc' },
        },
        payers: { include: { member: { select: { id: true, name: true } } } },
      },
    }),
    prisma.settlement.findMany({
      where: { groupId: trip.groupId },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        expense: { select: { id: true, title: true, amount: true, deletedAt: true, reversedAt: true } },
        fromMember: { select: { id: true, name: true } },
        toMember: { select: { id: true, name: true } },
        payments: {
          include: { member: { select: { id: true, name: true } } },
          orderBy: { paidAt: 'desc' },
        },
      },
    }),
  ]);

  const budgetPaise = trip.budgetPaise === null ? null : Number(trip.budgetPaise);
  const analytics = computeTripBudget(
    expenses.map((expense) => ({
      id: expense.id,
      category: expense.category,
      amountPaise: toPaise(expense.amount),
      date: expense.date,
      deletedAt: expense.deletedAt,
      reversedAt: expense.reversedAt,
      paidById: expense.paidById,
      payers: expense.payers.map((payer) => ({
        memberId: payer.memberId,
        amountPaise: Number(payer.amountPaise),
      })),
    })),
    budgetPaise,
  );

  const itinerary = await prisma.tripItineraryItem.findMany({
    where: { tripId: trip.id },
    orderBy: [{ date: 'asc' }, { time: 'asc' }, { createdAt: 'asc' }],
  });

  const effectiveStatus = resolveTripStatus(
    trip.status as TripStatusValue,
    trip.startDate,
    trip.endDate,
  );

  res.json({
    trip: {
      ...trip,
      status: effectiveStatus.toLowerCase(),
      storedStatus: trip.status,
      budget: budgetPaise === null ? null : fromPaise(budgetPaise),
      budgetPaise,
      memberCount: members.length,
    },
    currentMember: membership,
    isAdmin,
    members,
    balances: financials.memberBalances,
    pairwiseBalances: financials.pairwiseBalances,
    smartTransfers: financials.smartTransfers,
    totalExpenses: financials.totalExpenses,
    totalOutstanding: financials.totalOutstanding,
    nettedSettlements,
    expenses,
    settlements: settlementRows.map((settlement) => {
      const confirmedPaise = settlement.payments
        .filter((payment) => payment.status === 'CONFIRMED')
        .reduce((sum, payment) => sum + toPaise(payment.amount), 0);
      const pendingPaise = settlement.payments
        .filter((payment) => payment.status === 'AWAITING_CONFIRMATION')
        .reduce((sum, payment) => sum + toPaise(payment.amount), 0);
      const amountPaise = toPaise(settlement.amount);
      return {
        ...settlement,
        amountPaise,
        confirmedPaise,
        pendingPaise,
        remainingPaise: settlement.status === 'COMPLETED' ? 0 : Math.max(0, amountPaise - confirmedPaise),
      };
    }),
    itinerary,
    analytics,
  });
}));

router.patch('/:tripId', authenticate, validate(updateTripSchema), asyncHandler(async (req: Request, res: Response) => {
  const { trip, isAdmin } = await getTripAndMembership(req.params.tripId, req.user!.id, req.user!.role);
  if (!isAdmin) throw ApiError.forbidden('Only the trip admin can update this trip');

  const updates = req.body;
  const nextStart = updates.startDate ? parseDate(updates.startDate, 'start date') : trip.startDate;
  const nextEnd = updates.endDate ? parseDate(updates.endDate, 'end date') : trip.endDate;
  assertDateRange(nextStart, nextEnd);
  const budgetPaise = parseBudgetPaise(updates.budget);

  const nextStatus = updates.status ? normalizeStatus(updates.status) : undefined;
  if (nextStatus && nextStatus !== trip.status && (nextStatus === 'COMPLETED' || nextStatus === 'ARCHIVED')) {
    // Completion and archival are admin lifecycle actions. Records stay intact.
  }

  const updated = await prisma.trip.update({
    where: { id: trip.id },
    data: {
      ...(updates.name !== undefined && { name: updates.name }),
      ...(updates.destination !== undefined && { destination: updates.destination }),
      ...(updates.description !== undefined && { description: updates.description || null }),
      ...(updates.startDate !== undefined && { startDate: nextStart }),
      ...(updates.endDate !== undefined && { endDate: nextEnd }),
      ...(updates.coverImageUrl !== undefined && { coverImageUrl: updates.coverImageUrl || null }),
      ...(budgetPaise !== undefined && {
        budgetPaise: budgetPaise === null ? null : BigInt(budgetPaise),
      }),
      ...(updates.currency !== undefined && { currency: updates.currency.toUpperCase() }),
      ...(nextStatus !== undefined && { status: nextStatus }),
    },
    include: { creator: { select: { id: true, name: true, email: true } } },
  });

  if (updates.name !== undefined) {
    await prisma.group.update({
      where: { id: trip.groupId },
      data: { name: updates.name },
    }).catch(() => undefined);
  }

  if (nextStatus && nextStatus !== trip.status && (nextStatus === 'COMPLETED' || nextStatus === 'ARCHIVED')) {
    const completed = nextStatus === 'COMPLETED';
    await notifyTripMembers({
      groupId: trip.groupId,
      tripId: trip.id,
      title: completed ? `Trip completed: ${updated.name}` : `Trip archived: ${updated.name}`,
      body: completed
        ? `${req.user!.name} marked "${updated.name}" as completed. All expenses and settlements are kept in history.`
        : `${req.user!.name} archived "${updated.name}". You can still view it in your trip history.`,
      eventType: completed ? 'trip_completed' : 'trip_archived',
      dedupePrefix: `${completed ? 'trip-completed' : 'trip-archived'}:${trip.id}:${nextStatus}`,
      excludeUserId: req.user!.id,
    });
  }

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'updated trip',
    target: updated.name,
    category: 'GROUP',
    groupId: trip.groupId,
  }).catch(() => undefined);

  res.json({
    trip: serializeTripSummary(updated, {
      totalSpentPaise: 0,
      myContributionPaise: 0,
      myNetBalancePaise: 0,
      memberCount: 0,
      myRole: 'ADMIN',
    }),
  });
}));

router.post('/:tripId/members', authenticate, validate(inviteMemberSchema), asyncHandler(async (req: Request, res: Response) => {
  const { trip, isAdmin } = await getTripAndMembership(req.params.tripId, req.user!.id, req.user!.role);
  if (!isAdmin) throw ApiError.forbidden('Only the trip admin can invite members');

  const email = req.body.email;
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true, name: true, email: true, avatarUrl: true },
  });
  if (!user) throw ApiError.notFound('No SubTrack account found with that email');
  if (user.id === req.user!.id) throw ApiError.badRequest('You are already a member of this trip');

  const existing = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: trip.groupId, userId: user.id } },
  });
  if (existing?.status === 'ACTIVE') throw ApiError.conflict('This account is already a member of the trip');

  let member;
  if (existing) {
    member = await prisma.groupMember.update({
      where: { id: existing.id },
      data: { status: 'ACTIVE', role: 'MEMBER', name: user.name, email: user.email, avatarUrl: user.avatarUrl, joinedAt: new Date() },
    });
  } else {
    member = await prisma.groupMember.create({
      data: {
        groupId: trip.groupId,
        userId: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
        role: 'MEMBER',
        status: 'ACTIVE',
      },
    });
  }

  try {
    await createNotification({
      userId: user.id,
      title: `Trip invitation: ${trip.name}`,
      body: `${req.user!.name} added you to the trip "${trip.name}" in ${trip.destination}.`,
      type: 'INFO',
      eventType: 'trip_invited',
      relatedId: trip.id,
      actionUrl: `/member/trips/${trip.id}`,
      groupId: trip.groupId,
      dedupeKey: `trip-invited:${trip.id}:${user.id}`,
    });
    const recipients = (await getActiveGroupRecipients(trip.groupId, user.id)).filter((id) => id !== req.user!.id);
    for (const recipientId of recipients) {
      await createNotification({
        userId: recipientId,
        title: `${user.name} joined ${trip.name}`,
        body: `${user.name} is now part of the trip "${trip.name}".`,
        type: 'INFO',
        eventType: 'member_joined',
        relatedId: trip.id,
        actionUrl: `/member/trips/${trip.id}`,
        groupId: trip.groupId,
        dedupeKey: `trip-joined:${trip.id}:${member.id}:${recipientId}`,
      });
    }
  } catch (error) {
    console.error('Failed to create trip member notifications:', error);
  }

  res.status(existing ? 200 : 201).json({ member });
}));

router.post('/:tripId/itinerary', authenticate, validate(itinerarySchema), asyncHandler(async (req: Request, res: Response) => {
  const { trip } = await getTripAndMembership(req.params.tripId, req.user!.id, req.user!.role);
  const { title, date, time, location, description, estimatedCost, notes } = req.body;
  const parsedDate = parseDate(date, 'itinerary date');
  const costPaise = parseBudgetPaise(estimatedCost);

  const item = await prisma.tripItineraryItem.create({
    data: {
      tripId: trip.id,
      title,
      date: parsedDate,
      time: time || null,
      location: location || null,
      description: description || null,
      estimatedCostPaise: costPaise === null || costPaise === undefined ? null : BigInt(costPaise),
      notes: notes || null,
      createdById: req.user!.id,
    },
  });

  res.status(201).json({ item });
}));

router.patch('/:tripId/itinerary/:itemId', authenticate, validate(itineraryUpdateSchema), asyncHandler(async (req: Request, res: Response) => {
  const { trip, isAdmin } = await getTripAndMembership(req.params.tripId, req.user!.id, req.user!.role);
  const item = await prisma.tripItineraryItem.findUnique({ where: { id: req.params.itemId } });
  if (!item || item.tripId !== trip.id) throw ApiError.notFound('Itinerary item not found');
  if (!isAdmin && item.createdById !== req.user!.id) {
    throw ApiError.forbidden('Only the item creator or trip admin can edit this entry');
  }

  const updates = req.body;
  const costPaise = parseBudgetPaise(updates.estimatedCost);
  const updated = await prisma.tripItineraryItem.update({
    where: { id: item.id },
    data: {
      ...(updates.title !== undefined && { title: updates.title }),
      ...(updates.date !== undefined && { date: parseDate(updates.date, 'itinerary date') }),
      ...(updates.time !== undefined && { time: updates.time || null }),
      ...(updates.location !== undefined && { location: updates.location || null }),
      ...(updates.description !== undefined && { description: updates.description || null }),
      ...(costPaise !== undefined && {
        estimatedCostPaise: costPaise === null ? null : BigInt(costPaise),
      }),
      ...(updates.notes !== undefined && { notes: updates.notes || null }),
    },
  });

  res.json({ item: updated });
}));

router.delete('/:tripId/itinerary/:itemId', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const { trip, isAdmin } = await getTripAndMembership(req.params.tripId, req.user!.id, req.user!.role);
  const item = await prisma.tripItineraryItem.findUnique({ where: { id: req.params.itemId } });
  if (!item || item.tripId !== trip.id) throw ApiError.notFound('Itinerary item not found');
  if (!isAdmin && item.createdById !== req.user!.id) {
    throw ApiError.forbidden('Only the item creator or trip admin can delete this entry');
  }
  await prisma.tripItineraryItem.delete({ where: { id: item.id } });
  res.json({ success: true });
}));

export default router;
