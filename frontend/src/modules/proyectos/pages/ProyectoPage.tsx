import { Link, useNavigate } from "@tanstack/react-router";
import {
	CalendarDays,
	ChartGantt,
	ChevronLeft,
	Columns3,
	List,
	NotebookPen,
	Star,
} from "lucide-react";
import { useEffect } from "react";
import { Badge } from "@/core/components/ui/Badge";
import { Button } from "@/core/components/ui/Button";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { Spinner } from "@/core/components/ui/Spinner";
import { cn } from "@/core/utils/cn";
import { useOrganizacionQuery } from "@/modules/organizaciones/hooks/useOrganizacionesQuery";
import { MenuNuevo } from "@/modules/tareas/components/MenuNuevo";
import { TareasPage } from "@/modules/tareas/pages/TareasPage";
import { VARIANTE_ESTADO } from "../components/ProyectosCard";
import { ProgresoProyecto } from "../components/ProgresoProyecto";
import { useProyectosQuery } from "../hooks/useProyectos";
import { MAX_FIJADOS, useProyectosFijados } from "../hooks/useProyectosFijados";
import {
	ETIQUETA_ESTADO,
	VISTAS_PROYECTO,
	type VistaProyecto,
} from "../schemas/proyectoSchemas";

const VISTAS = [
	{ vista: "lista", etiqueta: "Lista", Icono: List },
	{ vista: "tablero", etiqueta: "Tablero", Icono: Columns3 },
	{ vista: "calendario", etiqueta: "Calendario", Icono: CalendarDays },
	{ vista: "linea", etiqueta: "Línea de tiempo", Icono: ChartGantt },
] as const;

const claveVista = (proyectoId: number) =>
	`cosmoflow:vista-proyecto:${proyectoId}`;

function leerVista(proyectoId: number): VistaProyecto {
	try {
		const guardada = window.localStorage.getItem(claveVista(proyectoId));
		return VISTAS_PROYECTO.find((v) => v === guardada) ?? "lista";
	} catch {
		return "lista";
	}
}

/** Página de un proyecto: cabecera y sus tareas en la vista elegida (se recuerda por proyecto). */
export function ProyectoPage({
	organizacionId,
	proyectoId,
	vista: vistaUrl,
}: {
	organizacionId: number;
	proyectoId: number;
	vista?: VistaProyecto;
}) {
	const navigate = useNavigate();
	const { data: organizacion } = useOrganizacionQuery(organizacionId);
	const { data: proyectos, error } = useProyectosQuery(organizacionId);
	const fijar = useProyectosFijados(organizacionId);
	const vista = vistaUrl ?? leerVista(proyectoId);

	useEffect(() => {
		if (!vistaUrl) return;
		try {
			window.localStorage.setItem(claveVista(proyectoId), vistaUrl);
		} catch {
			// Sin almacenamiento: la vista no se recuerda.
		}
	}, [proyectoId, vistaUrl]);

	if (error) throw error;
	if (!proyectos) {
		return (
			<div className="flex justify-center py-16 text-tinta-tenue">
				<Spinner />
			</div>
		);
	}
	const proyecto = proyectos.find((p) => p.id === proyectoId);
	if (!proyecto) {
		return (
			<p className="py-16 text-center text-sm text-tinta-tenue">
				Este proyecto no existe o ya no tienes acceso.
			</p>
		);
	}
	const fijado = fijar.fijados.includes(proyecto.id);
	const contexto = { organizacionId, proyectoId };

	return (
		<div className="space-y-5">
			<header className="space-y-3">
				<Link
					to="/organizaciones/$id/proyectos"
					params={{ id: String(organizacionId) }}
					className="inline-flex items-center gap-1 text-xs text-tinta-tenue hover:text-tinta"
				>
					<ChevronLeft aria-hidden className="size-3.5" />
					{organizacion?.nombre ?? "Proyectos"}
				</Link>
				<div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
					<div className="min-w-0">
						<h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-tinta">
							<PuntoColor color={proyecto.color} />
							<span className="truncate">{proyecto.nombre}</span>
							<Badge variant={VARIANTE_ESTADO[proyecto.estado]}>
								{ETIQUETA_ESTADO[proyecto.estado]}
							</Badge>
						</h1>
						{proyecto.descripcion && (
							<p className="mt-1 line-clamp-2 text-sm text-tinta-tenue">
								{proyecto.descripcion}
							</p>
						)}
						<ProgresoProyecto proyecto={proyecto} />
					</div>
					<div className="flex shrink-0 items-center gap-2">
						<Button
							variant="ghost"
							size="sm"
							aria-pressed={fijado}
							disabled={!fijado && fijar.lleno}
							title={
								!fijado && fijar.lleno
									? `Máximo ${MAX_FIJADOS} proyectos fijados`
									: undefined
							}
							onClick={() => fijar.alternar(proyecto.id)}
						>
							<Star
								className={cn(
									"h-4 w-4",
									fijado && "fill-amber-400 text-amber-400",
								)}
							/>
							{fijado ? "Fijado" : "Fijar"}
						</Button>
						<Button
							variant="outline"
							size="sm"
							onClick={() => navigate({ to: "/notas", search: contexto })}
						>
							<NotebookPen className="h-4 w-4" />
							Notas
						</Button>
						<MenuNuevo soloTareas contexto={contexto} />
					</div>
				</div>
				<nav
					aria-label="Vista de las tareas"
					className="inline-flex max-w-full overflow-x-auto rounded-md border border-borde bg-superficie p-0.5"
				>
					{VISTAS.map(({ vista: valor, etiqueta, Icono }) => (
						<Link
							key={valor}
							to="."
							search={{ vista: valor }}
							aria-current={vista === valor ? "page" : undefined}
							className={cn(
								"inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-sm text-tinta-tenue transition-colors hover:text-tinta",
								vista === valor && "bg-elevada font-medium text-tinta",
							)}
						>
							<Icono aria-hidden className="size-4" />
							{etiqueta}
						</Link>
					))}
				</nav>
			</header>

			<TareasPage incrustada contexto={contexto} vistaIncrustada={vista} />
		</div>
	);
}
