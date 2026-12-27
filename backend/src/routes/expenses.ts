import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { Decimal } from '@prisma/client/runtime/library';
import { SettlementStatus, PaymentStatus } from '@prisma/client';
import { authenticate, requireGroupMember, requireGroupAdmin } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware';
import { ApiError } from '../utils/errors';
import { logActivity } from '../services/activity';
import { createNotification } from '../services/notifications';
import { calculateEqualShares, validateCustomShares } from '../utils/currency';
import { recalculateExpenseSettlements } from '../services/balance';

const router = Router();

const expenseCategorySchema = z.string()
  .transform((value) => value.toUpperCase())
  .pipe(z.enum(['FOOD', 'TRANSPORT', 'ENTERTAINMENT', 'SHOPPING', 'BILLS', 'TRAVEL', 'HEALTH', 'OTHER']));

const splitMethodSchema = z.string()
  .transform((value) => value.toUpperCase())
  .pipe(z.enum(['EQUAL', 'CUSTOM']));

const createExpenseSchema = z.object({
  body: z.object({
    groupId: z.string(),
    title: z.string().min(1).max(200),
    amount: z.number().positive().or(z.string().regex(/^\d+(\.\d{1,2})?$/)),
    category: expenseCategorySchema,
    date: z.string().datetime(),
    paidBy: z.string(),
    participants: z.array(z.string()).min(1),
    splitMethod: splitMethodSchema,
    customShares: z.record(z.string(), z.number().positive().or(z.string().regex(/^\d+(\.\d{1,2})?$/))).optional(),
    description: z.string().max(1000).optional(),
  }),
});

const updateExpenseSchema = z.object({
  body: z.object({
    title: z.string().min(1).max(200).optional(),
    amount: z.number().positive().or(z.string().regex(/^\d+(\.\d{1,2})?$/)).optional(),
    category: expenseCategorySchema.optional(),
    date: z.string().datetime().optional(),
    paidBy: z.string().optional(),
    participants: z.array(z.string()).min(1).optional(),
    splitMethod: splitMethodSchema.optional(),
    customShares: z.record(z.string(), z.number().positive().or(z.string().regex(/^\d+(\.\d{1,2})?$/))).optional(),
    description: z.string().max(1000).optional(),
  }),
  params: z.object({ expenseId: z.string() }),
});

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const { groupId, category, limit = '50', offset = '0' } = req.query;

  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user!.id, status: 'ACTIVE' },
    select: { groupId: true },
  });
  const userGroupIds = memberships.map((m) => m.groupId);

  const where: any = {
    groupId: { in: userGroupIds },
  };
  if (groupId) where.groupId = groupId;
  if (category) where.category = category;

  const expenses = await prisma.expense.findMany({
    where,
    orderBy: { date: 'desc' },
    take: parseInt(limit as string),
    skip: parseInt(offset as string),
    include: {
      group: { select: { id: true, name: true } },
      paidBy: { select: { id: true, name: true } },
      shares: { include: { member: { select: { id: true, name: true } } } },
    },
  });

  res.json({ expenses });
}));

router.get('/:expenseId', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const expense = await prisma.expense.findUniqueOrThrow({
    where: { id: req.params.expenseId },
    include: {
      group: { select: { id: true, name: true } },
      paidBy: { select: { id: true, name: true, email: true, upiHandle: true } },
      shares: {
        include: { member: { select: { id: true, name: true, email: true, upiHandle: true, userId: true } } },
      },
      settlements: { include: { fromMember: true, toMember: true, payments: true } },
    },
  });

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: expense.groupId, userId: req.user!.id } },
  });
  if (!membership || membership.status !== 'ACTIVE') {
    throw ApiError.forbidden('Not a member of this group');
  }

  const paidShares = expense.shares.filter((s) => s.paid).reduce((sum, s) => sum.add(s.amount), new Decimal(0));
  const unpaidShares = expense.shares.filter((s) => !s.paid).reduce((sum, s) => sum.add(s.amount), new Decimal(0));

  res.json({
    expense: {
      ...expense,
      amount: expense.amount,
      paidAmount: paidShares,
      unpaidAmount: unpaidShares,
      isFullyPaid: unpaidShares.isZero(),
    },
  });
}));

