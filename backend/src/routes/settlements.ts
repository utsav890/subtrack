import { Router, Request, Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import { prisma } from '../config/prisma';
import { authenticate, requireGroupMember } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware/index';
import { ApiError } from '../utils/errors';
import { logActivity } from '../services/activity';
import { notifyPaymentReported, notifyPaymentConfirmed, notifyPaymentRejected } from '../services/notifications';
import { uploadReceipt } from '../services/files';
import { fromPaise, toPaise, tryToPaise } from '../utils/currency';
import { calculateSettlementStatus, sumConfirmedPayments } from '../services/financialEngine';
import { allocateNettedPayment, completeNettedPairIfSettled, loadNettedSettlements } from '../services/settlementNetting';
import { recordPaymentConfirmedLedger, recordPaymentReportedLedger, recordTransaction } from '../services/ledger';
import { logAudit } from '../services/audit';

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
    amount: z.union([
      z.number().positive().refine((value) => Number.isInteger(Math.round(value * 100) * 1) && tryToPaise(value) !== null, 'Amount must have at most two decimal places'),
      z.string().regex(/^\d+(\.\d{1,2})?$/),
    ]),
    method: z.enum(['UPI', 'CASH', 'BANK_TRANSFER']).default('UPI'),
    reference: z.string().max(200).optional(),
    notes: z.string().max(500).optional(),
    idempotencyKey: z.string().max(200).optional(),
    screenshot: z.any().optional(),
  }),
  params: z.object({ groupId: z.string() }),
});

const confirmPaymentSchema = z.object({
  body: z.object({}).passthrough(),
  params: z.object({ paymentId: z.string() }),
});

const rejectPaymentSchema = z.object({
  body: z.object({ reason: z.string().max(500).optional() }),
  params: z.object({ paymentId: z.string() }),
});

function paymentAmountPaise(amount: unknown): number {
  const paise = tryToPaise(amount as any);
  if (paise === null || paise <= 0) {
    throw ApiError.badRequest('Amount must be a positive value with at most two decimal places');
  }
  return paise;
}

function statusFor(settlement: { amount: any }, payments: Array<{ amount: any; status: string }>) {
  const amountPaise = toPaise(settlement.amount);
  const confirmed = payments
    .filter((payment) => payment.status === 'CONFIRMED')
    .reduce((sum, payment) => sum + toPaise(payment.amount), 0);
  const pending = payments
    .filter((payment) => payment.status === 'AWAITING_CONFIRMATION')
    .reduce((sum, payment) => sum + toPaise(payment.amount), 0);
  return calculateSettlementStatus(amountPaise, confirmed, pending);
}

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const { groupId, status, limit = '50', offset = '0' } = req.query;
  // Bounded pagination so settlement history can never return an unbounded
  // row set as a group's history grows.
  const take = Math.min(Math.max(parseInt(String(limit), 10) || 50, 1), 200);
  const skip = Math.max(parseInt(String(offset), 10) || 0, 0);

  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user!.id, status: 'ACTIVE' },
    select: { groupId: true, id: true },
  });
  const userGroupIds = memberships.map((member) => member.groupId);
  const userMemberIds = memberships.map((member) => member.id);

  const where: any = {
    groupId: { in: userGroupIds },
    OR: [{ fromMemberId: { in: userMemberIds } }, { toMemberId: { in: userMemberIds } }],
  };
  if (groupId) {
    if (!userGroupIds.includes(String(groupId))) throw ApiError.forbidden('Not a member of this group');
    where.groupId = String(groupId);
  }
  if (!groupId) where.group = { isTrip: false };
  if (status) where.status = String(status).toUpperCase();

  const settlements = await prisma.settlement.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take,
    skip,
    include: {
      group: { select: { id: true, name: true } },
      expense: { select: { id: true, title: true, amount: true, deletedAt: true, reversedAt: true } },
      fromMember: { select: { id: true, userId: true, name: true, email: true, upiHandle: true } },
      toMember: { select: { id: true, userId: true, name: true, email: true, upiHandle: true } },
      payments: {
        include: { member: { select: { id: true, name: true } } },
        orderBy: { paidAt: 'desc' },
      },
    },
  });

  // Pending rows for a deleted or reversed expense are not open obligations.
  // Completed settlements and historical rows remain visible.
  const visible = settlements.filter((settlement) => {
    if (settlement.status === 'COMPLETED') return true;
    if (!settlement.expense) return true;
    return !settlement.expense.deletedAt && !settlement.expense.reversedAt;
  });

  const targetGroupIds = groupId ? [String(groupId)] : userGroupIds;
  const nettedSettlements =
    !status || String(status).toUpperCase() !== 'COMPLETED'
      ? await loadNettedSettlements({ groupIds: targetGroupIds, memberIds: userMemberIds })
      : [];

  res.json({
    settlements: visible.map((settlement) => {
      const calculation = statusFor(settlement, settlement.payments);
      const isCompleted = settlement.status === 'COMPLETED';
      return {
        ...settlement,
        remainingAmount: isCompleted ? fromPaise(0) : fromPaise(calculation.remainingPaise),
        pendingAmount: fromPaise(
          settlement.payments
            .filter((payment) => payment.status === 'AWAITING_CONFIRMATION')
            .reduce((sum, payment) => sum + toPaise(payment.amount), 0),
        ),
      };
    }),
    nettedSettlements,
  });
}));

