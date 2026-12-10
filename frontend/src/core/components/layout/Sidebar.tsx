import { Link } from "@tanstack/react-router";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { usePermisos } from "@/core/auth/usePermisos";
import { cn } from "@/core/utils/cn";
import { OrganizacionActivaNav } from "@/modules/organizaciones/components/OrganizacionActivaNav";
import { SelectorOrganizacion } from "@/modules/organizaciones/components/SelectorOrganizacion";
import { useOrganizacionSeleccionada } from "@/modules/organizaciones/hooks/useOrganizacionSeleccionada";
import {
	claseEnlaceLateral,
	type GrupoNavegacion,
	NAVEGACION_ADMIN,
	NAVEGACION_PERSONAL,
} from "./navegacion";

interface SidebarProps {
	colapsado?: boolean;
	/** Sin él no se muestra el botón (el cajón móvil no se colapsa). */
	onAlternar?: () => void;
	/** Al elegir un enlace (cierra el cajón móvil). */
	onNavegar?: () => void;
}

/** Contenido del menú lateral: selector de organización, navegación y botón de colapsar. */
export function Sidebar({
	colapsado = false,
	onAlternar,
	onNavegar,
}: SidebarProps) {
	const { puede, esAdmin } = usePermisos();
	const { habilitado, organizacionActiva } = useOrganizacionSeleccionada();

	const filtrar = (grupo: GrupoNavegacion): GrupoNavegacion => ({
		...grupo,
		items: grupo.items.filter(
			(item) => puede(item.permiso) && (!item.soloAdmin || esAdmin),
		),
	});

	const personal = filtrar(NAVEGACION_PERSONAL);
	const admin = filtrar(NAVEGACION_ADMIN);

	return (
		<div className="flex h-full flex-col bg-lateral [color-scheme:dark]">
			<SelectorOrganizacion colapsado={colapsado} onNavegar={onNavegar} />

			<nav aria-label="Principal" className="flex-1 overflow-y-auto px-3 py-3">
				{personal.items.length > 0 && (
					<GrupoSidebar
						grupo={personal}
						colapsado={colapsado}
						onNavegar={onNavegar}
					/>
				)}

				{habilitado && (
					<OrganizacionActivaNav
						organizacion={organizacionActiva}
						colapsado={colapsado}
						onNavegar={onNavegar}
					/>
				)}

				{admin.items.length > 0 && (
					<GrupoSidebar
						grupo={admin}
						colapsado={colapsado}
						onNavegar={onNavegar}
					/>
				)}
			</nav>

			{onAlternar && (
				<div
					className={cn(
						"border-t border-lateral-borde p-3",
						colapsado && "px-0 text-center",
					)}
				>
					<button
						type="button"
						onClick={onAlternar}
						aria-label={colapsado ? "Expandir menú" : "Colapsar menú"}
						title={colapsado ? "Expandir menú" : "Colapsar menú"}
						className="inline-flex size-8 items-center justify-center rounded-md text-lateral-tenue transition-colors hover:bg-lateral-elevada hover:text-lateral-tinta"
					>
						{colapsado ? (
							<PanelLeftOpen className="size-4" />
						) : (
							<PanelLeftClose className="size-4" />
						)}
					</button>
				</div>
			)}
		</div>
	);
}

function GrupoSidebar({
	grupo,
	colapsado,
	onNavegar,
}: {
	grupo: GrupoNavegacion;
	colapsado: boolean;
	onNavegar?: () => void;
}) {
	return (
		<div className="mt-4 first:mt-0">
			{colapsado ? (
				<hr className="mx-2 mb-3 border-lateral-borde" />
			) : (
				<p className="px-2 pb-1.5 text-xs font-medium text-lateral-tenue">
					{grupo.titulo}
				</p>
			)}
			<ul className="space-y-0.5">
				{grupo.items.map(({ to, etiqueta, icono: Icono }) => (
					<li key={to}>
						<Link
							to={to}
							onClick={onNavegar}
							title={colapsado ? etiqueta : undefined}
							className={claseEnlaceLateral(colapsado)}
						>
							<Icono
								aria-hidden
								className="size-4 shrink-0 text-lateral-tenue group-[.active]:text-lateral-acento"
							/>
							<span className={cn("truncate", colapsado && "sr-only")}>
								{etiqueta}
							</span>
						</Link>
					</li>
				))}
			</ul>
		</div>
	);
}
