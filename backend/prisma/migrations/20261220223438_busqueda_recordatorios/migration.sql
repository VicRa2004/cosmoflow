-- CreateIndex
CREATE INDEX "recordatorio_rec_titulo_idx" ON "recordatorio" USING GIN ("rec_titulo" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "recordatorio_rec_descripcion_idx" ON "recordatorio" USING GIN ("rec_descripcion" gin_trgm_ops);
