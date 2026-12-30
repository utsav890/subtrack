import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { GroupMember } from '@prisma/client';
import { prisma } from '../config/prisma';
import { authenticate, requireSuperAdmin, requireGroupMember } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware';
import { ApiError } from '../utils/errors';
import { logActivity } from '../services/activity';
import { createNotification, getActiveGroupRecipients, notifyGroupAdded, notifyMemberJoined } from '../services/notifications';
import { calculateMemberBalance, getGroupBalanceSummary } from '../services/balance';
import { loadNettedSettlements } from '../services/settlementNetting';

const router = Router();

function requireLocalGroupAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.groupRole !== 'ADMIN') {
    return res.status(403).json({ error: 'Group admin access required' });
  }
  next();
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

const createGroupSchema = z.object({
  body: z.object({
    name: z.string().min(1).max(100),
    description: z.string().max(500).optional(),
    memberIds: z.array(z.string()).optional(),
  }),
});

const updateGroupSchema = z.object({
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    description: z.string().max(500).optional(),
  }),
  params: z.object({ groupId: z.string() }),
});

const addMemberSchema = z.object({
  body: z.object({
    email: z.string().trim().toLowerCase().email().max(254),
  }),
  params: z.object({ groupId: z.string() }),
});

const updateMemberRoleSchema = z.object({
  body: z.object({ role: z.enum(['ADMIN', 'MEMBER']) }),
  params: z.object({ groupId: z.string(), memberId: z.string() }),
});

router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const isSuperAdmin = req.user!.role === 'SUPER_ADMIN';

  if (isSuperAdmin) {
    const groups = await prisma.group.findMany({
      where: { isTrip: false },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { members: true, expenses: true } },
        members: { where: { status: 'ACTIVE' }, select: { id: true, name: true, email: true, upiHandle: true, role: true } },
      },
    });
    return res.json({ groups });
  }

  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user!.id, status: 'ACTIVE', group: { isTrip: false } },
    include: {
      group: {
        include: {
          _count: { select: { members: { where: { status: 'ACTIVE' } }, expenses: true } },
        },
      },
    },
  });

  const groups = memberships.map((m) => ({
    ...m.group,
    myRole: m.role,
    memberCount: m.group._count.members,
    expenseCount: m.group._count.expenses,
  }));

  res.json({ groups });
}));

router.get('/:groupId', authenticate, requireGroupMember(), asyncHandler(async (req: Request, res: Response) => {
  const group = await prisma.group.findUniqueOrThrow({
    where: { id: req.params.groupId },
    include: {
      members: {
        where: { status: 'ACTIVE' },
        select: { id: true, userId: true, name: true, email: true, avatarUrl: true, role: true, upiHandle: true, joinedAt: true },
      },
      _count: { select: { expenses: true, members: { where: { status: 'ACTIVE' } } } },
    },
  });

  let balances;
  try {
    balances = await getGroupBalanceSummary(group.id);
  } catch (error) {
    // Financial calculation errors should not block viewing the group.
    console.error(`Financial calculation failed for group ${group.id}:`, error);
    balances = {
      memberBalances: [],
      pairwiseBalances: [],
      smartTransfers: [],
      totalExpenses: 0,
      totalOutstanding: 0,
      reconciliationDiffPaise: 0,
    };
  }

  let recentExpenses: any[] = [];
  try {
    recentExpenses = await prisma.expense.findMany({
      where: { groupId: group.id, deletedAt: null, reversedAt: null },
      orderBy: { date: 'desc' },
      take: 5,
      include: { paidBy: { select: { name: true } } },
    });
  } catch (error) {
    console.error(`Recent expenses failed for group ${group.id}:`, error);
  }

  const nettedSettlements = await loadNettedSettlements({ groupIds: [group.id] }).catch(() => []);

  res.json({
    group: {
      ...group,
      memberCount: group._count.members,
      expenseCount: group._count.expenses,
    },
    currentMember: req.user!.groupMember ?? null,
    balances: balances.memberBalances,
    pairwiseBalances: balances.pairwiseBalances,
    smartTransfers: balances.smartTransfers,
    nettedSettlements,
    totalExpenses: balances.totalExpenses,
    totalOutstanding: balances.totalOutstanding,
    recentExpenses,
  });
}));

router.get('/:groupId/members', authenticate, requireGroupMember(), asyncHandler(async (req: Request, res: Response) => {
  const members = await prisma.groupMember.findMany({
    where: { groupId: req.params.groupId, status: 'ACTIVE' },
    select: { id: true, groupId: true, userId: true, name: true, email: true, avatarUrl: true, role: true, status: true, upiHandle: true, joinedAt: true },
    orderBy: { joinedAt: 'asc' },
  });
  res.json({ members });
}));

