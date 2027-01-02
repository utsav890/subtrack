import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { deleteGroupCascade } from '../services/groupDeletion';
import { Decimal } from '@prisma/client/runtime/library';
import { authenticate, requireSuperAdmin } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware';
import { ApiError } from '../utils/errors';
import { formatCurrency, fromPaise, toPaise } from '../utils/currency';
import { loadGroupFinancialResult } from '../services/balance';
import { getMaintenanceState, setMaintenanceState } from '../services/maintenance';
import { loadNettedSettlements } from '../services/settlementNetting';
import { logActivity } from '../services/activity';
import { logAudit } from '../services/audit';
import { recordTransaction } from '../services/ledger';
import { getAdminDailyAnalytics, getAdminMonthlyAnalytics } from '../services/dashboardAnalytics';
import { sumValidGroupExpenseAmounts } from '../utils/groupExpenses';

const feedbackUpdateSchema = z.object({
  params: z.object({
    id: z.string(),
  }),
  body: z.object({
    status: z.enum(['open', 'in-progress', 'resolved', 'declined']).optional(),
    priority: z.enum(['low', 'medium', 'high']).optional(),
    adminNotes: z.string().optional(),
  }),
});

const router = Router();

// Runs an async fn over `array` with bounded concurrency so independent
// per-group calculations (e.g. dashboard roll-ups) don't overwhelm the
// database with one sequential round-trip per group nor with unbounded
// parallelism on very large super-admin listings.
function chunk<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) chunks.push(array.slice(i, i + size));
  return chunks;
}

async function mapConcurrent<T, U>(
  array: T[],
  size: number,
  fn: (item: T) => Promise<U>
): Promise<U[]> {
  const results: U[] = [];
  for (const batch of chunk(array, size)) {
    results.push(...(await Promise.all(batch.map(fn))));
  }
  return results;
}

const DASHBOARD_GROUP_CONCURRENCY = 8;

function boundedLimit(value: unknown, def = 50, max = 200): number {
  const parsed = parseInt(String(value ?? ''), 10);
  return Number.isNaN(parsed) || parsed < 1 ? def : Math.min(parsed, max);
}
function boundedOffset(value: unknown): number {
  const parsed = parseInt(String(value ?? ''), 10);
  return Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
}

// All routes require Super Admin
router.use(authenticate);
router.use((req, res, next) => {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Super Admin access required' });
  }
  next();
});

// GET /admin/health - Authorized health check used by the admin dashboard.
// Requires Super Admin (the router-level guard above runs first).
router.get('/health', asyncHandler(async (_req: Request, res: Response) => {
  const timestamp = new Date().toISOString();
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected', timestamp });
  } catch (error) {
    console.error('Admin health check database error:', error);
    res.json({ status: 'degraded', database: 'unavailable', timestamp });
  }
}));

