-- CreateEnum
CREATE TYPE "KudosKind" AS ENUM ('thanks', 'well_done', 'teamwork', 'helping_hand');

-- CreateEnum
CREATE TYPE "ClubIcon" AS ENUM ('football', 'gaming', 'running', 'music', 'reading', 'other');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PostKind" ADD VALUE 'kudos';
ALTER TYPE "PostKind" ADD VALUE 'club';

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "club_id" UUID,
ADD COLUMN     "kudos_kind" "KudosKind";

-- CreateTable
CREATE TABLE "clubs" (
    "id" UUID NOT NULL,
    "icon" "ClubIcon" NOT NULL,
    "name_fr" TEXT NOT NULL,
    "name_en" TEXT,
    "description_fr" TEXT,
    "description_en" TEXT,
    "entity" "Entity",
    "archived_at" TIMESTAMPTZ,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "clubs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "club_memberships" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "club_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "club_memberships_person_id_idx" ON "club_memberships"("person_id");

-- CreateIndex
CREATE UNIQUE INDEX "club_memberships_club_id_person_id_key" ON "club_memberships"("club_id", "person_id");

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data rules (ADR 0014). kind::text: new enum values cannot be used in the transaction that adds them.
ALTER TABLE "posts" ADD CONSTRAINT "posts_kudos_complete"
  CHECK ("kind"::text <> 'kudos' OR ("subject_person_id" IS NOT NULL AND "kudos_kind" IS NOT NULL));
ALTER TABLE "posts" ADD CONSTRAINT "posts_club_has_club"
  CHECK ("kind"::text <> 'club' OR "club_id" IS NOT NULL);