router.post('/', authenticate, validate(createExpenseSchema), asyncHandler(async (req: Request, res: Response) => {
  const { groupId, title, amount, category, date, paidBy, participants, splitMethod, customShares, description } = req.body;

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: req.user!.id } },
  });
  if (!membership || membership.status !== 'ACTIVE') {
    throw ApiError.forbidden('Not a member of this group');
  }

  if (!participants.includes(paidBy)) {
    throw ApiError.badRequest('Paid by member must be a participant');
  }

  const groupMembers = await prisma.groupMember.findMany({
    where: { groupId, status: 'ACTIVE' },
    select: { id: true },
  });
  const validMemberIds = new Set(groupMembers.map((m) => m.id));
  for (const p of participants) {
    if (!validMemberIds.has(p)) throw ApiError.badRequest(`Invalid participant: ${p}`);
  }
  if (!validMemberIds.has(paidBy)) throw ApiError.badRequest('Invalid paidBy member');

  const amountDec = new Decimal(amount.toString());
  let shares: { memberId: string; amount: Decimal; paid: boolean }[];

  if (splitMethod === 'EQUAL') {
    const amounts = calculateEqualShares(amountDec, participants.length);
    shares = participants.map((memberId: string, i: number) => ({
      memberId,
      amount: amounts[i],
      paid: memberId === paidBy,
    }));
  } else {
    const customSharesDec: Record<string, Decimal> = {};
    for (const [memberId, val] of Object.entries((customShares || {}) as Record<string, string | number>)) {
      customSharesDec[memberId] = new Decimal(val.toString());
    }
    const { valid, diff } = validateCustomShares(customSharesDec, amountDec);
    if (!valid) throw ApiError.badRequest(`Custom shares don't add up to total. Difference: ${diff.toFixed(2)}`);

    shares = participants.map((memberId: string) => ({
      memberId,
      amount: customSharesDec[memberId] || new Decimal(0),
      paid: memberId === paidBy,
    }));
  }

  const expense = await prisma.$transaction(async (tx) => {
    const expense = await tx.expense.create({
      data: {
        groupId,
        title,
        amount: amountDec,
        category,
        date: new Date(date),
        paidById: paidBy,
        participants,
        splitMethod,
        description,
        createdById: req.user!.id,
        shares: {
          create: shares.map((s) => ({
            memberId: s.memberId,
            amount: s.amount,
            paid: s.paid,
            paidAt: s.paid ? new Date() : null,
          })),
        },
      },
      include: { shares: { include: { member: true } }, paidBy: true },
    });

    const unpaidShares = shares.filter((s) => !s.paid);
    for (const share of unpaidShares) {
      await tx.settlement.create({
        data: {
          groupId,
          expenseId: expense.id,
          fromMemberId: share.memberId,
          toMemberId: paidBy,
          amount: share.amount,
          status: 'PENDING',
          notes: `For "${title}"`,
        },
      });
    }

    return expense;
  });

  const fullExpense = await prisma.expense.findUniqueOrThrow({
    where: { id: expense.id },
    include: {
      group: { select: { id: true, name: true } },
      paidBy: { select: { id: true, name: true } },
      shares: { include: { member: { select: { id: true, name: true, userId: true } } } },
    },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'added expense',
    target: `${title} (₹${amount})`,
    category: 'EXPENSE',
    groupId,
  });

  const payeeMemberIds = participants.filter((id: string) => id !== paidBy);
  const payerMember = await prisma.groupMember.findUnique({ where: { id: paidBy } });
  if (payerMember) {
    for (const participantId of payeeMemberIds) {
      const share = fullExpense.shares.find((s) => s.memberId === participantId);
      if (share) {
        const participantMember = await prisma.groupMember.findUnique({ where: { id: participantId } });
        if (participantMember) {
          await createNotification({
            userId: participantMember.userId,
            title: `You owe ₹${share.amount} to ${payerMember.name}`,
            body: `For "${title}" in ${fullExpense.group.name}`,
            type: 'SETTLEMENT',
            relatedId: expense.id,
          });
        }
      }
    }
  }

  res.status(201).json({ expense: fullExpense });
}));