// GET /admin/dashboard - Admin dashboard stats
router.get('/dashboard', async (req: Request, res: Response) => {
  try {
    const [
      totalUsers,
      totalGroups,
      totalExpenses,
      totalAmountResult,
      pendingSettlements,
      completedSettlements,
      activeUsers,
      activeGroups,
      totalSubscriptions,
      activeSubscriptions,
      pendingBillingCycles,
      recentUsers,
      recentExpenses,
      groups,
      confirmedPaymentResult,
      pendingFeedback,
      suspendedUsers,
      recentSettlements,
      analytics,
      analyticsDaily,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.group.count({ where: { isTrip: false } }),
      prisma.expense.count({ where: { deletedAt: null, reversedAt: null, group: { isTrip: false } } }),
      prisma.expense.aggregate({ where: { deletedAt: null, reversedAt: null, group: { isTrip: false } }, _sum: { amount: true } }),
      prisma.settlement.count({ where: { status: { not: 'COMPLETED' }, group: { isTrip: false } } }),
      prisma.settlement.count({ where: { status: 'COMPLETED', group: { isTrip: false } } }),
      prisma.user.count({ where: { groupMembers: { some: { status: 'ACTIVE' } } } }),
      prisma.group.count({ where: { members: { some: { status: 'ACTIVE' } }, isTrip: false } }),
      prisma.subscription.count(),
      prisma.subscription.count({ where: { isActive: true } }),
      prisma.billingCycle.count({ where: { status: 'PENDING' } }),
      prisma.user.findMany({ take: 5, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, email: true, createdAt: true, role: true } }),
      prisma.expense.findMany({ where: { deletedAt: null, reversedAt: null, group: { isTrip: false } }, take: 5, orderBy: { createdAt: 'desc' }, include: { group: { select: { name: true } }, paidBy: { select: { name: true } } } }),
      prisma.group.findMany({ where: { isTrip: false }, select: { id: true } }),
      prisma.payment.aggregate({ where: { status: 'CONFIRMED' }, _sum: { amount: true } }),
      prisma.feedback.count({ where: { status: { in: ['open', 'in-progress'] } } }),
      prisma.user.count({
        where: {
          role: { not: 'SUPER_ADMIN' },
          groupMembers: { some: { status: 'INACTIVE' }, none: { status: 'ACTIVE' } },
        },
      }),
      prisma.settlement.findMany({
        where: { group: { isTrip: false } },
        take: 5,
        orderBy: { createdAt: 'desc' },
        include: {
          group: { select: { name: true } },
          expense: { select: { title: true } },
          fromMember: { select: { name: true } },
          toMember: { select: { name: true } },
        },
      }),
      getAdminMonthlyAnalytics(req.query.months),
      getAdminDailyAnalytics(req.query.days),
    ]);

    const groupResults = await mapConcurrent(
      groups,
      DASHBOARD_GROUP_CONCURRENCY,
      (group) => loadGroupFinancialResult(group.id)
    );
    let totalOutstandingPaise = 0;
    for (const result of groupResults) {
      totalOutstandingPaise += result.totalOutstandingPaise;
    }

    const totalAmount = totalAmountResult._sum.amount ? totalAmountResult._sum.amount.toNumber() : 0;
    // Settlement volume counts CONFIRMED payments only. Pending, awaiting,
    // rejected, partial and reversed rows never count.
    const settlementVolume = confirmedPaymentResult._sum.amount ? confirmedPaymentResult._sum.amount.toNumber() : 0;
    const confirmedPaymentVolume = settlementVolume;

    const nettedSettlements = await loadNettedSettlements({});
    const pendingNettedCount = nettedSettlements.length;

    res.json({
      stats: {
        totalUsers,
        activeUsers,
        totalGroups,
        activeGroups,
        totalExpenses,
        totalAmount,
        totalOutstanding: fromPaise(totalOutstandingPaise),
        totalOutstandingPaise,
        settlementVolume,
        confirmedPaymentVolume,
        pendingSettlements: pendingNettedCount,
        rawPendingSettlements: pendingSettlements,
        completedSettlements,
        totalSubscriptions,
        activeSubscriptions,
        pendingBillingCycles,
        pendingFeedback,
        suspendedUsers,
      },
      nettedSettlements,
      analytics,
      analyticsDaily,
      recentUsers,
      recentExpenses: recentExpenses.map((e) => ({
        ...e,
        amount: e.amount.toNumber(),
      })),
      recentSettlements: recentSettlements.map((s) => ({
        id: s.id,
        expenseTitle: s.expense?.title ?? 'Settlement',
        fromMemberName: s.fromMember?.name ?? 'Unknown',
        toMemberName: s.toMember?.name ?? 'Unknown',
        amount: s.amount.toNumber(),
        date: s.createdAt,
        groupName: s.group?.name ?? 'Unknown',
        status: String(s.status ?? 'PENDING').toLowerCase(),
      })),
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

// GET /admin/users - List all users with pagination
router.get('/users', async (req: Request, res: Response) => {
  try {
    const { limit = '50', offset = '0', search, role, status } = req.query;

    const where: any = {};
    if (search) {
      where.OR = [{ name: { contains: search as string } }, { email: { contains: search as string } }];
    }
    if (role) where.role = role;
    if (status === 'active') where.groupMembers = { some: { status: 'ACTIVE' } };
    if (status === 'inactive') where.groupMembers = { none: { status: 'ACTIVE' } };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: boundedLimit(limit),
        skip: boundedOffset(offset),
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          avatarUrl: true,
          emailVerified: true,
          createdAt: true,
          _count: { select: { groupMembers: { where: { status: 'ACTIVE' } } } },
          groupMembers: { select: { status: true } },
        },
      }),
      prisma.user.count({ where }),
    ]);

    res.json({
      users: users.map(({ groupMembers, ...user }) => ({
        ...user,
        status: user.role === 'SUPER_ADMIN'
          ? 'active'
          : groupMembers.length > 0 && groupMembers.every((member) => member.status === 'INACTIVE')
            ? 'inactive'
            : 'active',
      })),
      total,
    });
  } catch (error) {
    console.error('Users list error:', error);
    res.status(500).json({ error: 'Failed to load users' });
  }
});

