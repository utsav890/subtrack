import { prisma } from '../config/prisma';
import { Decimal } from '@prisma/client/runtime/library';
import { fromPaise, toPaise } from '../utils/currency';
import {
  calculateExpenseObligations,
  calculateGroupFinancials,
  type EngineExpense,
  type EngineMember,
  type EnginePayment,
  type GroupFinancialResult,
} from './financialEngine';

export interface MemberBalance {
  memberId: string;
  memberName: string;
  memberEmail: string;
  memberStatus?: string;
  upiHandle?: string | null;
  totalPaid: Decimal;
  totalOwed: Decimal;
  netBalance: Decimal;
  totalContributedPaise: number;
  totalAllocatedPaise: number;
  totalPaidOutPaise: number;
  totalReceivedPaise: number;
  netBalancePaise: number;
}

export interface GroupBalanceSummary {
  groupId: string;
  groupName: string;
  totalExpenses: Decimal;
  totalOutstanding: Decimal;
  memberBalances: MemberBalance[];
  pairwiseBalances: Array<{ fromMemberId: string; toMemberId: string; amount: Decimal; amountPaise: number }>;
  smartTransfers: Array<{ fromMemberId: string; toMemberId: string; amount: Decimal; amountPaise: number }>;
  reconciliationDiffPaise: number;
}

export async function loadGroupFinancialResult(groupId: string): Promise<GroupFinancialResult> {
  const [group, members, expenses, payments] = await Promise.all([
    prisma.group.findUniqueOrThrow({
      where: { id: groupId },
      select: { id: true, name: true },
    }),
    prisma.groupMember.findMany({
      where: { groupId },
      select: { id: true, name: true, email: true, status: true, upiHandle: true },
      orderBy: { joinedAt: 'asc' },
    }),
    prisma.expense.findMany({
      where: { groupId, deletedAt: null, reversedAt: null },
      include: {
        shares: { select: { memberId: true, amount: true } },
        payers: { select: { memberId: true, amountPaise: true } },
      },
    }),
    prisma.payment.findMany({
      where: {
        status: 'CONFIRMED',
        settlement: {
          groupId,
          expenseId: { not: null },
          expense: { is: { deletedAt: null, reversedAt: null } },
        },
      },
      include: {
        settlement: { select: { expenseId: true, fromMemberId: true, toMemberId: true } },
      },
    }),
  ]);

  const engineMembers: EngineMember[] = members.map((member) => ({
    id: member.id,
    name: member.name,
    email: member.email,
    status: member.status,
    upiHandle: member.upiHandle,
  }));

  const engineExpenses: EngineExpense[] = expenses.map((expense) => ({
    id: expense.id,
    groupId: expense.groupId,
    amountPaise: toPaise(expense.amount),
    paidById: expense.paidById,
    payers: expense.payers.map((payer) => ({
      memberId: payer.memberId,
      amountPaise: Number(payer.amountPaise),
    })),
    shares: expense.shares.map((share) => ({
      memberId: share.memberId,
      amountPaise: toPaise(share.amount),
    })),
    deletedAt: expense.deletedAt,
    reversedAt: expense.reversedAt,
  }));

  const enginePayments: EnginePayment[] = payments
    .filter((payment) => payment.settlement.expenseId)
    .map((payment) => ({
      id: payment.id,
      expenseId: payment.settlement.expenseId as string,
      fromMemberId: payment.settlement.fromMemberId,
      toMemberId: payment.settlement.toMemberId,
      amountPaise: toPaise(payment.amount),
      status: payment.status,
    }));

  return calculateGroupFinancials({
    groupId: group.id,
    groupName: group.name,
    members: engineMembers,
    expenses: engineExpenses,
    payments: enginePayments,
  });
}

function mapMemberBalance(member: GroupFinancialResult['memberBalances'][number]): MemberBalance {
  return {
    memberId: member.memberId,
    memberName: member.memberName,
    memberEmail: member.memberEmail,
    memberStatus: member.memberStatus,
    upiHandle: member.upiHandle,
    totalPaid: fromPaise(member.totalContributedPaise),
    totalOwed: fromPaise(member.totalAllocatedPaise),
    netBalance: fromPaise(member.netBalancePaise),
    totalContributedPaise: member.totalContributedPaise,
    totalAllocatedPaise: member.totalAllocatedPaise,
    totalPaidOutPaise: member.totalPaidOutPaise,
    totalReceivedPaise: member.totalReceivedPaise,
    netBalancePaise: member.netBalancePaise,
  };
}

export async function calculateMemberBalance(groupId: string, memberId: string): Promise<Decimal> {
  const result = await loadGroupFinancialResult(groupId);
  const member = result.memberBalances.find((item) => item.memberId === memberId);
  return fromPaise(member?.netBalancePaise ?? 0);
}

