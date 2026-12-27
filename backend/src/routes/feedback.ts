import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware';
import { logActivity } from '../services/activity';

const router = Router();

// All feedback submission routes require authentication
router.use(authenticate);

// POST /feedback - Member submits feedback
const feedbackCreateSchema = z.object({
  body: z.object({
    type: z.enum(['bug', 'feature', 'praise', 'general']),
    title: z.string().min(1).max(200),
    description: z.string().min(1).max(2000),
  }),
});

router.post('/', validate(feedbackCreateSchema), asyncHandler(async (req: Request, res: Response) => {
  const { type, title, description } = req.body;

  const feedback = await prisma.feedback.create({
    data: {
      userId: req.user!.id,
      type,
      title: title.trim(),
      description: description.trim(),
    },
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'submitted feedback',
    target: title,
    category: 'SETTINGS',
  });

  res.status(201).json({ feedback });
}));

export default router;
