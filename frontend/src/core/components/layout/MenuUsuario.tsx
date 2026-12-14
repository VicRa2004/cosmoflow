import { Link, useNavigate } from "@tanstack/react-router";
import {
	ChevronDown,
	Download,
	LayoutTemplate,
	LogOut,
	ScrollText,
	Settings,
	Tag,
	Trash2,
	UserRound,
} from "lucide-react";
import { type ToggleEvent, useRef } from "react";
import { toast } from "sonner";
import { useAuthStore } from "@/core/auth/store";
import { usePermisos } from "@/core/auth/usePermisos";
import { Avatar } from "@/core/components/ui/Avatar";
import { Badge } from "@/core/components/ui/Badge";
import {
	ajustarAPantalla,
	colocarBajo,
} from "@/core/components/ui/popoverAnclado";
import { authApi } from "@/modules/auth/api/authApi";

const ID = "menu-usuario";
const opcion =
	"flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-sm text-tinta-suave transition-colors hover:bg-elevada hover:text-tinta";

/** Avatar del navbar con su menú (popover nativo: Esc y clic fuera lo cierran). */
export function MenuUsuario() {
	const navigate = useNavigate();
	const { usuario, logout } = useAuthStore();
	const { puede } = usePermisos();
	const boton = useRef<HTMLButtonElement>(null);
	const menu = useRef<HTMLDivElement>(null);
	const cerrar = () => menu.current?.hidePopover();

	const handleLogout = async () => {
		cerrar();
		try {
			await authApi.logout();
		} catch {
			// Ignoramos error en logout para asegurar limpieza local
		} finally {
			logout();
			toast.info("Sesión cerrada correctamente");
			navigate({ to: "/login" });
		}
	};

	if (!usuario) return null;

	return (
		<>
			<button
				ref={boton}
				type="button"
				popoverTarget={ID}
				aria-label={`Cuenta de ${usuario.nombre}`}
				className="flex items-center gap-2 rounded-full border border-borde bg-superficie py-0.5 pl-0.5 pr-2 text-left transition-colors hover:border-borde-fuerte hover:bg-elevada"
			>
				<Avatar
					nombre={usuario.nombre}
					url={usuario.avatarUrl}
					className="size-7 text-[11px]"
				/>
				<span className="hidden max-w-28 truncate text-xs font-medium text-tinta-suave sm:inline">
					{usuario.nombre}
				</span>
				<ChevronDown aria-hidden className="size-3.5 text-tinta-tenue" />
			</button>

			<div
				ref={menu}
				id={ID}
				popover="auto"
				onBeforeToggle={(e: ToggleEvent<HTMLDivElement>) => {
					if (e.newState === "open" && boton.current) {
						colocarBajo(e.currentTarget, boton.current, "fin");
					}
				}}
				onToggle={(e: ToggleEvent<HTMLDivElement>) => {
					if (e.newState === "open" && boton.current) {
						ajustarAPantalla(e.currentTarget, boton.current);
					}
				}}
				className="inset-auto m-0 w-72 max-w-[calc(100vw-1rem)] rounded-xl border border-borde bg-superficie p-2 text-tinta shadow-flotante"
			>
				<div className="rounded-lg bg-elevada/70 p-2.5">
					<div className="flex items-center gap-2.5">
						<Avatar
							nombre={usuario.nombre}
							url={usuario.avatarUrl}
							className="size-10 text-sm"
						/>
						<div className="min-w-0 flex-1">
							<p className="truncate text-sm font-semibold text-tinta">
								{usuario.nombre}
							</p>
							<p className="truncate text-xs text-tinta-tenue">
								{usuario.email}
							</p>
						</div>
					</div>
					{usuario.roles.length > 0 && (
						<div className="mt-2 flex flex-wrap gap-1">
							{usuario.roles.map((rol) => (
								<Badge
									key={rol}
									variant={rol === "ADMIN" ? "purple" : "default"}
								>
									{rol}
								</Badge>
							))}
						</div>
					)}
				</div>

				<div className="mt-2 space-y-0.5">
					<Link to="/perfil" onClick={cerrar} className={opcion}>
						<UserRound aria-hidden className="size-4 text-tinta-tenue" />
						Mi perfil
					</Link>
					<Link to="/configuracion" onClick={cerrar} className={opcion}>
						<Settings aria-hidden className="size-4 text-tinta-tenue" />
						Configuración
					</Link>
				</div>

				<hr className="-mx-2 my-2 border-borde" />

				<p className="px-2 pt-0.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-tinta-tenue">
					Herramientas
				</p>
				<div className="space-y-0.5">
					{puede("tareas:leer") && (
						<Link to="/plantillas" onClick={cerrar} className={opcion}>
							<LayoutTemplate aria-hidden className="size-4 text-tinta-tenue" />
							Plantillas
						</Link>
					)}
					{puede("tags:leer") && (
						<Link to="/tags" onClick={cerrar} className={opcion}>
							<Tag aria-hidden className="size-4 text-tinta-tenue" />
							Tags
						</Link>
					)}
					{puede("tareas:leer") && (
						<Link to="/papelera" onClick={cerrar} className={opcion}>
							<Trash2 aria-hidden className="size-4 text-tinta-tenue" />
							Papelera
						</Link>
					)}
					{puede("auditoria:leer") && (
						<Link to="/auditoria" onClick={cerrar} className={opcion}>
							<ScrollText aria-hidden className="size-4 text-tinta-tenue" />
							Auditoría
						</Link>
					)}
					<Link to="/descargar" onClick={cerrar} className={opcion}>
						<Download aria-hidden className="size-4 text-tinta-tenue" />
						Descargar apps
					</Link>
				</div>

				<hr className="-mx-2 my-2 border-borde" />

				<button
					type="button"
					onClick={handleLogout}
					className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-rose-800/80 bg-rose-950/60 px-3 text-sm font-medium text-rose-300 transition-colors hover:bg-rose-900/70"
				>
					<LogOut aria-hidden className="size-4" />
					Cerrar sesión
				</button>

				<p className="pt-2 pb-0.5 text-center text-[11px] text-tinta-tenue">
					Cosmoflow v{import.meta.env.VITE_APP_VERSION}
				</p>
			</div>
		</>
	);
}