export async function calculateGroupBalances(groupId: string): Promise<MemberBalance[]> {
  const result = await loadGroupFinancialResult(groupId);
  return result.memberBalances.map(mapMemberBalance);
}

export async function getGroupBalanceSummary(groupId: string): Promise<GroupBalanceSummary> {
  const result = await loadGroupFinancialResult(groupId);
  return {
    groupId: result.groupId,
    groupName: result.groupName,
    totalExpenses: fromPaise(result.totalExpensesPaise),
    totalOutstanding: fromPaise(result.totalOutstandingPaise),
    memberBalances: result.memberBalances.map(mapMemberBalance),
    pairwiseBalances: result.pairwiseBalances.map((pair) => ({
      ...pair,
      amount: fromPaise(pair.amountPaise),
    })),
    smartTransfers: result.smartTransfers.map((transfer) => ({
      ...transfer,
      amount: fromPaise(transfer.amountPaise),
    })),
    reconciliationDiffPaise: result.reconciliationDiffPaise,
  };
}

export async function getUserGlobalBalances(userId: string): Promise<{
  totalOwed: Decimal;
  totalOwe: Decimal;
  netBalance: Decimal;
  groupBalances: { groupId: string; groupName: string; balance: Decimal; balancePaise: number }[];
}> {
  const memberships = await prisma.groupMember.findMany({
    where: { userId, status: 'ACTIVE', group: { isTrip: false } },
    select: { id: true, groupId: true, group: { select: { name: true } } },
  });

  let totalOwedPaise = 0;
  let totalOwePaise = 0;
  const groupBalances: { groupId: string; groupName: string; balance: Decimal; balancePaise: number }[] = [];

  const groupResults = await Promise.all(
    memberships.map(async (membership) => {
      try {
        return { membership, result: await loadGroupFinancialResult(membership.groupId) };
      } catch (error) {
        console.error(
          `Financial calculation failed for group ${membership.groupId}:`,
          error,
        );
        return {
          membership,
          result: {
            memberBalances: [],
            pairwiseBalances: [],
            smartTransfers: [],
            totalExpenses: 0,
            totalOutstanding: 0,
            reconciliationDiffPaise: 0,
          },
        };
      }
    })
  );

  for (const { membership, result } of groupResults) {
    const myBalance = result.memberBalances.find(
      (member) => member.memberId === membership.id,
    );
    const balancePaise = myBalance?.netBalancePaise ?? 0;
    if (balancePaise > 0) totalOwedPaise += balancePaise;
    else totalOwePaise += Math.abs(balancePaise);
    groupBalances.push({
      groupId: membership.groupId,
      groupName: membership.group.name,
      balance: fromPaise(balancePaise),
      balancePaise,
    });
  }

  return {
    totalOwed: fromPaise(totalOwedPaise),
    totalOwe: fromPaise(totalOwePaise),
    netBalance: fromPaise(totalOwedPaise - totalOwePaise),
    groupBalances,
  };
}

/**
 * Synchronize open settlement rows for an expense after creation or correction.
 * Paid/completed settlement history is never overwritten or removed.
 * Pending rows without payments are safe to replace with the new obligation.
 */
export async function recalculateExpenseSettlements(expenseId: string, tx?: any) {
  const db = tx || prisma;
  const expense = await db.expense.findUniqueOrThrow({
    where: { id: expenseId },
    include: {
      shares: { select: { memberId: true, amount: true } },
      payers: { select: { memberId: true, amountPaise: true } },
      settlements: { include: { payments: { select: { status: true, amount: true } } } },
    },
  });

  const obligation = calculateExpenseObligations({
    id: expense.id,
    groupId: expense.groupId,
    amountPaise: toPaise(expense.amount),
    paidById: expense.paidById,
    payers: expense.payers.map((payer: any) => ({
      memberId: payer.memberId,
      amountPaise: Number(payer.amountPaise),
    })),
    shares: expense.shares.map((share: any) => ({
      memberId: share.memberId,
      amountPaise: toPaise(share.amount),
    })),
  });

  const preserved = expense.settlements.filter(
    (settlement: any) => settlement.status === 'COMPLETED' || settlement.payments.length > 0,
  );

  await db.settlement.deleteMany({
    where: {
      expenseId,
      status: 'PENDING',
      payments: { none: {} },
    },
  });

  const preservedPairs = new Set(
    preserved.map((settlement: any) => `${settlement.fromMemberId}>${settlement.toMemberId}`),
  );

  for (const pair of obligation.pairwise) {
    const key = `${pair.fromMemberId}>${pair.toMemberId}`;
    if (preservedPairs.has(key)) continue;
    await db.settlement.create({
      data: {
        groupId: expense.groupId,
        expenseId: expense.id,
        fromMemberId: pair.fromMemberId,
        toMemberId: pair.toMemberId,
        amount: fromPaise(pair.amountPaise),
        status: 'PENDING',
        notes: `For "${expense.title}"`,
      },
    });
  }
}