// GET /admin/users/:userId - Get user details
router.get('/users/:userId', async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId;
    const [user, expensesPaid, settlements, lastActivity] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          avatarUrl: true,
          emailVerified: true,
          createdAt: true,
          updatedAt: true,
          groupMembers: {
            where: { status: 'ACTIVE' },
            include: { group: { select: { id: true, name: true } } },
          },
          paymentProfile: true,
          _count: { select: { groupMembers: true, createdExpenses: true } },
        },
      }),
      // Read-only activity counts for the admin user details drawer.
      prisma.expense.count({
        where: {
          deletedAt: null,
          reversedAt: null,
          paidBy: { userId },
        },
      }),
      prisma.settlement.findMany({
        where: {
          OR: [
            { fromMember: { userId } },
            { toMember: { userId } },
          ],
        },
        select: { status: true },
      }),
      prisma.activity.findFirst({
        where: { actorId: userId },
        orderBy: { timestamp: 'desc' },
        select: { timestamp: true, action: true, target: true },
      }),
    ]);

    const totalMemberships = user._count.groupMembers;
    const activeMemberships = user.groupMembers.length;
    const status =
      user.role === 'SUPER_ADMIN' || totalMemberships === 0 || activeMemberships > 0
        ? 'active'
        : 'inactive';

    res.json({
      user: { ...user, status },
      activity: {
        expensesCreated: user._count.createdExpenses,
        expensesPaid,
        settlementsTotal: settlements.length,
        settlementsCompleted: settlements.filter((s) => s.status === 'COMPLETED').length,
        lastActivity: lastActivity
          ? {
              timestamp: lastActivity.timestamp,
              action: lastActivity.action,
              target: lastActivity.target,
            }
          : null,
      },
    });
  } catch (error) {
    console.error('User detail error:', error);
    res.status(500).json({ error: 'Failed to load user' });
  }
});