router.post('/', authenticate, validate(createGroupSchema), asyncHandler(async (req: Request, res: Response) => {
  const { name, description, memberIds = [] } = req.body;

  if (memberIds.length > 0) {
    const users = await prisma.user.findMany({ where: { id: { in: memberIds } } });
    if (users.length !== memberIds.length) {
      throw ApiError.badRequest('Some user IDs not found');
    }
  }

  const group = await prisma.group.create({
    data: {
      name,
      description,
      ownerId: req.user!.id,
      members: {
        create: [
          { userId: req.user!.id, name: req.user!.name, email: req.user!.email, role: 'ADMIN', status: 'ACTIVE' },
          ...memberIds.map((userId: string) => ({
            userId,
            name: '',
            email: '',
            role: 'MEMBER',
            status: 'ACTIVE',
          })),
        ],
      },
    },
    include: { members: true },
  });

  if (memberIds.length > 0) {
    const users = await prisma.user.findMany({ where: { id: { in: memberIds } } });
    for (const user of users) {
      await prisma.groupMember.updateMany({
        where: { groupId: group.id, userId: user.id },
        data: { name: user.name, email: user.email },
      });
    }
  }

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'created group',
    target: group.name,
    category: 'GROUP',
    groupId: group.id,
  });

  for (const memberId of memberIds) {
    await notifyGroupAdded({
      userId: memberId,
      groupId: group.id,
      groupName: group.name,
      inviterName: req.user!.name,
    });
  }

  res.status(201).json({ group });
}));

router.patch('/:groupId', authenticate, requireSuperAdmin, validate(updateGroupSchema), asyncHandler(async (req: Request, res: Response) => {
  const { name, description } = req.body;

  const group = await prisma.group.update({
    where: { id: req.params.groupId },
    data: { name, description },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'updated group',
    target: group.name,
    category: 'GROUP',
    groupId: group.id,
  });

  res.json({ group });
}));

router.delete('/:groupId', authenticate, requireSuperAdmin, asyncHandler(async (req: Request, res: Response) => {
  const group = await prisma.group.findUniqueOrThrow({ where: { id: req.params.groupId } });
  const [expenseCount, settlementCount] = await Promise.all([
    prisma.expense.count({ where: { groupId: group.id } }),
    prisma.settlement.count({ where: { groupId: group.id } }),
  ]);
  if (expenseCount > 0 || settlementCount > 0) {
    throw ApiError.conflict('This group has financial history and cannot be deleted.');
  }

  await prisma.group.delete({ where: { id: group.id } });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'deleted group',
    target: group.name,
    category: 'GROUP',
  });

  res.json({ success: true });
}));

router.post('/:groupId/members', authenticate, requireGroupMember(), requireLocalGroupAdmin, validate(addMemberSchema), asyncHandler(async (req: Request, res: Response) => {
  const { email } = req.body;
  const groupId = req.params.groupId;
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true, name: true, email: true, avatarUrl: true },
  });
  if (!user) throw ApiError.notFound('No SubTrack account found with that email');

  // Prevent adding yourself to a group (you must already be a member to call this endpoint).
  if (user.id === req.user!.id) {
    throw ApiError.badRequest('You are already a member of this group');
  }

  const group = await prisma.group.findUniqueOrThrow({
    where: { id: groupId },
    select: { name: true },
  });
  const existing = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: user.id } },
  });
  if (existing?.status === 'ACTIVE') {
    throw ApiError.conflict('This account is already a member of the group');
  }

  let member: GroupMember;
  if (existing) {
    if (existing.status !== 'INACTIVE') {
      throw ApiError.conflict('This account already has a membership in the group');
    }

    const reactivated = await prisma.groupMember.updateMany({
      where: { id: existing.id, status: 'INACTIVE' },
      data: {
        status: 'ACTIVE',
        joinedAt: new Date(),
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
      },
    });
    if (reactivated.count === 0) {
      throw ApiError.conflict('This account is already a member of the group');
    }
    member = await prisma.groupMember.findUniqueOrThrow({ where: { id: existing.id } });
  } else {
    try {
      member = await prisma.groupMember.create({
        data: {
          groupId,
          userId: user.id,
          name: user.name,
          email: user.email,
          avatarUrl: user.avatarUrl,
          role: 'MEMBER',
          status: 'ACTIVE',
        },
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw ApiError.conflict('This account is already a member of the group');
      }
      throw error;
    }
  }

  // Side effects: best-effort — must not fail the member-add response.
  try {
    await logActivity({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'added member',
      target: `${member.name} to ${group.name}`,
      category: 'MEMBER',
      groupId,
    });
  } catch (error) {
    console.error('Failed to log activity for added member:', error);
  }

  try {
    await notifyGroupAdded({
      userId: user.id,
      groupId,
      groupName: group.name,
      inviterName: req.user!.name,
    });
    const recipients = (await getActiveGroupRecipients(groupId, user.id)).filter(
      (recipientId) => recipientId !== req.user!.id,
    );
    await notifyMemberJoined({
      groupId,
      groupName: group.name,
      memberId: member.id,
      memberName: member.name,
      recipientUserIds: recipients,
    });
  } catch (error) {
    console.error('Failed to create notification for added member:', error);
  }

  res.status(existing ? 200 : 201).json({ member });
}));

