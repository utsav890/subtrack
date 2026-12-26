import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { Decimal } from '@prisma/client/runtime/library';
import { authenticate, requireGroupMember } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware';
import { ApiError } from '../utils/errors';
import { logActivity } from '../services/activity';
import { notifyPaymentReported, notifyPaymentConfirmed, notifyPaymentRejected } from '../services/notifications';
import { uploadReceipt } from '../services/files';
import multer from 'multer';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files allowed'));
    }
  },
});

const reportPaymentSchema = z.object({
  body: z.object({
    settlementId: z.string(),
    amount: z.number().positive().refine((value) => Number.isInteger(value * 100), 'Amount must have at most two decimal places')
      .or(z.string().regex(/^\d+(\.\d{1,2})?$/)),
    method: z.enum(['UPI', 'CASH', 'BANK_TRANSFER']).default('UPI'),
    reference: z.string().optional(),
    notes: z.string().max(500).optional(),
    screenshot: z.any().optional(),
  }),
  params: z.object({ groupId: z.string() }),
});

const confirmPaymentSchema = z.object({
  body: z.object({}),
  params: z.object({ paymentId: z.string() }),
});

const rejectPaymentSchema = z.object({
  body: z.object({ reason: z.string().max(500).optional() }),
  params: z.object({ paymentId: z.string() }),
});

function getSettlementStatus(totalConfirmed: Decimal, amount: Decimal) {
  if (totalConfirmed.gte(amount)) return 'COMPLETED' as const;
  return totalConfirmed.gt(0) ? 'PARTIAL' as const : 'PENDING' as const;
}

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const { groupId, status } = req.query;

  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user!.id, status: 'ACTIVE' },
    select: { groupId: true, id: true },
  });
  const userGroupIds = memberships.map((m) => m.groupId);
  const userMemberIds = memberships.map((m) => m.id);

  const where: any = {
    groupId: { in: userGroupIds },
    OR: [{ fromMemberId: { in: userMemberIds } }, { toMemberId: { in: userMemberIds } }],
  };
  if (groupId) where.groupId = groupId;
  if (status) where.status = status;

  const settlements = await prisma.settlement.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      group: { select: { id: true, name: true } },
      expense: { select: { id: true, title: true, amount: true } },
      fromMember: { select: { id: true, userId: true, name: true, email: true, upiHandle: true } },
      toMember: { select: { id: true, userId: true, name: true, email: true, upiHandle: true } },
      payments: {
        include: { member: { select: { id: true, name: true } } },
        orderBy: { paidAt: 'desc' },
      },
    },
  });

  res.json({ settlements });
}));

router.get('/:settlementId', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const settlement = await prisma.settlement.findUniqueOrThrow({
    where: { id: req.params.settlementId },
    include: {
      group: { select: { id: true, name: true } },
      expense: { select: { id: true, title: true, amount: true } },
      fromMember: { select: { id: true, userId: true, name: true, email: true, upiHandle: true } },
      toMember: { select: { id: true, userId: true, name: true, email: true, upiHandle: true } },
      payments: {
        include: { member: { select: { id: true, name: true } } },
        orderBy: { paidAt: 'desc' },
      },
    },
  });

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: settlement.groupId, userId: req.user!.id } },
  });
  if (!membership || membership.status !== 'ACTIVE') throw ApiError.forbidden('Not a member of this group');

  const totalPaid = settlement.payments
    .filter((p) => p.status === 'CONFIRMED')
    .reduce((sum, p) => sum.add(p.amount), new Decimal(0));
  const pendingAmount = settlement.payments
    .filter((p) => p.status === 'AWAITING_CONFIRMATION')
    .reduce((sum, p) => sum.add(p.amount), new Decimal(0));

  res.json({
    settlement: {
      ...settlement,
      totalPaid,
      pendingAmount,
      remainingAmount: settlement.amount.sub(totalPaid).sub(pendingAmount),
      isFullyPaid: totalPaid.gte(settlement.amount),
    },
  });
}));

router.post('/:groupId/report-payment', authenticate, requireGroupMember('groupId'), upload.single('screenshot'), validate(reportPaymentSchema), asyncHandler(async (req: Request, res: Response) => {
  const { settlementId, amount, method, reference, notes } = req.body;
  const screenshotFile = req.file;

  const settlement = await prisma.settlement.findUniqueOrThrow({
    where: { id: settlementId },
    include: { fromMember: true, toMember: true, expense: true, payments: true },
  });

  if (settlement.groupId !== req.params.groupId) throw ApiError.badRequest('Settlement does not belong to this group');
  if (settlement.fromMemberId !== req.user!.groupMember!.id) {
    throw ApiError.forbidden('You can only report payments for settlements you owe');
  }
  if (settlement.status === 'COMPLETED') throw ApiError.badRequest('Settlement already completed');

  const amountDec = new Decimal(amount.toString());
  if (amountDec.lte(0)) throw ApiError.badRequest('Amount must be positive');

  const reservedAmount = settlement.payments
    .filter((p) => p.status === 'CONFIRMED' || p.status === 'AWAITING_CONFIRMATION')
    .reduce((sum, p) => sum.add(p.amount), new Decimal(0));
  const remaining = settlement.amount.sub(reservedAmount);
  if (amountDec.gt(remaining)) {
    throw ApiError.badRequest(`Amount exceeds remaining balance of ₹${remaining.toFixed(2)}`);
  }

  let screenshotUrl: string | undefined;
  if (screenshotFile) {
    const result = await uploadReceipt(req.user!.id, screenshotFile);
    screenshotUrl = result.publicUrl;
  }

  const payment = await prisma.$transaction(async (tx) => {
    const created = await tx.payment.create({
      data: {
        settlementId,
        memberId: settlement.fromMemberId,
        amount: amountDec,
        method,
        status: 'AWAITING_CONFIRMATION',
        reference,
        notes,
        screenshotUrl,
      },
      include: { member: true },
    });

    const confirmedTotal = settlement.payments
      .filter((p) => p.status === 'CONFIRMED')
      .reduce((sum, p) => sum.add(p.amount), new Decimal(0));
    await tx.settlement.update({
      where: { id: settlementId },
      data: {
        status: getSettlementStatus(confirmedTotal, settlement.amount),
        completedAt: null,
      },
    });
    return created;
  });

  const toMemberUser = await prisma.user.findUnique({ where: { id: settlement.toMember.userId } });
  if (toMemberUser) {
    await notifyPaymentReported(
      toMemberUser.id,
      settlement.fromMember.name,
      amountDec.toNumber(),
      settlement.expense?.title || 'Expense',
      payment.id
    );
  }

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'reported payment',
    target: `₹${amount} to ${settlement.toMember.name}`,
    category: 'SETTLEMENT',
    groupId: settlement.groupId,
  });

  res.status(201).json({ payment });
}));

