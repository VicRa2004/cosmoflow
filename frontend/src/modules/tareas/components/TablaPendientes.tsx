import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { type Columna, Tabla } from "@/core/components/ui/Table";
import { TagsBadges } from "@/modules/tags/components/TagsBadges";
import type { TareaDto } from "../api/tareasApi";
import type { useTareasQuery } from "../hooks/useTareasQuery";
import { BotonCompletar } from "./BotonCompletar";
import {
	DondeTarea,
	esCompartida,
	InicioTarea,
	PrioridadBadge,
	ResponsablesTarea,
	VencimientoTarea,
} from "./celdas";

/**
 * Tabla de cada pestaña de Pendientes. La acción la decide `BotonCompletar`: completar o
 * entregar, aprobar o devolver si me toca revisarla, o «En revisión» si espera a otro.
 */
export function TablaPendientes({
	etiqueta,
	consulta: { data, isLoading, error },
	onCambioPagina,
	vacio,
	conResponsables = false,
}: {
	etiqueta: string;
	consulta: Pick<
		ReturnType<typeof useTareasQuery>,
		"data" | "isLoading" | "error"
	>;
	onCambioPagina: (pagina: number) => void;
	vacio: ReactNode;
	/** Quién la entregó, en las que están en revisión. */
	conResponsables?: boolean;
}) {
	const navigate = useNavigate();
	const columnas: Columna<TareaDto>[] = [
		{
			cabecera: "Tarea",
			className: "min-w-48",
			celda: (fila) => (
				<button
					type="button"
					onClick={() =>
						navigate({ to: "/tareas/$id", params: { id: String(fila.id) } })
					}
					className="flex items-center gap-2 text-left font-medium text-tinta hover:text-indigo-400 hover:underline"
				>
					<PuntoColor color={fila.color} />
					{fila.titulo}
				</button>
			),
		},
		{
			cabecera: "Dónde",
			className: "whitespace-nowrap",
			celda: (fila) =>
				esCompartida(fila) ? (
					<DondeTarea tarea={fila} />
				) : (
					<span className="text-tinta-tenue">Personal</span>
				),
		},
		...(conResponsables
			? [
					{
						cabecera: "Responsables",
						className: "whitespace-nowrap",
						celda: (fila: TareaDto) =>
							esCompartida(fila) && <ResponsablesTarea tarea={fila} />,
					},
				]
			: []),
		{
			cabecera: "Inicio",
			className: "whitespace-nowrap",
			celda: (fila) => <InicioTarea tarea={fila} />,
		},
		{
			cabecera: "Vence",
			className: "whitespace-nowrap",
			celda: (fila) => <VencimientoTarea tarea={fila} />,
		},
		{
			cabecera: "Prioridad",
			className: "whitespace-nowrap",
			celda: (fila) => <PrioridadBadge prioridad={fila.prioridad} />,
		},
		{
			cabecera: "Tags",
			className: "min-w-28",
			celda: (fila) => (
				<TagsBadges tagIds={fila.tagIds} organizacionId={fila.organizacionId} />
			),
		},
		{
			cabecera: <span className="sr-only">Acción</span>,
			className: "whitespace-nowrap text-right",
			celda: (fila) => <BotonCompletar tarea={fila} />,
		},
	];
	return (
		<Tabla
			etiqueta={etiqueta}
			columnas={columnas}
			datos={data}
			clave={(fila) => fila.id}
			onCambioPagina={onCambioPagina}
			isLoading={isLoading}
			error={error}
			vacio={vacio}
		/>
	);
}