const reportNettedPaymentSchema = z.object({
  body: z.object({
    toMemberId: z.string(),
    amount: z.union([
      z.number().positive().refine((value) => Number.isInteger(Math.round(value * 100) * 1) && tryToPaise(value) !== null, 'Amount must have at most two decimal places'),
      z.string().regex(/^\d+(\.\d{1,2})?$/),
    ]),
    method: z.enum(['UPI', 'CASH', 'BANK_TRANSFER']).default('UPI'),
    reference: z.string().max(200).optional(),
    notes: z.string().max(500).optional(),
    idempotencyKey: z.string().max(200).optional(),
    screenshot: z.any().optional(),
  }),
  params: z.object({ groupId: z.string() }),
});

router.post(
  '/:groupId/report-netted-payment',
  authenticate,
  requireGroupMember('groupId'),
  upload.single('screenshot'),
  validate(reportNettedPaymentSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { toMemberId, amount, method, reference, notes } = req.body;
    const screenshotFile = req.file;
    const idempotencyKey =
      String(req.header('Idempotency-Key') || req.body.idempotencyKey || '').trim() || null;
    const amountPaise = paymentAmountPaise(amount);
    const fromMemberId = req.user!.groupMember!.id;

    let screenshotUrl: string | undefined;
    if (screenshotFile) {
      const result = await uploadReceipt(req.user!.id, screenshotFile);
      screenshotUrl = result.publicUrl;
    }

    const result = await allocateNettedPayment({
      groupId: req.params.groupId,
      fromMemberId,
      toMemberId,
      amountPaise,
      method,
      reference,
      notes,
      screenshotUrl,
      idempotencyKey,
      actorId: req.user!.id,
      actorName: req.user!.name,
    });

    if (!result.idempotent && result.toMember?.userId) {
      await notifyPaymentReported(
        result.toMember.userId,
        result.fromMember?.name || req.user!.name,
        amountPaise / 100,
        'Netted group balance',
        result.payments[0]?.id,
        req.params.groupId,
      );
      await logActivity({
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: 'reported netted payment',
        target: `${(amountPaise / 100).toFixed(2)} to ${result.toMember.name}`,
        category: 'SETTLEMENT',
        groupId: req.params.groupId,
      });
    }

    res.status(result.idempotent ? 200 : 201).json({
      payment: result.payments[0],
      payments: result.payments,
      idempotent: result.idempotent,
    });
  }),
);

