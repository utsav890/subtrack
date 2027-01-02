import { Router, Request, Response } from 'express';
import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../config/prisma';
import { authenticate, requireSuperAdmin } from '../middleware/auth';
import { asyncHandler } from '../middleware/index';
import { ApiError } from '../utils/errors';
import { fromPaise } from '../utils/currency';
import { loadGroupFinancialResult } from '../services/balance';
import { loadNettedSettlements } from '../services/settlementNetting';
import { getMemberInsights } from '../services/memberInsights';
import { getSpendingAnalytics } from '../services/spendingAnalytics';
import {
  assertTimezoneOffset,
  currentMonthKey,
  getMonthlyActivitySummary,
} from '../services/monthlyActivity';

const router = Router();

router.get('/monthly-activity', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const rawOffset = req.query.timezoneOffset;
  const timezoneOffset =
    rawOffset === undefined || rawOffset === '' ? 0 : Number(rawOffset);
  assertTimezoneOffset(timezoneOffset);

  const rawMonth = req.query.month;
  const month = typeof rawMonth === 'string' && rawMonth.trim()
    ? rawMonth.trim()
    : currentMonthKey(timezoneOffset);

  const summary = await getMonthlyActivitySummary(req.user!.id, month, timezoneOffset);
  res.json(summary);
}));

router.get('/spending-analytics', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const rawOffset = req.query.timezoneOffset;
  const timezoneOffset =
    rawOffset === undefined || rawOffset === '' ? 0 : Number(rawOffset);
  assertTimezoneOffset(timezoneOffset);

  const rawMonth = req.query.month;
  const month = typeof rawMonth === 'string' && rawMonth.trim()
    ? rawMonth.trim()
    : currentMonthKey(timezoneOffset);

  const analytics = await getSpendingAnalytics({
    userId: req.user!.id,
    month,
    timezoneOffsetMinutes: timezoneOffset,
  });
  res.json(analytics);
}));

