import { prisma } from '../config/prisma';

export async function deleteGroupCascade(groupId: string): Promise<void> {
  const group = await prisma.group.findUnique({ where: { id: groupId } });
  if (!group) {
    throw new Error('Group not found');
  }

  await prisma.$transaction(async (tx) => {
    // Remove payments for settlements in this group.
    await tx.payment.deleteMany({ where: { settlement: { groupId } } });

    // Remove financial transactions tied to this group.
    await tx.financialTransaction.deleteMany({ where: { groupId } });

    // Collect expense ids so dependent records can be removed first.
    const expenses = await tx.expense.findMany({
      where: { groupId },
      select: { id: true },
    });
    const expenseIds = expenses.map((expense) => expense.id);

    if (expenseIds.length > 0) {
      const items = await tx.expenseItem.findMany({
        where: { expenseId: { in: expenseIds } },
        select: { id: true },
      });
      const itemIds = items.map((item) => item.id);

      if (itemIds.length > 0) {
        await tx.expenseItemAssignment.deleteMany({
          where: { itemId: { in: itemIds } },
        });
      }

      await tx.expenseItem.deleteMany({ where: { expenseId: { in: expenseIds } } });
      await tx.expenseShare.deleteMany({ where: { expenseId: { in: expenseIds } } });
      await tx.expensePayer.deleteMany({ where: { expenseId: { in: expenseIds } } });
      await tx.expenseRevision.deleteMany({ where: { expenseId: { in: expenseIds } } });
    }

    // Remove billing cycles and members for subscriptions in this group.
    const subscriptions = await tx.subscription.findMany({
      where: { groupId },
      select: { id: true },
    });
    const subscriptionIds = subscriptions.map((subscription) => subscription.id);

    if (subscriptionIds.length > 0) {
      await tx.billingCycle.deleteMany({
        where: { subscriptionId: { in: subscriptionIds } },
      });
      await tx.subscriptionMember.deleteMany({
        where: { subscriptionId: { in: subscriptionIds } },
      });
    }

    // Remove settlements, expenses, and subscriptions.
    await tx.settlement.deleteMany({ where: { groupId } });
    await tx.expense.deleteMany({ where: { groupId } });
    await tx.subscription.deleteMany({ where: { groupId } });

    // Remove trip data for this group.
    const trip = await tx.trip.findUnique({ where: { groupId } });
    if (trip) {
      await tx.tripItineraryItem.deleteMany({ where: { tripId: trip.id } });
      await tx.trip.delete({ where: { id: trip.id } });
    }

    // Remove activity and membership records.
    await tx.activity.deleteMany({ where: { groupId } });
    await tx.groupMember.deleteMany({ where: { groupId } });
    await tx.auditLog.deleteMany({ where: { groupId } });

    // Finally remove the group itself.
    await tx.group.delete({ where: { id: groupId } });
  });
}