import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireSuperAdmin, requireGroupMember, requireGroupAdmin } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware';
import { ApiError } from '../utils/errors';
import { logActivity } from '../services/activity';
import { createNotification } from '../services/notifications';
import { calculateGroupBalances, getGroupBalanceSummary } from '../services/balance';

const router = Router();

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
    userId: z.string(),
    name: z.string().min(1).max(100),
    email: z.string().email(),
    upiHandle: z.string().optional(),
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
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { members: true, expenses: true } },
        members: { where: { status: 'ACTIVE' }, select: { id: true, name: true, email: true, upiHandle: true, role: true } },
      },
    });
    return res.json({ groups });
  }

  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user!.id, status: 'ACTIVE' },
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

  const balances = await getGroupBalanceSummary(group.id);

  const recentExpenses = await prisma.expense.findMany({
    where: { groupId: group.id },
    orderBy: { date: 'desc' },
    take: 5,
    include: { paidBy: { select: { name: true } } },
  });

  res.json({
    group: {
      ...group,
      memberCount: group._count.members,
      expenseCount: group._count.expenses,
    },
    balances: balances.memberBalances,
    recentExpenses,
  });
}));

router.get('/:groupId/members', authenticate, requireGroupMember(), asyncHandler(async (req: Request, res: Response) => {
  const members = await prisma.groupMember.findMany({
    where: { groupId: req.params.groupId, status: 'ACTIVE' },
    select: { id: true, userId: true, name: true, email: true, avatarUrl: true, role: true, upiHandle: true, joinedAt: true },
    orderBy: { joinedAt: 'asc' },
  });
  res.json({ members });
}));

router.post('/', authenticate, requireSuperAdmin, validate(createGroupSchema), asyncHandler(async (req: Request, res: Response) => {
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
    await createNotification({
      userId: memberId,
      title: `Added to group: ${group.name}`,
      body: `You've been added to "${group.name}"`,
      type: 'INFO',
      relatedId: group.id,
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

router.post('/:groupId/members', authenticate, requireSuperAdmin, validate(addMemberSchema), asyncHandler(async (req: Request, res: Response) => {
  const { userId, name, email, upiHandle } = req.body;
  const groupId = req.params.groupId;

  const existing = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
  if (existing) {
    if (existing.status === 'ACTIVE') throw ApiError.conflict('User already a member');
    await prisma.groupMember.update({ where: { id: existing.id }, data: { status: 'ACTIVE', joinedAt: new Date() } });
    return res.json({ member: existing });
  }

  const member = await prisma.groupMember.create({
    data: { groupId, userId, name, email, upiHandle, role: 'MEMBER', status: 'ACTIVE' },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'added member',
    target: `${member.name} to group`,
    category: 'MEMBER',
    groupId,
  });

  await createNotification({
    userId: userId,
    title: `Added to group`,
    body: `You've been added to a new group`,
    type: 'INFO',
    relatedId: groupId,
  });

  res.status(201).json({ member });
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
    relatedId: groupId,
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

router.get('/:groupId/activity', authenticate, requireGroupMember(), asyncHandler(async (req: Request, res: Response) => {
  const activities = await prisma.activity.findMany({
    where: { groupId: req.params.groupId },
    orderBy: { timestamp: 'desc' },
    take: 50,
  });
  res.json({ activities });
}));

export default router;