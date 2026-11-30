-- CreateTable
CREATE TABLE "nota_version" (
    "nve_id" SERIAL NOT NULL,
    "nve_fknota" INTEGER NOT NULL,
    "nve_titulo" VARCHAR(255) NOT NULL,
    "nve_contenido" TEXT NOT NULL,
    "nve_editada_en" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nota_version_pkey" PRIMARY KEY ("nve_id")
);

-- CreateIndex
CREATE INDEX "nota_version_nve_fknota_created_at_idx" ON "nota_version"("nve_fknota", "created_at");

-- AddForeignKey
ALTER TABLE "nota_version" ADD CONSTRAINT "nota_version_nve_fknota_fkey" FOREIGN KEY ("nve_fknota") REFERENCES "nota"("not_id") ON DELETE CASCADE ON UPDATE CASCADE;
