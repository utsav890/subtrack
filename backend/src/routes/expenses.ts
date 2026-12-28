import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { Decimal } from '@prisma/client/runtime/library';
import { authenticate, requireGroupMember } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware/index';
import { ApiError } from '../utils/errors';
import { logActivity } from '../services/activity';
import { createNotification } from '../services/notifications';
import {
  distributePaise,
  fromPaise,
  splitPaiseByPercentages,
  splitPaiseByWeights,
  toPaise,
  tryToPaise,
  validatePaiseShares,
} from '../utils/currency';
import { recalculateExpenseSettlements } from '../services/balance';
import { recordExpenseLedger, recordTransaction } from '../services/ledger';
import { logAudit } from '../services/audit';

const router = Router();

const expenseCategorySchema = z.string()
  .transform((value) => value.toUpperCase())
  .pipe(z.enum(['FOOD', 'TRANSPORT', 'ENTERTAINMENT', 'SHOPPING', 'BILLS', 'TRAVEL', 'HEALTH', 'OTHER']));

const splitMethodSchema = z.string()
  .transform((value) => value.toUpperCase())
  .pipe(z.enum(['EQUAL', 'CUSTOM', 'PERCENTAGE', 'EXACT', 'SHARES']));

const moneyValue = z.union([z.number(), z.string()]);
const payerSchema = z.object({
  memberId: z.string(),
  amount: moneyValue,
});

const createExpenseSchema = z.object({
  body: z.object({
    groupId: z.string(),
    title: z.string().trim().min(1).max(200),
    amount: moneyValue,
    category: expenseCategorySchema,
    date: z.string().min(1),
    paidBy: z.string().optional(),
    payers: z.array(payerSchema).min(1).optional(),
    participants: z.array(z.string()).min(1),
    splitMethod: splitMethodSchema,
    customShares: z.record(z.string(), moneyValue).optional(),
    percentageShares: z.record(z.string(), moneyValue).optional(),
    shareWeights: z.record(z.string(), moneyValue).optional(),
    description: z.string().max(1000).optional(),
    idempotencyKey: z.string().max(200).optional(),
  }),
});

const updateExpenseSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1).max(200).optional(),
    amount: moneyValue.optional(),
    category: expenseCategorySchema.optional(),
    date: z.string().min(1).optional(),
    paidBy: z.string().optional(),
    payers: z.array(payerSchema).min(1).optional(),
    participants: z.array(z.string()).min(1).optional(),
    splitMethod: splitMethodSchema.optional(),
    customShares: z.record(z.string(), moneyValue).optional(),
    percentageShares: z.record(z.string(), moneyValue).optional(),
    shareWeights: z.record(z.string(), moneyValue).optional(),
    description: z.string().max(1000).optional(),
    reason: z.string().max(500).optional(),
  }),
  params: z.object({ expenseId: z.string() }),
});

function parsePositivePaise(value: unknown, label: string): number {
  const paise = tryToPaise(value as any);
  if (paise === null || paise <= 0) {
    throw ApiError.badRequest(`${label} must be a positive amount with at most two decimal places`);
  }
  return paise;
}

function parseNonNegativePaise(value: unknown, label: string): number {
  const paise = tryToPaise(value as any);
  if (paise === null || paise < 0) {
    throw ApiError.badRequest(`${label} must be zero or a positive amount with at most two decimal places`);
  }
  return paise;
}

function parseDate(value: string, label: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw ApiError.badRequest(`Invalid ${label}`);
  return date;
}

function uniqueIds(ids: string[], label: string): string[] {
  const unique = Array.from(new Set(ids));
  if (unique.length !== ids.length) throw ApiError.badRequest(`${label} contains duplicates`);
  return unique;
}

