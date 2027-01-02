import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import type { JWTPayload } from '../middleware/auth';

export interface MaintenanceState {
  maintenanceMode: boolean;
  message: string;
}

export const DEFAULT_MAINTENANCE_MESSAGE =
  'SubTrack is currently undergoing scheduled maintenance. Please check back shortly.';

let cachedState: MaintenanceState = {
  maintenanceMode: false,
  message: DEFAULT_MAINTENANCE_MESSAGE,
};
let hydratedFromDb = false;

export async function getMaintenanceState(): Promise<MaintenanceState> {
  if (hydratedFromDb) {
    return cachedState;
  }
  try {
    const latest = await prisma.auditLog.findFirst({
      where: { entityType: 'SYSTEM_MAINTENANCE' },
      orderBy: { createdAt: 'desc' },
      select: { after: true },
    });
    const after = latest?.after as { maintenanceMode?: boolean; message?: string } | null;
    if (after && typeof after.maintenanceMode === 'boolean') {
      cachedState = {
        maintenanceMode: after.maintenanceMode,
        message:
          typeof after.message === 'string' && after.message.trim()
            ? after.message.trim()
            : DEFAULT_MAINTENANCE_MESSAGE,
      };
    }
    hydratedFromDb = true;
  } catch {
    // Keep in-memory state if DB is temporarily unreachable or mocked in tests.
  }
  return cachedState;
}

export async function setMaintenanceState(
  actor: { id: string; name: string },
  enabled: boolean,
  message?: string,
): Promise<MaintenanceState> {
  const previous = { ...cachedState };
  const cleanMessage =
    typeof message === 'string' && message.trim()
      ? message.trim().slice(0, 280)
      : cachedState.message || DEFAULT_MAINTENANCE_MESSAGE;

  cachedState = {
    maintenanceMode: Boolean(enabled),
    message: cleanMessage,
  };
  hydratedFromDb = true;

  try {
    await prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorName: actor.name,
        action: enabled ? 'maintenance.enabled' : 'maintenance.disabled',
        entityType: 'SYSTEM_MAINTENANCE',
        entityId: 'global',
        before: { maintenanceMode: previous.maintenanceMode, message: previous.message },
        after: { maintenanceMode: cachedState.maintenanceMode, message: cachedState.message },
      },
    });
  } catch (err) {
    console.warn('Could not persist maintenance audit log:', err);
  }

  return cachedState;
}

export async function enforceMaintenanceMode(req: Request, res: Response, next: NextFunction) {
  const state = await getMaintenanceState();
  if (!state.maintenanceMode) {
    return next();
  }

  const token = req.cookies?.access_token || req.headers.authorization?.replace('Bearer ', '');
  if (token) {
    try {
      const decoded = jwt.verify(token, config.jwtSecret) as JWTPayload;
      if (decoded?.role === 'SUPER_ADMIN') {
        return next();
      }
    } catch {
      // Ignore invalid token; fall through to 503 maintenance block.
    }
  }

  return res.status(503).json({
    error: state.message,
    code: 'MAINTENANCE_MODE',
    maintenanceMode: true,
  });
}
