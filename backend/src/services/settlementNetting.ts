import { prisma } from '../config/prisma';
import { ApiError } from '../utils/errors';
import { fromPaise, toPaise } from '../utils/currency';
import {
  calculateNettedPairSettlements,
  calculateSettlementStatus,
  type NettedPairSettlement,
  type RawSettlementForNetting,
} from './financialEngine';
import { recordPaymentReportedLedger, recordTransaction } from './ledger';
import { logAudit } from './audit';

export interface NettedSettlementDTO {
  id: string;
  isNetted: true;
  groupId: string;
  groupName: string;
  group: { id: string; name: string };
  fromMemberId: string;
  toMemberId: string;
  fromMemberName: string;
  toMemberName: string;
  fromMember?: { id: string; userId?: string; name: string; email?: string; upiHandle?: string | null };
  toMember?: { id: string; userId?: string; name: string; email?: string; upiHandle?: string | null };
  amount: number;
  amountPaise: number;
  remainingAmount: number;
  remainingPaise: number;
  pendingAmount: number;
  pendingAmountPaise: number;
  payableRemainingAmount: number;
  payableRemainingPaise: number;
  grossForwardAmount: number;
  grossForwardPaise: number;
  grossOffsetAmount: number;
  grossOffsetPaise: number;
  status: string;
  primarySettlementId: string;
  settlementIds: string[];
  expenseTitle: string;
  createdAt: Date | string;
  awaitingPayments: Array<{
    id: string;
    settlementId: string;
    memberId: string;
    amount: number;
    amountPaise: number;
    method: string;
    status: string;
    reference?: string | null;
    screenshotUrl?: string | null;
    notes?: string | null;
    paidAt: Date | string;
    member?: { id: string; name: string } | null;
  }>;
  breakdown: Array<{
    settlementId: string;
    expenseId: string | null;
    expenseTitle: string;
    direction: 'FORWARD' | 'OFFSET';
    fromMemberId: string;
    fromMemberName: string;
    toMemberId: string;
    toMemberName: string;
    expenseAmount: number;
    originalAmount: number;
    confirmedAmount: number;
    remainingAmount: number;
    pendingAmount: number;
    paymentStatus: string;
    date: Date | string;
  }>;
}

function mapNettedToDTO(n: NettedPairSettlement): NettedSettlementDTO {
  const expenseCount = n.breakdown.length;
  const hasOffset = n.grossOffsetPaise > 0;
  const expenseTitle = hasOffset
    ? `Netted across ${expenseCount} obligations`
    : expenseCount === 1
      ? n.breakdown[0].expenseTitle
      : `${expenseCount} expenses combined`;

  return {
    id: n.id,
    isNetted: true,
    groupId: n.groupId,
    groupName: n.groupName,
    group: { id: n.groupId, name: n.groupName },
    fromMemberId: n.fromMemberId,
    toMemberId: n.toMemberId,
    fromMemberName: n.fromMemberName,
    toMemberName: n.toMemberName,
    fromMember: n.fromMember,
    toMember: n.toMember,
    amount: fromPaise(n.netAmountPaise).toNumber(),
    amountPaise: n.netAmountPaise,
    remainingAmount: fromPaise(n.netAmountPaise).toNumber(),
    remainingPaise: n.netAmountPaise,
    pendingAmount: fromPaise(n.pendingAmountPaise).toNumber(),
    pendingAmountPaise: n.pendingAmountPaise,
    payableRemainingAmount: fromPaise(n.payableRemainingPaise).toNumber(),
    payableRemainingPaise: n.payableRemainingPaise,
    grossForwardAmount: fromPaise(n.grossForwardPaise).toNumber(),
    grossForwardPaise: n.grossForwardPaise,
    grossOffsetAmount: fromPaise(n.grossOffsetPaise).toNumber(),
    grossOffsetPaise: n.grossOffsetPaise,
    status: n.status,
    primarySettlementId: n.primarySettlementId,
    settlementIds: n.settlementIds,
    expenseTitle,
    createdAt: n.createdAt,
    awaitingPayments: n.awaitingPayments.map((p) => ({
      ...p,
      amount: fromPaise(p.amountPaise).toNumber(),
    })),
    breakdown: n.breakdown.map((b) => ({
      settlementId: b.settlementId,
      expenseId: b.expenseId,
      expenseTitle: b.expenseTitle,
      direction: b.direction,
      fromMemberId: b.fromMemberId,
      fromMemberName: b.fromMemberName,
      toMemberId: b.toMemberId,
      toMemberName: b.toMemberName,
      expenseAmount: fromPaise(b.expenseAmountPaise).toNumber(),
      originalAmount: fromPaise(b.originalAmountPaise).toNumber(),
      confirmedAmount: fromPaise(b.confirmedAmountPaise).toNumber(),
      remainingAmount: fromPaise(b.remainingAmountPaise).toNumber(),
      pendingAmount: fromPaise(b.pendingAmountPaise).toNumber(),
      paymentStatus: b.paymentStatus,
      date: b.date,
    })),
  };
}

