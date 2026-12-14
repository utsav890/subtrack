import { prisma } from '../config/prisma';
import { ActivityCategory } from '@prisma/client';

interface LogActivityParams {
  actorId: string;
  actorName: string;
  action: string;
  target: string;
  category: ActivityCategory;
  groupId?: string;
}

export async function logActivity(params: LogActivityParams) {
  await prisma.activity.create({
    data: {
      actorId: params.actorId,
      actorName: params.actorName,
      action: params.action,
      target: params.target,
      category: params.category,
      groupId: params.groupId,
    },
  });
}

export async function logGroupActivity(
  groupId: string,
  actorId: string,
  actorName: string,
  action: string,
  target: string,
  category: ActivityCategory
) {
  await logActivity({ groupId, actorId, actorName, action, target, category });
}

export async function logSystemActivity(
  actorId: string,
  actorName: string,
  action: string,
  target: string,
  category: ActivityCategory
) {
  await logActivity({ actorId, actorName, action, target, category });
}