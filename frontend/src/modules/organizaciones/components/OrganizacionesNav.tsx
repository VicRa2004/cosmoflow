import { Link } from "@tanstack/react-router";
import {
	BarChart3,
	Building2,
	ChevronRight,
	FolderKanban,
	ListTodo,
	UsersRound,
} from "lucide-react";
import { useState } from "react";
import { claseEnlaceLateral } from "@/core/components/layout/navegacion";
import { PuntoColor } from "@/core/components/ui/PuntoColor";
import { cn } from "@/core/utils/cn";
import { useProyectosQuery } from "@/modules/proyectos/hooks/useProyectos";
import { useProyectosFijados } from "@/modules/proyectos/hooks/useProyectosFijados";
import type { OrganizacionDto } from "../api/organizacionesApi";
import { useOrganizacionesQuery } from "../hooks/useOrganizacionesQuery";
import { AvatarOrganizacion } from "./AvatarOrganizacion";

// shortcut: muestra las primeras 8; con más, el resto se alcanza desde «Todas».
const LIMITE = 8;
const CLAVE_ABIERTAS = "cosmoflow:sidebar-organizaciones";

const leerAbiertas = (): number[] => {
	try {
		const valor: unknown = JSON.parse(
			window.localStorage.getItem(CLAVE_ABIERTAS) ?? "[]",
		);
		return Array.isArray(valor) ? valor.filter(Number.isInteger) : [];
	} catch {
		return [];
	}
};

const icono =
	"size-4 shrink-0 text-lateral-tenue group-[.active]:text-lateral-acento";

/** Grupo del sidebar: cada organización se despliega con sus secciones y sus proyectos fijados. */
export function OrganizacionesNav({
	colapsado,
	onNavegar,
}: {
	colapsado: boolean;
	onNavegar?: () => void;
}) {
	const { data } = useOrganizacionesQuery({ pagina: 1, limite: LIMITE });
	const [abiertas, setAbiertas] = useState(leerAbiertas);
	const alternar = (id: number) => {
		const siguientes = abiertas.includes(id)
			? abiertas.filter((a) => a !== id)
			: [...abiertas, id];
		setAbiertas(siguientes);
		try {
			window.localStorage.setItem(CLAVE_ABIERTAS, JSON.stringify(siguientes));
		} catch {
			// Sin almacenamiento (modo privado): solo dura la sesión.
		}
	};

	return (
		<div className="mt-4">
			{colapsado ? (
				<hr className="mx-2 mb-3 border-lateral-borde" />
			) : (
				<p className="px-2 pb-1.5 text-xs font-medium text-lateral-tenue">
					Organizaciones
				</p>
			)}
			<ul className="space-y-0.5">
				{data?.datos.map((organizacion) =>
					colapsado ? (
						<li key={organizacion.id}>
							<Link
								to="/organizaciones/$id"
								params={{ id: String(organizacion.id) }}
								onClick={onNavegar}
								title={organizacion.nombre}
								className={claseEnlaceLateral(true)}
							>
								<AvatarOrganizacion
									organizacion={organizacion}
									className="size-4 rounded text-[9px]"
								/>
								<span className="sr-only">{organizacion.nombre}</span>
							</Link>
						</li>
					) : (
						<OrganizacionItem
							key={organizacion.id}
							organizacion={organizacion}
							abierta={abiertas.includes(organizacion.id)}
							onAlternar={() => alternar(organizacion.id)}
							onNavegar={onNavegar}
						/>
					),
				)}
				<li>
					<Link
						to="/organizaciones"
						activeOptions={{ exact: true }}
						onClick={onNavegar}
						title={colapsado ? "Todas las organizaciones" : undefined}
						className={claseEnlaceLateral(colapsado)}
					>
						<Building2 aria-hidden className={icono} />
						<span className={cn("truncate", colapsado && "sr-only")}>
							{data && data.totalElementos > 0 ? "Todas" : "Crear o ver"}
						</span>
					</Link>
				</li>
			</ul>
		</div>
	);
}