export async function loadNettedSettlements(options: {
  groupIds?: string[];
  memberIds?: string[];
  pair?: [string, string];
  tx?: any;
}): Promise<NettedSettlementDTO[]> {
  const client = options.tx || prisma;
  if (options.groupIds && options.groupIds.length === 0) return [];

  const where: any = {
    status: { not: 'COMPLETED' },
  };
  if (options.groupIds) {
    where.groupId = { in: options.groupIds };
  }
  if (options.pair) {
    const [a, b] = options.pair;
    where.OR = [
      { fromMemberId: a, toMemberId: b },
      { fromMemberId: b, toMemberId: a },
    ];
  }

  const rows = await client.settlement.findMany({
    where,
    orderBy: { createdAt: 'asc' },
    include: {
      group: { select: { id: true, name: true } },
      expense: { select: { id: true, title: true, date: true, amount: true, deletedAt: true, reversedAt: true } },
      fromMember: { select: { id: true, userId: true, name: true, email: true, upiHandle: true } },
      toMember: { select: { id: true, userId: true, name: true, email: true, upiHandle: true } },
      payments: {
        include: { member: { select: { id: true, name: true } } },
        orderBy: { paidAt: 'desc' },
      },
    },
  });

  const raw: RawSettlementForNetting[] = rows.map((s: any) => {
    const confirmedPaise = (s.payments || [])
      .filter((p: any) => p.status === 'CONFIRMED')
      .reduce((sum: number, p: any) => sum + toPaise(p.amount), 0);
    const pendingPaise = (s.payments || [])
      .filter((p: any) => p.status === 'AWAITING_CONFIRMATION')
      .reduce((sum: number, p: any) => sum + toPaise(p.amount), 0);

    return {
      id: s.id,
      groupId: s.groupId,
      groupName: s.group?.name || '',
      expenseId: s.expenseId,
      expenseTitle: s.expense?.title || 'Group expense',
      expenseDate: s.expense?.date || s.createdAt,
      expenseAmountPaise: s.expense?.amount == null ? null : toPaise(s.expense.amount),
      expenseDeletedOrReversed: Boolean(s.expense?.deletedAt || s.expense?.reversedAt),
      fromMemberId: s.fromMemberId,
      toMemberId: s.toMemberId,
      fromMember: s.fromMember,
      toMember: s.toMember,
      amountPaise: toPaise(s.amount),
      confirmedPaise,
      pendingPaise,
      status: s.status,
      createdAt: s.createdAt,
      payments: (s.payments || []).map((p: any) => ({
        id: p.id,
        settlementId: p.settlementId,
        memberId: p.memberId,
        amountPaise: toPaise(p.amount),
        method: p.method,
        status: p.status,
        reference: p.reference,
        screenshotUrl: p.screenshotUrl,
        notes: p.notes,
        paidAt: p.paidAt,
        member: p.member,
      })),
    };
  });

  let netted = calculateNettedPairSettlements(raw).map(mapNettedToDTO);

  if (options.memberIds && options.memberIds.length > 0) {
    const allowed = new Set(options.memberIds);
    netted = netted.filter((n) => allowed.has(n.fromMemberId) || allowed.has(n.toMemberId));
  }

  return netted;
}