router.get('/:settlementId', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const settlement = await prisma.settlement.findUniqueOrThrow({
    where: { id: req.params.settlementId },
    include: {
      group: { select: { id: true, name: true } },
      expense: { select: { id: true, title: true, amount: true, deletedAt: true, reversedAt: true } },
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

  const calculation = statusFor(settlement, settlement.payments);
  const totalPaid = settlement.payments
    .filter((payment) => payment.status === 'CONFIRMED')
    .reduce((sum, payment) => sum + toPaise(payment.amount), 0);
  const pendingAmount = settlement.payments
    .filter((payment) => payment.status === 'AWAITING_CONFIRMATION')
    .reduce((sum, payment) => sum + toPaise(payment.amount), 0);

  const isCompleted = settlement.status === 'COMPLETED';

  res.json({
    settlement: {
      ...settlement,
      totalPaid: fromPaise(totalPaid),
      pendingAmount: fromPaise(pendingAmount),
      remainingAmount: isCompleted ? fromPaise(0) : fromPaise(calculation.remainingPaise),
      payableRemainingAmount: isCompleted ? fromPaise(0) : fromPaise(calculation.payableRemainingPaise),
      isFullyPaid: isCompleted || calculation.isFullyPaid,
    },
  });
}));

router.post('/:groupId/report-payment', authenticate, requireGroupMember('groupId'), upload.single('screenshot'), validate(reportPaymentSchema), asyncHandler(async (req: Request, res: Response) => {
  const { settlementId, amount, method, reference, notes } = req.body;
  const screenshotFile = req.file;
  const idempotencyKey = String(req.header('Idempotency-Key') || req.body.idempotencyKey || '').trim() || null;
  const amountPaise = paymentAmountPaise(amount);

  if (idempotencyKey) {
    const existing = await prisma.payment.findUnique({ where: { idempotencyKey } });
    if (existing) return res.status(200).json({ payment: existing, idempotent: true });
  }

  const settlement = await prisma.settlement.findUniqueOrThrow({
    where: { id: settlementId },
    include: { fromMember: true, toMember: true, expense: true, payments: true },
  });

  if (settlement.groupId !== req.params.groupId) throw ApiError.badRequest('Settlement does not belong to this group');
  if (settlement.fromMemberId !== req.user!.groupMember!.id) {
    throw ApiError.forbidden('You can only report payments for settlements you owe');
  }
  if (settlement.status === 'COMPLETED') throw ApiError.badRequest('Settlement already completed');
  if (settlement.expense?.deletedAt || settlement.expense?.reversedAt) {
    throw ApiError.badRequest('This expense was removed or reversed');
  }

  const initialCalculation = statusFor(settlement, settlement.payments);
  if (amountPaise > initialCalculation.payableRemainingPaise) {
    throw ApiError.badRequest(`Amount exceeds available balance of ${fromPaise(initialCalculation.payableRemainingPaise).toFixed(2)}`);
  }

  let screenshotUrl: string | undefined;
  if (screenshotFile) {
    const result = await uploadReceipt(req.user!.id, screenshotFile);
    screenshotUrl = result.publicUrl;
  }

  const payment = await prisma.$transaction(async (tx: any) => {
    const current = await tx.settlement.findUnique({
      where: { id: settlementId },
      include: {
        fromMember: true,
        toMember: true,
        expense: true,
        payments: true,
      },
    });
    if (!current) throw ApiError.notFound('Settlement not found');

    const calculation = statusFor(current, current.payments || []);
    if (calculation.status === 'COMPLETED') throw ApiError.badRequest('Settlement already completed');
    // This check is repeated inside a serializable transaction so two
    // concurrent submissions cannot both reserve the same remaining amount.
    if (amountPaise > calculation.payableRemainingPaise) {
      throw ApiError.badRequest(`Amount exceeds available balance of ${fromPaise(calculation.payableRemainingPaise).toFixed(2)}`);
    }

    const created = await tx.payment.create({
      data: {
        settlementId,
        memberId: settlement.fromMemberId,
        amount: fromPaise(amountPaise),
        method,
        status: 'AWAITING_CONFIRMATION',
        reference,
        notes,
        screenshotUrl,
        idempotencyKey,
      },
      include: { member: true },
    });

    await tx.settlement.update({
      where: { id: settlementId },
      data: {
        status: calculation.status === 'PARTIAL' ? 'PARTIAL' : 'PENDING',
        completedAt: null,
      },
    });

    await recordPaymentReportedLedger(tx, {
      paymentId: created.id,
      settlementId,
      groupId: settlement.groupId,
      expenseId: settlement.expenseId,
      fromMemberId: settlement.fromMemberId,
      toMemberId: settlement.toMemberId,
      amountPaise,
      createdBy: req.user!.id,
    });

    await logAudit({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'reported payment',
      entityType: 'PAYMENT',
      entityId: created.id,
      groupId: settlement.groupId,
      after: { settlementId, amountPaise, method, status: 'AWAITING_CONFIRMATION' },
    }, tx);

    return created;
  }, { isolationLevel: 'Serializable' });

  const toMemberUser = await prisma.user.findUnique({ where: { id: settlement.toMember.userId } });
  if (toMemberUser) {
    await notifyPaymentReported(
      toMemberUser.id,
      settlement.fromMember.name,
      amountPaise / 100,
      settlement.expense?.title || 'Expense',
      payment.id,
      settlement.groupId,
    );
  }

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'reported payment',
    target: `${(amountPaise / 100).toFixed(2)} to ${settlement.toMember.name}`,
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
  if (payment.status === 'CONFIRMED') {
    return res.json({ payment, idempotent: true });
  }
  if (payment.status !== 'AWAITING_CONFIRMATION') throw ApiError.badRequest('Payment not awaiting confirmation');

  const updated = await prisma.$transaction(async (tx: any) => {
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'CONFIRMED', confirmedAt: new Date(), confirmedById: req.user!.id },
    });

    const confirmedPayments = await tx.payment.findMany({
      where: { settlementId: payment.settlementId, status: 'CONFIRMED' },
    });
    const settlement = await tx.settlement.findUnique({ where: { id: payment.settlementId } });
    let completedIds: string[] = [];
    let settlementCompleted = false;

    if (settlement) {
      const calculation = statusFor(settlement, confirmedPayments);
      settlementCompleted = calculation.status === 'COMPLETED';
      await tx.settlement.update({
        where: { id: payment.settlementId },
        data: {
          status: calculation.status,
          completedAt: calculation.status === 'COMPLETED' ? new Date() : null,
        },
      });
      if (settlement.expenseId) {
        await tx.expenseShare.updateMany({
          where: {
            expenseId: settlement.expenseId,
            memberId: payment.settlement.fromMemberId,
          },
          data: {
            paid: calculation.isFullyPaid,
            paidAt: calculation.isFullyPaid ? new Date() : null,
          },
        });
      }
      await recordPaymentConfirmedLedger(tx, {
        paymentId: payment.id,
        settlementId: payment.settlementId,
        groupId: payment.settlement.groupId,
        expenseId: payment.settlement.expenseId,
        fromMemberId: payment.settlement.fromMemberId,
        toMemberId: payment.settlement.toMemberId,
        amountPaise: toPaise(payment.amount),
        isFull: calculation.isFullyPaid,
        createdBy: req.user!.id,
      });
      await logAudit({
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: 'confirmed payment',
        entityType: 'PAYMENT',
        entityId: payment.id,
        groupId: payment.settlement.groupId,
        after: { settlementStatus: calculation.status, confirmedPaise: sumConfirmedPayments(confirmedPayments, 'CONFIRMED') },
      }, tx);

      const nettedCompleted = await completeNettedPairIfSettled(tx, {
        groupId: payment.settlement.groupId,
        memberAId: payment.settlement.fromMemberId,
        memberBId: payment.settlement.toMemberId,
        actorId: req.user!.id,
        actorName: req.user!.name,
      });
      completedIds = nettedCompleted;
      if (nettedCompleted.length > 0) {
        settlementCompleted = true;
      }
    }

    return { payment: updatedPayment, settlementCompleted, completedSettlementIds: completedIds };
  }, { isolationLevel: 'Serializable' });

  await notifyPaymentConfirmed(
    payment.settlement.fromMember.userId,
    req.user!.name,
    toPaise(payment.amount) / 100,
    payment.settlement.expense?.title || 'Expense',
    payment.id,
    payment.settlement.groupId,
  );

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'confirmed payment',
    target: `${(toPaise(payment.amount) / 100).toFixed(2)} from ${payment.settlement.fromMember.name}`,
    category: 'SETTLEMENT',
    groupId: payment.settlement.groupId,
  });

  res.json({
    payment: updated.payment,
    settlementCompleted: updated.settlementCompleted,
    completedSettlementIds: updated.completedSettlementIds,
  });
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

  const updated = await prisma.$transaction(async (tx: any) => {
    const rejected = await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'REJECTED', rejectedAt: new Date(), rejectedById: req.user!.id, notes: reason },
    });
    const confirmedPayments = await tx.payment.findMany({
      where: { settlementId: payment.settlementId, status: 'CONFIRMED' },
    });
    const calculation = statusFor(payment.settlement, confirmedPayments);
    await tx.settlement.update({
      where: { id: payment.settlementId },
      data: {
        status: calculation.status,
        completedAt: calculation.status === 'COMPLETED' ? payment.settlement.completedAt : null,
      },
    });
    await recordTransaction(tx, {
      groupId: payment.settlement.groupId,
      expenseId: payment.settlement.expenseId,
      settlementId: payment.settlementId,
      paymentId: payment.id,
      fromMemberId: payment.settlement.fromMemberId,
      toMemberId: payment.settlement.toMemberId,
      amountPaise: toPaise(payment.amount),
      type: 'PAYMENT_REJECTED',
      status: 'REJECTED',
      description: 'Payment report rejected',
      idempotencyKey: `payment-rejected:${payment.id}`,
      createdBy: req.user!.id,
    });
    await logAudit({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'rejected payment',
      entityType: 'PAYMENT',
      entityId: payment.id,
      groupId: payment.settlement.groupId,
      after: { status: 'REJECTED', reason: reason ?? null },
    }, tx);
    return rejected;
  }, { isolationLevel: 'Serializable' });

  await notifyPaymentRejected(
    payment.settlement.fromMember.userId,
    req.user!.name,
    toPaise(payment.amount) / 100,
    payment.settlement.expense?.title || 'Expense',
    reason,
    payment.id,
    payment.settlement.groupId,
  );

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'rejected payment',
    target: `${(toPaise(payment.amount) / 100).toFixed(2)} from ${payment.settlement.fromMember.name}`,
    category: 'SETTLEMENT',
    groupId: payment.settlement.groupId,
  });

  res.json({ payment: updated });
}));

export default router;
