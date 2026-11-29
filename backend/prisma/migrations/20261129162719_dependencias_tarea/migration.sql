-- #229: una tarea puede depender de varias. Cada `tar_fkdepende_de` pasa a una fila.

-- CreateTable
CREATE TABLE "dependencia_tarea" (
    "dta_fktarea" INTEGER NOT NULL,
    "dta_fkdepende_de" INTEGER NOT NULL,

    CONSTRAINT "dependencia_tarea_pkey" PRIMARY KEY ("dta_fktarea","dta_fkdepende_de")
);

-- CreateIndex
CREATE INDEX "dependencia_tarea_dta_fkdepende_de_idx" ON "dependencia_tarea"("dta_fkdepende_de");

-- AddForeignKey
ALTER TABLE "dependencia_tarea" ADD CONSTRAINT "dependencia_tarea_dta_fktarea_fkey" FOREIGN KEY ("dta_fktarea") REFERENCES "tarea"("tar_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dependencia_tarea" ADD CONSTRAINT "dependencia_tarea_dta_fkdepende_de_fkey" FOREIGN KEY ("dta_fkdepende_de") REFERENCES "tarea"("tar_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Migra las dependencias simples antes de quitar la columna
INSERT INTO "dependencia_tarea" ("dta_fktarea", "dta_fkdepende_de")
SELECT "tar_id", "tar_fkdepende_de" FROM "tarea" WHERE "tar_fkdepende_de" IS NOT NULL;

-- DropForeignKey
ALTER TABLE "tarea" DROP CONSTRAINT "tarea_tar_fkdepende_de_fkey";

-- AlterTable
ALTER TABLE "tarea" DROP COLUMN "tar_fkdepende_de";
