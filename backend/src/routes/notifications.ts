import { Router, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/index';
import { ApiError } from '../utils/errors';

const router = Router();

router.use(authenticate);

const ALLOWED_TYPES = new Set(['EXPENSE', 'SETTLEMENT', 'INFO', 'REMINDER']);

function isSafeActionUrl(url: string | null | undefined): url is string {
  return Boolean(url && /^\/member(\/|$)/.test(url));
}

// GET /notifications - List user's notifications with optional filters
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? '50'), 10) || 50, 1), 100);
  const offset = Math.max(parseInt(String(req.query.offset ?? '0'), 10) || 0, 0);
  const unreadOnly = String(req.query.unreadOnly ?? 'false') === 'true';
  const typeFilter = req.query.type ? String(req.query.type).toUpperCase() : undefined;
  const eventTypeFilter = req.query.eventType ? String(req.query.eventType) : undefined;

  if (typeFilter && !ALLOWED_TYPES.has(typeFilter)) {
    throw ApiError.badRequest('Unsupported notification type filter');
  }

  const where: any = { userId: req.user!.id };
  if (unreadOnly) where.read = false;
  if (typeFilter) where.type = typeFilter;
  if (eventTypeFilter) where.eventType = eventTypeFilter;

  const [rows, total, unreadCount, memberships] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: req.user!.id, read: false } }),
    prisma.groupMember.findMany({
      where: { userId: req.user!.id, status: 'ACTIVE' },
      select: { groupId: true },
    }),
  ]);

  const activeGroupIds = new Set(memberships.map((membership) => membership.groupId));
  const notifications = rows.map((notification) => {
    const groupAllowed = !notification.groupId || activeGroupIds.has(notification.groupId);
    return {
      ...notification,
      actionUrl: groupAllowed && isSafeActionUrl(notification.actionUrl)
        ? notification.actionUrl
        : null,
    };
  });

  res.json({ notifications, total, unread_count: unreadCount });
}));

// GET /notifications/unread-count - Get unread count
router.get('/unread-count', asyncHandler(async (req: Request, res: Response) => {
  const count = await prisma.notification.count({
    where: { userId: req.user!.id, read: false },
  });
  res.json({ count });
}));

// PATCH /notifications/read-all - Mark all as read
router.patch('/read-all', asyncHandler(async (req: Request, res: Response) => {
  const result = await prisma.notification.updateMany({
    where: { userId: req.user!.id, read: false },
    data: { read: true },
  });
  res.json({ success: true, updated: result.count });
}));

// PATCH /notifications/:notificationId/read - Mark as read
router.patch('/:notificationId/read', asyncHandler(async (req: Request, res: Response) => {
  const result = await prisma.notification.updateMany({
    where: { id: req.params.notificationId, userId: req.user!.id },
    data: { read: true },
  });
  if (result.count === 0) throw ApiError.notFound('Notification not found');
  res.json({ success: true });
}));

// DELETE /notifications/:notificationId - Dismiss one notification
router.delete('/:notificationId', asyncHandler(async (req: Request, res: Response) => {
  const result = await prisma.notification.deleteMany({
    where: { id: req.params.notificationId, userId: req.user!.id },
  });
  if (result.count === 0) throw ApiError.notFound('Notification not found');
  res.json({ success: true });
}));

export default router;