function resolvePayers(input: {
  amountPaise: number;
  paidBy?: string;
  payers?: Array<{ memberId: string; amount: string | number }>;
}): { paidBy: string; payers: Array<{ memberId: string; amountPaise: number }> } {
  if (input.payers && input.payers.length > 0) {
    const seen = new Set<string>();
    const payers = input.payers.map((payer, index) => {
      if (seen.has(payer.memberId)) throw ApiError.badRequest('Duplicate payer');
      seen.add(payer.memberId);
      const amountPaise = parsePositivePaise(payer.amount, `Payer ${index + 1} amount`);
      return { memberId: payer.memberId, amountPaise };
    });
    const total = payers.reduce((sum, payer) => sum + payer.amountPaise, 0);
    if (total !== input.amountPaise) {
      throw ApiError.badRequest('Payer amounts must equal the expense amount');
    }
    const paidBy = input.paidBy && seen.has(input.paidBy) ? input.paidBy : payers[0].memberId;
    return { paidBy, payers };
  }
  if (!input.paidBy) throw ApiError.badRequest('paidBy is required');
  return {
    paidBy: input.paidBy,
    payers: [{ memberId: input.paidBy, amountPaise: input.amountPaise }],
  };
}

function buildShares(input: {
  amountPaise: number;
  participants: string[];
  splitMethod: string;
  customShares?: Record<string, string | number>;
  percentageShares?: Record<string, string | number>;
  shareWeights?: Record<string, string | number>;
}): Array<{ memberId: string; amountPaise: number }> {
  const participants = uniqueIds(input.participants, 'Participants');
  const participantSet = new Set(participants);

  if (input.splitMethod === 'EQUAL') {
    const amounts = distributePaise(input.amountPaise, Array(participants.length).fill(1));
    return participants.map((memberId, index) => ({ memberId, amountPaise: amounts[index] }));
  }

  if (input.splitMethod === 'PERCENTAGE') {
    if (!input.percentageShares) throw ApiError.badRequest('percentageShares is required for percentage split');
    for (const key of Object.keys(input.percentageShares)) {
      if (!participantSet.has(key)) throw ApiError.badRequest(`Percentage provided for non-participant: ${key}`);
    }
    const entries = participants.map((memberId) => {
      if (input.percentageShares![memberId] === undefined) {
        throw ApiError.badRequest(`Percentage is required for participant: ${memberId}`);
      }
      return { key: memberId, percentage: input.percentageShares![memberId] };
    });
    try {
      const amounts = splitPaiseByPercentages(input.amountPaise, entries);
      return participants.map((memberId) => ({ memberId, amountPaise: amounts[memberId] }));
    } catch (error) {
      throw ApiError.badRequest(error instanceof Error ? error.message : 'Invalid percentages');
    }
  }

  if (input.splitMethod === 'SHARES') {
    if (!input.shareWeights) throw ApiError.badRequest('shareWeights is required for shares split');
    for (const key of Object.keys(input.shareWeights)) {
      if (!participantSet.has(key)) throw ApiError.badRequest(`Weight provided for non-participant: ${key}`);
    }
    const entries = participants.map((memberId) => {
      if (input.shareWeights![memberId] === undefined) {
        throw ApiError.badRequest(`Weight is required for participant: ${memberId}`);
      }
      return { key: memberId, weight: input.shareWeights![memberId] };
    });
    try {
      const amounts = splitPaiseByWeights(input.amountPaise, entries);
      return participants.map((memberId) => ({ memberId, amountPaise: amounts[memberId] }));
    } catch (error) {
      throw ApiError.badRequest(error instanceof Error ? error.message : 'Invalid share weights');
    }
  }

  // CUSTOM and EXACT use explicit rupee amounts that must add up exactly.
  if (!input.customShares) throw ApiError.badRequest('customShares is required for exact/custom split');
  for (const key of Object.keys(input.customShares)) {
    if (!participantSet.has(key)) throw ApiError.badRequest(`Share provided for non-participant: ${key}`);
  }
  const paiseShares: Record<string, number> = {};
  for (const memberId of participants) {
    paiseShares[memberId] = parseNonNegativePaise(input.customShares[memberId] ?? 0, 'Share amount');
  }
  const validation = validatePaiseShares(paiseShares, input.amountPaise);
  if (!validation.valid) {
    throw ApiError.badRequest(
      `Shares must add up to the expense amount. Difference: ${fromPaise(validation.diffPaise).toFixed(2)}`,
    );
  }
  return participants.map((memberId) => ({ memberId, amountPaise: paiseShares[memberId] }));
}

