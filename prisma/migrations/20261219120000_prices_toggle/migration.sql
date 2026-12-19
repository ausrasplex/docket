-- AlterTable: every existing item keeps tracking prices
ALTER TABLE "Fixture" ADD COLUMN     "pricesEnabled" BOOLEAN NOT NULL DEFAULT true;

-- New items start with Track Prices off
ALTER TABLE "Fixture" ALTER COLUMN "pricesEnabled" SET DEFAULT false;