router.patch('/:expenseId', authenticate, requireGroupAdmin(), validate(updateExpenseSchema), asyncHandler(async (req: Request, res: Response) => {
  const { expenseId } = req.params;
  const updates = req.body;

  const existing = await prisma.expense.findUniqueOrThrow({
    where: { id: expenseId },
    include: { group: true, shares: true, paidBy: true },
  });

  const needsRecalc = updates.amount !== undefined || updates.participants !== undefined || updates.splitMethod !== undefined || updates.customShares !== undefined;

  let shares: { memberId: string; amount: Decimal; paid: boolean }[] | undefined;

  if (needsRecalc) {
    const amount = updates.amount !== undefined ? new Decimal(updates.amount.toString()) : existing.amount;
    const participants = updates.participants || existing.participants;
    const splitMethod = updates.splitMethod || existing.splitMethod;
    const paidBy = updates.paidBy || existing.paidById;

    if (splitMethod === 'EQUAL') {
      const amounts = calculateEqualShares(amount, participants.length);
      shares = participants.map((memberId: string, i: number) => ({
        memberId,
        amount: amounts[i],
        paid: memberId === paidBy,
      }));
    } else {
      const customSharesDec: Record<string, Decimal> = {};
      for (const [memberId, val] of Object.entries((updates.customShares || {}) as Record<string, string | number>)) {
        customSharesDec[memberId] = new Decimal(val.toString());
      }
      const { valid, diff } = validateCustomShares(customSharesDec, amount);
      if (!valid) throw ApiError.badRequest(`Custom shares don't add up to total. Difference: ${diff.toFixed(2)}`);
      shares = participants.map((memberId: string) => ({
        memberId,
        amount: customSharesDec[memberId] || new Decimal(0),
        paid: memberId === paidBy,
      }));
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const updatedExpense = await tx.expense.update({
      where: { id: expenseId },
      data: {
        ...updates,
        amount: updates.amount !== undefined ? new Decimal(updates.amount.toString()) : undefined,
        date: updates.date ? new Date(updates.date) : undefined,
        paidById: updates.paidBy,
        participants: updates.participants,
        splitMethod: updates.splitMethod,
      },
      include: { group: true, paidBy: true, shares: true },
    });

    if (shares) {
      await tx.expenseShare.deleteMany({ where: { expenseId } });
      await tx.expenseShare.createMany({
        data: shares.map((s) => ({
          expenseId,
          memberId: s.memberId,
          amount: s.amount,
          paid: s.paid,
          paidAt: s.paid ? new Date() : null,
        })),
      });
      await recalculateExpenseSettlements(expenseId);
    }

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

  res.json({ expense: updated });
}));

router.delete('/:expenseId', authenticate, asyncHandler(async (req: Request, res: Response) => {
  // Load expense with linked settlements and their payments (status check)
  const expense = await prisma.expense.findUniqueOrThrow({
    where: { id: req.params.expenseId },
    include: {
      group: true,
      settlements: {
        include: {
          payments: { select: { id: true, status: true } },
          fromMember: { select: { id: true, name: true } },
          toMember: { select: { id: true, name: true } },
        },
      },
    },
  });

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: expense.groupId, userId: req.user!.id } },
  });

  const isCreator = expense.createdById === req.user!.id;
  const isSuperAdmin = req.user!.role === 'SUPER_ADMIN';
  const isGroupAdmin = membership && membership.role === 'ADMIN';

  if (!isCreator && !isSuperAdmin && !isGroupAdmin) {
    throw ApiError.forbidden('Only the expense creator or group admin can delete this expense');
  }

  const linkedSettlementIds = expense.settlements.map((s) => s.id);

  // Safety check: refuse to delete if any linked settlement is COMPLETED
  // or has a CONFIRMED payment (ledger-safe: never wipe settled amounts)
  const hasCompletedSettlement = expense.settlements.some(
    (s) => s.status === SettlementStatus.COMPLETED
  );
  const hasConfirmedPayment = expense.settlements.some((s) =>
    s.payments.some((p) => p.status === PaymentStatus.CONFIRMED)
  );

  if (hasCompletedSettlement || hasConfirmedPayment) {
    throw ApiError.conflict(
      'Cannot delete expense with completed settlements or confirmed payments. ' +
      'Settle or reverse those settlements first.'
    );
  }

  let deletedSettlementCount = 0;

  await prisma.$transaction(async (tx) => {
    // 1. Delete Notification rows referencing this expense or its settlements
    await tx.notification.deleteMany({
      where: {
        relatedId: { in: [expense.id, ...linkedSettlementIds] },
      },
    });

    // 2. Delete linked PENDING/PARTIAL settlements (cascades their Payment rows via onDelete: Cascade)
    const result = await tx.settlement.deleteMany({
      where: {
        id: { in: linkedSettlementIds },
        status: { not: SettlementStatus.COMPLETED },
      },
    });
    deletedSettlementCount = result.count;

    // 3. Delete the expense (cascades its ExpenseShare rows via onDelete: Cascade)
    await tx.expense.delete({ where: { id: expense.id } });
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
  });
}));

export default router;