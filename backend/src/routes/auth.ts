import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { config } from '../config/env';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, requireSuperAdmin } from '../middleware/auth';
import { ApiError, asyncHandler } from '../utils/errors';
import { getMaintenanceState } from '../services/maintenance';
import { logActivity } from '../services/activity';
import { createNotification, notifySecurityEvent } from '../services/notifications';
import { resolveAvatarUrl } from '../services/files';
import { validate } from '../middleware/validation';
import {
  assertPasswordResetEmailConfigured,
  sendPasswordResetEmail,
} from '../services/passwordResetEmail';
import {
  createPasswordResetToken,
  hashPasswordResetToken,
  isPasswordResetTokenActive,
} from '../services/passwordResetToken';

const router = Router();

const registerSchema = z.object({
  body: z.object({
    email: z.string().email(),
    password: z.string().min(8),
    displayName: z.string().min(1).max(100),
  }),
});

const loginSchema = z.object({
  body: z.object({
    email: z.string().email(),
    password: z.string().min(1),
  }),
});

const forgotPasswordSchema = z.object({
  body: z.object({
    email: z.string().email().max(254).transform((email) => email.trim().toLowerCase()),
  }),
});

const resetPasswordSchema = z.object({
  body: z.object({
    token: z.string().length(43).regex(/^[A-Za-z0-9_-]+$/),
    password: z.string().min(8).max(128),
  }),
});

const passwordResetRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Please try again later.' },
});

const passwordResetSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many reset attempts. Please try again later.' },
});

// Dedicated login rate limiter — stricter than the global API limiter to
// mitigate brute-force / credential-stuffing attempts without throttling
// dashboard reads or other authenticated traffic.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' },
});

const resetRequestMessage = 'If an account exists for that email, reset instructions will be sent.';
const resetServiceUnavailableMessage = 'Password reset is temporarily unavailable. Please try again later.';

function logPasswordResetMailError(error: unknown) {
  const details: { code: string; message: string; status?: number } = {
    code:
      typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
        ? error.code
        : 'UNKNOWN',
    message: error instanceof Error ? error.message : 'Unknown password reset email error',
  };
  if (typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number') {
    details.status = error.status;
  }
  console.error('Password reset email delivery failed', details);
}

function setTokenCookie(res: Response, token: string) {
  res.cookie('access_token', token, {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: config.nodeEnv === 'production' ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearTokenCookie(res: Response) {
  res.clearCookie('access_token', {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: config.nodeEnv === 'production' ? 'none' : 'lax',
    path: '/',
  });
}

function generateToken(user: { id: string; email: string; role: string; tokenVersion?: number }): string {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion ?? 0,
    },
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

// GET /auth/maintenance (public maintenance status)
router.get('/maintenance', asyncHandler(async (_req: Request, res: Response) => {
  const state = await getMaintenanceState();
  res.json(state);
}));

// POST /auth/register
router.post('/register', validate(registerSchema), async (req: Request, res: Response) => {
  try {
    const maintenance = await getMaintenanceState();
    if (maintenance.maintenanceMode) {
      return res.status(503).json({
        error: 'SubTrack is currently under maintenance. New registrations are paused.',
        code: 'MAINTENANCE_MODE',
        maintenanceMode: true,
      });
    }

    const { email, password, displayName } = req.body;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw ApiError.conflict('Email already registered');

    const passwordHash = await bcrypt.hash(password, 12);

    const userCount = await prisma.user.count();
    const role = userCount === 0 ? 'SUPER_ADMIN' : 'MEMBER';

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name: displayName,
        role,
        emailVerified: true,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatarUrl: true,
        themePreference: true,
        createdAt: true,
      },
    });

    await prisma.paymentProfile.create({ data: { userId: user.id } });

    await logActivity({
      actorId: user.id,
      actorName: user.name,
      action: 'registered',
      target: 'account',
      category: 'MEMBER',
    });

    const token = generateToken(user);
    setTokenCookie(res, token);

    await createNotification({
      userId: user.id,
      title: 'Welcome to SubTrack!',
      body: 'Start creating groups and splitting expenses with friends.',
      type: 'INFO',
      eventType: 'welcome',
      dedupeKey: `welcome:${user.id}`,
    });

    res.status(201).json({ user, groups: [] });
  } catch (error) {
    if (error instanceof ApiError) {
      return res.status(error.statusCode).json({ error: error.message, code: error.code, details: error.details });
    }
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// POST /auth/login
router.post('/login', loginLimiter, validate(loginSchema), async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw ApiError.unauthorized('Invalid credentials');

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw ApiError.unauthorized('Invalid credentials');

    const maintenance = await getMaintenanceState();
    if (maintenance.maintenanceMode && user.role !== 'SUPER_ADMIN') {
      return res.status(503).json({
        error: 'SubTrack is currently under maintenance. Only Super Admin can log in right now.',
        code: 'MAINTENANCE_MODE',
        maintenanceMode: true,
      });
    }

    const groups = await prisma.group.findMany({
      where: {
        isTrip: false,
        members: { some: { userId: user.id, status: 'ACTIVE' } },
      },
      select: { id: true, name: true, description: true, currency: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });

    const token = generateToken(user);
    setTokenCookie(res, token);

    await logActivity({
      actorId: user.id,
      actorName: user.name,
      action: 'signed in',
      target: 'account',
      category: 'MEMBER',
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatarUrl: await resolveAvatarUrl(user.avatarUrl),
        themePreference: user.themePreference,
        createdAt: user.createdAt,
      },
      groups,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return res.status(error.statusCode).json({ error: error.message, code: error.code, details: error.details });
    }
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// POST /auth/logout
router.post('/logout', authenticate, async (_req: Request, res: Response) => {
  try {
    const res_ = res;
    res_.clearCookie('access_token', {
      httpOnly: true,
      secure: config.nodeEnv === 'production',
      sameSite: config.nodeEnv === 'production' ? 'none' : 'lax',
      path: '/',
    });
    res.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Logout failed' });
  }
});

// POST /auth/refresh
router.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = req.cookies?.access_token;
    if (!token) throw ApiError.unauthorized('No token provided');

    const decoded = jwt.verify(token, config.jwtSecret) as {
      userId: string;
      email: string;
      role: string;
      tokenVersion?: number;
    };
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatarUrl: true,
        tokenVersion: true,
        themePreference: true,
        createdAt: true,
      },
    });
    if (!user) throw ApiError.unauthorized('User not found');
    if ((decoded.tokenVersion ?? 0) !== user.tokenVersion) {
      throw ApiError.unauthorized('Session expired');
    }

    const newToken = generateToken(user);
    setTokenCookie(res, newToken);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatarUrl: await resolveAvatarUrl(user.avatarUrl),
        themePreference: user.themePreference,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    // Expected operational 401s (missing/expired/invalid token) are logged
    // concisely without a stack trace so they don't spam production error
    // trackers as red server errors. Unexpected errors still get full traces.
    if (error instanceof ApiError && error.statusCode === 401) {
      console.error('Refresh rejected:', error.message);
    } else if (error instanceof jwt.TokenExpiredError || error instanceof jwt.JsonWebTokenError) {
      console.error('Refresh rejected:', error.message);
    } else {
      console.error('Refresh error:', error);
    }
    res.clearCookie('access_token', { httpOnly: true, secure: config.nodeEnv === 'production', sameSite: config.nodeEnv === 'production' ? 'none' : 'lax', path: '/' });
    next(ApiError.unauthorized('Invalid or expired token'));
  }
});