function expenseDetailInclude() {
  return {
    group: { select: { id: true, name: true } },
    paidBy: { select: { id: true, name: true, email: true, upiHandle: true } },
    shares: {
      include: { member: { select: { id: true, name: true, email: true, upiHandle: true, userId: true } } },
      orderBy: { amount: 'desc' as const },
    },
    payers: { include: { member: { select: { id: true, name: true, email: true } } } },
    settlements: { include: { fromMember: true, toMember: true, payments: true } },
  };
}

async function getExpenseDetail(expenseId: string) {
  return prisma.expense.findUniqueOrThrow({
    where: { id: expenseId },
    include: expenseDetailInclude(),
  });
}

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const { groupId, category, limit = '50', offset = '0' } = req.query;

  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user!.id, status: 'ACTIVE' },
    select: { groupId: true },
  });
  const userGroupIds = memberships.map((member) => member.groupId);

  const where: any = {
    groupId: { in: userGroupIds },
    deletedAt: null,
    reversedAt: null,
  };
  if (groupId) {
    if (!userGroupIds.includes(String(groupId))) throw ApiError.forbidden('Not a member of this group');
    where.groupId = String(groupId);
  }
  if (category) where.category = String(category).toUpperCase();

  const expenses = await prisma.expense.findMany({
    where,
    orderBy: { date: 'desc' },
    take: Math.min(Math.max(parseInt(String(limit), 10) || 50, 1), 200),
    skip: Math.max(parseInt(String(offset), 10) || 0, 0),
    include: {
      group: { select: { id: true, name: true } },
      paidBy: { select: { id: true, name: true } },
      shares: { include: { member: { select: { id: true, name: true } } } },
      payers: { include: { member: { select: { id: true, name: true } } } },
    },
  });

  res.json({ expenses });
}));

router.get('/:expenseId', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const expense = await getExpenseDetail(req.params.expenseId);
  if (expense.deletedAt) throw ApiError.notFound('Expense not found');

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: expense.groupId, userId: req.user!.id } },
  });
  if (!membership || membership.status !== 'ACTIVE') {
    throw ApiError.forbidden('Not a member of this group');
  }

  const paidShares = expense.shares.filter((share) => share.paid).reduce((sum, share) => sum.add(share.amount), new Decimal(0));
  const unpaidShares = expense.shares.filter((share) => !share.paid).reduce((sum, share) => sum.add(share.amount), new Decimal(0));

  res.json({
    expense: {
      ...expense,
      paidAmount: paidShares,
      unpaidAmount: unpaidShares,
      isFullyPaid: unpaidShares.isZero(),
    },
  });
}));

