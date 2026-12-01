-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "tombola_id" UUID;

-- CreateTable
CREATE TABLE "tombolas" (
    "id" UUID NOT NULL,
    "title_fr" TEXT NOT NULL,
    "title_en" TEXT,
    "description_fr" TEXT,
    "description_en" TEXT,
    "entity" "Entity",
    "entries_close_at" TIMESTAMPTZ NOT NULL,
    "draw_at" TIMESTAMPTZ NOT NULL,
    "opened_at" TIMESTAMPTZ,
    "seed_commitment" TEXT,
    "seed_cipher" TEXT,
    "seed_revealed" TEXT,
    "draw_tickets" INTEGER[],
    "tickets_frozen_at" TIMESTAMPTZ,
    "winners_announced_at" TIMESTAMPTZ,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "tombolas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tombola_prizes" (
    "id" UUID NOT NULL,
    "tombola_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "label_fr" TEXT NOT NULL,
    "label_en" TEXT,
    "winner_entry_id" UUID,
    "drawn_at" TIMESTAMPTZ,
    "drawn_by" UUID,
    "announce_consent" BOOLEAN,
    "consent_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "tombola_prizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tombola_entries" (
    "id" UUID NOT NULL,
    "tombola_id" UUID NOT NULL,
    "person_id" UUID NOT NULL,
    "ticket_number" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "tombola_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tombolas_draw_at_idx" ON "tombolas"("draw_at");

-- CreateIndex
CREATE UNIQUE INDEX "tombola_prizes_winner_entry_id_key" ON "tombola_prizes"("winner_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "tombola_prizes_tombola_id_position_key" ON "tombola_prizes"("tombola_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "tombola_entries_tombola_id_person_id_key" ON "tombola_entries"("tombola_id", "person_id");

-- CreateIndex
CREATE UNIQUE INDEX "tombola_entries_tombola_id_ticket_number_key" ON "tombola_entries"("tombola_id", "ticket_number");

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_tombola_id_fkey" FOREIGN KEY ("tombola_id") REFERENCES "tombolas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tombolas" ADD CONSTRAINT "tombolas_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tombola_prizes" ADD CONSTRAINT "tombola_prizes_tombola_id_fkey" FOREIGN KEY ("tombola_id") REFERENCES "tombolas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tombola_prizes" ADD CONSTRAINT "tombola_prizes_winner_entry_id_fkey" FOREIGN KEY ("winner_entry_id") REFERENCES "tombola_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tombola_entries" ADD CONSTRAINT "tombola_entries_tombola_id_fkey" FOREIGN KEY ("tombola_id") REFERENCES "tombolas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tombola_entries" ADD CONSTRAINT "tombola_entries_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Data rules (ADR 0014)
ALTER TABLE "tombolas" ADD CONSTRAINT "tombolas_entries_close_before_draw" CHECK ("entries_close_at" <= "draw_at");
ALTER TABLE "tombola_prizes" ADD CONSTRAINT "tombola_prizes_position_positive" CHECK ("position" >= 1);
ALTER TABLE "tombola_entries" ADD CONSTRAINT "tombola_entries_ticket_positive" CHECK ("ticket_number" >= 1);

-- The draw cannot be run again: once set, the seed commitment, the encrypted seed and the frozen ticket list
-- never change, and a drawn prize keeps its winner.
CREATE OR REPLACE FUNCTION wirky_protect_tombola_draw() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.opened_at IS NOT NULL THEN
      RAISE EXCEPTION 'Tombola % was opened and cannot be deleted', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF (OLD.seed_commitment IS NOT NULL AND NEW.seed_commitment IS DISTINCT FROM OLD.seed_commitment)
     OR (OLD.seed_cipher IS NOT NULL AND NEW.seed_cipher IS DISTINCT FROM OLD.seed_cipher)
     OR (OLD.seed_revealed IS NOT NULL AND NEW.seed_revealed IS DISTINCT FROM OLD.seed_revealed)
     OR (OLD.tickets_frozen_at IS NOT NULL AND (NEW.draw_tickets IS DISTINCT FROM OLD.draw_tickets
         OR NEW.tickets_frozen_at IS DISTINCT FROM OLD.tickets_frozen_at)) THEN
    RAISE EXCEPTION 'The draw of tombola % is locked', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tombolas_draw_locked
  BEFORE UPDATE OR DELETE ON tombolas
  FOR EACH ROW EXECUTE FUNCTION wirky_protect_tombola_draw();

CREATE OR REPLACE FUNCTION wirky_protect_drawn_prize() RETURNS trigger AS $$
BEGIN
  IF OLD.winner_entry_id IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Drawn prize % cannot be deleted', OLD.id USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.winner_entry_id IS DISTINCT FROM OLD.winner_entry_id OR NEW.position <> OLD.position
       OR NEW.drawn_at IS DISTINCT FROM OLD.drawn_at THEN
      RAISE EXCEPTION 'Drawn prize % is locked', OLD.id USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tombola_prizes_drawn_locked
  BEFORE UPDATE OR DELETE ON tombola_prizes
  FOR EACH ROW EXECUTE FUNCTION wirky_protect_drawn_prize();

-- A ticket stays once the ticket list is frozen for the draw.
CREATE OR REPLACE FUNCTION wirky_protect_frozen_tickets() RETURNS trigger AS $$
DECLARE
  frozen timestamptz;
BEGIN
  SELECT tickets_frozen_at INTO frozen FROM tombolas WHERE id = COALESCE(NEW.tombola_id, OLD.tombola_id);
  IF frozen IS NOT NULL THEN
    RAISE EXCEPTION 'Tickets are frozen for the draw' USING ERRCODE = 'check_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tombola_entries_frozen
  BEFORE INSERT OR UPDATE OR DELETE ON tombola_entries
  FOR EACH ROW EXECUTE FUNCTION wirky_protect_frozen_tickets();
