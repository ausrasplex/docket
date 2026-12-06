-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "undo" JSONB,
ADD COLUMN     "undoneAt" TIMESTAMP(3);
