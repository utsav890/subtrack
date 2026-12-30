-- SubTrack 2.0: item-level expense splitting and centralized notifications
ALTER TYPE "SplitMethod" ADD VALUE IF NOT EXISTS 'ITEM';

ALTER TABLE "Expense"
  ADD COLUMN IF NOT EXISTS "subtotalPaise" BIGINT,
  ADD COLUMN IF NOT EXISTS "taxPaise" BIGINT,
  ADD COLUMN IF NOT EXISTS "discountPaise" BIGINT,
  ADD COLUMN IF NOT EXISTS "tipPaise" BIGINT,
  ADD COLUMN IF NOT EXISTS "additionalChargePaise" BIGINT;

CREATE TABLE IF NOT EXISTS "ExpenseItem" (
  "id" TEXT NOT NULL,
  "expenseId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "unitPricePaise" BIGINT NOT NULL,
  "totalPaise" BIGINT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExpenseItem_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ExpenseItem_expenseId_idx" ON "ExpenseItem"("expenseId");
ALTER TABLE "ExpenseItem" ADD CONSTRAINT "ExpenseItem_expenseId_fkey"
  FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "ExpenseItemAssignment" (
  "id" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "sharePaise" BIGINT NOT NULL,
  CONSTRAINT "ExpenseItemAssignment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ExpenseItemAssignment_itemId_memberId_key"
  ON "ExpenseItemAssignment"("itemId", "memberId");
CREATE INDEX IF NOT EXISTS "ExpenseItemAssignment_itemId_idx" ON "ExpenseItemAssignment"("itemId");
CREATE INDEX IF NOT EXISTS "ExpenseItemAssignment_memberId_idx" ON "ExpenseItemAssignment"("memberId");
ALTER TABLE "ExpenseItemAssignment" ADD CONSTRAINT "ExpenseItemAssignment_itemId_fkey"
  FOREIGN KEY ("itemId") REFERENCES "ExpenseItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExpenseItemAssignment" ADD CONSTRAINT "ExpenseItemAssignment_memberId_fkey"
  FOREIGN KEY ("memberId") REFERENCES "GroupMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Notification"
  ADD COLUMN IF NOT EXISTS "eventType" TEXT,
  ADD COLUMN IF NOT EXISTS "actionUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "groupId" TEXT,
  ADD COLUMN IF NOT EXISTS "dedupeKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Notification_dedupeKey_key" ON "Notification"("dedupeKey");
CREATE INDEX IF NOT EXISTS "Notification_eventType_idx" ON "Notification"("eventType");
CREATE INDEX IF NOT EXISTS "Notification_groupId_idx" ON "Notification"("groupId");
