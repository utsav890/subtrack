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
  generateDueBillingCycles,
  mapSubscription,
  normalizeBillingCycle,
  renewSubscription,
  subscriptionInclude,
} from '../services/subscriptionService';
import { getActiveGroupRecipients, notifyExpenseEvent } from '../services/notifications';

const router = Router();

router.use(authenticate);
router.use((req: Request, res: Response, next) => {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Super Admin access required' });
  }
  next();
});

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

router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const { groupId, isActive } = req.query;
  const where: any = {};
  if (groupId) where.groupId = String(groupId);
  if (isActive !== undefined) where.isActive = isActive === 'true';

  const activeIds = await prisma.subscription.findMany({
    where: { isActive: true },
    select: { id: true },
  });
  for (const item of activeIds) {
    try {
      await generateDueBillingCycles(item.id, new Date());
    } catch {
      // Listing must still work if one subscription cannot generate cycles.
    }
  }

  const subscriptions = await prisma.subscription.findMany({
    where,
    orderBy: { nextRenewalDate: 'asc' },
    include: subscriptionInclude(),
  });

  res.json({ subscriptions: subscriptions.map(mapSubscription) });
}));

router.post('/', validate(createSchema), asyncHandler(async (req: Request, res: Response) => {
  const { groupId, name, amount, currency, billingCycle, nextRenewalDate, ownerMemberId, participantIds, memberShares } = req.body;
  const group = await prisma.group.findUnique({ where: { id: groupId } });
  if (!group) throw ApiError.notFound('Group not found');
  const nextDate = new Date(nextRenewalDate);
  if (Number.isNaN(nextDate.getTime())) throw ApiError.badRequest('Invalid next renewal date');
  const amountPaise = parseAmount(amount);

  const subscription = await prisma.$transaction(async (tx: any) => {
    const created = await createSubscriptionWithShares(tx, {
      groupId,
      name,
      amountPaise,
      currency,
      billingCycle,
      nextRenewalDate: nextDate,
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
      after: { name, amountPaise, billingCycle, nextRenewalDate: nextDate },
    }, tx);
    return created;
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'create subscription',
    target: name,
    category: 'SETTINGS',
  });

  res.status(201).json({ subscription });
}));

router.patch('/:id', validate(updateSchema), asyncHandler(async (req: Request, res: Response) => {
  const existing = await prisma.subscription.findUnique({ where: { id: req.params.id } });
  if (!existing) throw ApiError.notFound('Subscription not found');

  const amountPaise = req.body.amount !== undefined ? parseAmount(req.body.amount) : undefined;
  const nextRenewalDate = req.body.nextRenewalDate ? new Date(req.body.nextRenewalDate) : undefined;
  if (nextRenewalDate && Number.isNaN(nextRenewalDate.getTime())) throw ApiError.badRequest('Invalid next renewal date');
  const billingCycle = req.body.billingCycle !== undefined ? normalizeBillingCycle(req.body.billingCycle) : undefined;

  const subscription = await prisma.subscription.update({
    where: { id: existing.id },
    data: {
      ...(req.body.name !== undefined && { name: req.body.name }),
      ...(amountPaise !== undefined && { amount: fromPaise(amountPaise) }),
      ...(req.body.currency !== undefined && { currency: req.body.currency }),
      ...(billingCycle !== undefined && { billingCycle }),
      ...(nextRenewalDate !== undefined && { nextRenewalDate }),
      ...(req.body.isActive !== undefined && { isActive: req.body.isActive }),
    },
    include: subscriptionInclude(),
  });

  await logAudit({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'updated subscription',
    entityType: 'SUBSCRIPTION',
    entityId: existing.id,
    groupId: existing.groupId,
    before: { name: existing.name, amount: existing.amount, billingCycle: existing.billingCycle, isActive: existing.isActive },
    after: { name: subscription.name, amount: subscription.amount, billingCycle: subscription.billingCycle, isActive: subscription.isActive },
  });

  res.json({ subscription: mapSubscription(subscription) });
}));

// Cancel without deleting historical cycles or expenses.
router.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
  const existing = await prisma.subscription.findUnique({ where: { id: req.params.id } });
  if (!existing) throw ApiError.notFound('Subscription not found');
  await prisma.subscription.update({ where: { id: existing.id }, data: { isActive: false } });
  await logAudit({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'cancelled subscription',
    entityType: 'SUBSCRIPTION',
    entityId: existing.id,
    groupId: existing.groupId,
    before: { isActive: existing.isActive },
    after: { isActive: false },
  });
  res.json({ success: true, message: 'Subscription cancelled. History is preserved.' });
}));

router.post('/:id/renew', asyncHandler(async (req: Request, res: Response) => {
  const subscription = await prisma.subscription.findUnique({ where: { id: req.params.id } });
  if (!subscription) throw ApiError.notFound('Subscription not found');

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
