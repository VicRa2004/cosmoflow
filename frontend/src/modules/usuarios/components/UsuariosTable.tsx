import { KeyRound, Shield, User as UserIcon } from "lucide-react";
import type { Usuario } from "@/core/auth/types";
import { Avatar } from "@/core/components/ui/Avatar";
import { Badge } from "@/core/components/ui/Badge";
import { Button } from "@/core/components/ui/Button";
import { EmptyState } from "@/core/components/ui/EmptyState";
import {
	AccionesFila,
	type Columna,
	columnaFija,
	type Pagina,
	Tabla,
} from "@/core/components/ui/Table";

interface UsuariosTableProps {
	pagina?: Pagina<Usuario>;
	isLoading: boolean;
	error?: unknown;
	onCambioPagina: (pagina: number) => void;
	/** Sin él no se muestra el botón «Permisos» (falta `asignaciones:leer`). */
	onGestionarPermisos?: (usuario: Usuario) => void;
}

const varianteRol = (roles: string[]) =>
	roles.includes("ADMIN")
		? "purple"
		: roles.includes("MOD")
			? "warning"
			: "default";

const insigniaRol = (u: Usuario) => (
	<Badge variant={varianteRol(u.roles)} className="gap-1">
		<Shield className="h-3 w-3" />
		{u.roles.join(", ")}
	</Badge>
);

const insigniaEstado = (u: Usuario) => (
	<Badge variant={u.isActivo ? "success" : "danger"}>
		{u.isActivo ? "Activo" : "Inactivo"}
	</Badge>
);

export function UsuariosTable({
	pagina,
	isLoading,
	error,
	onCambioPagina,
	onGestionarPermisos,
}: UsuariosTableProps) {
	const columnas: Columna<Usuario>[] = [
		{
			cabecera: "ID",
			celda: (u) => `#${u.id}`,
			className: "hidden font-mono text-xs text-tinta-tenue lg:table-cell",
		},
		{
			cabecera: "Usuario",
			className: "font-medium text-tinta",
			celda: (u) => (
				<div className="flex items-center gap-2.5">
					<Avatar nombre={u.nombre} url={u.avatarUrl} />
					<div className="min-w-0">
						<p>{u.nombre}</p>
						{/* Hasta `lg` el menú lateral deja poco ancho: lo de las columnas ocultas va aquí. */}
						<div className="space-y-1 lg:hidden">
							<p className="break-all text-xs font-normal text-tinta-tenue">
								{u.email}
							</p>
							<div className="flex flex-wrap gap-1">
								{insigniaRol(u)}
								{insigniaEstado(u)}
							</div>
						</div>
					</div>
				</div>
			),
		},
		{
			cabecera: "Correo",
			className: "hidden lg:table-cell",
			celda: (u) => u.email,
		},
		{
			cabecera: "Rol",
			className: "hidden lg:table-cell",
			celda: insigniaRol,
		},
		{
			cabecera: "Estado",
			className: "hidden lg:table-cell",
			celda: insigniaEstado,
		},
		...(onGestionarPermisos
			? [
					{
						cabecera: <span className="sr-only">Acciones</span>,
						className: columnaFija,
						celda: (u: Usuario) => (
							<AccionesFila>
								<Button
									variant="ghost"
									size="sm"
									onClick={() => onGestionarPermisos(u)}
									aria-label={`Permisos de ${u.nombre}`}
								>
									<KeyRound className="h-3.5 w-3.5" />
									<span className="hidden sm:inline">Permisos</span>
								</Button>
							</AccionesFila>
						),
					},
				]
			: []),
	];

	return (
		<Tabla
			etiqueta="Usuarios"
			columnas={columnas}
			datos={pagina}
			clave={(u) => u.id}
			onCambioPagina={onCambioPagina}
			isLoading={isLoading}
			error={error}
			vacio={
				<EmptyState
					icono={UserIcon}
					titulo="No se encontraron usuarios"
					descripcion="Intenta ajustar los filtros de búsqueda."
				/>
			}
		/>
	);
}
