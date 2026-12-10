import { Link } from "@tanstack/react-router";
import {
	BarChart3,
	Building2,
	FolderKanban,
	LayoutDashboard,
	ListTodo,
	NotebookPen,
	Settings,
	Star,
	UsersRound,
} from "lucide-react";
import { claseEnlaceLateral } from "@/core/components/layout/navegacion";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { cn } from "@/core/utils/cn";
import type { ProyectoDto } from "@/modules/proyectos/api/proyectosApi";
import { useProyectosQuery } from "@/modules/proyectos/hooks/useProyectos";
import {
	MAX_FIJADOS,
	useProyectosFijados,
} from "@/modules/proyectos/hooks/useProyectosFijados";
import type { OrganizacionDto } from "../api/organizacionesApi";
import { puedeEn } from "../utils/permisos";

const icono =
	"size-4 shrink-0 text-lateral-tenue group-[.active]:text-lateral-acento";

/** Devuelve únicamente los proyectos seleccionados (fijados), en su orden y hasta `MAX_FIJADOS`. */
export function seleccionarProyectosFijados(
	proyectos: ProyectoDto[],
	fijados: number[],
): ProyectoDto[] {
	const porId = new Map(proyectos.map((p) => [p.id, p]));
	return fijados
		.slice(0, MAX_FIJADOS)
		.map((id) => porId.get(id))
		.filter((p): p is ProyectoDto => p !== undefined);
}

function rutaAjustes(organizacion: OrganizacionDto) {
	if (puedeEn(organizacion, "organizacion:editar") || organizacion.isAdmin) {
		return "/organizaciones/$id/ajustes" as const;
	}
	if (puedeEn(organizacion, "roles:gestionar")) {
		return "/organizaciones/$id/roles" as const;
	}
	return "/organizaciones/$id/tags" as const;
}

/** Bloques del sidebar para la organización activa: primero sus secciones (incluyendo Proyectos) y luego los proyectos fijados. */
export function OrganizacionActivaNav({
	organizacion,
	colapsado,
	onNavegar,
}: {
	organizacion: OrganizacionDto | null;
	colapsado: boolean;
	onNavegar?: () => void;
}) {
	if (!organizacion) {
		return (
			<div className="mt-4">
				{colapsado ? (
					<hr className="mx-2 mb-3 border-lateral-borde" />
				) : (
					<p className="px-2 pb-1.5 text-xs font-medium text-lateral-tenue">
						Organización
					</p>
				)}
				<ul className="space-y-0.5">
					<li>
						<Link
							to="/organizaciones"
							activeOptions={{ exact: true }}
							onClick={onNavegar}
							title={colapsado ? "Crear o ver organizaciones" : undefined}
							className={claseEnlaceLateral(colapsado)}
						>
							<Building2 aria-hidden className={icono} />
							<span className={cn("truncate", colapsado && "sr-only")}>
								Crear o ver
							</span>
						</Link>
					</li>
				</ul>
			</div>
		);
	}

	const id = String(organizacion.id);
	const secciones = [
		{
			to: "/organizaciones/$id/proyectos",
			etiqueta: "Proyectos",
			Icono: FolderKanban,
			exact: false,
		},
		{
			to: "/organizaciones/$id/tareas",
			etiqueta: "Tareas",
			Icono: ListTodo,
			exact: false,
		},
		{
			to: "/organizaciones/$id/notas",
			etiqueta: "Notas",
			Icono: NotebookPen,
			exact: false,
		},
		{
			to: "/organizaciones/$id/equipos",
			etiqueta: "Equipos",
			Icono: UsersRound,
			exact: false,
		},
		{
			to: "/organizaciones/$id/metricas",
			etiqueta: "Métricas",
			Icono: BarChart3,
			exact: false,
		},
		{
			to: "/organizaciones/$id",
			etiqueta: "Resumen",
			Icono: LayoutDashboard,
			exact: true,
		},
	] as const;

	if (colapsado) {
		return (
			<div className="mt-4">
				<hr className="mx-2 mb-3 border-lateral-borde" />
				<ul className="space-y-0.5">
					{secciones.map(({ to, etiqueta, Icono, exact }) => (
						<li key={to}>
							<Link
								to={to}
								params={{ id }}
								activeOptions={exact ? { exact: true } : undefined}
								onClick={onNavegar}
								title={etiqueta}
								className={claseEnlaceLateral(true)}
							>
								<Icono aria-hidden className={icono} />
								<span className="sr-only">{etiqueta}</span>
							</Link>
						</li>
					))}
				</ul>
			</div>
		);
	}

	return (
		<div className="mt-4">
			<div className="flex items-center justify-between px-2 pb-1.5">
				<span
					className="truncate text-xs font-medium text-lateral-tenue"
					title={organizacion.nombre}
				>
					{organizacion.nombre}
				</span>
				<Link
					to={rutaAjustes(organizacion)}
					params={{ id }}
					onClick={onNavegar}
					title="Ajustes de la organización"
					aria-label="Ajustes de la organización"
					className="inline-flex size-5 shrink-0 items-center justify-center rounded text-lateral-tenue transition-colors hover:bg-lateral-elevada hover:text-lateral-tinta"
				>
					<Settings aria-hidden className="size-3.5" />
				</Link>
			</div>
			<ul className="space-y-0.5">
				{secciones.map(({ to, etiqueta, Icono, exact }) => (
					<li key={to}>
						<Link
							to={to}
							params={{ id }}
							activeOptions={exact ? { exact: true } : undefined}
							onClick={onNavegar}
							className={claseEnlaceLateral(false)}
						>
							<Icono aria-hidden className={icono} />
							<span className="truncate">{etiqueta}</span>
						</Link>
					</li>
				))}
			</ul>

			<ProyectosFijadosSidebar
				organizacionId={organizacion.id}
				onNavegar={onNavegar}
			/>
		</div>
	);
}

function ProyectosFijadosSidebar({
	organizacionId,
	onNavegar,
}: {
	organizacionId: number;
	onNavegar?: () => void;
}) {
	const id = String(organizacionId);
	const { fijados } = useProyectosFijados(organizacionId);
	const { data: proyectos } = useProyectosQuery(organizacionId);

	const visibles = proyectos
		? seleccionarProyectosFijados(proyectos, fijados)
		: [];
	if (visibles.length === 0) return null;

	return (
		<div className="mt-4">
			<p className="px-2 pb-1.5 text-xs font-medium text-lateral-tenue">
				Proyectos fijados
			</p>
			<ul className="space-y-0.5">
				{visibles.map((proyecto) => (
					<li key={proyecto.id}>
						<Link
							to="/organizaciones/$id/proyectos/$proyectoId"
							params={{ id, proyectoId: String(proyecto.id) }}
							onClick={onNavegar}
							className={claseEnlaceLateral(false)}
						>
							<PuntoColor color={proyecto.color} />
							<span className="min-w-0 flex-1 truncate">{proyecto.nombre}</span>
							<Star
								aria-hidden
								className="size-3 shrink-0 fill-amber-400/80 text-amber-400/80"
							/>
						</Link>
					</li>
				))}
			</ul>
		</div>
	);
}
