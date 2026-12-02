-- The project owner asked to show no price on club matches (ADR 0016).
ALTER TABLE "club_meetups" DROP CONSTRAINT IF EXISTS "club_meetups_price_not_negative";
-- AlterTable
ALTER TABLE "club_meetups" DROP COLUMN "currency",
DROP COLUMN "price_minor";
