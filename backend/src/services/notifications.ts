import { prisma } from '../config/prisma';
import { NotificationType } from '@prisma/client';

export type NotificationEventType =
  | 'welcome'
  | 'group_invitation'
  | 'member_joined'
  | 'expense_added'
  | 'expense_updated'
  | 'expense_deleted'
  | 'payment_requested'
  | 'payment_submitted'
  | 'payment_confirmed'
  | 'payment_rejected'
  | 'settlement_reminder'
  | 'recurring_expense_created'
  | 'security_event';

export interface CreateNotificationParams {
  userId: string;
  title: string;
  body: string;
  type: NotificationType;
  relatedId?: string;
  eventType?: NotificationEventType | string;
  actionUrl?: string;
  groupId?: string;
  dedupeKey?: string;
}

/**
 * Create one persistent in-app notification.
 *
 * - A settlement_reminder notification respects the user's
 *   notifySettlementReminders profile preference.
 * - A dedupeKey makes retries idempotent and prevents duplicate rows.
 * - In-app notifications are separate from browser push permission; the
 *   pushNotifications preference is not used to hide in-app history.
 */
export async function createNotification(params: CreateNotificationParams) {
  if (params.eventType === 'settlement_reminder') {
    const user = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { notifySettlementReminders: true },
    });
    if (user && user.notifySettlementReminders === false) return null;
  }

  try {
    return await prisma.notification.create({
      data: {
        userId: params.userId,
        title: params.title,
        body: params.body,
        type: params.type,
        relatedId: params.relatedId,
        eventType: params.eventType,
        actionUrl: params.actionUrl,
        groupId: params.groupId,
        dedupeKey: params.dedupeKey,
      },
    });
  } catch (error: any) {
    if (error?.code === 'P2002' && params.dedupeKey) {
      return prisma.notification.findUnique({ where: { dedupeKey: params.dedupeKey } });
    }
    throw error;
  }
}

export async function createBulkNotifications(
  userIds: string[],
  title: string,
  body: string,
  type: NotificationType,
  relatedId?: string,
  options: {
    eventType?: NotificationEventType | string;
    actionUrl?: string;
    groupId?: string;
    dedupeKeyPrefix?: string;
  } = {},
) {
  const uniqueIds = Array.from(new Set(userIds));
  const created = [];
  for (const userId of uniqueIds) {
    created.push(
      await createNotification({
        userId,
        title,
        body,
        type,
        relatedId,
        eventType: options.eventType,
        actionUrl: options.actionUrl,
        groupId: options.groupId,
        dedupeKey: options.dedupeKeyPrefix ? `${options.dedupeKeyPrefix}:${userId}` : undefined,
      }),
    );
  }
  return created;
}

export async function getActiveGroupRecipients(groupId: string, excludeUserId?: string) {
  const members = await prisma.groupMember.findMany({
    where: { groupId, status: 'ACTIVE' },
    select: { userId: true },
  });
  return Array.from(new Set(members.map((member) => member.userId))).filter(
    (userId) => userId !== excludeUserId,
  );
}