// POST /admin/users/:userId/suspend
router.post('/users/:userId/suspend', async (req: Request, res: Response) => {
  try {
    const targetUser = await prisma.user.findUniqueOrThrow({ where: { id: req.params.userId } });

    if (targetUser.role === 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Cannot suspend Super Admin' });
    }

    await prisma.groupMember.updateMany({
      where: { userId: targetUser.id },
      data: { status: 'INACTIVE' },
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Suspend user error:', error);
    res.status(500).json({ error: 'Failed to suspend user' });
  }
});

// POST /admin/users/:userId/activate
router.post('/users/:userId/activate', async (req: Request, res: Response) => {
  try {
    await prisma.groupMember.updateMany({
      where: { userId: req.params.userId, status: 'INACTIVE' },
      data: { status: 'ACTIVE' },
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Activate user error:', error);
    res.status(500).json({ error: 'Failed to activate user' });
  }
});

// GET /admin/groups - List all groups
router.get('/groups', async (req: Request, res: Response) => {
  try {
    const { limit = '50', offset = '0', search } = req.query;

    const where: any = { isTrip: false, ...(search ? { name: { contains: search as string } } : {}) };

    const [groups, total] = await Promise.all([
      prisma.group.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: parseInt(limit as string),
        skip: parseInt(offset as string),
        include: {
          owner: { select: { id: true, name: true, email: true } },
          _count: { select: { members: { where: { status: 'ACTIVE' } }, expenses: { where: { deletedAt: null, reversedAt: null } } } },
          expenses: {
            where: { deletedAt: null, reversedAt: null },
            select: { amount: true },
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      prisma.group.count({ where }),
    ]);

    res.json({
      groups: groups.map((group) => ({
        ...group,
        totalAmount: sumValidGroupExpenseAmounts(group.expenses),
      })),
      total,
    });
  } catch (error) {
    console.error('Groups list error:', error);
    res.status(500).json({ error: 'Failed to load groups' });
  }
});

// GET /admin/groups/:groupId - Get group details
router.get('/groups/:groupId', async (req: Request, res: Response) => {
  try {
    const group = await prisma.group.findUniqueOrThrow({
      where: { id: req.params.groupId },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        members: {
          where: { status: 'ACTIVE' },
          include: { user: { select: { id: true, name: true, email: true } } },
        },
        _count: { select: { expenses: { where: { deletedAt: null, reversedAt: null } }, settlements: true } },
      },
    });

    res.json({ group });
  } catch (error) {
    console.error('Group detail error:', error);
    res.status(500).json({ error: 'Failed to load group' });
  }
});

// POST /admin/groups - Create group
router.post('/groups', async (req: Request, res: Response) => {
  try {
    const { name, description, ownerId, memberIds = [] } = req.body;

    if (!ownerId) {
      return res.status(400).json({ error: 'ownerId required' });
    }
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: ownerId } });
    if (owner.role !== 'SUPER_ADMIN') {
      return res.status(400).json({ error: 'Owner must be Super Admin' });
    }

    const group = await prisma.group.create({
      data: {
        name,
        description,
        ownerId,
        members: {
          create: [
            { userId: ownerId, name: owner.name, email: owner.email, role: 'ADMIN', status: 'ACTIVE' },
            ...memberIds.map((uid: string) => ({ userId: uid, name: '', email: '', role: 'MEMBER', status: 'ACTIVE' })),
          ],
        },
      },
      include: { members: { include: { user: true } } },
    });

    // Update member details
    if (memberIds.length > 0) {
      const users = await prisma.user.findMany({ where: { id: { in: memberIds } } });
      for (const user of users) {
        await prisma.groupMember.updateMany({
          where: { groupId: group.id, userId: user.id },
          data: { name: user.name, email: user.email },
        });
      }
    }

    res.status(201).json({ group });
  } catch (error) {
    console.error('Create group error:', error);
    res.status(500).json({ error: 'Failed to create group' });
  }
});

// PATCH /admin/groups/:groupId
router.patch('/groups/:groupId', async (req: Request, res: Response) => {
  try {
    const { name, description } = req.body;
    const group = await prisma.group.update({
      where: { id: req.params.groupId },
      data: { name, description },
    });
    res.json({ group });
  } catch (error) {
    console.error('Update group error:', error);
    res.status(500).json({ error: 'Failed to update group' });
  }
});

// DELETE /admin/groups/:groupId
router.delete('/groups/:groupId', async (req: Request, res: Response) => {
  try {
    await deleteGroupCascade(req.params.groupId);
    res.json({ success: true });
  } catch (error) {
    if (error instanceof ApiError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    const message = error instanceof Error ? error.message : 'Failed to delete group';
    if (message === 'Group not found') {
      res.status(404).json({ error: message });
      return;
    }
    console.error('Delete group error:', error);
    res.status(500).json({ error: message || 'Failed to delete group' });
  }
});

// GET /admin/expenses - All expenses
router.get('/expenses', async (req: Request, res: Response) => {
  try {
    const { limit = '50', offset = '0', groupId, category, includeDeleted = 'false' } = req.query;

    const where: any = {};
    if (groupId) where.groupId = groupId;
    else where.group = { isTrip: false };
    if (category) where.category = category;
    if (includeDeleted !== 'true') {
      where.deletedAt = null;
      where.reversedAt = null;
    }

    const [expenses, total] = await Promise.all([
      prisma.expense.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: boundedLimit(limit),
        skip: boundedOffset(offset),
        include: {
          group: { select: { id: true, name: true } },
          paidBy: { select: { id: true, name: true } },
          _count: { select: { shares: true, settlements: true } },
        },
      }),
      prisma.expense.count({ where }),
    ]);

    res.json({ expenses: expenses.map((e) => ({ ...e, amount: e.amount.toNumber() })), total });
  } catch (error) {
    console.error('Expenses list error:', error);
    res.status(500).json({ error: 'Failed to load expenses' });
  }
});

// GET /admin/settlements - All settlements
router.get('/settlements', async (req: Request, res: Response) => {
  try {
    const { limit = '50', offset = '0', status, groupId } = req.query;

    const where: any = {};
    if (status) where.status = status;
    if (groupId) where.groupId = groupId;
    else where.group = { isTrip: false };

    const [settlements, total] = await Promise.all([
      prisma.settlement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: boundedLimit(limit),
        skip: boundedOffset(offset),
        include: {
          group: { select: { id: true, name: true } },
          expense: { select: { id: true, title: true } },
          fromMember: { select: { id: true, name: true, email: true } },
          toMember: { select: { id: true, name: true, email: true } },
          payments: { select: { id: true, status: true } },
        },
      }),
      prisma.settlement.count({ where }),
    ]);

    // Compute canDelete: only PENDING/PARTIAL with no CONFIRMED payments
    const settlementsWithCanDelete = settlements.map((s) => {
      const hasConfirmedPayment = s.payments.some((p) => p.status === 'CONFIRMED');
      return {
        ...s,
        canDelete: s.status !== 'COMPLETED' && !hasConfirmedPayment,
      };
    });

    const nettedSettlements =
      !status || String(status).toUpperCase() !== 'COMPLETED'
        ? await loadNettedSettlements(groupId ? { groupIds: [String(groupId)] } : {})
        : [];

    res.json({ settlements: settlementsWithCanDelete, nettedSettlements, total });
  } catch (error) {
    console.error('Settlements list error:', error);
    res.status(500).json({ error: 'Failed to load settlements' });
  }
});