router.post('/', authenticate, validate(createExpenseSchema), asyncHandler(async (req: Request, res: Response) => {
  const { groupId, title, amount, category, date, paidBy, payers, participants, splitMethod, customShares, percentageShares, shareWeights, description } = req.body;
  const idempotencyKey = String(req.header('Idempotency-Key') || req.body.idempotencyKey || '').trim() || null;

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: req.user!.id } },
  });
  if (!membership || membership.status !== 'ACTIVE') {
    throw ApiError.forbidden('Not a member of this group');
  }

  if (idempotencyKey) {
    const existing = await prisma.expense.findUnique({
      where: { idempotencyKey },
      include: expenseDetailInclude(),
    });
    if (existing) return res.status(200).json({ expense: existing, idempotent: true });
  }

  const amountPaise = parsePositivePaise(amount, 'Amount');
  const activeMembers = await prisma.groupMember.findMany({
    where: { groupId, status: 'ACTIVE' },
    select: { id: true, userId: true, name: true },
  });
  const validMemberIds = new Set(activeMembers.map((member) => member.id));
  const uniqueParticipants = uniqueIds(participants, 'Participants');
  for (const memberId of uniqueParticipants) {
    if (!validMemberIds.has(memberId)) throw ApiError.badRequest(`Invalid participant: ${memberId}`);
  }

  const resolvedPayers = resolvePayers({ amountPaise, paidBy, payers });
  for (const payer of resolvedPayers.payers) {
    if (!validMemberIds.has(payer.memberId)) throw ApiError.badRequest(`Invalid payer: ${payer.memberId}`);
  }

  const sharePaise = buildShares({
    amountPaise,
    participants: uniqueParticipants,
    splitMethod,
    customShares,
    percentageShares,
    shareWeights,
  });

  const contributedByMember: Record<string, number> = {};
  for (const payer of resolvedPayers.payers) {
    contributedByMember[payer.memberId] = (contributedByMember[payer.memberId] ?? 0) + payer.amountPaise;
  }
  const shares = sharePaise.map((share) => ({
    ...share,
    paid: (contributedByMember[share.memberId] ?? 0) >= share.amountPaise,
  }));

  const expenseDate = parseDate(date, 'expense date');

  const expense = await prisma.$transaction(async (tx) => {
    const created = await tx.expense.create({
      data: {
        groupId,
        title,
        amount: fromPaise(amountPaise),
        category,
        date: expenseDate,
        paidById: resolvedPayers.paidBy,
        participants: uniqueParticipants,
        splitMethod,
        description,
        createdById: req.user!.id,
        idempotencyKey,
        shares: {
          create: shares.map((share) => ({
            memberId: share.memberId,
            amount: fromPaise(share.amountPaise),
            paid: share.paid,
            paidAt: share.paid ? new Date() : null,
          })),
        },
        payers: {
          create: resolvedPayers.payers.map((payer) => ({
            memberId: payer.memberId,
            amountPaise: BigInt(payer.amountPaise),
          })),
        },
      },
    });

    await recalculateExpenseSettlements(created.id, tx);

    await recordExpenseLedger(tx, {
      expenseId: created.id,
      groupId,
      amountPaise,
      title,
      createdBy: req.user!.id,
      payers: resolvedPayers.payers,
      shares: shares.map((share) => ({ memberId: share.memberId, amountPaise: share.amountPaise })),
      idempotencyKey,
    });

    await logAudit({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'created expense',
      entityType: 'EXPENSE',
      entityId: created.id,
      groupId,
      after: { title, amountPaise, splitMethod, participants: uniqueParticipants, payers: resolvedPayers.payers, shares },
    }, tx);

    return created;
  });

  const fullExpense = await getExpenseDetail(expense.id);

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'added expense',
    target: `${title} (${(amountPaise / 100).toFixed(2)})`,
    category: 'EXPENSE',
    groupId,
  });

  const memberById = new Map(activeMembers.map((member) => [member.id, member]));
  const payerMember = memberById.get(resolvedPayers.paidBy);
  if (payerMember) {
    for (const share of sharePaise) {
      if (share.memberId === payerMember.id || share.amountPaise <= 0) continue;
      const participant = memberById.get(share.memberId);
      if (!participant || participant.userId === req.user!.id) continue;
      await createNotification({
        userId: participant.userId,
        title: `You owe ₹${(share.amountPaise / 100).toFixed(2)} to ${payerMember.name}`,
        body: `For "${title}" in ${fullExpense.group.name}`,
        type: 'SETTLEMENT',
        relatedId: expense.id,
      });
    }
  }

  res.status(201).json({ expense: fullExpense });
}));

