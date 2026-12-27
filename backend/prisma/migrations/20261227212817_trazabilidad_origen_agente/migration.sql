-- AlterTable
ALTER TABLE "auditoria" ADD COLUMN     "aud_cliente_nombre" VARCHAR(100),
ADD COLUMN     "aud_token_personal_id" INTEGER;

-- AlterTable
ALTER TABLE "comentario_tarea" ADD COLUMN     "cot_cliente_nombre" VARCHAR(100),
ADD COLUMN     "cot_token_personal_id" INTEGER;

-- AlterTable
ALTER TABLE "evento_outbox" ADD COLUMN     "evo_cliente_nombre" VARCHAR(100),
ADD COLUMN     "evo_token_personal_id" INTEGER;