// DELETE /admin/settlements/:id - Delete a settlement (PENDING/PARTIAL only, no confirmed payments)
router.delete(
  '/settlements/:settlementId',
  asyncHandler(async (req: Request, res: Response) => {
    const { settlementId } = req.params;

    // Fetch settlement with payments inside transaction
    const result = await prisma.$transaction(async (tx) => {
      const settlement = await tx.settlement.findUnique({
        where: { id: settlementId },
        include: {
          payments: { select: { id: true, status: true } },
        },
      });

      if (!settlement) {
        throw ApiError.notFound('Settlement not found');
      }

      // Guard: refuse COMPLETED settlements or those with CONFIRMED payments
      const hasConfirmedPayment = settlement.payments.some(
        (p) => p.status === 'CONFIRMED'
      );
      if (settlement.status === 'COMPLETED' || hasConfirmedPayment) {
        throw ApiError.conflict(
          'Cannot delete a completed settlement or one with confirmed payments.'
        );
      }

      // Delete linked Notification rows
      const deletedNotifications = await tx.notification.deleteMany({
        where: { relatedId: settlementId },
      });

      // Delete the Settlement (Payment rows cascade via onDelete: Cascade)
      await tx.settlement.delete({
        where: { id: settlementId },
      });

      return { deletedNotifications };
    });

    await logActivity({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'deleted settlement',
      target: settlementId,
      category: 'SETTLEMENT',
    });

    res.json({
      deletedSettlementId: settlementId,
      deletedNotificationCount: result.deletedNotifications.count,
    });
  })
);

// GET /admin/activity - All activity
router.get('/activity', async (req: Request, res: Response) => {
  try {
    const { limit = '100', offset = '0', category, groupId } = req.query;

    const where: any = {};
    if (category) where.category = category;
    if (groupId) where.groupId = groupId;

    const [activities, total] = await Promise.all([
      prisma.activity.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        take: boundedLimit(limit),
        skip: boundedOffset(offset),
      }),
      prisma.activity.count({ where }),
    ]);

    res.json({ activities, total });
  } catch (error) {
    console.error('Activity list error:', error);
    res.status(500).json({ error: 'Failed to load activity' });
  }
});

// GET /admin/feedback - List all feedback with filters
router.get('/feedback', asyncHandler(async (req: Request, res: Response) => {
  const { limit = '50', offset = '0', status, type, priority, search } = req.query;

  const where: any = {};
  if (status) where.status = status as string;
  if (type) where.type = type as string;
  if (priority) where.priority = priority as string;
  if (search) {
    where.OR = [
      { title: { contains: search as string } },
      { description: { contains: search as string } },
      { user: { name: { contains: search as string } } },
      { user: { email: { contains: search as string } } },
    ];
  }

  const [feedback, total] = await Promise.all([
    prisma.feedback.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: parseInt(limit as string),
      skip: parseInt(offset as string),
      include: {
        user: { select: { id: true, name: true, email: true } },
        admin: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.feedback.count({ where }),
  ]);

  res.json({ feedback, total });
}));

// PATCH /admin/feedback/:id - Update feedback status/priority/notes
router.patch('/feedback/:id', validate(feedbackUpdateSchema), asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { status, priority, adminNotes } = req.body;

  const existing = await prisma.feedback.findUnique({
    where: { id },
    include: { user: true },
  });

  if (!existing) {
    throw ApiError.notFound('Feedback not found');
  }

  const updateData: any = {};
  if (status !== undefined) updateData.status = status;
  if (priority !== undefined) updateData.priority = priority;
  if (adminNotes !== undefined) updateData.adminNotes = adminNotes;
  if (status === 'resolved' && existing.status !== 'resolved') {
    updateData.resolvedAt = new Date();
    updateData.adminId = req.user!.id;
  }

  const feedback = await prisma.feedback.update({
    where: { id },
    data: updateData,
    include: {
      user: { select: { id: true, name: true, email: true } },
      admin: { select: { id: true, name: true, email: true } },
    },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'updated feedback',
    target: existing.title,
    category: 'SETTINGS',
    
  });

  res.json({ feedback });
}));