// GET /auth/me
router.get('/me', authenticate, async (req: Request, res: Response) => {
  try {
    const groups = await prisma.group.findMany({
      where: {
        isTrip: false,
        members: { some: { userId: req.user!.id, status: 'ACTIVE' } },
      },
      select: { id: true, name: true, description: true, currency: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      user: {
        id: req.user!.id,
        email: req.user!.email,
        name: req.user!.name,
        role: req.user!.role,
        avatarUrl: await resolveAvatarUrl(req.user!.avatarUrl),
        themePreference: req.user!.themePreference,
        createdAt: req.user!.createdAt,
      },
      groups,
    });
  } catch (error) {
    console.error('Me error:', error);
    res.status(500).json({ error: 'Failed to load user' });
  }
});

// POST /auth/forgot-password
router.post(
  '/forgot-password',
  passwordResetRequestLimiter,
  validate(forgotPasswordSchema),
  asyncHandler(async (req: Request, res: Response) => {
    try {
      assertPasswordResetEmailConfigured();
    } catch (error) {
      logPasswordResetMailError(error);
      throw new ApiError(resetServiceUnavailableMessage, 503, 'SERVICE_UNAVAILABLE');
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: req.body.email, mode: 'insensitive' } },
      select: { id: true, email: true },
    });

    if (!user) {
      return res.status(202).json({ message: resetRequestMessage });
    }

    const { token, tokenHash } = createPasswordResetToken();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    const resetToken = await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.deleteMany({
        where: { userId: user.id, usedAt: null },
      });
      return tx.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
        select: { id: true },
      });
    });

    const resetUrl = new URL('/reset-password', config.frontendUrl);
    resetUrl.hash = new URLSearchParams({ token }).toString();

    try {
      await sendPasswordResetEmail(user.email, resetUrl.toString());
    } catch (error) {
      logPasswordResetMailError(error);
      await prisma.passwordResetToken.deleteMany({ where: { id: resetToken.id } });
      throw new ApiError(resetServiceUnavailableMessage, 503, 'SERVICE_UNAVAILABLE');
    }

    return res.status(202).json({ message: resetRequestMessage });
  })
);

// POST /auth/reset-password
router.post(
  '/reset-password',
  passwordResetSubmitLimiter,
  validate(resetPasswordSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const tokenHash = hashPasswordResetToken(req.body.token);
    const now = new Date();
    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    if (!resetToken || !isPasswordResetTokenActive(resetToken, now)) {
      throw ApiError.badRequest('Reset link is invalid or expired. Request a new reset link.');
    }

    const passwordHash = await bcrypt.hash(req.body.password, 12);
    await prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: resetToken.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) {
        throw ApiError.badRequest('Reset link is invalid or expired. Request a new reset link.');
      }

      await tx.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash, tokenVersion: { increment: 1 } },
      });
      await tx.passwordResetToken.deleteMany({
        where: { userId: resetToken.userId, id: { not: resetToken.id } },
      });
    });

    try {
      await notifySecurityEvent({
        userId: resetToken.userId,
        title: 'Password changed',
        body: 'Your SubTrack password was reset. If this was not you, contact support immediately.',
        dedupeKey: `security:password-reset:${resetToken.id}`,
      });
    } catch (error) {
      console.error('Failed to create security notification:', error);
    }

    return res.json({ message: 'Password reset successful' });
  })
);

export default router;