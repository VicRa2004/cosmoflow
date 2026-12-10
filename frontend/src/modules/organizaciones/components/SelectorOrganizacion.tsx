import { Link } from "@tanstack/react-router";
import { Building2, Check, ChevronsUpDown } from "lucide-react";
import { type ToggleEvent, useId, useRef } from "react";
import { Marca } from "@/core/components/layout/Marca";
import {
	GorroNavideno,
	useDecoracionNavidena,
} from "@/core/components/layout/Navidad";
import {
	ajustarAPantalla,
	colocarBajo,
} from "@/core/components/ui/popoverAnclado";
import { cn } from "@/core/utils/cn";
import { useOrganizacionSeleccionada } from "../hooks/useOrganizacionSeleccionada";
import { AvatarOrganizacion } from "./AvatarOrganizacion";

/** Cabecera del sidebar: selector desplegable de organización estilo Dokploy. */
export function SelectorOrganizacion({
	colapsado = false,
	onNavegar,
}: {
	colapsado?: boolean;
	onNavegar?: () => void;
}) {
	const {
		habilitado,
		organizaciones,
		organizacionActiva,
		seleccionarOrganizacion,
	} = useOrganizacionSeleccionada();
	const popoverId = useId();
	const boton = useRef<HTMLButtonElement>(null);
	const menu = useRef<HTMLDivElement>(null);
	const navidad = useDecoracionNavidena();

	if (!habilitado || !organizacionActiva) {
		return (
			<Link
				to="/"
				onClick={onNavegar}
				className={cn(
					"flex h-14 shrink-0 items-center gap-2.5 border-b border-lateral-borde px-4 text-[15px] font-semibold tracking-tight text-lateral-tinta",
					colapsado && "justify-center px-0",
				)}
			>
				<Marca />
				<span className={cn(colapsado && "sr-only")}>Cosmoflow</span>
			</Link>
		);
	}

	const cerrar = () => menu.current?.hidePopover();

	return (
		<div
			className={cn(
				"flex h-14 shrink-0 items-center border-b border-lateral-borde px-2.5",
				colapsado && "justify-center px-0",
			)}
		>
			<button
				ref={boton}
				type="button"
				popoverTarget={popoverId}
				title={colapsado ? organizacionActiva.nombre : undefined}
				aria-label={`Cambiar organización (${organizacionActiva.nombre})`}
				className={cn(
					"flex items-center rounded-md transition-colors hover:bg-lateral-elevada",
					colapsado
						? "size-9 justify-center"
						: "w-full gap-2.5 px-2 py-1.5 text-left",
				)}
			>
				<span className="relative shrink-0">
					<AvatarOrganizacion
						organizacion={organizacionActiva}
						className="size-7 rounded-md text-[11px]"
					/>
					{navidad && <GorroNavideno />}
				</span>
				{!colapsado && (
					<>
						<span className="min-w-0 flex-1">
							<span className="block truncate text-sm font-semibold leading-tight text-lateral-tinta">
								{organizacionActiva.nombre}
							</span>
							<span className="block truncate text-[11px] leading-tight text-lateral-tenue">
								Cosmoflow
							</span>
						</span>
						<ChevronsUpDown
							aria-hidden
							className="size-4 shrink-0 text-lateral-tenue"
						/>
					</>
				)}
			</button>

			<div
				ref={menu}
				id={popoverId}
				popover="auto"
				onBeforeToggle={(e: ToggleEvent<HTMLDivElement>) => {
					if (e.newState === "open" && boton.current) {
						colocarBajo(e.currentTarget, boton.current, "inicio");
					}
				}}
				onToggle={(e: ToggleEvent<HTMLDivElement>) => {
					if (e.newState === "open" && boton.current) {
						ajustarAPantalla(e.currentTarget, boton.current);
					}
				}}
				className="inset-auto m-0 w-64 rounded-lg border border-borde bg-superficie p-1.5 text-tinta shadow-flotante"
			>
				<p className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-tinta-tenue">
					Organizaciones
				</p>
				<div className="max-h-64 space-y-0.5 overflow-y-auto">
					{organizaciones.map((org) => {
						const activa = org.id === organizacionActiva.id;
						return (
							<button
								key={org.id}
								type="button"
								onClick={() => {
									seleccionarOrganizacion(org.id);
									cerrar();
									onNavegar?.();
								}}
								className={cn(
									"flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm transition-colors hover:bg-elevada hover:text-tinta",
									activa
										? "bg-elevada font-medium text-tinta"
										: "text-tinta-suave",
								)}
							>
								<AvatarOrganizacion
									organizacion={org}
									className="size-6 rounded text-[10px]"
								/>
								<span className="min-w-0 flex-1 truncate">{org.nombre}</span>
								{activa && (
									<Check
										aria-hidden
										className="size-4 shrink-0 text-indigo-400"
									/>
								)}
							</button>
						);
					})}
				</div>
				<hr className="-mx-1.5 my-1.5 border-borde" />
				<Link
					to="/organizaciones"
					onClick={() => {
						cerrar();
						onNavegar?.();
					}}
					className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta"
				>
					<Building2 aria-hidden className="size-4 text-tinta-tenue" />
					Ver todas / Crear
				</Link>
			</div>
		</div>
	);
}
