-- AlterEnum
ALTER TYPE "estado_tarea" ADD VALUE 'en_revision';

-- AlterTable
ALTER TABLE "tarea" ADD COLUMN     "tar_fkrevisor" INTEGER;

-- AddForeignKey
ALTER TABLE "tarea" ADD CONSTRAINT "tarea_tar_fkrevisor_fkey" FOREIGN KEY ("tar_fkrevisor") REFERENCES "usuario"("usr_id") ON DELETE SET NULL ON UPDATE CASCADE;