router.delete('/:groupId/members/me', authenticate, requireGroupMember(), asyncHandler(async (req: Request, res: Response) => {
  const member = req.user!.groupMember!;
  const group = await prisma.group.findUniqueOrThrow({ where: { id: member.groupId }, select: { name: true, ownerId: true } });
  if (group.ownerId === req.user!.id) {
    throw ApiError.badRequest('The group owner cannot leave the group');
  }
  const balance = await calculateMemberBalance(member.groupId, member.id);
  if (!balance.isZero()) {
    throw ApiError.conflict('Settle your balance before leaving the group');
  }
  await prisma.groupMember.update({ where: { id: member.id }, data: { status: 'INACTIVE' } });
  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'left group',
    target: group.name,
    category: 'MEMBER',
    groupId: member.groupId,
  });
  res.json({ success: true });
}));

router.delete('/:groupId/members/:memberId', authenticate, requireSuperAdmin, asyncHandler(async (req: Request, res: Response) => {
  const { groupId, memberId } = req.params;

  const member = await prisma.groupMember.findUniqueOrThrow({ where: { id: memberId } });
  if (member.groupId !== groupId) throw ApiError.badRequest('Member not in this group');

  const user = await prisma.user.findUnique({ where: { id: member.userId } });
  if (user?.role === 'SUPER_ADMIN') throw ApiError.forbidden('Cannot remove Super Admin');

  await prisma.groupMember.update({ where: { id: memberId }, data: { status: 'INACTIVE' } });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'removed member',
    target: `${member.name} from group`,
    category: 'MEMBER',
    groupId,
  });

  await createNotification({
    userId: member.userId,
    title: `Removed from group`,
    body: `You've been removed from a group`,
    type: 'INFO',
    eventType: 'member_removed',
    relatedId: groupId,
    groupId,
    dedupeKey: `member-removed:${groupId}:${member.id}:${member.userId}`,
  });

  res.json({ success: true });
}));

router.patch('/:groupId/members/:memberId', authenticate, requireSuperAdmin, validate(updateMemberRoleSchema), asyncHandler(async (req: Request, res: Response) => {
  const { groupId, memberId } = req.params;
  const { role } = req.body;

  const member = await prisma.groupMember.findUniqueOrThrow({ where: { id: memberId } });
  if (member.groupId !== groupId) throw ApiError.badRequest('Member not in this group');

  const user = await prisma.user.findUnique({ where: { id: member.userId } });
  if (user?.role === 'SUPER_ADMIN') throw ApiError.forbidden('Cannot change Super Admin role');

  const updated = await prisma.groupMember.update({
    where: { id: memberId },
    data: { role },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'changed member role',
    target: `${member.name} to ${role}`,
    category: 'MEMBER',
    groupId,
  });

  res.json({ member: updated });
}));

router.get('/:groupId/balances', authenticate, requireGroupMember(), asyncHandler(async (req: Request, res: Response) => {
  const summary = await getGroupBalanceSummary(req.params.groupId);
  res.json(summary);
}));

router.get('/:groupId/settlement-plan', authenticate, requireGroupMember(), asyncHandler(async (req: Request, res: Response) => {
  const summary = await getGroupBalanceSummary(req.params.groupId);
  res.json({
    groupId: summary.groupId,
    groupName: summary.groupName,
    transfers: summary.smartTransfers,
    pairwiseBalances: summary.pairwiseBalances,
    memberBalances: summary.memberBalances,
  });
}));


router.get('/:groupId/activity', authenticate, requireGroupMember(), asyncHandler(async (req: Request, res: Response) => {
  const activities = await prisma.activity.findMany({
    where: { groupId: req.params.groupId },
    orderBy: { timestamp: 'desc' },
    take: 50,
  });
  res.json({ activities });
}));

export default router;