// ===== ADMIN PASSWORD RESET =====
const adminResetPasswordSchema = z.object({
  params: z.object({
    userId: z.string(),
  }),
  body: z.object({
    password: z.string().min(8).max(128),
  }),
});

router.post(
  '/users/:userId/reset-password',
  validate(adminResetPasswordSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { userId } = req.params;
    const { password } = req.body;

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
    });
    if (!targetUser) {
      throw ApiError.notFound('User not found');
    }
    if (targetUser.role === 'SUPER_ADMIN') {
      throw ApiError.forbidden('Cannot reset Super Admin password');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
    });

    await logActivity({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'reset password',
      target: targetUser.name,
      category: 'MEMBER',
    });

    res.json({ success: true, message: 'Password reset successful' });
  })
);

// ===== ADMIN DIRECT MEMBER ADD =====
const adminDirectAddMemberSchema = z.object({
  params: z.object({
    groupId: z.string(),
  }),
  body: z.object({
    userId: z.string(),
    role: z.enum(['ADMIN', 'MEMBER']).default('MEMBER'),
  }),
});

router.post(
  '/groups/:groupId/members/direct-add',
  validate(adminDirectAddMemberSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { groupId } = req.params;
    const { userId, role } = req.body;

    const group = await prisma.group.findUnique({
      where: { id: groupId },
    });
    if (!group) {
      throw ApiError.notFound('Group not found');
    }

    let targetUser = await prisma.user.findUnique({
      where: { id: userId },
    });
    if (!targetUser) {
      targetUser = await prisma.user.findFirst({
        where: { email: { equals: userId, mode: 'insensitive' } },
      });
    }
    if (!targetUser) {
      throw ApiError.notFound('User not found');
    }
    if (!targetUser.emailVerified) {
      throw ApiError.badRequest('User email is not verified');
    }

    // Check if already a member
    const existing = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: targetUser.id } },
    });
    if (existing) {
      if (existing.status === 'ACTIVE') {
        throw ApiError.badRequest('User is already an active member');
      }
      // Reactivate
      await prisma.groupMember.update({
        where: { id: existing.id },
        data: { status: 'ACTIVE', role },
      });
    } else {
      await prisma.groupMember.create({
        data: {
          groupId,
          userId: targetUser.id,
          name: targetUser.name,
          email: targetUser.email,
          role,
          status: 'ACTIVE',
        },
      });
    }

    await logActivity({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'direct add member',
      target: targetUser.name,
      category: 'MEMBER',
    });

    res.json({ success: true, message: 'Member added to group' });
  })
);

// ===== CLEAR ALL EXPENSES IN GROUP (soft delete, history preserved) =====
router.delete(
  '/groups/:groupId/expenses/clear',
  asyncHandler(async (req: Request, res: Response) => {
    const { groupId } = req.params;

    const group = await prisma.group.findUnique({ where: { id: groupId } });
    if (!group) {
      throw ApiError.notFound('Group not found');
    }

    const activeExpenses = await prisma.expense.findMany({
      where: { groupId, deletedAt: null, reversedAt: null },
      select: { id: true, title: true, amount: true, paidById: true },
    });

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.expense.updateMany({
        where: { groupId, deletedAt: null, reversedAt: null },
        data: { deletedAt: now },
      });
      for (const expense of activeExpenses) {
        await recordTransaction(tx, {
          groupId,
          expenseId: expense.id,
          fromMemberId: expense.paidById,
          amountPaise: toPaise(expense.amount),
          type: 'EXPENSE_REVERSAL',
          status: 'RECORDED',
          description: `Admin cleared expense "${expense.title}" (soft delete)`,
          idempotencyKey: `admin-clear-expense:${expense.id}`,
          createdBy: req.user!.id,
        });
        await logAudit({
          actorId: req.user!.id,
          actorName: req.user!.name,
          action: 'cleared expense',
          entityType: 'EXPENSE',
          entityId: expense.id,
          groupId,
          before: { title: expense.title, amountPaise: toPaise(expense.amount) },
          after: { softDeleted: true, deletedAt: now },
        }, tx);
      }
    });

    await logActivity({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'clear expenses',
      target: group.name,
      category: 'EXPENSE',
      groupId,
    });

    res.json({
      success: true,
      message: `Cleared ${activeExpenses.length} expenses. History is preserved.`,
      deletedCount: activeExpenses.length,
      softDeleted: true,
    });
  })
);