export async function getUserNotifications(userId: string, unreadOnly = false, limit = 50) {
  return prisma.notification.findMany({
    where: {
      userId,
      ...(unreadOnly ? { read: false } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

export async function getUnreadCount(userId: string) {
  return prisma.notification.count({
    where: { userId, read: false },
  });
}

export async function markAsRead(notificationId: string, userId: string) {
  return prisma.notification.updateMany({
    where: { id: notificationId, userId },
    data: { read: true },
  });
}

export async function markAllAsRead(userId: string) {
  return prisma.notification.updateMany({
    where: { userId, read: false },
    data: { read: true },
  });
}

export async function deleteNotification(notificationId: string, userId: string) {
  return prisma.notification.deleteMany({
    where: { id: notificationId, userId },
  });
}

export async function notifyGroupAdded(params: {
  userId: string;
  groupId: string;
  groupName: string;
  inviterName?: string;
}) {
  return createNotification({
    userId: params.userId,
    title: `Added to group: ${params.groupName}`,
    body: params.inviterName
      ? `${params.inviterName} added you to "${params.groupName}"`
      : `You've been added to "${params.groupName}"`,
    type: 'INFO',
    eventType: 'group_invitation',
    relatedId: params.groupId,
    groupId: params.groupId,
    actionUrl: `/member/groups/${params.groupId}`,
    dedupeKey: `group-invitation:${params.groupId}:${params.userId}`,
  });
}

export async function notifyMemberJoined(params: {
  groupId: string;
  groupName: string;
  memberId: string;
  memberName: string;
  recipientUserIds: string[];
}) {
  return createBulkNotifications(
    params.recipientUserIds,
    `${params.memberName} joined ${params.groupName}`,
    `${params.memberName} is now a member of "${params.groupName}".`,
    'INFO',
    params.groupId,
    {
      eventType: 'member_joined',
      actionUrl: `/member/groups/${params.groupId}`,
      groupId: params.groupId,
      dedupeKeyPrefix: `member-joined:${params.groupId}:${params.memberId}`,
    },
  );
}

export async function notifyExpenseEvent(params: {
  eventType: 'expense_added' | 'expense_updated' | 'expense_deleted' | 'recurring_expense_created';
  groupId: string;
  groupName: string;
  expenseId: string;
  expenseTitle: string;
  amountPaise: number;
  actorName: string;
  recipientUserIds: string[];
  dedupeId: string;
}) {
  const amount = (params.amountPaise / 100).toFixed(2);
  let title: string;
  let body: string;
  let actionUrl: string;
  if (params.eventType === 'expense_added') {
    title = `New expense: ${params.expenseTitle}`;
    body = `${params.actorName} added "${params.expenseTitle}" (₹${amount}) in ${params.groupName}.`;
    actionUrl = `/member/expenses/${params.expenseId}`;
  } else if (params.eventType === 'expense_updated') {
    title = `Expense updated: ${params.expenseTitle}`;
    body = `${params.actorName} updated "${params.expenseTitle}" (₹${amount}) in ${params.groupName}.`;
    actionUrl = `/member/expenses/${params.expenseId}`;
  } else if (params.eventType === 'expense_deleted') {
    title = `Expense deleted: ${params.expenseTitle}`;
    body = `${params.actorName} removed "${params.expenseTitle}" (₹${amount}) from ${params.groupName}.`;
    actionUrl = `/member/groups/${params.groupId}`;
  } else {
    title = `Recurring expense: ${params.expenseTitle}`;
    body = `${params.actorName} created "${params.expenseTitle}" (₹${amount}) in ${params.groupName}.`;
    actionUrl = `/member/expenses/${params.expenseId}`;
  }

  return createBulkNotifications(
    params.recipientUserIds,
    title,
    body,
    'EXPENSE',
    params.expenseId,
    {
      eventType: params.eventType,
      actionUrl,
      groupId: params.groupId,
      dedupeKeyPrefix: `${params.eventType}:${params.dedupeId}`,
    },
  );
}

export async function notifyExpenseCreated(
  groupId: string,
  expenseId: string,
  expenseTitle: string,
  amount: number,
  creatorName: string,
  participantMemberIds: string[],
  paidByMemberId: string,
  groupName = 'your group',
  recipientUserIds: string[] = [],
) {
  void participantMemberIds;
  void paidByMemberId;
  return notifyExpenseEvent({
    eventType: 'expense_added',
    groupId,
    groupName,
    expenseId,
    expenseTitle,
    amountPaise: Math.round(amount * 100),
    actorName: creatorName,
    recipientUserIds,
    dedupeId: expenseId,
  });
}

export async function notifySettlementCreated(
  fromMemberId: string,
  toMemberName: string,
  expenseTitle: string,
  amount: number,
  groupName: string,
  settlementId: string,
) {
  return createNotification({
    userId: fromMemberId,
    title: `You owe ₹${amount} to ${toMemberName}`,
    body: `For "${expenseTitle}" in ${groupName}`,
    type: 'SETTLEMENT',
    eventType: 'payment_requested',
    relatedId: settlementId,
    actionUrl: '/member/settlements',
    dedupeKey: `payment-requested:${settlementId}:${fromMemberId}`,
  });
}

export async function notifyPaymentReported(
  toMemberId: string,
  fromMemberName: string,
  amount: number,
  expenseTitle: string,
  paymentId?: string,
  groupId?: string,
) {
  return createNotification({
    userId: toMemberId,
    title: `${fromMemberName} reported payment of ₹${amount}`,
    body: `For "${expenseTitle}" - awaiting your confirmation`,
    type: 'SETTLEMENT',
    eventType: 'payment_submitted',
    relatedId: paymentId,
    groupId,
    actionUrl: '/member/settlements',
    dedupeKey: paymentId ? `payment-submitted:${paymentId}:${toMemberId}` : undefined,
  });
}

export async function notifyPaymentConfirmed(
  fromMemberId: string,
  toMemberName: string,
  amount: number,
  expenseTitle: string,
  paymentId?: string,
  groupId?: string,
) {
  return createNotification({
    userId: fromMemberId,
    title: `Payment confirmed by ${toMemberName}`,
    body: `Your payment of ₹${amount} for "${expenseTitle}" was confirmed`,
    type: 'SETTLEMENT',
    eventType: 'payment_confirmed',
    relatedId: paymentId,
    groupId,
    actionUrl: '/member/settlements',
    dedupeKey: paymentId ? `payment-confirmed:${paymentId}:${fromMemberId}` : undefined,
  });
}

export async function notifyPaymentRejected(
  fromMemberId: string,
  toMemberName: string,
  amount: number,
  expenseTitle: string,
  reason?: string,
  paymentId?: string,
  groupId?: string,
) {
  return createNotification({
    userId: fromMemberId,
    title: `Payment rejected by ${toMemberName}`,
    body: `Your payment of ₹${amount} for "${expenseTitle}" was rejected${reason ? `: ${reason}` : ''}`,
    type: 'SETTLEMENT',
    eventType: 'payment_rejected',
    relatedId: paymentId,
    groupId,
    actionUrl: '/member/settlements',
    dedupeKey: paymentId ? `payment-rejected:${paymentId}:${fromMemberId}` : undefined,
  });
}

export async function notifySecurityEvent(params: {
  userId: string;
  title: string;
  body: string;
  dedupeKey?: string;
}) {
  return createNotification({
    userId: params.userId,
    title: params.title,
    body: params.body,
    type: 'INFO',
    eventType: 'security_event',
    actionUrl: '/member/profile',
    dedupeKey: params.dedupeKey,
  });
}
