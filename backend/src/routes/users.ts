import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, requireSuperAdmin } from '../middleware/auth';
import { asyncHandler, validate } from '../middleware';
import { ApiError } from '../utils/errors';
import { logActivity } from '../services/activity';
import { uploadQrCode, deleteQrCode, getQrCodeSignedUrl, uploadAvatar, resolveAvatarUrl } from '../services/files';
import multer from 'multer';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Only image files allowed'));
  },
});

const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    avatarUrl: z
      .string()
      .max(500)
      .refine(
        (val) => /^preset:[a-z0-9-]+$/i.test(val) || /^https?:\/\/.+/i.test(val),
        'Avatar must be a preset or valid http(s) URL',
      )
      .nullable()
      .optional(),
    themePreference: z.enum(['LIGHT', 'DARK', 'SYSTEM']).optional(),
  }),
});

const notificationPreferencesSchema = z.object({
  body: z.object({
    pushNotifications: z.boolean(),
    weeklyEmailSummaries: z.boolean(),
    settlementReminders: z.boolean(),
  }),
});

const deleteAccountSchema = z.object({
  body: z.object({
    password: z.string().min(1).max(200),
    confirmation: z.literal('DELETE'),
  }),
});

const updateUpiSchema = z.object({
  body: z.object({
    upiHandle: z.string().trim().min(3).max(100).nullable().optional(),
  }),
});

const suspendUserSchema = z.object({
  params: z.object({ userId: z.string() }),
});

router.get('/me/profile', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.user!.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      avatarUrl: true,
      themePreference: true,
      emailVerified: true,
      createdAt: true,
      paymentProfile: true,
      _count: { select: { groupMembers: { where: { status: 'ACTIVE' } } } },
    },
  });

  let qrCodeUrl = user.paymentProfile?.qrCodeUrl;
  if (user.paymentProfile?.qrCodePath) {
    qrCodeUrl = await getQrCodeSignedUrl(user.id);
  }

  const resolvedAvatarUrl = await resolveAvatarUrl(user.avatarUrl);

  res.json({
    user: {
      ...user,
      avatarUrl: resolvedAvatarUrl,
      paymentProfile: user.paymentProfile ? { ...user.paymentProfile, qrCodeUrl } : null,
      groupCount: user._count.groupMembers,
    },
  });
}));

router.patch('/me/profile', authenticate, validate(updateProfileSchema), asyncHandler(async (req: Request, res: Response) => {
  const { name, avatarUrl, themePreference } = req.body;

  const user = await prisma.user.update({
    where: { id: req.user!.id },
    data: { name, avatarUrl, themePreference },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      avatarUrl: true,
      themePreference: true,
    },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'updated profile',
    target: 'account',
    category: 'MEMBER',
  });

  const resolvedAvatarUrl = await resolveAvatarUrl(user.avatarUrl);
  res.json({ user: { ...user, avatarUrl: resolvedAvatarUrl } });
}));

router.post('/me/profile/avatar', authenticate, upload.single('avatar'), asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) throw new Error('No file uploaded');

  const result = await uploadAvatar(req.user!.id, req.file);

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'uploaded avatar',
    target: 'account',
    category: 'MEMBER',
  });

  res.status(201).json({ avatarUrl: result.publicUrl });
}));

router.get('/me/payment-profile', authenticate, asyncHandler(async (req: Request, res: Response) => {
  let profile = await prisma.paymentProfile.findUnique({ where: { userId: req.user!.id } });

  if (!profile) {
    profile = await prisma.paymentProfile.create({ data: { userId: req.user!.id } });
  }

  let qrCodeUrl = profile.qrCodeUrl;
  if (profile.qrCodePath) {
    qrCodeUrl = await getQrCodeSignedUrl(req.user!.id);
  }

  res.json({ profile: { ...profile, qrCodeUrl } });
}));