router.patch('/:expenseId', authenticate, validate(updateExpenseSchema), asyncHandler(async (req: Request, res: Response) => {
  const { expenseId } = req.params;
  const updates = req.body;

  const existing = await prisma.expense.findUniqueOrThrow({
    where: { id: expenseId },
    include: { shares: true, payers: true },
  });
  if (existing.deletedAt || existing.reversedAt) throw ApiError.badRequest('Expense is no longer active');

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: existing.groupId, userId: req.user!.id } },
  });
  if (!membership || membership.status !== 'ACTIVE') throw ApiError.forbidden('Not a member of this group');
  const canEdit = req.user!.role === 'SUPER_ADMIN' || existing.createdById === req.user!.id || membership.role === 'ADMIN';
  if (!canEdit) throw ApiError.forbidden('Only the expense creator or group admin can edit this expense');

  const needsRecalc = updates.amount !== undefined
    || updates.participants !== undefined
    || updates.splitMethod !== undefined
    || updates.customShares !== undefined
    || updates.percentageShares !== undefined
    || updates.shareWeights !== undefined
    || updates.payers !== undefined
    || updates.paidBy !== undefined;

  const effectiveAmountPaise = updates.amount !== undefined ? parsePositivePaise(updates.amount, 'Amount') : toPaise(existing.amount);
  const effectiveParticipants = uniqueIds(updates.participants ?? existing.participants, 'Participants');
  const effectiveSplitMethod = updates.splitMethod ?? existing.splitMethod;

  const activeMembers = await prisma.groupMember.findMany({
    where: { groupId: existing.groupId },
    select: { id: true },
  });
  const validMemberIds = new Set(activeMembers.map((member) => member.id));
  if (needsRecalc) {
    for (const memberId of effectiveParticipants) {
      if (!validMemberIds.has(memberId)) throw ApiError.badRequest(`Invalid participant: ${memberId}`);
    }
  }

  let effectivePayers: Array<{ memberId: string; amountPaise: number }> | undefined;
  let effectivePaidBy = updates.paidBy ?? existing.paidById;
  if (needsRecalc) {
    const existingPayers = existing.payers.map((payer) => ({
      memberId: payer.memberId,
      amountPaise: Number(payer.amountPaise),
    }));
    const hasCustomPayers = existingPayers.length > 1
      || (existingPayers.length === 1 && existingPayers[0].memberId !== existing.paidById)
      || existingPayers.length === 1 && existingPayers[0].amountPaise !== toPaise(existing.amount);
    const inputPayers = updates.payers ?? (
      updates.paidBy !== undefined && !hasCustomPayers
        ? undefined
        : existingPayers.length > 0 ? existingPayers.map((payer) => ({ memberId: payer.memberId, amount: fromPaise(payer.amountPaise).toFixed(2) })) : undefined
    );
    const resolved = resolvePayers({
      amountPaise: effectiveAmountPaise,
      paidBy: updates.paidBy ?? existing.paidById,
      payers: inputPayers as any,
    });
    effectivePayers = resolved.payers;
    effectivePaidBy = resolved.paidBy;
    for (const payer of effectivePayers) {
      if (!validMemberIds.has(payer.memberId)) throw ApiError.badRequest(`Invalid payer: ${payer.memberId}`);
    }
  }

  const newShares = needsRecalc
    ? buildShares({
      amountPaise: effectiveAmountPaise,
      participants: effectiveParticipants,
      splitMethod: effectiveSplitMethod,
      customShares: updates.customShares,
      percentageShares: updates.percentageShares,
      shareWeights: updates.shareWeights,
    })
    : undefined;

  const contributedByMember: Record<string, number> = {};
  if (effectivePayers) {
    for (const payer of effectivePayers) {
      contributedByMember[payer.memberId] = (contributedByMember[payer.memberId] ?? 0) + payer.amountPaise;
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const before = {
      title: existing.title,
      amountPaise: toPaise(existing.amount),
      category: existing.category,
      date: existing.date,
      paidBy: existing.paidById,
      participants: existing.participants,
      splitMethod: existing.splitMethod,
      payers: existing.payers.map((payer) => ({ memberId: payer.memberId, amountPaise: Number(payer.amountPaise) })),
      shares: existing.shares.map((share) => ({ memberId: share.memberId, amountPaise: toPaise(share.amount) })),
    };

    const updatedExpense = await tx.expense.update({
      where: { id: expenseId },
      data: {
        ...(updates.title !== undefined && { title: updates.title }),
        ...(updates.category !== undefined && { category: updates.category }),
        ...(updates.date !== undefined && { date: parseDate(updates.date, 'expense date') }),
        ...(updates.description !== undefined && { description: updates.description }),
        ...(needsRecalc && {
          amount: fromPaise(effectiveAmountPaise),
          participants: effectiveParticipants,
          splitMethod: effectiveSplitMethod as any,
          paidById: effectivePaidBy,
        }),
      },
      include: { shares: true, payers: true, paidBy: true, group: true },
    });

    if (needsRecalc && newShares && effectivePayers) {
      await tx.expenseShare.deleteMany({ where: { expenseId } });
      await tx.expenseShare.createMany({
        data: newShares.map((share) => ({
          expenseId,
          memberId: share.memberId,
          amount: fromPaise(share.amountPaise),
          paid: (contributedByMember[share.memberId] ?? 0) >= share.amountPaise,
          paidAt: (contributedByMember[share.memberId] ?? 0) >= share.amountPaise ? new Date() : null,
        })),
      });
      await tx.expensePayer.deleteMany({ where: { expenseId } });
      await tx.expensePayer.createMany({
        data: effectivePayers.map((payer) => ({
          expenseId,
          memberId: payer.memberId,
          amountPaise: BigInt(payer.amountPaise),
        })),
      });
      await recalculateExpenseSettlements(expenseId, tx);
    }

    const after = {
      title: updates.title ?? existing.title,
      amountPaise: effectiveAmountPaise,
      category: updates.category ?? existing.category,
      date: updates.date ? parseDate(updates.date, 'expense date') : existing.date,
      paidBy: effectivePaidBy,
      participants: effectiveParticipants,
      splitMethod: effectiveSplitMethod,
      payers: effectivePayers ?? before.payers,
      shares: newShares ?? before.shares,
    };

    const revision = await tx.expenseRevision.create({
      data: {
        expenseId,
        editedById: req.user!.id,
        reason: updates.reason,
        before,
        after,
      },
    });

    await recordTransaction(tx, {
      groupId: existing.groupId,
      expenseId,
      fromMemberId: effectivePaidBy,
      amountPaise: effectiveAmountPaise,
      type: 'EXPENSE_CORRECTION',
      status: 'RECORDED',
      description: updates.reason || 'Expense corrected',
      idempotencyKey: `expense-correction:${revision.id}`,
      createdBy: req.user!.id,
      metadata: { revisionId: revision.id, before, after },
    });

    await logAudit({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'corrected expense',
      entityType: 'EXPENSE',
      entityId: expenseId,
      groupId: existing.groupId,
      before,
      after,
      metadata: { revisionId: revision.id, reason: updates.reason ?? null },
    }, tx);

    return updatedExpense;
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'updated expense',
    target: existing.title,
    category: 'EXPENSE',
    groupId: existing.groupId,
  });

  res.json({
    expense: await prisma.expense.findUniqueOrThrow({
      where: { id: expenseId },
      include: { shares: true, payers: true, paidBy: true, group: true },
    }),
    revisionRecorded: true,
  });
}));

