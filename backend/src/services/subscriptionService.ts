import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../config/prisma';
import { ApiError } from '../utils/errors';
import { distributePaise, fromPaise, toPaise } from '../utils/currency';
import { calculateEqualShares } from '../utils/currency';
import { recalculateExpenseSettlements } from './balance';
import { recordExpenseLedger } from './ledger';
import { logAudit } from './audit';

export const BILLING_CYCLES = ['monthly', 'quarterly', 'yearly'] as const;

export function normalizeBillingCycle(value: unknown): 'monthly' | 'quarterly' | 'yearly' {
  const normalized = String(value || 'monthly').trim().toLowerCase();
  if (!BILLING_CYCLES.includes(normalized as any)) {
    throw ApiError.badRequest('Billing cycle must be monthly, quarterly, or yearly');
  }
  return normalized as 'monthly' | 'quarterly' | 'yearly';
}

/** Add one billing period, clamping end-of-month dates instead of rolling over. */
export function addBillingPeriod(date: Date, billingCycle: string): Date {
  const cycle = normalizeBillingCycle(billingCycle);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const monthsToAdd = cycle === 'monthly' ? 1 : cycle === 'quarterly' ? 3 : 12;
  const targetMonthIndex = month + monthsToAdd;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedTargetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedTargetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(
    targetYear,
    normalizedTargetMonth,
    Math.min(day, lastDay),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  ));
}

export function mapSubscription(subscription: any) {
  const amountPaise = toPaise(subscription.amount);
  return {
    ...subscription,
    amountPaise,
    billingCycles: (subscription.billingCycles || []).map((cycle: any) => ({
      ...cycle,
      amountPaise: Number(cycle.amountPaise),
      amount: fromPaise(Number(cycle.amountPaise)),
      expense: cycle.expense
        ? { ...cycle.expense, amountPaise: toPaise(cycle.expense.amount ?? 0) }
        : cycle.expense,
    })),
    members: (subscription.members || []).map((member: any) => ({
      ...member,
      sharePaise: Number(member.sharePaise),
      share: fromPaise(Number(member.sharePaise)),
    })),
  };
}

export function subscriptionInclude() {
  return {
    group: { select: { id: true, name: true } },
    creator: { select: { id: true, name: true, email: true } },
    ownerMember: { select: { id: true, name: true, email: true } },
    members: {
      include: { member: { select: { id: true, name: true, email: true, status: true } } },
      orderBy: { createdAt: 'asc' as const },
    },
    billingCycles: {
      orderBy: { dueDate: 'desc' as const },
      include: { expense: { select: { id: true, title: true, amount: true, date: true, reversedAt: true } } },
    },
  };
}

export async function createSubscriptionWithShares(
  db: any,
  params: {
    groupId: string;
    name: string;
    amountPaise: number;
    currency?: string;
    billingCycle: string;
    nextRenewalDate: Date;
    createdBy: string;
    ownerMemberId?: string;
    participantIds?: string[];
    memberShares?: Record<string, string | number>;
  },
) {
  const billingCycle = normalizeBillingCycle(params.billingCycle);
  const group = await db.group.findUnique({ where: { id: params.groupId }, select: { id: true, ownerId: true } });
  if (!group) throw ApiError.notFound('Group not found');

  const activeMembers = await db.groupMember.findMany({
    where: { groupId: params.groupId, status: 'ACTIVE' },
    select: { id: true, userId: true, role: true, name: true, email: true },
    orderBy: { joinedAt: 'asc' },
  });
  if (activeMembers.length === 0) throw ApiError.badRequest('No active members in group');

  let ownerMemberId = params.ownerMemberId;
  if (ownerMemberId) {
    if (!activeMembers.some((member: any) => member.id === ownerMemberId)) {
      throw ApiError.badRequest('Subscription owner must be an active group member');
    }
  } else {
    const defaultOwner = activeMembers.find((member: any) => member.userId === group.ownerId)
      || activeMembers.find((member: any) => member.role === 'ADMIN')
      || activeMembers[0];
    ownerMemberId = defaultOwner.id;
  }

  const participantIds: string[] = params.participantIds?.length
    ? Array.from(new Set<string>(params.participantIds))
    : activeMembers.map((member: any) => String(member.id));
  if (participantIds.length === 0) throw ApiError.badRequest('At least one participant is required');
  const activeIds = new Set(activeMembers.map((member: any) => member.id));
  for (const memberId of participantIds) {
    if (!activeIds.has(memberId)) throw ApiError.badRequest(`Invalid subscription participant: ${memberId}`);
  }

  let shares: Array<{ memberId: string; sharePaise: number }>;
  if (params.memberShares) {
    const unknown = Object.keys(params.memberShares).filter((id) => !participantIds.includes(id));
    if (unknown.length > 0) throw ApiError.badRequest('Share provided for a non-participant');
    shares = participantIds.map((memberId: string) => {
      const value = params.memberShares![memberId];
      const sharePaise = toPaise(value ?? 0);
      if (sharePaise < 0) throw ApiError.badRequest('Subscription shares cannot be negative');
      return { memberId, sharePaise };
    });
    const total = shares.reduce((sum, share) => sum + share.sharePaise, 0);
    if (total !== params.amountPaise) throw ApiError.badRequest('Subscription shares must equal subscription amount');
  } else {
    const paise = distributePaise(params.amountPaise, Array(participantIds.length).fill(1));
    shares = participantIds.map((memberId: string, index: number) => ({ memberId, sharePaise: paise[index] }));
  }

  const subscription = await db.subscription.create({
    data: {
      groupId: params.groupId,
      name: params.name,
      amount: fromPaise(params.amountPaise),
      currency: params.currency || 'INR',
      billingCycle,
      nextRenewalDate: params.nextRenewalDate,
      createdBy: params.createdBy,
      ownerMemberId,
      members: {
        create: shares.map((share) => ({
          memberId: share.memberId,
          sharePaise: BigInt(share.sharePaise),
        })),
      },
    },
    include: subscriptionInclude(),
  });

  return mapSubscription(subscription);
}

