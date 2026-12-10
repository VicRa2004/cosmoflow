import { Link, Outlet, useMatchRoute } from "@tanstack/react-router";
import {
	ChartColumn,
	Contact,
	FolderKanban,
	LayoutDashboard,
	ListTodo,
	Settings,
	Users,
} from "lucide-react";
import { Badge } from "@/core/components/ui/Badge";
import { Pestanas, pestanaProps } from "@/core/components/ui/Pestanas";
import { Spinner } from "@/core/components/ui/Spinner";
import { cn } from "@/core/utils/cn";
import { AvatarOrganizacion } from "../components/AvatarOrganizacion";
import { useOrganizacionQuery } from "../hooks/useOrganizacionesQuery";
import { OrganizacionContext } from "../hooks/useOrganizacionActual";
import { puedeEn } from "../utils/permisos";

const enlace = {
	className:
		"flex shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors",
	activeProps: { className: "bg-elevada font-medium text-tinta" },
	inactiveProps: {
		className: "text-tinta-tenue hover:bg-elevada hover:text-tinta",
	},
} as const;

/** Cabecera y menú lateral de una organización; cada sección es su propia página. */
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
			to: "/organizaciones/$id/proyectos",
			etiqueta: "Proyectos",
			Icono: FolderKanban,
		},
		{ to: "/organizaciones/$id/equipos", etiqueta: "Equipos", Icono: Users },
	] as const;
	const despuesDeTareas = [
		{
			to: "/organizaciones/$id/estadisticas",
			etiqueta: "Métricas",
			Icono: ChartColumn,
		},
		{
			to: "/organizaciones/$id/miembros",
			etiqueta: "Miembros",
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

			<div className="grid gap-6 lg:grid-cols-[11rem_minmax(0,1fr)]">
				<nav
					aria-label="Secciones de la organización"
					className="flex gap-1 overflow-x-auto border-b border-borde pb-2 lg:sticky lg:top-4 lg:flex-col lg:self-start lg:border-b-0 lg:pb-0"
				>
					<Link
						to="/organizaciones/$id"
						params={params}
						activeOptions={{ exact: true }}
						{...enlace}
					>
						<LayoutDashboard aria-hidden className="size-4" />
						Resumen
					</Link>
					{secciones.map(({ to, etiqueta, Icono }) => (
						<Link key={to} to={to} params={params} {...enlace}>
							<Icono aria-hidden className="size-4" />
							{etiqueta}
						</Link>
					))}
					<Link
						to="/tareas"
						search={{ organizacionId: id }}
						className={cn(enlace.className, enlace.inactiveProps.className)}
					>
						<ListTodo aria-hidden className="size-4" />
						Tareas
					</Link>
					{despuesDeTareas.map(({ to, etiqueta, Icono }) => (
						<Link key={to} to={to} params={params} {...enlace}>
							<Icono aria-hidden className="size-4" />
							{etiqueta}
						</Link>
					))}
					<Link
						to={ajustes[0].to}
						params={params}
						aria-current={enAjustes ? "page" : undefined}
						className={cn(
							enlace.className,
							enAjustes
								? enlace.activeProps.className
								: enlace.inactiveProps.className,
						)}
					>
						<Settings aria-hidden className="size-4" />
						Ajustes
					</Link>
				</nav>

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
		</div>
	);
}