router.post('/payments/:paymentId/confirm', authenticate, validate(confirmPaymentSchema), asyncHandler(async (req: Request, res: Response) => {
  const payment = await prisma.payment.findUniqueOrThrow({
    where: { id: req.params.paymentId },
    include: {
      settlement: { include: { fromMember: true, toMember: true, expense: true, group: true } },
    },
  });

  const toMember = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: payment.settlement.groupId, userId: req.user!.id } },
  });
  if (!toMember || toMember.id !== payment.settlement.toMemberId) {
    throw ApiError.forbidden('Only the receiver can confirm payments');
  }
  if (payment.status !== 'AWAITING_CONFIRMATION') throw ApiError.badRequest('Payment not awaiting confirmation');

  const updated = await prisma.$transaction(async (tx) => {
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'CONFIRMED', confirmedAt: new Date(), confirmedById: req.user!.id },
    });

    const confirmedPayments = await tx.payment.findMany({
      where: { settlementId: payment.settlementId, status: 'CONFIRMED' },
    });
    const totalConfirmed = confirmedPayments.reduce((sum, p) => sum.add(p.amount), new Decimal(0));
    const settlement = await tx.settlement.findUnique({ where: { id: payment.settlementId } });
    if (settlement) {
      const status = getSettlementStatus(totalConfirmed, settlement.amount);
      await tx.settlement.update({
        where: { id: payment.settlementId },
        data: { status, completedAt: status === 'COMPLETED' ? new Date() : null },
      });
      if (settlement.expenseId) {
        await tx.expenseShare.updateMany({
          where: {
            expenseId: settlement.expenseId,
            memberId: payment.settlement.fromMemberId,
          },
          data: {
            paid: totalConfirmed.gte(settlement.amount),
            paidAt: totalConfirmed.gte(settlement.amount) ? new Date() : null,
          },
        });
      }
    }

    return updatedPayment;
  });

  await notifyPaymentConfirmed(
    payment.settlement.fromMember.userId,
    req.user!.name,
    payment.amount.toNumber(),
    payment.settlement.expense?.title || 'Expense'
  );

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'confirmed payment',
    target: `₹${payment.amount} from ${payment.settlement.fromMember.name}`,
    category: 'SETTLEMENT',
    groupId: payment.settlement.groupId,
  });

  res.json({ payment: updated });
}));

router.post('/payments/:paymentId/reject', authenticate, validate(rejectPaymentSchema), asyncHandler(async (req: Request, res: Response) => {
  const { reason } = req.body;

  const payment = await prisma.payment.findUniqueOrThrow({
    where: { id: req.params.paymentId },
    include: {
      settlement: { include: { fromMember: true, toMember: true, expense: true, group: true } },
    },
  });

  const toMember = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: payment.settlement.groupId, userId: req.user!.id } },
  });
  if (!toMember || toMember.id !== payment.settlement.toMemberId) {
    throw ApiError.forbidden('Only the receiver can reject payments');
  }
  if (payment.status !== 'AWAITING_CONFIRMATION') throw ApiError.badRequest('Payment not awaiting confirmation');

  const updated = await prisma.$transaction(async (tx) => {
    const rejected = await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'REJECTED', rejectedAt: new Date(), rejectedById: req.user!.id, notes: reason },
    });
    const confirmedPayments = await tx.payment.findMany({
      where: { settlementId: payment.settlementId, status: 'CONFIRMED' },
    });
    const totalConfirmed = confirmedPayments.reduce((sum, item) => sum.add(item.amount), new Decimal(0));
    const status = getSettlementStatus(totalConfirmed, payment.settlement.amount);
    await tx.settlement.update({
      where: { id: payment.settlementId },
      data: { status, completedAt: status === 'COMPLETED' ? payment.settlement.completedAt : null },
    });
    return rejected;
  });

  await notifyPaymentRejected(
    payment.settlement.fromMember.userId,
    req.user!.name,
    payment.amount.toNumber(),
    payment.settlement.expense?.title || 'Expense',
    reason
  );

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'rejected payment',
    target: `₹${payment.amount} from ${payment.settlement.fromMember.name}`,
    category: 'SETTLEMENT',
    groupId: payment.settlement.groupId,
  });

  res.json({ payment: updated });
}));

export default router;