// ===== SUBSCRIPTIONS =====
const subscriptionCreateSchema = z.object({
  body: z.object({
    groupId: z.string(),
    name: z.string().min(1).max(200),
    amount: z.number().positive(),
    currency: z.string().default('INR'),
    billingCycle: z.string().default('monthly'),
    nextRenewalDate: z.string().datetime(),
  }),
});

const subscriptionUpdateSchema = z.object({
  params: z.object({
    id: z.string(),
  }),
  body: z.object({
    name: z.string().min(1).max(200).optional(),
    amount: z.number().positive().optional(),
    currency: z.string().optional(),
    billingCycle: z.string().optional(),
    nextRenewalDate: z.string().datetime().optional(),
    isActive: z.boolean().optional(),
  }),
});

// GET /admin/subscriptions - List all subscriptions
router.get('/subscriptions', asyncHandler(async (req: Request, res: Response) => {
  const { groupId, isActive } = req.query;

  const where: any = {};
  if (groupId) where.groupId = groupId as string;
  if (isActive !== undefined) where.isActive = isActive === 'true';

  const subscriptions = await prisma.subscription.findMany({
    where,
    orderBy: { nextRenewalDate: 'asc' },
    include: {
      group: { select: { id: true, name: true } },
      creator: { select: { id: true, name: true, email: true } },
    },
  });

  res.json({ subscriptions });
}));

// POST /admin/subscriptions - Create subscription
router.post(
  '/subscriptions',
  validate(subscriptionCreateSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { groupId, name, amount, currency, billingCycle, nextRenewalDate } = req.body;

    const group = await prisma.group.findUnique({
      where: { id: groupId },
    });
    if (!group) {
      throw ApiError.notFound('Group not found');
    }

    const subscription = await prisma.subscription.create({
      data: {
        groupId,
        name,
        amount,
        currency,
        billingCycle,
        nextRenewalDate: new Date(nextRenewalDate),
        createdBy: req.user!.id,
      },
      include: {
        group: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true, email: true } },
      },
    });

    await logActivity({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'create subscription',
      target: name,
      category: 'SETTINGS',
    });

    res.status(201).json({ subscription });
  })
);

// PATCH /admin/subscriptions/:id - Update/cancel subscription
router.patch(
  '/subscriptions/:id',
  validate(subscriptionUpdateSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;
    const { name, amount, currency, billingCycle, nextRenewalDate, isActive } = req.body;

    const existing = await prisma.subscription.findUnique({
      where: { id },
    });
    if (!existing) {
      throw ApiError.notFound('Subscription not found');
    }

    const subscription = await prisma.subscription.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(amount !== undefined && { amount }),
        ...(currency !== undefined && { currency }),
        ...(billingCycle !== undefined && { billingCycle }),
        ...(nextRenewalDate !== undefined && { nextRenewalDate: new Date(nextRenewalDate) }),
        ...(isActive !== undefined && { isActive }),
      },
      include: {
        group: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true, email: true } },
      },
    });

    await logActivity({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'update subscription',
      target: existing.name,
      category: 'SETTINGS',
    });

    res.json({ subscription });
  })
);

