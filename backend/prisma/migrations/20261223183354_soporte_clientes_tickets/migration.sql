-- CreateEnum
CREATE TYPE "tipo_miembro" AS ENUM ('interno', 'cliente');

-- CreateEnum
CREATE TYPE "tipo_ticket" AS ENUM ('falla', 'solicitud', 'duda');

-- CreateEnum
CREATE TYPE "estado_ticket" AS ENUM ('abierto', 'en_progreso', 'esperando_cliente', 'resuelto', 'cerrado');

-- AlterTable
ALTER TABLE "invitacion" ADD COLUMN     "inv_proyectos" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "inv_tipo" "tipo_miembro" NOT NULL DEFAULT 'interno';

-- AlterTable
ALTER TABLE "miembro_organizacion" ADD COLUMN     "mor_tipo" "tipo_miembro" NOT NULL DEFAULT 'interno';

-- AlterTable
ALTER TABLE "organizacion" ADD COLUMN     "org_ultimo_ticket" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "proyecto" ADD COLUMN     "pry_tickets_habilitados" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "acceso_cliente_proyecto" (
    "acp_fkorganizacion" INTEGER NOT NULL,
    "acp_fkusuario" INTEGER NOT NULL,
    "acp_fkproyecto" INTEGER NOT NULL,

    CONSTRAINT "acceso_cliente_proyecto_pkey" PRIMARY KEY ("acp_fkproyecto","acp_fkusuario")
);

-- CreateTable
CREATE TABLE "ticket" (
    "tck_id" SERIAL NOT NULL,
    "tck_fkorganizacion" INTEGER NOT NULL,
    "tck_numero" INTEGER NOT NULL,
    "tck_fkproyecto" INTEGER,
    "tck_fkcreado_por" INTEGER,
    "tck_fkasignado_a" INTEGER,
    "tck_titulo" VARCHAR(255) NOT NULL,
    "tck_descripcion" TEXT NOT NULL DEFAULT '',
    "tck_tipo" "tipo_ticket" NOT NULL,
    "tck_prioridad" "prioridad_tarea" NOT NULL DEFAULT 'media',
    "tck_estado" "estado_ticket" NOT NULL DEFAULT 'abierto',
    "tck_fkcategoria" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tck_primera_respuesta_en" TIMESTAMP(3),
    "tck_resuelto_en" TIMESTAMP(3),
    "tck_cerrado_en" TIMESTAMP(3),

    CONSTRAINT "ticket_pkey" PRIMARY KEY ("tck_id")
);

-- CreateTable
CREATE TABLE "ticket_mensaje" (
    "tkm_id" SERIAL NOT NULL,
    "tkm_fkticket" INTEGER NOT NULL,
    "tkm_fkautor" INTEGER,
    "tkm_contenido" TEXT NOT NULL,
    "tkm_interno" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_mensaje_pkey" PRIMARY KEY ("tkm_id")
);

-- CreateTable
CREATE TABLE "ticket_tarea" (
    "tkt_fkorganizacion" INTEGER NOT NULL,
    "tkt_fkticket" INTEGER NOT NULL,
    "tkt_fktarea" INTEGER NOT NULL,

    CONSTRAINT "ticket_tarea_pkey" PRIMARY KEY ("tkt_fkticket","tkt_fktarea")
);

-- CreateTable
CREATE TABLE "ticket_evento" (
    "tke_id" SERIAL NOT NULL,
    "tke_fkticket" INTEGER NOT NULL,
    "tke_fkactor" INTEGER,
    "tke_tipo" VARCHAR(50) NOT NULL,
    "tke_datos" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_evento_pkey" PRIMARY KEY ("tke_id")
);

-- CreateTable
CREATE TABLE "ticket_categoria" (
    "tka_id" SERIAL NOT NULL,
    "tka_fkorganizacion" INTEGER NOT NULL,
    "tka_nombre" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "ticket_categoria_pkey" PRIMARY KEY ("tka_id")
);

-- CreateIndex
CREATE INDEX "acceso_cliente_proyecto_acp_fkorganizacion_acp_fkusuario_idx" ON "acceso_cliente_proyecto"("acp_fkorganizacion", "acp_fkusuario");

-- CreateIndex
CREATE INDEX "ticket_tck_fkorganizacion_tck_estado_idx" ON "ticket"("tck_fkorganizacion", "tck_estado");

-- CreateIndex
CREATE INDEX "ticket_tck_fkproyecto_tck_estado_idx" ON "ticket"("tck_fkproyecto", "tck_estado");

-- CreateIndex
CREATE INDEX "ticket_tck_fkcreado_por_idx" ON "ticket"("tck_fkcreado_por");

