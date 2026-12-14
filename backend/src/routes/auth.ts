import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { config } from '../config/env';
import { supabaseAdmin } from '../config/supabase';
import { authenticate, requireSuperAdmin } from '../middleware/auth';
import { ApiError } from '../utils/errors';
import { logActivity } from '../services/activity';
import { createNotification } from '../services/notifications';
import { validate } from '../middleware/validation';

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

function setTokenCookie(res: Response, token: string) {
  res.cookie('access_token', token, {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearTokenCookie(res: Response) {
  res.clearCookie('access_token', {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: 'lax',
    path: '/',
  });
}

function generateToken(user: { id: string; email: string; role: string }): string {
  return jwt.sign({ userId: user.id, email: user.email, role: user.role }, config.jwtSecret, {
    expiresIn: '7d',
  });
}

// POST /auth/register
router.post('/register', validate(registerSchema), async (req: Request, res: Response) => {
  try {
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
      select: { id: true, email: true, name: true, role: true, avatarUrl: true },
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
    });

    res.status(201).json({ user, groups: [] });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// POST /auth/login
router.post('/login', validate(loginSchema), async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw ApiError.unauthorized('Invalid credentials');

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw ApiError.unauthorized('Invalid credentials');

    const groups = await prisma.group.findMany({
      where: {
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
        avatarUrl: user.avatarUrl,
      },
      groups,
    });
  } catch (error) {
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
      sameSite: 'lax',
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

    const decoded = jwt.verify(token, config.jwtSecret) as { userId: string; email: string; role: string };
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, email: true, name: true, role: true, avatarUrl: true },
    });
    if (!user) throw ApiError.unauthorized('User not found');

    const newToken = generateToken(user);
    setTokenCookie(res, newToken);

    res.json({ user });
  } catch (error) {
    console.error('Refresh error:', error);
    res.clearCookie('access_token', { httpOnly: true, secure: config.nodeEnv === 'production', sameSite: 'lax', path: '/' });
    next(ApiError.unauthorized('Invalid or expired token'));
  }
});

// GET /auth/me
router.get('/me', authenticate, async (req: Request, res: Response) => {
  try {
    const groups = await prisma.group.findMany({
      where: {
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
        avatarUrl: req.user!.avatarUrl,
      },
      groups,
    });
  } catch (error) {
    console.error('Me error:', error);
    res.status(500).json({ error: 'Failed to load user' });
  }
});

// POST /auth/forgot-password
router.post('/forgot-password', async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    // In production: send reset email with token
    res.json({ message: 'If the email exists, a reset link has been sent' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Failed to process request' });
  }
});

// POST /auth/reset-password
router.post('/reset-password', async (req: Request, res: Response) => {
  try {
    const { token, password } = req.body;
    // In production: verify token and update password
    res.json({ message: 'Password reset successful' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

export default router;