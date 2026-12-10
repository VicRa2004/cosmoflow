import { Link } from "@tanstack/react-router";
import {
	BarChart3,
	Building2,
	FolderKanban,
	LayoutDashboard,
	ListTodo,
	NotebookPen,
	Plus,
	Settings,
	Star,
	UsersRound,
} from "lucide-react";
import { claseEnlaceLateral } from "@/core/components/layout/navegacion";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { cn } from "@/core/utils/cn";
import type { ProyectoDto } from "@/modules/proyectos/api/proyectosApi";
import { useProyectosQuery } from "@/modules/proyectos/hooks/useProyectos";
import { useProyectosFijados } from "@/modules/proyectos/hooks/useProyectosFijados";
import type { OrganizacionDto } from "../api/organizacionesApi";
import { puedeEn } from "../utils/permisos";

const MAX_PROYECTOS_SIDEBAR = 8;

const icono =
	"size-4 shrink-0 text-lateral-tenue group-[.active]:text-lateral-acento";

/** Ordena los proyectos del sidebar: fijados primero (en su orden), luego activos/en pausa y al final terminados. */
export function ordenarProyectosSidebar(
	proyectos: ProyectoDto[],
	fijados: number[],
): ProyectoDto[] {
	const indiceFijado = new Map(fijados.map((id, i) => [id, i]));
	return [...proyectos].sort((a, b) => {
		const fa = indiceFijado.get(a.id);
		const fb = indiceFijado.get(b.id);
		if (fa !== undefined && fb !== undefined) return fa - fb;
		if (fa !== undefined) return -1;
		if (fb !== undefined) return 1;
		const ta = a.estado === "terminado" ? 1 : 0;
		const tb = b.estado === "terminado" ? 1 : 0;
		return ta - tb;
	});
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

/** Bloques del sidebar para la organización activa: proyectos destacados y secciones del espacio. */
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
					<li>
						<Link
							to="/organizaciones/$id/proyectos"
							params={{ id }}
							onClick={onNavegar}
							title="Proyectos"
							className={claseEnlaceLateral(true)}
						>
							<FolderKanban aria-hidden className={icono} />
							<span className="sr-only">Proyectos</span>
						</Link>
					</li>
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
			<ProyectosSidebar
				organizacionId={organizacion.id}
				onNavegar={onNavegar}
			/>

			<div className="mt-4 flex items-center justify-between px-2 pb-1.5">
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
		</div>
	);
}

function ProyectosSidebar({
	organizacionId,
	onNavegar,
}: {
	organizacionId: number;
	onNavegar?: () => void;
}) {
	const id = String(organizacionId);
	const { fijados } = useProyectosFijados(organizacionId);
	const { data: proyectos } = useProyectosQuery(organizacionId);

	const ordenados = proyectos
		? ordenarProyectosSidebar(proyectos, fijados)
		: [];
	const visibles = ordenados.slice(0, MAX_PROYECTOS_SIDEBAR);

	return (
		<div>
			<div className="flex items-center justify-between px-2 pb-1.5">
				<span className="text-xs font-medium text-lateral-tenue">
					Proyectos
				</span>
				<Link
					to="/organizaciones/$id/proyectos"
					params={{ id }}
					onClick={onNavegar}
					className="text-[11px] text-lateral-tenue transition-colors hover:text-lateral-tinta"
				>
					Ver todos
				</Link>
			</div>
			<ul className="space-y-0.5">
				{visibles.map((proyecto) => {
					const esFijado = fijados.includes(proyecto.id);
					return (
						<li key={proyecto.id}>
							<Link
								to="/organizaciones/$id/proyectos/$proyectoId"
								params={{ id, proyectoId: String(proyecto.id) }}
								onClick={onNavegar}
								className={claseEnlaceLateral(false)}
							>
								<PuntoColor color={proyecto.color} />
								<span className="min-w-0 flex-1 truncate">
									{proyecto.nombre}
								</span>
								{esFijado && (
									<Star
										aria-hidden
										className="size-3 shrink-0 fill-amber-400/80 text-amber-400/80"
									/>
								)}
							</Link>
						</li>
					);
				})}
				{proyectos && proyectos.length === 0 && (
					<li>
						<Link
							to="/organizaciones/$id/proyectos"
							params={{ id }}
							onClick={onNavegar}
							className={claseEnlaceLateral(false)}
						>
							<Plus aria-hidden className={icono} />
							<span className="truncate">Crear proyecto</span>
						</Link>
					</li>
				)}
				{ordenados.length > MAX_PROYECTOS_SIDEBAR && (
					<li>
						<Link
							to="/organizaciones/$id/proyectos"
							params={{ id }}
							onClick={onNavegar}
							className={cn(claseEnlaceLateral(false), "text-lateral-tenue")}
						>
							<FolderKanban aria-hidden className={icono} />
							<span className="truncate">Ver todos ({ordenados.length})</span>
						</Link>
					</li>
				)}
			</ul>
		</div>
	);
}
