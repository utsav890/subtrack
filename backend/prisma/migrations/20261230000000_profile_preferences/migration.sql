-- Add System theme option and persisted notification preferences.
ALTER TYPE "ThemePreference" ADD VALUE IF NOT EXISTS 'SYSTEM';

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "notifyPush" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "notifyWeeklyEmail" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "notifySettlementReminders" BOOLEAN NOT NULL DEFAULT true;
