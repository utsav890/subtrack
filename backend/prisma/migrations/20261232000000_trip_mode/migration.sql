-- SubTrack Trip Mode: trips are backed by an isolated Group so the existing
-- expense, balance, settlement and ledger engine is reused without duplication.
CREATE TYPE "TripStatus" AS ENUM ('UPCOMING', 'ACTIVE', 'COMPLETED', 'ARCHIVED');

ALTER TABLE "Group"
  ADD COLUMN IF NOT EXISTS "isTrip" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "Group_isTrip_idx" ON "Group"("isTrip");

CREATE TABLE IF NOT EXISTS "Trip" (
  "id" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "destination" TEXT NOT NULL,
  "description" TEXT,
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3) NOT NULL,
  "coverImageUrl" TEXT,
  "budgetPaise" BIGINT,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" "TripStatus" NOT NULL DEFAULT 'UPCOMING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Trip_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Trip_groupId_key" ON "Trip"("groupId");
CREATE INDEX IF NOT EXISTS "Trip_creatorId_idx" ON "Trip"("creatorId");
CREATE INDEX IF NOT EXISTS "Trip_status_idx" ON "Trip"("status");
CREATE INDEX IF NOT EXISTS "Trip_startDate_idx" ON "Trip"("startDate");
CREATE INDEX IF NOT EXISTS "Trip_endDate_idx" ON "Trip"("endDate");

ALTER TABLE "Trip" ADD CONSTRAINT "Trip_groupId_fkey"
  FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "TripItineraryItem" (
  "id" TEXT NOT NULL,
  "tripId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "time" TEXT,
  "location" TEXT,
  "description" TEXT,
  "estimatedCostPaise" BIGINT,
  "notes" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TripItineraryItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TripItineraryItem_tripId_date_idx" ON "TripItineraryItem"("tripId", "date");
CREATE INDEX IF NOT EXISTS "TripItineraryItem_createdById_idx" ON "TripItineraryItem"("createdById");

ALTER TABLE "TripItineraryItem" ADD CONSTRAINT "TripItineraryItem_tripId_fkey"
  FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TripItineraryItem" ADD CONSTRAINT "TripItineraryItem_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
