import { PrismaClient, SettlementStatus } from '@prisma/client';

const prisma = new PrismaClient();

// Configuration flags
// Set EXECUTE=true to actually delete orphans (dry-run when false)
// Set INCLUDE_COMPLETED=true to also delete COMPLETED orphan settlements
const EXECUTE = process.env.EXECUTE === 'true';
const INCLUDE_COMPLETED = process.env.INCLUDE_COMPLETED === 'true';

async function main() {
  console.log('=== Orphaned Settlements Cleanup Script ===');
  console.log(`EXECUTE=${EXECUTE}, INCLUDE_COMPLETED=${INCLUDE_COMPLETED}\n`);

  // Step 1: Confirm raw DB expense count
  const expenseCount = await prisma.expense.count();
  console.log(`Raw DB expense count: ${expenseCount}`);

  // Step 2: Find orphan settlements (expenseId is null)
  const whereClause: any = {
    expenseId: null,
  };
  if (!INCLUDE_COMPLETED) {
    whereClause.status = {
      not: SettlementStatus.COMPLETED,
    };
  }

  const orphans = await prisma.settlement.findMany({
    where: whereClause,
    include: {
      fromMember: { select: { id: true, name: true, userId: true } },
      toMember: { select: { id: true, name: true, userId: true } },
      group: { select: { id: true, name: true } },
      payments: { select: { id: true, amount: true, status: true, method: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  console.log(`\nFound ${orphans.length} orphan settlement(s) with expenseId=null:\n`);

  if (orphans.length === 0) {
    console.log('No orphan settlements found. Nothing to clean up.');
    await prisma.$disconnect();
    return;
  }

  let totalAmount = 0;
  for (const s of orphans) {
    const amount = Number(s.amount);
    totalAmount += amount;
    const paymentList = s.payments
      .map((p) => `  Payment ${p.id}: amount=${p.amount}, status=${p.status}, method=${p.method}`)
      .join('\n');
    console.log(
      `Settlement ${s.id}\n` +
      `  amount=${s.amount}, status=${s.status}\n` +
      `  fromMember: ${s.fromMember.name} (${s.fromMember.userId})\n` +
      `  toMember: ${s.toMember.name} (${s.toMember.userId})\n` +
      `  group: ${s.group.name} (${s.group.id})\n` +
      `  createdAt: ${s.createdAt}\n` +
      `  payments:\n${paymentList}\n`
    );
  }
  console.log(`Total orphan settlement amount: ${totalAmount.toFixed(2)}`);

  // Step 3: Execute deletion if flag is set
  if (EXECUTE) {
    const orphanIds = orphans.map((s) => s.id);

    // Delete notifications referencing these orphan settlement IDs
    const notificationResult = await prisma.$transaction(async (tx) => {
      const deletedNotifications = await tx.notification.deleteMany({
        where: { relatedId: { in: orphanIds } },
      });

      // Delete orphan settlements (cascades their Payment rows via onDelete: Cascade)
      const deletedSettlements = await tx.settlement.deleteMany({
        where: { id: { in: orphanIds } },
      });

      return { deletedNotifications, deletedSettlements };
    });

    console.log(
      `\nExecuted cleanup:\n` +
      `  Deleted ${notificationResult.deletedNotifications.count} notification(s)\n` +
      `  Deleted ${notificationResult.deletedSettlements.count} settlement(s)\n`
    );
  } else {
    console.log('\nDRY RUN: No deletions performed. Set EXECUTE=true to actually delete.');
  }

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('Script failed:', err);
  process.exit(1);
});
