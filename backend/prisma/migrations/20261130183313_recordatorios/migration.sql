-- CreateEnum
CREATE TYPE "estado_recordatorio" AS ENUM ('activo', 'pausado', 'terminado');

-- CreateEnum
CREATE TYPE "tipo_repeticion" AS ENUM ('una_vez', 'diaria', 'semanal', 'mensual', 'anual');

-- CreateTable
CREATE TABLE "recordatorio" (
    "rec_id" SERIAL NOT NULL,
    "rec_fkusuario" INTEGER NOT NULL,
    "rec_fkorganizacion" INTEGER,
    "rec_titulo" VARCHAR(255) NOT NULL,
    "rec_descripcion" TEXT NOT NULL DEFAULT '',
    "rec_estado" "estado_recordatorio" NOT NULL DEFAULT 'activo',
    "rec_para_todos" BOOLEAN NOT NULL DEFAULT false,
    "rec_zona_horaria" VARCHAR(64) NOT NULL,
    "rec_fecha_inicio" DATE NOT NULL,
    "rec_hora_local" VARCHAR(5) NOT NULL,
    "rec_tipo_repeticion" "tipo_repeticion" NOT NULL DEFAULT 'una_vez',
    "rec_intervalo" INTEGER NOT NULL DEFAULT 1,
    "rec_dias_semana" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "rec_fecha_fin" DATE,
    "rec_max_repeticiones" INTEGER,
    "rec_proxima_ocurrencia" TIMESTAMP(3),
    "rec_ultimo_envio_en" TIMESTAMP(3),
    "rec_ocurrencias_enviadas" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "recordatorio_pkey" PRIMARY KEY ("rec_id")
);

-- CreateTable
CREATE TABLE "recordatorio_destinatario" (
    "rde_fkorganizacion" INTEGER NOT NULL,
    "rde_fkrecordatorio" INTEGER NOT NULL,
    "rde_fkusuario" INTEGER NOT NULL,

    CONSTRAINT "recordatorio_destinatario_pkey" PRIMARY KEY ("rde_fkrecordatorio","rde_fkusuario")
);

-- CreateIndex
CREATE INDEX "recordatorio_rec_fkusuario_idx" ON "recordatorio"("rec_fkusuario");

-- CreateIndex
CREATE INDEX "recordatorio_rec_fkorganizacion_idx" ON "recordatorio"("rec_fkorganizacion");

-- CreateIndex
CREATE INDEX "recordatorio_rec_estado_deleted_at_rec_proxima_ocurrencia_idx" ON "recordatorio"("rec_estado", "deleted_at", "rec_proxima_ocurrencia");

-- CreateIndex
CREATE UNIQUE INDEX "recordatorio_rec_fkorganizacion_rec_id_key" ON "recordatorio"("rec_fkorganizacion", "rec_id");

-- CreateIndex
CREATE INDEX "recordatorio_destinatario_rde_fkorganizacion_rde_fkusuario_idx" ON "recordatorio_destinatario"("rde_fkorganizacion", "rde_fkusuario");

-- AddForeignKey
ALTER TABLE "recordatorio" ADD CONSTRAINT "recordatorio_rec_fkusuario_fkey" FOREIGN KEY ("rec_fkusuario") REFERENCES "usuario"("usr_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recordatorio" ADD CONSTRAINT "recordatorio_rec_fkorganizacion_fkey" FOREIGN KEY ("rec_fkorganizacion") REFERENCES "organizacion"("org_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recordatorio_destinatario" ADD CONSTRAINT "recordatorio_destinatario_rde_fkorganizacion_rde_fkrecorda_fkey" FOREIGN KEY ("rde_fkorganizacion", "rde_fkrecordatorio") REFERENCES "recordatorio"("rec_fkorganizacion", "rec_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recordatorio_destinatario" ADD CONSTRAINT "recordatorio_destinatario_rde_fkorganizacion_rde_fkusuario_fkey" FOREIGN KEY ("rde_fkorganizacion", "rde_fkusuario") REFERENCES "miembro_organizacion"("mor_fkorganizacion", "mor_fkusuario") ON DELETE CASCADE ON UPDATE CASCADE;
