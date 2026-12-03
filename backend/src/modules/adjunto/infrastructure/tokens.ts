import { token } from "@/core/shared/infrastructure/di/DependencyContainer";
import type { CompartirAdjuntos } from "../domain/CompartirAdjuntos";
import type { VisibilidadDestino } from "../domain/DestinoArchivo";

/**
 * Lo que `adjunto` comparte con otros módulos (se registra en `adjunto/module.ts`) y
 * lo que necesita de ellos: `tarea` y `nota` registran quién ve cada una.
 */
export const ADJUNTO_TOKENS = {
	CompartirAdjuntos: token<CompartirAdjuntos>("CompartirAdjuntos"),
	TareasVisibles: token<VisibilidadDestino>("TareasVisibles"),
	NotasVisibles: token<VisibilidadDestino>("NotasVisibles"),
} as const;