export async function allocateNettedPayment(params: {
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
  method: 'UPI' | 'CASH' | 'BANK_TRANSFER';
  reference?: string;
  notes?: string;
  screenshotUrl?: string;
  idempotencyKey?: string | null;
  actorId: string;
  actorName: string;
}) {
  const {
    groupId,
    fromMemberId,
    toMemberId,
    amountPaise,
    method,
    reference,
    notes,
    screenshotUrl,
    idempotencyKey,
    actorId,
    actorName,
  } = params;

  if (idempotencyKey) {
    const existing = await prisma.payment.findUnique({ where: { idempotencyKey } });
    if (existing) return { payments: [existing], idempotent: true, toMember: undefined, fromMember: undefined };
    const existingIndexed = await prisma.payment.findUnique({ where: { idempotencyKey: `${idempotencyKey}:0` } });
    if (existingIndexed) return { payments: [existingIndexed], idempotent: true, toMember: undefined, fromMember: undefined };
  }

  return prisma.$transaction(
    async (tx: any) => {
      const nettedList = await loadNettedSettlements({
        groupIds: [groupId],
        pair: [fromMemberId, toMemberId],
        tx,
      });

      const netted = nettedList.find(
        (n) => n.fromMemberId === fromMemberId && n.toMemberId === toMemberId,
      );

      if (!netted) {
        throw ApiError.badRequest('No open balance owed between these members');
      }

      if (amountPaise > netted.payableRemainingPaise) {
        throw ApiError.badRequest(
          `Amount exceeds available net balance of ${fromPaise(netted.payableRemainingPaise).toFixed(2)}`,
        );
      }

      // Allocate FIFO across forward (from -> to) open settlements.
      const forwardRows = await tx.settlement.findMany({
        where: {
          id: { in: netted.settlementIds },
          groupId,
          fromMemberId,
          toMemberId,
          status: { not: 'COMPLETED' },
        },
        orderBy: { createdAt: 'asc' },
        include: { payments: true },
      });

      let remainingToAllocate = amountPaise;
      const createdPayments: any[] = [];
      let idx = 0;

      for (const s of forwardRows) {
        if (remainingToAllocate <= 0) break;
        const confirmed = (s.payments || [])
          .filter((p: any) => p.status === 'CONFIRMED')
          .reduce((sum: number, p: any) => sum + toPaise(p.amount), 0);
        const pending = (s.payments || [])
          .filter((p: any) => p.status === 'AWAITING_CONFIRMATION')
          .reduce((sum: number, p: any) => sum + toPaise(p.amount), 0);
        const calc = calculateSettlementStatus(toPaise(s.amount), confirmed, pending);

        if (calc.payableRemainingPaise <= 0) continue;

        const takePaise = Math.min(remainingToAllocate, calc.payableRemainingPaise);
        const itemKey = idempotencyKey ? `${idempotencyKey}:${idx}` : null;
        idx += 1;

        const created = await tx.payment.create({
          data: {
            settlementId: s.id,
            memberId: fromMemberId,
            amount: fromPaise(takePaise),
            method,
            status: 'AWAITING_CONFIRMATION',
            reference,
            notes,
            screenshotUrl,
            idempotencyKey: itemKey,
          },
          include: { member: true },
        });

        await tx.settlement.update({
          where: { id: s.id },
          data: {
            status: calc.status === 'PARTIAL' ? 'PARTIAL' : 'PENDING',
            completedAt: null,
          },
        });

        await recordPaymentReportedLedger(tx, {
          paymentId: created.id,
          settlementId: s.id,
          groupId,
          expenseId: s.expenseId,
          fromMemberId,
          toMemberId,
          amountPaise: takePaise,
          createdBy: actorId,
        });

        await logAudit(
          {
            actorId,
            actorName,
            action: 'reported netted payment',
            entityType: 'PAYMENT',
            entityId: created.id,
            groupId,
            after: {
              settlementId: s.id,
              amountPaise: takePaise,
              method,
              status: 'AWAITING_CONFIRMATION',
              nettedPair: `${fromMemberId}->${toMemberId}`,
            },
          },
          tx,
        );

        createdPayments.push(created);
        remainingToAllocate -= takePaise;
      }

      if (remainingToAllocate > 0) {
        throw ApiError.badRequest('Unable to allocate full payment across open obligations');
      }

      return { payments: createdPayments, idempotent: false, toMember: netted.toMember, fromMember: netted.fromMember };
    },
    { isolationLevel: 'Serializable' },
  );
}

