import { CircleCheck, RotateCcw, Send, Undo2 } from "lucide-react";
import { useAuthStore } from "@/core/auth/store";
import { usePermisos } from "@/core/auth/usePermisos";
import { Button } from "@/core/components/ui/Button";
import {
	type EstadoTarea,
	tieneRevision,
	type TareaDto,
} from "../api/tareasApi";
import { useActualizarTareaMutation } from "../hooks/useTareasMutation";
import { bloqueadaPor } from "./celdas";

/**
 * Dice lo que hará: «Completar» si está abierta («Entregar» si en una de equipo o proyecto la manda
 * a revisión), «Reabrir» si está completada; nada si cancelada. En revisión, su revisor la
 * aprueba o la devuelve y el resto solo espera.
 */
export function BotonCompletar({ tarea }: { tarea: TareaDto }) {
	const { puede } = usePermisos();
	const yo = useAuthStore((state) => state.usuario?.id);
	const actualizar = useActualizarTareaMutation();
	if (!puede("tareas:actualizar") || tarea.estado === "cancelada") return null;

	const cambiar = (estado: EstadoTarea) =>
		actualizar.mutate({ id: tarea.id, datos: { estado } });

	if (tarea.estado === "en_revision") {
		if (yo === undefined || !tarea.revisorIds.includes(yo)) {
			return (
				<Button variant="outline" size="sm" disabled>
					En revisión
				</Button>
			);
		}
		return (
			<span className="inline-flex gap-2">
				<Button
					variant="outline"
					size="sm"
					isLoading={actualizar.isPending}
					aria-label={`Devolver «${tarea.titulo}»`}
					onClick={() => cambiar("en_progreso")}
				>
					{!actualizar.isPending && <Undo2 className="h-4 w-4" />}
					Devolver
				</Button>
				<Button
					variant="outline"
					size="sm"
					isLoading={actualizar.isPending}
					aria-label={`Aprobar «${tarea.titulo}»`}
					onClick={() => cambiar("completada")}
				>
					{!actualizar.isPending && <CircleCheck className="h-4 w-4" />}
					Aprobar
				</Button>
			</span>
		);
	}

	const completada = tarea.estado === "completada";
	// Igual que el backend: en equipo o proyecto, completar sin ser revisor la deja en revisión.
	const entrega =
		!completada &&
		tieneRevision(tarea) &&
		(yo === undefined || !tarea.revisorIds.includes(yo));
	const accion = completada ? "Reabrir" : entrega ? "Entregar" : "Completar";
	const Icono = completada ? RotateCcw : entrega ? Send : CircleCheck;
	return (
		<Button
			variant="outline"
			size="sm"
			isLoading={actualizar.isPending}
			// Hasta resolver sus dependencias (el backend también lo exige).
			disabled={tarea.bloqueada && !completada}
			title={
				tarea.bloqueada && !completada
					? bloqueadaPor(tarea)
					: entrega
						? "Enviar a revisión"
						: undefined
			}
			aria-label={`${accion} «${tarea.titulo}»`}
			onClick={() => cambiar(completada ? "pendiente" : "completada")}
		>
			{!actualizar.isPending && <Icono className="h-4 w-4" />}
			{accion}
		</Button>
	);
}