router.get('/summary', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user!.id, status: 'ACTIVE', group: { isTrip: false } },
    include: {
      group: {
        select: {
          id: true,
          name: true,
          description: true,
          currency: true,
          ownerId: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { members: { where: { status: 'ACTIVE' } }, expenses: { where: { deletedAt: null, reversedAt: null } } } },
        },
      },
    },
    orderBy: { joinedAt: 'asc' },
  });

  let totalOwedPaise = 0;
  let totalOwePaise = 0;
  const groups: any[] = [];
  const allRecentExpenses: any[] = [];
  const groupIds = memberships.map((membership) => membership.groupId);

  // Member previews for the Groups page cards (names and avatars only).
  const memberPreviews = groupIds.length > 0
    ? await prisma.groupMember.findMany({
        where: { groupId: { in: groupIds }, status: 'ACTIVE' },
        orderBy: { joinedAt: 'asc' },
        select: { id: true, groupId: true, name: true, avatarUrl: true },
      })
    : [];

  const groupResults = await Promise.all(
    memberships.map(async (membership) => {
      try {
        return await loadGroupFinancialResult(membership.groupId);
      } catch (error) {
        // One group's financial data should not break the whole dashboard.
        console.error(
          `Financial calculation failed for group ${membership.groupId}:`,
          error,
        );
        return {
          memberBalances: [],
          pairwiseBalances: [],
          smartTransfers: [],
          totalExpensesPaise: 0,
          totalOutstandingPaise: 0,
          reconciliationDiffPaise: 0,
        };
      }
    })
  );
  // recentExpenses for each group is independent of loadGroupFinancialResult,
  // so fetch all groups in parallel instead of one sequential round-trip per group.
  const recentExpensesByGroup = await Promise.all(
    memberships.map((membership) =>
      prisma.expense.findMany({
        where: { groupId: membership.groupId, deletedAt: null, reversedAt: null },
        orderBy: { date: 'desc' },
        take: 5,
        include: {
          group: { select: { id: true, name: true } },
          paidBy: { select: { id: true, name: true } },
          shares: { include: { member: { select: { id: true, name: true } } } },
        },
      })
    )
  );

  for (let i = 0; i < memberships.length; i += 1) {
    const membership = memberships[i];
    const result = groupResults[i];
    const recentExpenses = recentExpensesByGroup[i];
    const myBalance = result.memberBalances.find((member) => member.memberId === membership.id)?.netBalancePaise ?? 0;
    if (myBalance > 0) totalOwedPaise += myBalance;
    else totalOwePaise += Math.abs(myBalance);

    for (const expense of recentExpenses) {
      allRecentExpenses.push({
        ...expense,
        groupName: membership.group.name,
        paidByName: expense.paidBy?.name,
      });
    }

    groups.push({
      group: {
        ...membership.group,
        memberCount: membership.group._count.members,
        expenseCount: membership.group._count.expenses,
      },
      memberCount: membership.group._count.members,
      totalExpenses: fromPaise(result.totalExpensesPaise),
      totalExpensesPaise: result.totalExpensesPaise,
      myBalance: fromPaise(myBalance),
      myBalancePaise: myBalance,
      currentMemberId: membership.id,
      currentMemberRole: membership.role,
      recentExpenses,
      membersPreview: memberPreviews
        .filter((member) => member.groupId === membership.groupId)
        .slice(0, 5)
        .map((member) => ({ id: member.id, name: member.name, avatarUrl: member.avatarUrl })),
      pairwiseBalances: result.pairwiseBalances,
    });
  }

  const memberIds = memberships.map((membership) => membership.id);
  const pendingSettlements = groupIds.length > 0
    ? await loadNettedSettlements({ groupIds, memberIds })
    : [];

  const upcomingDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const upcomingSubscriptions = groupIds.length > 0
    ? await prisma.subscription.findMany({
      where: {
        groupId: { in: groupIds },
        isActive: true,
        nextRenewalDate: { lte: upcomingDate },
      },
      orderBy: { nextRenewalDate: 'asc' },
      take: 5,
      include: {
        group: { select: { id: true, name: true } },
        ownerMember: { select: { id: true, name: true } },
        members: { include: { member: { select: { id: true, name: true } } } },
      },
    })
    : [];

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const [personalTotal, personalBudget, insights] = await Promise.all([
    prisma.personalExpense.aggregate({
      where: { userId: req.user!.id, deletedAt: null, date: { gte: monthStart, lt: monthEnd } },
      _sum: { amountPaise: true },
    }),
    prisma.personalBudget.findUnique({ where: { userId_month: { userId: req.user!.id, month: monthKey } } }),
    getMemberInsights({ userId: req.user!.id, memberIds, now }),
  ]);
  const personalSpentPaise = Number(personalTotal._sum.amountPaise ?? 0);
  const personalBudgetPaise = personalBudget ? Number(personalBudget.amountPaise) : 0;

  const recentExpenses = allRecentExpenses
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 5);

  res.json({
    totalOwed: fromPaise(totalOwedPaise),
    totalOwe: fromPaise(totalOwePaise),
    netBalance: fromPaise(totalOwedPaise - totalOwePaise),
    totalOwedPaise,
    totalOwePaise,
    netBalancePaise: totalOwedPaise - totalOwePaise,
    groups,
    recentExpenses,
    pendingSettlements,
    upcomingSubscriptions: upcomingSubscriptions.map((subscription) => ({
      ...subscription,
      billingCycles: undefined,
    })),
    personalSummary: {
      month: monthKey,
      spentPaise: personalSpentPaise,
      spent: fromPaise(personalSpentPaise),
      budgetPaise: personalBudgetPaise,
      budget: fromPaise(personalBudgetPaise),
      utilizationPercent: personalBudgetPaise > 0
        ? Math.round((personalSpentPaise / personalBudgetPaise) * 1000) / 10
        : 0,
    },
    insights,
  });
}));

router.get('/ledger', authenticate, requireSuperAdmin, asyncHandler(async (req: Request, res: Response) => {
  const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? '100'), 10) || 100, 1), 500);
  const [transactions, auditLogs] = await Promise.all([
    prisma.financialTransaction.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        group: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    }),
  ]);

  res.json({
    transactions: transactions.map((transaction) => ({
      ...transaction,
      amountPaise: Number(transaction.amountPaise),
      amount: fromPaise(Number(transaction.amountPaise)),
    })),
    auditLogs,
  });
}));

router.get('/groups/:groupId/ledger', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: req.params.groupId, userId: req.user!.id } },
  });
  if (!membership || membership.status !== 'ACTIVE') throw ApiError.forbidden('Not a member of this group');
  const transactions = await prisma.financialTransaction.findMany({
    where: { groupId: req.params.groupId },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { creator: { select: { id: true, name: true } } },
  });
  res.json({
    transactions: transactions.map((transaction) => ({
      ...transaction,
      amountPaise: Number(transaction.amountPaise),
      amount: fromPaise(Number(transaction.amountPaise)),
    })),
  });
}));

export default router;
