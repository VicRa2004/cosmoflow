import { token } from "@/core/shared/infrastructure/di/DependencyContainer";
import type { TareasTicket } from "../domain/TareasTicket";

export const TAREA_TOKENS = {
	TareasTicket: token<TareasTicket>("TareasTicket"),
} as const;
