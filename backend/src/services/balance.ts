import { prisma } from '../config/prisma';
import { Decimal } from '@prisma/client/runtime/library';
import { toDecimal, formatCurrency } from '../utils/currency';

export interface MemberBalance {
  memberId: string;
  memberName: string;
  memberEmail: string;
  upiHandle?: string | null;
  totalPaid: Decimal;
  totalOwed: Decimal;
  netBalance: Decimal;
}

export interface GroupBalanceSummary {
  groupId: string;
  groupName: string;
  totalExpenses: Decimal;
  memberBalances: MemberBalance[];
}

export async function calculateMemberBalance(groupId: string, memberId: string): Promise<Decimal> {
  const settlements = await prisma.settlement.findMany({
    where: {
      groupId,
      OR: [{ fromMemberId: memberId }, { toMemberId: memberId }],
      status: { not: 'COMPLETED' },
    },
  });

  let balance = new Decimal(0);
  for (const s of settlements) {
    if (s.toMemberId === memberId) balance = balance.add(s.amount);
    if (s.fromMemberId === memberId) balance = balance.sub(s.amount);
  }
  return balance;
}

export async function calculateGroupBalances(groupId: string): Promise<MemberBalance[]> {
  const members = await prisma.groupMember.findMany({
    where: { groupId, status: 'ACTIVE' },
    select: { id: true, name: true, email: true, upiHandle: true },
  });

  const settlements = await prisma.settlement.findMany({
    where: { groupId, status: { not: 'COMPLETED' } },
  });

  const balances = new Map<string, { paid: Decimal; owed: Decimal }>();

  for (const m of members) {
    balances.set(m.id, { paid: new Decimal(0), owed: new Decimal(0) });
  }

  for (const s of settlements) {
    const from = balances.get(s.fromMemberId);
    const to = balances.get(s.toMemberId);
    if (from) from.owed = from.owed.add(s.amount);
    if (to) to.paid = to.paid.add(s.amount);
  }

  return members.map((m) => {
    const b = balances.get(m.id)!;
    return {
      memberId: m.id,
      memberName: m.name,
      memberEmail: m.email,
      upiHandle: m.upiHandle ?? null,
      totalPaid: b.paid,
      totalOwed: b.owed,
      netBalance: b.paid.sub(b.owed),
    };
  });
}

export async function getGroupBalanceSummary(groupId: string): Promise<GroupBalanceSummary> {
  const group = await prisma.group.findUniqueOrThrow({ where: { id: groupId } });
  const memberBalances = await calculateGroupBalances(groupId);
  const totalExpenses = memberBalances.reduce((sum, m) => sum.add(m.totalPaid), new Decimal(0));

  return {
    groupId,
    groupName: group.name,
    totalExpenses,
    memberBalances,
  };
}

export async function getUserGlobalBalances(userId: string): Promise<{
  totalOwed: Decimal;
  totalOwe: Decimal;
  groupBalances: { groupId: string; groupName: string; balance: Decimal }[];
}> {
  const memberships = await prisma.groupMember.findMany({
    where: { userId, status: 'ACTIVE' },
    select: { id: true, groupId: true, group: { select: { name: true } } },
  });

  let totalOwed = new Decimal(0);
  let totalOwe = new Decimal(0);
  const groupBalances: { groupId: string; groupName: string; balance: Decimal }[] = [];

  for (const m of memberships) {
    const balance = await calculateMemberBalance(m.groupId, m.id);
    if (balance.greaterThan(0)) totalOwed = totalOwed.add(balance);
    else totalOwe = totalOwe.add(balance.abs());

    groupBalances.push({
      groupId: m.groupId,
      groupName: m.group.name,
      balance,
    });
  }

  return { totalOwed, totalOwe, groupBalances };
}

export async function recalculateExpenseSettlements(expenseId: string) {
  const expense = await prisma.expense.findUniqueOrThrow({
    where: { id: expenseId },
    include: { shares: true },
  });

  await prisma.settlement.deleteMany({
    where: { expenseId, status: { not: 'COMPLETED' } },
  });

  const unpaidShares = expense.shares.filter((s) => !s.paid);
  for (const share of unpaidShares) {
    await prisma.settlement.create({
      data: {
        groupId: expense.groupId,
        expenseId,
        fromMemberId: share.memberId,
        toMemberId: expense.paidById,
        amount: share.amount,
        status: 'PENDING',
        notes: `For "${expense.title}"`,
      },
    });
  }
}