-- CreateIndex
CREATE INDEX "ticket_tck_fkasignado_a_idx" ON "ticket"("tck_fkasignado_a");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_tck_fkorganizacion_tck_numero_key" ON "ticket"("tck_fkorganizacion", "tck_numero");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_tck_fkorganizacion_tck_id_key" ON "ticket"("tck_fkorganizacion", "tck_id");

-- CreateIndex
CREATE INDEX "ticket_mensaje_tkm_fkticket_tkm_id_idx" ON "ticket_mensaje"("tkm_fkticket", "tkm_id");

-- CreateIndex
CREATE INDEX "ticket_mensaje_tkm_fkautor_idx" ON "ticket_mensaje"("tkm_fkautor");

-- CreateIndex
CREATE INDEX "ticket_tarea_tkt_fktarea_idx" ON "ticket_tarea"("tkt_fktarea");

-- CreateIndex
CREATE INDEX "ticket_evento_tke_fkticket_tke_id_idx" ON "ticket_evento"("tke_fkticket", "tke_id");

-- CreateIndex
CREATE UNIQUE INDEX "ticket_categoria_tka_fkorganizacion_tka_id_key" ON "ticket_categoria"("tka_fkorganizacion", "tka_id");

-- AddForeignKey
ALTER TABLE "acceso_cliente_proyecto" ADD CONSTRAINT "acceso_cliente_proyecto_acp_fkorganizacion_fkey" FOREIGN KEY ("acp_fkorganizacion") REFERENCES "organizacion"("org_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acceso_cliente_proyecto" ADD CONSTRAINT "acceso_cliente_proyecto_acp_fkorganizacion_acp_fkusuario_fkey" FOREIGN KEY ("acp_fkorganizacion", "acp_fkusuario") REFERENCES "miembro_organizacion"("mor_fkorganizacion", "mor_fkusuario") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acceso_cliente_proyecto" ADD CONSTRAINT "acceso_cliente_proyecto_acp_fkorganizacion_acp_fkproyecto_fkey" FOREIGN KEY ("acp_fkorganizacion", "acp_fkproyecto") REFERENCES "proyecto"("pry_fkorganizacion", "pry_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_tck_fkorganizacion_fkey" FOREIGN KEY ("tck_fkorganizacion") REFERENCES "organizacion"("org_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_tck_fkorganizacion_tck_fkproyecto_fkey" FOREIGN KEY ("tck_fkorganizacion", "tck_fkproyecto") REFERENCES "proyecto"("pry_fkorganizacion", "pry_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_tck_fkorganizacion_tck_fkcategoria_fkey" FOREIGN KEY ("tck_fkorganizacion", "tck_fkcategoria") REFERENCES "ticket_categoria"("tka_fkorganizacion", "tka_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_tck_fkcreado_por_fkey" FOREIGN KEY ("tck_fkcreado_por") REFERENCES "usuario"("usr_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_tck_fkasignado_a_fkey" FOREIGN KEY ("tck_fkasignado_a") REFERENCES "usuario"("usr_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_mensaje" ADD CONSTRAINT "ticket_mensaje_tkm_fkticket_fkey" FOREIGN KEY ("tkm_fkticket") REFERENCES "ticket"("tck_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_mensaje" ADD CONSTRAINT "ticket_mensaje_tkm_fkautor_fkey" FOREIGN KEY ("tkm_fkautor") REFERENCES "usuario"("usr_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_tarea" ADD CONSTRAINT "ticket_tarea_tkt_fkorganizacion_tkt_fkticket_fkey" FOREIGN KEY ("tkt_fkorganizacion", "tkt_fkticket") REFERENCES "ticket"("tck_fkorganizacion", "tck_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_tarea" ADD CONSTRAINT "ticket_tarea_tkt_fkorganizacion_tkt_fktarea_fkey" FOREIGN KEY ("tkt_fkorganizacion", "tkt_fktarea") REFERENCES "tarea"("tar_fkorganizacion", "tar_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_evento" ADD CONSTRAINT "ticket_evento_tke_fkticket_fkey" FOREIGN KEY ("tke_fkticket") REFERENCES "ticket"("tck_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_evento" ADD CONSTRAINT "ticket_evento_tke_fkactor_fkey" FOREIGN KEY ("tke_fkactor") REFERENCES "usuario"("usr_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_categoria" ADD CONSTRAINT "ticket_categoria_tka_fkorganizacion_fkey" FOREIGN KEY ("tka_fkorganizacion") REFERENCES "organizacion"("org_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Un cliente nunca es administrador (ADR 0009)
ALTER TABLE "miembro_organizacion" ADD CONSTRAINT "miembro_cliente_sin_admin" CHECK ("mor_tipo" = 'interno' OR NOT "mor_is_admin");
