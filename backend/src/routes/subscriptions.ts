import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware/index';
import { ApiError } from '../utils/errors';
import { logActivity } from '../services/activity';
import { logAudit } from '../services/audit';
import { fromPaise, tryToPaise } from '../utils/currency';
import {
  createSubscriptionWithShares,
  mapSubscription,
  renewSubscription,
  subscriptionInclude,
} from '../services/subscriptionService';
import { getActiveGroupRecipients, notifyExpenseEvent } from '../services/notifications';

const router = Router();

const moneyInput = z.union([z.number(), z.string()]);
const createSchema = z.object({
  body: z.object({
    groupId: z.string(),
    name: z.string().trim().min(1).max(200),
    amount: moneyInput,
    currency: z.string().default('INR'),
    billingCycle: z.enum(['monthly', 'quarterly', 'yearly']).default('monthly'),
    nextRenewalDate: z.string().min(1),
    ownerMemberId: z.string().optional(),
    participantIds: z.array(z.string()).optional(),
    memberShares: z.record(z.string(), moneyInput).optional(),
  }),
});

const updateSchema = z.object({
  params: z.object({ id: z.string() }),
  body: z.object({
    name: z.string().trim().min(1).max(200).optional(),
    amount: moneyInput.optional(),
    currency: z.string().optional(),
    billingCycle: z.enum(['monthly', 'quarterly', 'yearly']).optional(),
    nextRenewalDate: z.string().min(1).optional(),
    isActive: z.boolean().optional(),
  }),
});

function parseAmount(value: unknown): number {
  const paise = tryToPaise(value as any);
  if (paise === null || paise <= 0) throw ApiError.badRequest('Amount must be positive with at most two decimal places');
  return paise;
}

async function requireSubscriptionAccess(subscriptionId: string, userId: string) {
  const subscription = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
  if (!subscription) throw ApiError.notFound('Subscription not found');
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: subscription.groupId, userId } },
  });
  if (!membership || membership.status !== 'ACTIVE') throw ApiError.forbidden('Not a member of this group');
  return { subscription, membership };
}

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user!.id, status: 'ACTIVE', group: { isTrip: false } },
    select: { groupId: true },
  });
  const groupIds = memberships.map((membership) => membership.groupId);
  const subscriptions = await prisma.subscription.findMany({
    where: { groupId: { in: groupIds } },
    orderBy: { nextRenewalDate: 'asc' },
    include: subscriptionInclude(),
  });
  res.json({ subscriptions: subscriptions.map(mapSubscription) });
}));

router.post('/', authenticate, validate(createSchema), asyncHandler(async (req: Request, res: Response) => {
  const { groupId, name, amount, currency, billingCycle, nextRenewalDate, ownerMemberId, participantIds, memberShares } = req.body;
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: req.user!.id } },
  });
  if (!membership || membership.status !== 'ACTIVE') throw ApiError.forbidden('Not a member of this group');
  const date = new Date(nextRenewalDate);
  if (Number.isNaN(date.getTime())) throw ApiError.badRequest('Invalid next renewal date');
  const amountPaise = parseAmount(amount);

  const subscription = await prisma.$transaction(async (tx: any) => {
    const created = await createSubscriptionWithShares(tx, {
      groupId,
      name,
      amountPaise,
      currency,
      billingCycle,
      nextRenewalDate: date,
      createdBy: req.user!.id,
      ownerMemberId,
      participantIds,
      memberShares,
    });
    await logAudit({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'created subscription',
      entityType: 'SUBSCRIPTION',
      entityId: created.id,
      groupId,
      after: { name, amountPaise, billingCycle, nextRenewalDate: date },
    }, tx);
    return created;
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'created subscription',
    target: name,
    category: 'SETTINGS',
    groupId,
  });

  res.status(201).json({ subscription });
}));

router.patch('/:id', authenticate, validate(updateSchema), asyncHandler(async (req: Request, res: Response) => {
  const { subscription, membership } = await requireSubscriptionAccess(req.params.id, req.user!.id);
  const canEdit = req.user!.role === 'SUPER_ADMIN' || subscription.createdBy === req.user!.id || membership.role === 'ADMIN';
  if (!canEdit) throw ApiError.forbidden('Only the subscription creator or group admin can edit this subscription');

  const amountPaise = req.body.amount !== undefined ? parseAmount(req.body.amount) : undefined;
  const nextRenewalDate = req.body.nextRenewalDate ? new Date(req.body.nextRenewalDate) : undefined;
  if (nextRenewalDate && Number.isNaN(nextRenewalDate.getTime())) throw ApiError.badRequest('Invalid next renewal date');

  const updated = await prisma.subscription.update({
    where: { id: subscription.id },
    data: {
      ...(req.body.name !== undefined && { name: req.body.name }),
      ...(amountPaise !== undefined && { amount: fromPaise(amountPaise) }),
      ...(req.body.currency !== undefined && { currency: req.body.currency }),
      ...(req.body.billingCycle !== undefined && { billingCycle: req.body.billingCycle }),
      ...(nextRenewalDate !== undefined && { nextRenewalDate }),
      ...(req.body.isActive !== undefined && { isActive: req.body.isActive }),
    },
    include: subscriptionInclude(),
  });

  res.json({ subscription: mapSubscription(updated) });
}));

router.delete('/:id', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const { subscription, membership } = await requireSubscriptionAccess(req.params.id, req.user!.id);
  const canManage = req.user!.role === 'SUPER_ADMIN' || subscription.createdBy === req.user!.id || membership.role === 'ADMIN';
  if (!canManage) throw ApiError.forbidden('Only the subscription creator or group admin can cancel this subscription');

  await prisma.subscription.update({ where: { id: subscription.id }, data: { isActive: false } });
  await logAudit({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'cancelled subscription',
    entityType: 'SUBSCRIPTION',
    entityId: subscription.id,
    groupId: subscription.groupId,
    before: { isActive: subscription.isActive },
    after: { isActive: false },
  });

  res.json({ success: true, message: 'Subscription cancelled. Billing history is preserved.' });
}));

router.post('/:id/renew', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const { subscription, membership } = await requireSubscriptionAccess(req.params.id, req.user!.id);
  const canRenew = req.user!.role === 'SUPER_ADMIN' || subscription.createdBy === req.user!.id || membership.role === 'ADMIN';
  if (!canRenew) throw ApiError.forbidden('Only the subscription creator or group admin can renew this subscription');

  const result = await renewSubscription(subscription.id, { id: req.user!.id, name: req.user!.name });
  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'renew subscription',
    target: subscription.name,
    category: 'EXPENSE',
    groupId: subscription.groupId,
  });
  if (!result.alreadyProcessed && result.expense) {
    try {
      const recipients = await getActiveGroupRecipients(subscription.groupId, req.user!.id);
      const group = await prisma.group.findUnique({ where: { id: subscription.groupId }, select: { name: true } });
      await notifyExpenseEvent({
        eventType: 'recurring_expense_created',
        groupId: subscription.groupId,
        groupName: group?.name ?? 'your group',
        expenseId: result.expense.id,
        expenseTitle: result.expense.title,
        amountPaise: Math.round(Number(result.expense.amount) * 100),
        actorName: req.user!.name,
        recipientUserIds: recipients,
        dedupeId: result.expense.id,
      });
    } catch (error) {
      console.error('Failed to create renewal notifications:', error);
    }
  }
  res.json(result);
}));

export default router;
