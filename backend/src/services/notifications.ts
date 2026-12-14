import { prisma } from '../config/prisma';
import { NotificationType } from '@prisma/client';

interface CreateNotificationParams {
  userId: string;
  title: string;
  body: string;
  type: NotificationType;
  relatedId?: string;
}

export async function createNotification(params: CreateNotificationParams) {
  await prisma.notification.create({
    data: {
      userId: params.userId,
      title: params.title,
      body: params.body,
      type: params.type,
      relatedId: params.relatedId,
    },
  });
}

export async function createBulkNotifications(
  userIds: string[],
  title: string,
  body: string,
  type: NotificationType,
  relatedId?: string
) {
  await prisma.notification.createMany({
    data: userIds.map((userId) => ({
      userId,
      title,
      body,
      type,
      relatedId,
    })),
  });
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
  await prisma.notification.updateMany({
    where: { id: notificationId, userId },
    data: { read: true },
  });
}

export async function markAllAsRead(userId: string) {
  await prisma.notification.updateMany({
    where: { userId, read: false },
    data: { read: true },
  });
}

export async function notifyExpenseCreated(
  groupId: string,
  expenseId: string,
  expenseTitle: string,
  amount: number,
  creatorName: string,
  participantMemberIds: string[],
  paidByMemberId: string
) {
  const payers = participantMemberIds.filter((id) => id !== paidByMemberId);
  if (payers.length === 0) return;

  await createBulkNotifications(
    payers,
    `New expense: ${expenseTitle}`,
    `${creatorName} added "${expenseTitle}" (₹${amount}) in your group`,
    'EXPENSE',
    expenseId
  );
}

export async function notifySettlementCreated(
  fromMemberId: string,
  toMemberName: string,
  expenseTitle: string,
  amount: number,
  groupName: string,
  settlementId: string
) {
  await createNotification({
    userId: fromMemberId,
    title: `You owe ₹${amount} to ${toMemberName}`,
    body: `For "${expenseTitle}" in ${groupName}`,
    type: 'SETTLEMENT',
    relatedId: settlementId,
  });
}

export async function notifyPaymentReported(
  toMemberId: string,
  fromMemberName: string,
  amount: number,
  expenseTitle: string,
  paymentId: string
) {
  await createNotification({
    userId: toMemberId,
    title: `${fromMemberName} reported payment of ₹${amount}`,
    body: `For "${expenseTitle}" - awaiting your confirmation`,
    type: 'SETTLEMENT',
    relatedId: paymentId,
  });
}

export async function notifyPaymentConfirmed(
  fromMemberId: string,
  toMemberName: string,
  amount: number,
  expenseTitle: string
) {
  await createNotification({
    userId: fromMemberId,
    title: `Payment confirmed by ${toMemberName}`,
    body: `Your payment of ₹${amount} for "${expenseTitle}" was confirmed`,
    type: 'SETTLEMENT',
  });
}

export async function notifyPaymentRejected(
  fromMemberId: string,
  toMemberName: string,
  amount: number,
  expenseTitle: string,
  reason?: string
) {
  await createNotification({
    userId: fromMemberId,
    title: `Payment rejected by ${toMemberName}`,
    body: `Your payment of ₹${amount} for "${expenseTitle}" was rejected${reason ? `: ${reason}` : ''}`,
    type: 'SETTLEMENT',
  });
}