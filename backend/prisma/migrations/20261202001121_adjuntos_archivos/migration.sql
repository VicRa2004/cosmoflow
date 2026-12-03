-- AlterTable
ALTER TABLE "adjunto" ADD COLUMN     "adj_fknota" INTEGER,
ADD COLUMN     "adj_fktarea" INTEGER,
ADD COLUMN     "adj_nombre" VARCHAR(255);

-- CreateIndex
CREATE INDEX "adjunto_adj_fktarea_idx" ON "adjunto"("adj_fktarea");

-- CreateIndex
CREATE INDEX "adjunto_adj_fknota_idx" ON "adjunto"("adj_fknota");

-- AddForeignKey
ALTER TABLE "adjunto" ADD CONSTRAINT "adjunto_adj_fktarea_fkey" FOREIGN KEY ("adj_fktarea") REFERENCES "tarea"("tar_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adjunto" ADD CONSTRAINT "adjunto_adj_fknota_fkey" FOREIGN KEY ("adj_fknota") REFERENCES "nota"("not_id") ON DELETE SET NULL ON UPDATE CASCADE;
