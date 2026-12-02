-- Kudos are removed from WIRKY Connect (decided by the project owner, ADR 0014): their posts go first,
-- with their reactions and comments (ON DELETE CASCADE), then the column, the constraint and the enum value.
DELETE FROM "posts" WHERE "kind"::text = 'kudos';
DELETE FROM "notifications" WHERE "type" = 'kudos';
ALTER TABLE "posts" DROP CONSTRAINT IF EXISTS "posts_kudos_complete";

-- CreateEnum
CREATE TYPE "ClubRole" AS ENUM ('member', 'leader');

-- CreateEnum
CREATE TYPE "MeetupAnswer" AS ENUM ('yes', 'no');

-- AlterEnum
BEGIN;
CREATE TYPE "PostKind_new" AS ENUM ('new_joiner', 'announcement', 'general', 'club');
ALTER TABLE "posts" ALTER COLUMN "kind" TYPE "PostKind_new" USING ("kind"::text::"PostKind_new");
ALTER TYPE "PostKind" RENAME TO "PostKind_old";
ALTER TYPE "PostKind_new" RENAME TO "PostKind";
DROP TYPE "public"."PostKind_old";
COMMIT;

-- AlterTable
ALTER TABLE "club_memberships" ADD COLUMN     "role" "ClubRole" NOT NULL DEFAULT 'member';

-- AlterTable
ALTER TABLE "clubs" ADD COLUMN     "usual_place" TEXT;

-- AlterTable
ALTER TABLE "posts" DROP COLUMN "kudos_kind";

-- DropEnum
DROP TYPE "KudosKind";

-- CreateTable
CREATE TABLE "club_meetups" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ NOT NULL,
    "place" TEXT NOT NULL,
    "map_url" TEXT,
    "price_minor" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'MAD',
    "capacity" INTEGER,
    "notes" TEXT,
    "created_by" UUID NOT NULL,
    "cancelled_at" TIMESTAMPTZ,
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "club_meetups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "club_meetup_responses" (
    "id" UUID NOT NULL,
    "meetup_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "answer" "MeetupAnswer" NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "club_meetup_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "club_meetups_club_id_starts_at_idx" ON "club_meetups"("club_id", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "club_meetup_responses_meetup_id_person_id_key" ON "club_meetup_responses"("meetup_id", "person_id");

-- AddForeignKey
ALTER TABLE "club_meetups" ADD CONSTRAINT "club_meetups_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_meetups" ADD CONSTRAINT "club_meetups_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_meetup_responses" ADD CONSTRAINT "club_meetup_responses_meetup_id_fkey" FOREIGN KEY ("meetup_id") REFERENCES "club_meetups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_meetup_responses" ADD CONSTRAINT "club_meetup_responses_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Data rules (ADR 0014)
ALTER TABLE "club_meetups" ADD CONSTRAINT "club_meetups_capacity_positive" CHECK ("capacity" IS NULL OR "capacity" > 0);
ALTER TABLE "club_meetups" ADD CONSTRAINT "club_meetups_price_not_negative" CHECK ("price_minor" IS NULL OR "price_minor" >= 0);
ALTER TABLE "club_meetups" ADD CONSTRAINT "club_meetups_map_https" CHECK ("map_url" IS NULL OR "map_url" LIKE 'https://%');
