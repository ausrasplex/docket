-- AlterTable
ALTER TABLE "Fixture" ADD COLUMN     "worksWithEnabled" BOOLEAN NOT NULL DEFAULT false;

-- Keep the Works With card on items that already have links; items without any start with it off
UPDATE "Fixture" SET "worksWithEnabled" = true
WHERE "id" IN (SELECT "aId" FROM "WorksWith" UNION SELECT "bId" FROM "WorksWith");
