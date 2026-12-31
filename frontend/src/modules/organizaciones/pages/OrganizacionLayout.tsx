import { Link, Outlet, useMatchRoute } from "@tanstack/react-router";
import {
	ChartColumn,
	Contact,
	FolderKanban,
	LayoutDashboard,
	ListTodo,
	NotebookPen,
	Settings,
	Users,
} from "lucide-react";
import { Badge } from "@/core/components/ui/Badge";
import {
	NavDesplazable,
	Pestanas,
	pestanaProps,
} from "@/core/components/ui/Pestanas";
import { Spinner } from "@/core/components/ui/Spinner";
import { cn } from "@/core/utils/cn";
import { AvatarOrganizacion } from "../components/AvatarOrganizacion";
import { useOrganizacionQuery } from "../hooks/useOrganizacionesQuery";
import { OrganizacionContext } from "../hooks/useOrganizacionActual";
import { puedeEn } from "../utils/permisos";

/** Pestaña tipo píldora: la activa resalta con fondo índigo suave. */
const pildora = {
	className:
		"flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm whitespace-nowrap transition-colors",
	activeProps: {
		className:
			"border-indigo-500/40 bg-indigo-500/10 font-medium text-indigo-700 dark:text-indigo-300",
	},
	inactiveProps: {
		className:
			"border-borde text-tinta-tenue hover:bg-elevada hover:text-tinta",
	},
} as const;

/** Cabecera y pestañas (píldoras) de una organización; cada sección es su propia página. */
export function OrganizacionLayout({ id }: { id: number }) {
	const { data, error } = useOrganizacionQuery(id);
	const matchRoute = useMatchRoute();

	if (error) throw error;
	if (!data) {
		return (
			<div className="flex justify-center py-16 text-tinta-tenue">
				<Spinner />
			</div>
		);
	}

	const params = { id: String(id) };
	const secciones = [
		{
			to: "/organizaciones/$id",
			etiqueta: "Resumen",
			descripcion: "Vista general de la actividad de la organización.",
			Icono: LayoutDashboard,
		},
		{
			to: "/organizaciones/$id/proyectos",
			etiqueta: "Proyectos",
			descripcion: "Crea y organiza los proyectos de la organización.",
			Icono: FolderKanban,
		},
		{
			to: "/organizaciones/$id/equipos",
			etiqueta: "Equipos",
			descripcion: "Agrupa a los miembros en equipos de trabajo.",
			Icono: Users,
		},
		{
			to: "/organizaciones/$id/notas",
			etiqueta: "Notas",
			descripcion: "Documentación y notas compartidas.",
			Icono: NotebookPen,
		},
		{
			to: "/organizaciones/$id/tareas",
			etiqueta: "Tareas",
			descripcion: "Todas las tareas de la organización.",
			Icono: ListTodo,
		},
		{
			to: "/organizaciones/$id/metricas",
			etiqueta: "Métricas",
			descripcion: "Avance y rendimiento del trabajo en el tiempo.",
			Icono: ChartColumn,
		},
		{
			to: "/organizaciones/$id/miembros",
			etiqueta: "Miembros",
			descripcion: "Invita y gestiona a las personas de la organización.",
			Icono: Contact,
		},
	] as const;
	// Roles, tags, plantillas y los ajustes generales van juntos en «Ajustes».
	const ajustes = [
		...(puedeEn(data, "organizacion:editar") || data.isAdmin
			? [{ to: "/organizaciones/$id/ajustes", etiqueta: "General" } as const]
			: []),
		...(puedeEn(data, "roles:gestionar")
			? [{ to: "/organizaciones/$id/roles", etiqueta: "Roles" } as const]
			: []),
		{ to: "/organizaciones/$id/tags", etiqueta: "Tags" },
		{ to: "/organizaciones/$id/plantillas", etiqueta: "Plantillas" },
	] as const;
	const enAjustes = ajustes.some(({ to }) => matchRoute({ to, params }));
	const activa = enAjustes
		? "Roles, tags, plantillas y configuración general."
		: secciones.find(({ to }) =>
				matchRoute({ to, params, fuzzy: to !== "/organizaciones/$id" }),
			)?.descripcion;

	return (
		<div className="mx-auto max-w-5xl space-y-6">
			<header className="flex flex-wrap items-center gap-x-4 gap-y-3">
				<AvatarOrganizacion organizacion={data} className="size-12 text-base" />
				<div className="min-w-0 flex-1 basis-48">
					<h1 className="truncate text-xl font-semibold tracking-tight text-tinta">
						{data.nombre}
					</h1>
					{data.descripcion && (
						<p className="line-clamp-2 text-sm text-tinta-tenue">
							{data.descripcion}
						</p>
					)}
				</div>
				<Badge variant={data.isAdmin ? "purple" : "default"}>
					{data.isAdmin ? "Administrador" : "Miembro"}
				</Badge>
			</header>

			<div className="space-y-2">
				<NavDesplazable
					etiqueta="Secciones de la organización"
					className="gap-1.5 pb-1"
				>
					{secciones.map(({ to, etiqueta, descripcion, Icono }) => (
						<Link
							key={to}
							to={to}
							params={params}
							activeOptions={
								to === "/organizaciones/$id" ? { exact: true } : undefined
							}
							title={descripcion}
							{...pildora}
						>
							<Icono aria-hidden className="size-4" />
							{etiqueta}
						</Link>
					))}
					<Link
						to={ajustes[0].to}
						params={params}
						title="Roles, tags, plantillas y configuración general."
						aria-current={enAjustes ? "page" : undefined}
						className={cn(
							pildora.className,
							enAjustes
								? pildora.activeProps.className
								: pildora.inactiveProps.className,
						)}
					>
						<Settings aria-hidden className="size-4" />
						Ajustes
					</Link>
				</NavDesplazable>
				{activa && <p className="text-sm text-tinta-tenue">{activa}</p>}
			</div>

			<div className="min-w-0 space-y-4">
				{enAjustes && (
					<Pestanas etiqueta="Ajustes de la organización">
						{ajustes.map(({ to, etiqueta }) => (
							<Link key={to} to={to} params={params} {...pestanaProps}>
								{etiqueta}
							</Link>
						))}
					</Pestanas>
				)}
				<OrganizacionContext.Provider value={data}>
					<Outlet />
				</OrganizacionContext.Provider>
			</div>
		</div>
	);
}