router.patch('/me/payment-profile/upi', authenticate, validate(updateUpiSchema), asyncHandler(async (req: Request, res: Response) => {
  const { upiHandle } = req.body;

  const profile = await prisma.paymentProfile.upsert({
    where: { userId: req.user!.id },
    update: { upiHandle },
    create: { userId: req.user!.id, upiHandle },
  });
  await prisma.groupMember.updateMany({
    where: { userId: req.user!.id },
    data: { upiHandle },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'updated UPI ID',
    target: 'payment profile',
    category: 'MEMBER',
  });

  res.json({ profile });
}));

router.post('/me/payment-profile/qr-code', authenticate, upload.single('qrCode'), asyncHandler(async (req: Request, res: Response) => {
  if (!req.file) throw new Error('No file uploaded');

  const result = await uploadQrCode(req.user!.id, req.file);

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'uploaded QR code',
    target: 'payment profile',
    category: 'MEMBER',
  });

  res.status(201).json({ qrCodeUrl: result.publicUrl });
}));

router.delete('/me/payment-profile/qr-code', authenticate, asyncHandler(async (req: Request, res: Response) => {
  await deleteQrCode(req.user!.id);

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'removed QR code',
    target: 'payment profile',
    category: 'MEMBER',
  });

  res.json({ success: true });
}));

router.get('/me/notification-preferences', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.user!.id },
    select: {
      notifyPush: true,
      notifyWeeklyEmail: true,
      notifySettlementReminders: true,
    },
  });

  res.json({
    preferences: {
      pushNotifications: user.notifyPush,
      weeklyEmailSummaries: user.notifyWeeklyEmail,
      settlementReminders: user.notifySettlementReminders,
    },
  });
}));

router.patch('/me/notification-preferences', authenticate, validate(notificationPreferencesSchema), asyncHandler(async (req: Request, res: Response) => {
  const { pushNotifications, weeklyEmailSummaries, settlementReminders } = req.body;

  const user = await prisma.user.update({
    where: { id: req.user!.id },
    data: {
      notifyPush: pushNotifications,
      notifyWeeklyEmail: weeklyEmailSummaries,
      notifySettlementReminders: settlementReminders,
    },
    select: {
      notifyPush: true,
      notifyWeeklyEmail: true,
      notifySettlementReminders: true,
    },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'updated notification preferences',
    target: 'account',
    category: 'MEMBER',
  });

  res.json({
    preferences: {
      pushNotifications: user.notifyPush,
      weeklyEmailSummaries: user.notifyWeeklyEmail,
      settlementReminders: user.notifySettlementReminders,
    },
  });
}));

// DELETE /users/me - Permanently delete the signed-in account.
// The protected Super Admin account is refused on the server, not only in the UI.
router.delete('/me', authenticate, validate(deleteAccountSchema), asyncHandler(async (req: Request, res: Response) => {
  const account = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: { id: true, role: true, passwordHash: true },
  });
  if (!account) throw ApiError.notFound('User not found');
  if (account.role === 'SUPER_ADMIN') {
    throw ApiError.forbidden('The permanent Super Admin account cannot be deleted.');
  }

  const passwordValid = await bcrypt.compare(req.body.password, account.passwordHash);
  if (!passwordValid) {
    throw ApiError.forbidden('Current password is incorrect.');
  }

  const [ownedGroups, openSettlements, createdExpenses, paidExpenses, settlements, payments, expensePayers, createdSubscriptions, financialTransactions, auditLogs] = await Promise.all([
    prisma.group.count({ where: { ownerId: account.id } }),
    prisma.settlement.count({
      where: {
        status: { in: ['PENDING', 'PARTIAL'] },
        OR: [{ fromMember: { userId: account.id } }, { toMember: { userId: account.id } }],
      },
    }),
    prisma.expense.count({ where: { createdById: account.id } }),
    prisma.expense.count({ where: { paidBy: { userId: account.id } } }),
    prisma.settlement.count({
      where: {
        OR: [{ fromMember: { userId: account.id } }, { toMember: { userId: account.id } }],
      },
    }),
    prisma.payment.count({ where: { member: { userId: account.id } } }),
    prisma.expensePayer.count({ where: { member: { userId: account.id } } }),
    prisma.subscription.count({ where: { createdBy: account.id } }),
    prisma.financialTransaction.count({ where: { createdBy: account.id } }),
    prisma.auditLog.count({ where: { actorId: account.id } }),
  ]);

  if (ownedGroups > 0) {
    throw ApiError.conflict('You own groups. Transfer or delete your groups before deleting your account.');
  }
  if (openSettlements > 0) {
    throw ApiError.conflict('You have outstanding settlements. Settle them before deleting your account.');
  }
  if (createdExpenses + paidExpenses + settlements + payments + expensePayers > 0) {
    throw ApiError.conflict('Your account is part of group expense or settlement history, so it cannot be deleted automatically. Remove yourself from groups after settling balances, or contact the app owner.');
  }
  if (createdSubscriptions + financialTransactions + auditLogs > 0) {
    throw ApiError.conflict('Your account has records that must be kept for financial history. Contact the app owner to delete this account.');
  }

  await prisma.user.delete({ where: { id: account.id } });

  res.clearCookie('access_token', { path: '/' });
  res.json({ success: true });
}));

