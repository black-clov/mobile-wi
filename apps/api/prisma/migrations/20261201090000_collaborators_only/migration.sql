-- Everyone using the app is a collaborator (ADR 0011): no candidate role or status any more.
-- Role "consultant" becomes "collaborator"; "candidate" roles merge into it.
-- Status "candidate" becomes "onboarding"; status "consultant" becomes "active".

-- RoleCode
CREATE TYPE "RoleCode_new" AS ENUM ('collaborator', 'recruiter', 'hr', 'delivery_manager', 'finance', 'super_admin');
DELETE FROM "user_roles" r
  WHERE r."role" = 'candidate'
    AND EXISTS (SELECT 1 FROM "user_roles" o WHERE o."user_id" = r."user_id" AND o."role" = 'consultant');
ALTER TABLE "user_roles" ALTER COLUMN "role" TYPE "RoleCode_new" USING (
  CASE "role"::text WHEN 'consultant' THEN 'collaborator' WHEN 'candidate' THEN 'collaborator' ELSE "role"::text END
)::"RoleCode_new";
DROP TYPE "RoleCode";
ALTER TYPE "RoleCode_new" RENAME TO "RoleCode";

-- PersonStatus
CREATE TYPE "PersonStatus_new" AS ENUM ('onboarding', 'active', 'alumni');
ALTER TABLE "people" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "people" ALTER COLUMN "status" TYPE "PersonStatus_new" USING (
  CASE "status"::text WHEN 'candidate' THEN 'onboarding' WHEN 'consultant' THEN 'active' ELSE "status"::text END
)::"PersonStatus_new";
ALTER TABLE "people" ALTER COLUMN "status" SET DEFAULT 'onboarding';
DROP TYPE "PersonStatus";
ALTER TYPE "PersonStatus_new" RENAME TO "PersonStatus";