function OrganizacionItem({
	organizacion,
	abierta,
	onAlternar,
	onNavegar,
}: {
	organizacion: OrganizacionDto;
	abierta: boolean;
	onAlternar: () => void;
	onNavegar?: () => void;
}) {
	const id = String(organizacion.id);
	const panel = `org-nav-${id}`;
	const secciones = [
		{
			to: "/organizaciones/$id/proyectos",
			etiqueta: "Proyectos",
			Icono: FolderKanban,
		},
		{
			to: "/organizaciones/$id/equipos",
			etiqueta: "Equipos",
			Icono: UsersRound,
		},
		{
			to: "/organizaciones/$id/estadisticas",
			etiqueta: "Métricas",
			Icono: BarChart3,
		},
	] as const;

	return (
		<li>
			<div className="flex items-center">
				<button
					type="button"
					onClick={onAlternar}
					aria-expanded={abierta}
					aria-controls={panel}
					aria-label={`${abierta ? "Plegar" : "Desplegar"} ${organizacion.nombre}`}
					className="inline-flex size-6 shrink-0 items-center justify-center rounded text-lateral-tenue transition-colors hover:bg-lateral-elevada hover:text-lateral-tinta"
				>
					<ChevronRight
						aria-hidden
						className={cn(
							"size-3.5 transition-transform",
							abierta && "rotate-90",
						)}
					/>
				</button>
				<Link
					to="/organizaciones/$id"
					params={{ id }}
					activeOptions={{ exact: true }}
					onClick={onNavegar}
					className={cn(claseEnlaceLateral(false), "min-w-0 flex-1 pl-1")}
				>
					<AvatarOrganizacion
						organizacion={organizacion}
						className="size-4 rounded text-[9px]"
					/>
					<span className="truncate">{organizacion.nombre}</span>
				</Link>
			</div>
			{abierta && (
				<ul
					id={panel}
					className="mt-0.5 ml-4 space-y-0.5 border-l border-lateral-borde pl-2"
				>
					{secciones.map(({ to, etiqueta, Icono }) => (
						<li key={to}>
							<Link
								to={to}
								params={{ id }}
								onClick={onNavegar}
								className={claseEnlaceLateral(false)}
							>
								<Icono aria-hidden className={icono} />
								<span className="truncate">{etiqueta}</span>
							</Link>
						</li>
					))}
					<li>
						<Link
							to="/tareas"
							search={{ organizacionId: organizacion.id }}
							onClick={onNavegar}
							className={claseEnlaceLateral(false)}
						>
							<ListTodo aria-hidden className={icono} />
							<span className="truncate">Tareas</span>
						</Link>
					</li>
					<ProyectosFijadosNav
						organizacionId={organizacion.id}
						onNavegar={onNavegar}
					/>
				</ul>
			)}
		</li>
	);
}

/** Hasta 3 proyectos fijados de la organización (estrella en su lista de proyectos). */
function ProyectosFijadosNav({
	organizacionId,
	onNavegar,
}: {
	organizacionId: number;
	onNavegar?: () => void;
}) {
	const { fijados } = useProyectosFijados(organizacionId);
	const { data: proyectos } = useProyectosQuery(organizacionId);
	const visibles = fijados
		.map((pid) => proyectos?.find((p) => p.id === pid))
		.filter((p) => p !== undefined);
	if (visibles.length === 0) return null;

	return (
		<>
			<li className="px-2 pt-1.5 pb-0.5 text-[11px] font-medium text-lateral-tenue">
				Fijados
			</li>
			{visibles.map((proyecto) => (
				<li key={proyecto.id}>
					<Link
						to="/organizaciones/$id/proyectos/$proyectoId"
						params={{
							id: String(organizacionId),
							proyectoId: String(proyecto.id),
						}}
						onClick={onNavegar}
						className={claseEnlaceLateral(false)}
					>
						<PuntoColor color={proyecto.color} />
						<span className="truncate">{proyecto.nombre}</span>
					</Link>
				</li>
			))}
		</>
	);
}