router.get('/:userId/payment-profile', authenticate, asyncHandler(async (req: Request, res: Response) => {
  const targetUserId = req.params.userId;

  const sharedGroup = await prisma.groupMember.findFirst({
    where: {
      userId: req.user!.id,
      status: 'ACTIVE',
      group: { members: { some: { userId: targetUserId, status: 'ACTIVE' } } },
    },
    select: { groupId: true },
  });

  if (!sharedGroup) {
    throw new Error('Not authorized to view this payment profile');
  }

  const profile = await prisma.paymentProfile.findUnique({ where: { userId: targetUserId } });
  if (!profile) {
    return res.json({ profile: null });
  }

  let qrCodeUrl = profile.qrCodeUrl;
  if (profile.qrCodePath) {
    qrCodeUrl = await getQrCodeSignedUrl(targetUserId);
  }

  const publicProfile = {
    upiHandle: profile.upiHandle,
    qrCodeUrl,
  };

  res.json({ profile: publicProfile });
}));

router.get('/', authenticate, requireSuperAdmin, asyncHandler(async (req: Request, res: Response) => {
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
      take: parseInt(limit as string),
      skip: parseInt(offset as string),
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatarUrl: true,
        emailVerified: true,
        createdAt: true,
        _count: { select: { groupMembers: { where: { status: 'ACTIVE' } } } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  res.json({ users, total });
}));

router.get('/:userId', authenticate, requireSuperAdmin, asyncHandler(async (req: Request, res: Response) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.params.userId },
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
  });

  const resolvedAvatarUrl = await resolveAvatarUrl(user.avatarUrl);
  res.json({ user: { ...user, avatarUrl: resolvedAvatarUrl } });
}));

router.post('/:userId/suspend', authenticate, requireSuperAdmin, validate(suspendUserSchema), asyncHandler(async (req: Request, res: Response) => {
  const targetUser = await prisma.user.findUniqueOrThrow({ where: { id: req.params.userId } });

  if (targetUser.role === 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Cannot suspend Super Admin' });
  }

  await prisma.groupMember.updateMany({
    where: { userId: targetUser.id },
    data: { status: 'INACTIVE' },
  });

  await logActivity({
    actorId: req.user!.id,
    actorName: req.user!.name,
    action: 'suspended user',
    target: targetUser.name,
    category: 'MEMBER',
  });

  res.json({ success: true });
}));

router.post('/:userId/activate', authenticate, requireSuperAdmin, validate(suspendUserSchema), asyncHandler(async (req: Request, res: Response) => {
  await prisma.groupMember.updateMany({
    where: { userId: req.params.userId, status: 'INACTIVE' },
    data: { status: 'ACTIVE' },
  });
  res.json({ success: true });
}));

export default router;