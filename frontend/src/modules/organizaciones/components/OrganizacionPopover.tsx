import { Link } from "@tanstack/react-router";
import {
	BarChart3,
	FolderKanban,
	ListTodo,
	NotebookPen,
	UsersRound,
} from "lucide-react";
import { type ToggleEvent, useRef } from "react";
import { claseEnlaceLateral } from "@/core/components/layout/navegacion";
import { cn } from "@/core/utils/cn";
import type { OrganizacionDto } from "../api/organizacionesApi";
import { AvatarOrganizacion } from "./AvatarOrganizacion";

/** Secciones de una organización en el menú lateral (desplegada o en el popover). */
export const SECCIONES = [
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
	{ to: "/organizaciones/$id/notas", etiqueta: "Notas", Icono: NotebookPen },
	{ to: "/organizaciones/$id/tareas", etiqueta: "Tareas", Icono: ListTodo },
	{
		to: "/organizaciones/$id/metricas",
		etiqueta: "Métricas",
		Icono: BarChart3,
	},
] as const;

const opcion =
	"flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta";

/** Sidebar colapsado: el avatar abre un popover con las secciones de la organización. */
export function OrganizacionPopover({
	organizacion,
	onNavegar,
}: {
	organizacion: OrganizacionDto;
	onNavegar?: () => void;
}) {
	const id = String(organizacion.id);
	const popoverId = `org-popover-${id}`;
	const boton = useRef<HTMLButtonElement>(null);
	const menu = useRef<HTMLDivElement>(null);
	const navegar = () => {
		menu.current?.hidePopover();
		onNavegar?.();
	};
	// Junto al avatar: el sidebar es `fixed`, así que vale su posición en la ventana.
	const colocar = (e: ToggleEvent<HTMLDivElement>) => {
		const caja = boton.current?.getBoundingClientRect();
		if (e.newState !== "open" || !caja || !menu.current) return;
		menu.current.style.top = `${Math.min(caja.top, window.innerHeight - 320)}px`;
		menu.current.style.left = `${caja.right + 8}px`;
	};

	return (
		<li>
			<button
				ref={boton}
				type="button"
				popoverTarget={popoverId}
				title={organizacion.nombre}
				className={cn(claseEnlaceLateral(true), "w-full")}
			>
				<AvatarOrganizacion
					organizacion={organizacion}
					className="size-4 rounded text-[9px]"
				/>
				<span className="sr-only">Secciones de {organizacion.nombre}</span>
			</button>
			<div
				ref={menu}
				id={popoverId}
				popover="auto"
				onBeforeToggle={colocar}
				className="m-0 w-56 rounded-lg border border-borde bg-superficie p-1.5 text-tinta shadow-flotante"
			>
				<Link
					to="/organizaciones/$id"
					params={{ id }}
					onClick={navegar}
					className={cn(opcion, "font-medium text-tinta")}
				>
					<AvatarOrganizacion
						organizacion={organizacion}
						className="size-4 rounded text-[9px]"
					/>
					<span className="truncate">{organizacion.nombre}</span>
				</Link>
				<hr className="-mx-1.5 my-1 border-borde" />
				{SECCIONES.map(({ to, etiqueta, Icono }) => (
					<Link
						key={to}
						to={to}
						params={{ id }}
						onClick={navegar}
						className={opcion}
					>
						<Icono aria-hidden className="size-4 text-tinta-tenue" />
						{etiqueta}
					</Link>
				))}
			</div>
		</li>
	);
}
