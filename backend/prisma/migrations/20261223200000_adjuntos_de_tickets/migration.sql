-- AlterTable
ALTER TABLE "adjunto" ADD COLUMN     "adj_fkticket" INTEGER,
ADD COLUMN     "adj_fkticket_mensaje" INTEGER;

-- CreateIndex
CREATE INDEX "adjunto_adj_fkticket_idx" ON "adjunto"("adj_fkticket");

-- CreateIndex
CREATE INDEX "adjunto_adj_fkticket_mensaje_idx" ON "adjunto"("adj_fkticket_mensaje");

-- AddForeignKey
ALTER TABLE "adjunto" ADD CONSTRAINT "adjunto_adj_fkticket_fkey" FOREIGN KEY ("adj_fkticket") REFERENCES "ticket"("tck_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adjunto" ADD CONSTRAINT "adjunto_adj_fkticket_mensaje_fkey" FOREIGN KEY ("adj_fkticket_mensaje") REFERENCES "ticket_mensaje"("tkm_id") ON DELETE CASCADE ON UPDATE CASCADE;

