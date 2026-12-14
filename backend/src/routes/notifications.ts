import { Router, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { authenticate } from '../middleware/auth';

const router = Router();

router.use(authenticate);

// GET /notifications - List user notifications
router.get('/', async (req: Request, res: Response) => {
  try {
    const { unreadOnly = 'false', limit = '50', offset = '0' } = req.query;

    const [notifications, total] = await Promise.all([
      prisma.notification.findMany({
        where: {
          userId: req.user!.id,
          ...(unreadOnly === 'true' ? { read: false } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: parseInt(limit as string),
        skip: parseInt(offset as string),
      }),
      prisma.notification.count({
        where: { userId: req.user!.id, ...(unreadOnly === 'true' ? { read: false } : {}) },
      }),
    ]);

    res.json({ notifications, total });
  } catch (error) {
    console.error('Notifications list error:', error);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

// GET /notifications/unread-count - Get unread count
router.get('/unread-count', async (req: Request, res: Response) => {
  try {
    const count = await prisma.notification.count({
      where: { userId: req.user!.id, read: false },
    });
    res.json({ count });
  } catch (error) {
    console.error('Unread count error:', error);
    res.status(500).json({ error: 'Failed to get unread count' });
  }
});

// PATCH /notifications/:notificationId/read - Mark as read
router.patch('/:notificationId/read', async (req: Request, res: Response) => {
  try {
    await prisma.notification.updateMany({
      where: { id: req.params.notificationId, userId: req.user!.id },
      data: { read: true },
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Mark read error:', error);
    res.status(500).json({ error: 'Failed to mark as read' });
  }
});

// PATCH /notifications/read-all - Mark all as read
router.patch('/read-all', async (req: Request, res: Response) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, read: false },
      data: { read: true },
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Mark all read error:', error);
    res.status(500).json({ error: 'Failed to mark all as read' });
  }
});

export default router;