router.post('/:expenseId/reverse', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const expense = await prisma.expense.findUniqueOrThrow({
    where: { id: req.params.expenseId },
    include: { group: true },
  });
  if (expense.deletedAt || expense.reversedAt) throw ApiError.badRequest('Expense is already removed or reversed');

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: expense.groupId, userId: req.user!.id } },
  });
  const canReverse = req.user!.role === 'SUPER_ADMIN'
    || expense.createdById === req.user!.id
    || membership?.role === 'ADMIN';
  if (!membership || membership.status !== 'ACTIVE' || !canReverse) {
    throw ApiError.forbidden('Only the expense creator or group admin can reverse this expense');
  }

  await prisma.$transaction(async (tx) => {
    await tx.expense.update({ where: { id: expense.id }, data: { reversedAt: new Date() } });
    await recordTransaction(tx, {
      groupId: expense.groupId,
      expenseId: expense.id,
      fromMemberId: expense.paidById,
      amountPaise: toPaise(expense.amount),
      type: 'REVERSAL',
      status: 'RECORDED',
      description: `Expense "${expense.title}" reversed`,
      idempotencyKey: `expense-reversal:${expense.id}`,
      createdBy: req.user!.id,
    });
    await logAudit({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'reversed expense',
      entityType: 'EXPENSE',
      entityId: expense.id,
      groupId: expense.groupId,
      after: { reversedAt: new Date(), title: expense.title, amountPaise: toPaise(expense.amount) },
    }, tx);
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'reversed expense',
    target: expense.title,
    category: 'EXPENSE',
    groupId: expense.groupId,
  });

  res.json({ success: true, reversedExpenseId: expense.id });
}));