/**
 * Generate missing billing cycles up to a date. The unique
 * (subscriptionId, cycleStart) constraint prevents duplicate cycles.
 */
export async function generateDueBillingCycles(subscriptionId: string, throughDate = new Date()) {
  return prisma.$transaction(async (tx: any) => {
    const subscription = await tx.subscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription || !subscription.isActive) return { created: 0, cycles: [] };
    const billingCycle = normalizeBillingCycle(subscription.billingCycle);
    let cursor = new Date(subscription.nextRenewalDate);
    let created = 0;
    let safety = 0;
    const amountPaise = toPaise(subscription.amount);

    while (cursor <= throughDate && safety < 120) {
      const cycleEnd = addBillingPeriod(cursor, billingCycle);
      const existing = await tx.billingCycle.findUnique({
        where: { subscriptionId_cycleStart: { subscriptionId, cycleStart: cursor } },
      });
      if (!existing) {
        try {
          await tx.billingCycle.create({
            data: {
              subscriptionId,
              cycleStart: cursor,
              cycleEnd,
              dueDate: cursor,
              amountPaise: BigInt(amountPaise),
              status: 'PENDING',
            },
          });
          created += 1;
        } catch (error: any) {
          if (error?.code !== 'P2002') throw error;
        }
      }
      cursor = cycleEnd;
      safety += 1;
    }

    if (cursor.getTime() > new Date(subscription.nextRenewalDate).getTime()) {
      await tx.subscription.update({ where: { id: subscriptionId }, data: { nextRenewalDate: cursor } });
    }

    const cycles = await tx.billingCycle.findMany({
      where: { subscriptionId },
      orderBy: { dueDate: 'desc' },
    });
    return { created, cycles };
  });
}

/**
 * Renew a subscription once for the current cycle. Calling this twice returns
 * the same expense and never creates a duplicate charge.
 */
