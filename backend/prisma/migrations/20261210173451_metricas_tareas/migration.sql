-- AlterTable
ALTER TABLE "tarea" ADD COLUMN     "tar_completada_en" TIMESTAMP(3),
ADD COLUMN     "tar_iniciada_en" TIMESTAMP(3),
ADD COLUMN     "tar_revision_en" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "tarea_tar_fkorganizacion_tar_completada_en_idx" ON "tarea"("tar_fkorganizacion", "tar_completada_en");

-- Marcas de estado para métricas (#410). Un trigger, no el código: cubre todas las
-- escrituras (edición, lote, MCP, recurrencia). Hora UTC, como el resto de columnas.
CREATE FUNCTION tarea_marcas_estado() RETURNS trigger AS $$
DECLARE
  ahora TIMESTAMP(3) := now() AT TIME ZONE 'UTC';
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.tar_estado IS NOT DISTINCT FROM OLD.tar_estado THEN
    RETURN NEW;
  END IF;
  IF NEW.tar_estado IN ('en_progreso', 'en_revision', 'completada') AND NEW.tar_iniciada_en IS NULL THEN
    NEW.tar_iniciada_en := ahora;
  END IF;
  IF NEW.tar_estado = 'en_revision' THEN
    NEW.tar_revision_en := ahora;
  ELSIF NEW.tar_estado <> 'completada' THEN
    NEW.tar_revision_en := NULL;
  END IF;
  IF NEW.tar_estado = 'completada' THEN
    NEW.tar_completada_en := ahora;
  ELSE
    NEW.tar_completada_en := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tarea_marcas_estado
  BEFORE INSERT OR UPDATE OF tar_estado ON "tarea"
  FOR EACH ROW EXECUTE FUNCTION tarea_marcas_estado();

-- Recupera las marcas de las tareas existentes desde la auditoría (si la hay).
WITH cambios AS (
  SELECT (aud_datos->>'tareaId')::int AS tarea_id,
         aud_datos->>'nuevo' AS nuevo,
         aud_ocurrido_en AS en
  FROM "auditoria"
  WHERE aud_evento = 'tarea.estadoCambiado' AND aud_datos ? 'tareaId'
),
marcas AS (
  SELECT tarea_id,
         min(en) FILTER (WHERE nuevo IN ('en_progreso', 'en_revision', 'completada')) AS iniciada,
         max(en) FILTER (WHERE nuevo = 'en_revision') AS revision,
         max(en) FILTER (WHERE nuevo = 'completada') AS completada
  FROM cambios
  GROUP BY tarea_id
)
UPDATE "tarea" t
SET tar_iniciada_en = CASE WHEN t.tar_estado <> 'pendiente' THEN m.iniciada END,
    tar_revision_en = CASE
      WHEN t.tar_estado = 'en_revision' THEN m.revision
      WHEN t.tar_estado = 'completada' AND m.revision <= m.completada THEN m.revision
    END,
    tar_completada_en = CASE WHEN t.tar_estado = 'completada' THEN m.completada END
FROM marcas m
WHERE m.tarea_id = t.tar_id;

-- Completadas sin rastro en la auditoría: su última modificación es la mejor estimación.
UPDATE "tarea"
SET tar_completada_en = COALESCE(updated_at, created_at)
WHERE tar_estado = 'completada' AND tar_completada_en IS NULL;