router.delete('/:expenseId', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const expense = await prisma.expense.findUniqueOrThrow({
    where: { id: req.params.expenseId },
    include: {
      group: true,
      settlements: { include: { payments: { select: { id: true, status: true } } } },
    },
  });
  if (expense.deletedAt) throw ApiError.notFound('Expense not found');

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: expense.groupId, userId: req.user!.id } },
  });
  const isCreator = expense.createdById === req.user!.id;
  const isSuperAdmin = req.user!.role === 'SUPER_ADMIN';
  const isGroupAdmin = membership && membership.role === 'ADMIN';
  if (!isCreator && !isSuperAdmin && !isGroupAdmin) {
    throw ApiError.forbidden('Only the expense creator or group admin can delete this expense');
  }

  const hasCompletedSettlement = expense.settlements.some((settlement) => settlement.status === 'COMPLETED');
  const hasConfirmedPayment = expense.settlements.some((settlement) =>
    settlement.payments.some((payment) => payment.status === 'CONFIRMED'),
  );
  if (hasCompletedSettlement || hasConfirmedPayment) {
    throw ApiError.conflict(
      'Cannot delete expense with completed settlements or confirmed payments. Reverse it instead to keep history.',
    );
  }

  const deletedSettlementCount = await prisma.$transaction(async (tx) => {
    await tx.notification.deleteMany({
      where: { relatedId: { in: [expense.id, ...expense.settlements.map((settlement) => settlement.id)] } },
    });
    const result = await tx.settlement.deleteMany({
      where: { expenseId: expense.id, status: 'PENDING', payments: { none: {} } },
    });
    await tx.expense.update({ where: { id: expense.id }, data: { deletedAt: new Date() } });
    await recordTransaction(tx, {
      groupId: expense.groupId,
      expenseId: expense.id,
      fromMemberId: expense.paidById,
      amountPaise: toPaise(expense.amount),
      type: 'EXPENSE_REVERSAL',
      status: 'RECORDED',
      description: `Expense "${expense.title}" deleted (soft delete)`,
      idempotencyKey: `expense-deleted:${expense.id}`,
      createdBy: req.user!.id,
    });
    await logAudit({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'deleted expense',
      entityType: 'EXPENSE',
      entityId: expense.id,
      groupId: expense.groupId,
      before: { title: expense.title, amountPaise: toPaise(expense.amount) },
      after: { softDeleted: true },
    }, tx);
    return result.count;
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'deleted expense',
    target: expense.title,
    category: 'EXPENSE',
    groupId: expense.groupId,
  });

  res.json({
    success: true,
    deletedExpenseId: expense.id,
    deletedSettlementCount,
    softDeleted: true,
  });
}));

export default router;