/**
 * After a payment is confirmed between two members in a group, check whether
 * their remaining mutual obligations now net to zero. If so (and no payments
 * remain awaiting confirmation), mark all open settlements between the pair
 * as COMPLETED and mark their corresponding expense shares paid.
 */
export async function completeNettedPairIfSettled(
  tx: any,
  params: {
    groupId: string;
    memberAId: string;
    memberBId: string;
    actorId: string;
    actorName: string;
  },
): Promise<string[]> {
  if (typeof tx?.settlement?.findMany !== 'function') return [];

  const { groupId, memberAId, memberBId, actorId, actorName } = params;
  const openRows = await tx.settlement.findMany({
    where: {
      groupId,
      status: { not: 'COMPLETED' },
      OR: [
        { fromMemberId: memberAId, toMemberId: memberBId },
        { fromMemberId: memberBId, toMemberId: memberAId },
      ],
    },
    include: {
      expense: { select: { deletedAt: true, reversedAt: true } },
      payments: true,
    },
  });

  const activeRows = (openRows || []).filter(
    (s: any) => !s.expense?.deletedAt && !s.expense?.reversedAt,
  );
  if (activeRows.length === 0) return [];

  let remainingAtoB = 0;
  let remainingBtoA = 0;

  for (const s of activeRows) {
    const payments = s.payments || [];
    if (payments.some((p: any) => p.status === 'AWAITING_CONFIRMATION')) {
      return [];
    }
    const confirmedPaise = payments
      .filter((p: any) => p.status === 'CONFIRMED')
      .reduce((sum: number, p: any) => sum + toPaise(p.amount), 0);
    const remainingPaise = Math.max(0, toPaise(s.amount) - confirmedPaise);

    if (s.fromMemberId === memberAId && s.toMemberId === memberBId) {
      remainingAtoB += remainingPaise;
    } else if (s.fromMemberId === memberBId && s.toMemberId === memberAId) {
      remainingBtoA += remainingPaise;
    }
  }

  if (remainingAtoB !== remainingBtoA) {
    return [];
  }

  const now = new Date();
  const completedIds: string[] = [];

  for (const s of activeRows) {
    await tx.settlement.update({
      where: { id: s.id },
      data: {
        status: 'COMPLETED',
        completedAt: now,
      },
    });
    if (s.expenseId) {
      await tx.expenseShare.updateMany({
        where: {
          expenseId: s.expenseId,
          memberId: s.fromMemberId,
        },
        data: {
          paid: true,
          paidAt: now,
        },
      });
    }
    completedIds.push(s.id);
  }

  if (remainingAtoB > 0) {
    await recordTransaction(tx, {
      groupId,
      settlementId: completedIds[0],
      fromMemberId: memberAId,
      toMemberId: memberBId,
      amountPaise: remainingAtoB,
      type: 'SETTLEMENT',
      status: 'CONFIRMED',
      description: 'Mutual netting offset completed',
      idempotencyKey: `netting-completed:${completedIds.slice().sort().join(',')}`,
      createdBy: actorId,
      metadata: { completedSettlementIds: completedIds },
    });
  }

  await logAudit(
    {
      actorId,
      actorName,
      action: 'completed netted settlements',
      entityType: 'SETTLEMENT',
      entityId: completedIds[0],
      groupId,
      after: {
        completedSettlementIds: completedIds,
        offsetPaise: remainingAtoB,
      },
    },
    tx,
  );

  return completedIds;
}
