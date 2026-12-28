import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { supabaseAdmin } from '../config/supabase';

export interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  tokenVersion?: number;
  iat?: number;
  exp?: number;
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.access_token || req.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    let decoded: JWTPayload | null = null;
    try {
      decoded = jwt.verify(token, config.jwtSecret) as JWTPayload;
    } catch {
      // Existing local JWT session was not valid. Supabase access tokens are
      // verified with the Supabase Auth service as a second supported path.
      decoded = null;
    }

    const userSelect = {
      id: true,
      email: true,
      name: true,
      role: true,
      avatarUrl: true,
      emailVerified: true,
      tokenVersion: true,
      themePreference: true,
      createdAt: true,
      updatedAt: true,
    };

    let user = decoded
      ? await prisma.user.findUnique({ where: { id: decoded.userId }, select: userSelect })
      : null;

    if (!user && token.split('.').length === 3) {
      try {
        const { data, error } = await supabaseAdmin.auth.getUser(token);
        // Only accept a verified Supabase email identity. This prevents a
        // Supabase account from claiming a local account with the same email.
        if (!error && data.user?.email && data.user.email_confirmed_at) {
          user = await prisma.user.findFirst({
            where: { email: { equals: data.user.email, mode: 'insensitive' } },
            select: userSelect,
          });
        }
      } catch {
        user = null;
      }
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }
    if (decoded && (decoded.tokenVersion ?? 0) !== user.tokenVersion) {
      return res.status(401).json({ error: 'Session expired' });
    }

    req.user = user as any;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ error: 'Token expired' });
    }
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    return res.status(500).json({ error: 'Authentication error' });
  }
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Super Admin access required' });
  }
  next();
}

export function requireGroupMember(groupIdParam = 'groupId') {
  return async (req: Request, res: Response, next: NextFunction) => {
    const groupId = req.params[groupIdParam] || req.body.groupId || req.query.groupId;
    if (!groupId) {
      return res.status(400).json({ error: 'Group ID required' });
    }

    const member = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: req.user!.id } },
      select: { id: true, role: true, status: true, groupId: true, userId: true, name: true, email: true, avatarUrl: true, upiHandle: true, joinedAt: true },
    });

    if (!member || member.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Not a member of this group' });
    }

    req.user!.groupMember = member as any;
    req.user!.groupRole = member.role;
    next();
  };
}

export function requireGroupAdmin(groupIdParam = 'groupId') {
  return async (req: Request, res: Response, next: NextFunction) => {
    const groupId = req.params[groupIdParam] || req.body.groupId || req.query.groupId;
    if (!groupId) {
      return res.status(400).json({ error: 'Group ID required' });
    }

    const member = await prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: req.user!.id } },
      select: { id: true, role: true, status: true, email: true, name: true, avatarUrl: true, groupId: true, userId: true, upiHandle: true, joinedAt: true },
    });

    if (!member || member.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Not a member of this group' });
    }

    if (member.role !== 'ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Group admin access required' });
    }

    req.user!.groupMember = member as any;
    req.user!.groupRole = member.role;
    next();
  };
}

export function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.access_token || req.headers.authorization?.replace('Bearer ', '');
  if (!token) return next();

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as JWTPayload;
    req.user = decoded as any;
  } catch {
    // Ignore invalid tokens for optional auth
  }
  next();
}