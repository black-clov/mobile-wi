-- AlterTable
ALTER TABLE "club_meetups" ADD COLUMN     "players_per_team" INTEGER;


-- 1 to 11 players per team (five-a-side, seven-a-side, eleven-a-side).
ALTER TABLE "club_meetups" ADD CONSTRAINT "club_meetups_players_per_team_range" CHECK ("players_per_team" IS NULL OR "players_per_team" BETWEEN 1 AND 11);
