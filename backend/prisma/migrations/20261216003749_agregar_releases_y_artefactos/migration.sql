-- CreateEnum
CREATE TYPE "estado_release" AS ENUM ('borrador', 'publicado', 'archivado');

-- CreateTable
CREATE TABLE "release" (
    "rel_id" SERIAL NOT NULL,
    "rel_fkorganizacion" INTEGER NOT NULL,
    "rel_fkproyecto" INTEGER NOT NULL,
    "rel_fkusuario" INTEGER,
    "rel_version" VARCHAR(64) NOT NULL,
    "rel_titulo" VARCHAR(150) NOT NULL DEFAULT '',
    "rel_notas" TEXT NOT NULL DEFAULT '',
    "rel_estado" "estado_release" NOT NULL DEFAULT 'borrador',
    "rel_publicado_en" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3),

    CONSTRAINT "release_pkey" PRIMARY KEY ("rel_id")
);

-- CreateTable
CREATE TABLE "artefacto_release" (
    "art_id" SERIAL NOT NULL,
    "art_fkrelease" INTEGER NOT NULL,
    "art_fkusuario" INTEGER,
    "art_nombre" VARCHAR(255) NOT NULL,
    "art_clave" VARCHAR(255) NOT NULL,
    "art_tipo" VARCHAR(128) NOT NULL,
    "art_plataforma" VARCHAR(32),
    "art_bytes" INTEGER NOT NULL,
    "art_sha256" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "artefacto_release_pkey" PRIMARY KEY ("art_id")
);

-- CreateIndex
CREATE INDEX "release_rel_fkorganizacion_rel_fkproyecto_created_at_idx" ON "release"("rel_fkorganizacion", "rel_fkproyecto", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "release_rel_fkproyecto_rel_version_key" ON "release"("rel_fkproyecto", "rel_version");

-- CreateIndex
CREATE UNIQUE INDEX "artefacto_release_art_clave_key" ON "artefacto_release"("art_clave");

-- CreateIndex
CREATE INDEX "artefacto_release_art_fkrelease_idx" ON "artefacto_release"("art_fkrelease");

-- AddForeignKey
ALTER TABLE "release" ADD CONSTRAINT "release_rel_fkorganizacion_fkey" FOREIGN KEY ("rel_fkorganizacion") REFERENCES "organizacion"("org_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "release" ADD CONSTRAINT "release_rel_fkorganizacion_rel_fkproyecto_fkey" FOREIGN KEY ("rel_fkorganizacion", "rel_fkproyecto") REFERENCES "proyecto"("pry_fkorganizacion", "pry_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "release" ADD CONSTRAINT "release_rel_fkusuario_fkey" FOREIGN KEY ("rel_fkusuario") REFERENCES "usuario"("usr_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artefacto_release" ADD CONSTRAINT "artefacto_release_art_fkrelease_fkey" FOREIGN KEY ("art_fkrelease") REFERENCES "release"("rel_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "artefacto_release" ADD CONSTRAINT "artefacto_release_art_fkusuario_fkey" FOREIGN KEY ("art_fkusuario") REFERENCES "usuario"("usr_id") ON DELETE SET NULL ON UPDATE CASCADE;
