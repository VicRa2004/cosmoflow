-- AlterTable
ALTER TABLE "nota" ADD COLUMN     "not_version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "tarea" ADD COLUMN     "tar_version" INTEGER NOT NULL DEFAULT 1;