// POST /admin/subscriptions/:id/renew - Manually trigger renewal
router.post(
  '/subscriptions/:id/renew',
  asyncHandler(async (req: Request, res: Response) => {
    const { id } = req.params;

    const subscription = await prisma.subscription.findUnique({
      where: { id },
      include: {
        group: {
          include: {
            members: {
              where: { status: 'ACTIVE' },
              include: { user: { select: { id: true, name: true, email: true } } },
            },
          },
        },
      },
    });

    if (!subscription) {
      throw ApiError.notFound('Subscription not found');
    }
    if (!subscription.isActive) {
      throw ApiError.badRequest('Subscription is not active');
    }

    const activeMembers: Array<{ id: string; name: string; email: string }> = subscription.group.members;
    if (activeMembers.length === 0) {
      throw ApiError.badRequest('No active members in group to split with');
    }

    const shareAmount = subscription.amount.toNumber() / activeMembers.length;

    // Create expense for the subscription
    const expense = await prisma.expense.create({
      data: {
        groupId: subscription.groupId,
        title: `${subscription.name} - Renewal`,
        amount: subscription.amount,
        category: 'BILLS',
        date: new Date(),
        paidById: subscription.createdBy,
        participants: activeMembers.map((m) => m.id),
        splitMethod: 'EQUAL',
        description: `Subscription renewal: ${subscription.name}`,
        createdById: subscription.createdBy,
        shares: {
          create: activeMembers.map((member: { id: string; name: string; email: string }) => ({
            memberId: member.id,
            amount: shareAmount,
            paid: member.id === subscription.createdBy,
            paidAt: member.id === subscription.createdBy ? new Date() : null,
          })),
        },
      },
      include: {
        shares: { include: { member: true } },
        paidBy: true,
      },
    });

    // Create settlements for each non-payer member
    for (const member of activeMembers) {
      if (member.id !== subscription.createdBy) {
        await prisma.settlement.create({
          data: {
            groupId: subscription.groupId,
            expenseId: expense.id,
            fromMemberId: member.id,
            toMemberId: subscription.createdBy,
            amount: shareAmount,
            status: 'PENDING',
            notes: `For "${subscription.name}" subscription renewal`,
          },
        });
      }
    }

    // Update next renewal date
    const nextRenewalDate = new Date(subscription.nextRenewalDate);
    if (subscription.billingCycle === 'monthly') {
      nextRenewalDate.setMonth(nextRenewalDate.getMonth() + 1);
    } else if (subscription.billingCycle === 'quarterly') {
      nextRenewalDate.setMonth(nextRenewalDate.getMonth() + 3);
    } else if (subscription.billingCycle === 'yearly') {
      nextRenewalDate.setFullYear(nextRenewalDate.getFullYear() + 1);
    }

    await prisma.subscription.update({
      where: { id },
      data: { nextRenewalDate },
    });

    await logActivity({
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'renew subscription',
      target: subscription.name,
      category: 'EXPENSE',
    });

    try {
      const { notifyExpenseEvent } = await import('../services/notifications');
      const recipients = subscription.group.members
        .map((member: any) => member.user?.id)
        .filter((userId: string | undefined): userId is string => Boolean(userId) && userId !== req.user!.id);
      await notifyExpenseEvent({
        eventType: 'recurring_expense_created',
        groupId: subscription.groupId,
        groupName: subscription.group.name,
        expenseId: expense.id,
        expenseTitle: expense.title,
        amountPaise: Math.round(Number(expense.amount) * 100),
        actorName: req.user!.name,
        recipientUserIds: recipients,
        dedupeId: expense.id,
      });
    } catch (error) {
      console.error('Failed to create renewal notifications:', error);
    }

    res.json({
      success: true,
      expense,
      message: `Subscription renewed. Expense created and split among ${activeMembers.length} members.`,
    });
  })
);

// ===== ORPHANED SETTLEMENTS =====
// Historical orphan settlements are preserved. They do not affect active
// balances because the financial engine links payments to active expenses.
router.delete('/settlements/orphaned', asyncHandler(async (_req: Request, _res: Response) => {
  throw ApiError.conflict('Historical settlements are preserved for audit and cannot be deleted.');
}));

// ===== MAINTENANCE MODE =====
router.get('/maintenance', asyncHandler(async (_req: Request, res: Response) => {
  const state = await getMaintenanceState();
  res.json(state);
}));

router.patch('/maintenance', asyncHandler(async (req: Request, res: Response) => {
  const enabled = Boolean(req.body?.enabled);
  const message = typeof req.body?.message === 'string' ? req.body.message : undefined;
  const state = await setMaintenanceState(
    { id: req.user!.id, name: req.user!.name },
    enabled,
    message,
  );
  res.json(state);
}));

export default router;