export async function renewSubscription(
  subscriptionId: string,
  actor: { id: string; name: string },
) {
  return prisma.$transaction(async (tx: any) => {
    const subscription = await tx.subscription.findUnique({
      where: { id: subscriptionId },
      include: {
        group: { select: { id: true, name: true, ownerId: true } },
        members: { include: { member: { select: { id: true, name: true, status: true } } } },
      },
    });
    if (!subscription) throw ApiError.notFound('Subscription not found');
    if (!subscription.isActive) throw ApiError.badRequest('Subscription is not active');

    const billingCycle = normalizeBillingCycle(subscription.billingCycle);
    const cycleStart = new Date(subscription.nextRenewalDate);
    const cycleEnd = addBillingPeriod(cycleStart, billingCycle);
    const amountPaise = toPaise(subscription.amount);

    let cycle = await tx.billingCycle.findUnique({
      where: { subscriptionId_cycleStart: { subscriptionId, cycleStart } },
    });
    if (!cycle) {
      cycle = await tx.billingCycle.create({
        data: {
          subscriptionId,
          cycleStart,
          cycleEnd,
          dueDate: cycleStart,
          amountPaise: BigInt(amountPaise),
          status: 'PENDING',
        },
      });
    }

    if (cycle.expenseId) {
      const existingExpense = await tx.expense.findUnique({
        where: { id: cycle.expenseId },
        include: { shares: true, paidBy: true, group: { select: { id: true, name: true } } },
      });
      return {
        success: true,
        alreadyProcessed: true,
        expense: existingExpense,
        cycle,
        message: 'This billing cycle already has an expense.',
      };
    }

    const activeMembers = await tx.groupMember.findMany({
      where: { groupId: subscription.groupId, status: 'ACTIVE' },
      select: { id: true, userId: true, role: true, name: true },
      orderBy: { joinedAt: 'asc' },
    });
    if (activeMembers.length === 0) throw ApiError.badRequest('No active members in group to split with');

    const activeIds = new Set(activeMembers.map((member: any) => member.id));
    let ownerMember = activeMembers.find((member: any) => member.id === subscription.ownerMemberId)
      || activeMembers.find((member: any) => member.userId === subscription.group.ownerId)
      || activeMembers.find((member: any) => member.role === 'ADMIN')
      || activeMembers[0];
    if (!ownerMember) throw ApiError.badRequest('Subscription owner must be a group member');

    const subscriptionMembers = (subscription.members || []).filter((item: any) => activeIds.has(item.memberId));
    const participants: string[] = subscriptionMembers.length > 0
      ? subscriptionMembers.map((item: any) => String(item.memberId))
      : activeMembers.map((member: any) => String(member.id));
    if (!participants.includes(ownerMember.id)) participants.push(ownerMember.id);

    let shares: Array<{ memberId: string; amountPaise: number }>;
    const savedShareTotal = subscriptionMembers.reduce((sum: number, item: any) => sum + Number(item.sharePaise), 0);
    if (subscriptionMembers.length > 0 && savedShareTotal === amountPaise && subscriptionMembers.every((item: any) => activeIds.has(item.memberId))) {
      shares = subscriptionMembers.map((item: any) => ({
        memberId: String(item.memberId),
        amountPaise: Number(item.sharePaise),
      }));
      const ownerShare = shares.find((share) => share.memberId === ownerMember.id);
      if (ownerShare) {
        // Owner is already included. If the owner was not a participant, add their share as zero.
      } else {
        shares.push({ memberId: ownerMember.id, amountPaise: 0 });
      }
      const adjustedTotal = shares.reduce((sum, share) => sum + share.amountPaise, 0);
      if (adjustedTotal !== amountPaise) throw ApiError.badRequest('Saved subscription shares are invalid');
    } else {
      const participantIds: string[] = Array.from(new Set<string>(participants));
      const paise = distributePaise(amountPaise, Array(participantIds.length).fill(1));
      shares = participantIds.map((memberId: string, index: number) => ({ memberId, amountPaise: paise[index] }));
    }

    const sharesPaid = shares.map((share) => ({
      ...share,
      paid: share.memberId === ownerMember.id,
    }));

    const idempotencyKey = `subscription-cycle:${cycle.id}`;
    const expense = await tx.expense.create({
      data: {
        groupId: subscription.groupId,
        title: `${subscription.name} - Renewal`,
        amount: fromPaise(amountPaise),
        category: 'BILLS',
        date: cycleStart,
        paidById: ownerMember.id,
        participants: shares.map((share) => share.memberId),
        splitMethod: 'CUSTOM',
        description: `Subscription renewal: ${subscription.name} (${billingCycle})`,
        createdById: actor.id,
        idempotencyKey,
        shares: {
          create: sharesPaid.map((share) => ({
            memberId: share.memberId,
            amount: fromPaise(share.amountPaise),
            paid: share.paid,
            paidAt: share.paid ? new Date() : null,
          })),
        },
        payers: {
          create: [{ memberId: ownerMember.id, amountPaise: BigInt(amountPaise) }],
        },
      },
    });

    await recalculateExpenseSettlements(expense.id, tx);

    await recordExpenseLedger(tx, {
      expenseId: expense.id,
      groupId: subscription.groupId,
      amountPaise,
      title: `${subscription.name} - Renewal`,
      createdBy: actor.id,
      payers: [{ memberId: ownerMember.id, amountPaise }],
      shares: shares.map((share) => ({ memberId: share.memberId, amountPaise: share.amountPaise })),
      idempotencyKey,
    });

    await tx.billingCycle.update({
      where: { id: cycle.id },
      data: { expenseId: expense.id, status: 'BILLED' },
    });

    const currentNext = new Date(subscription.nextRenewalDate);
    const nextRenewalDate = cycleStart.getTime() >= currentNext.getTime() ? cycleEnd : currentNext;
    await tx.subscription.update({
      where: { id: subscription.id },
      data: { nextRenewalDate },
    });

    await logAudit({
      actorId: actor.id,
      actorName: actor.name,
      action: 'renewed subscription',
      entityType: 'SUBSCRIPTION',
      entityId: subscription.id,
      groupId: subscription.groupId,
      after: { cycleId: cycle.id, expenseId: expense.id, nextRenewalDate, amountPaise },
    }, tx);

    return {
      success: true,
      alreadyProcessed: false,
      expense,
      cycle,
      nextRenewalDate,
      message: `Subscription renewed. Expense created and split among ${shares.length} members.`,
    };
  }, { isolationLevel: 'Serializable' });
}

export function equalShareDecimals(amount: Decimal, count: number): Decimal[] {
  return calculateEqualShares(amount, count);
}
