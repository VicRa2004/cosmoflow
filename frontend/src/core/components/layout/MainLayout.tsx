import { type ReactNode, useRef, useState } from "react";
import { cn } from "@/core/utils/cn";
import { useAplicarPreferencias } from "@/modules/configuracion/hooks/usePreferencias";
import { useTareasEnVivo } from "@/modules/tareas/hooks/useTareasEnVivo";
import { SaludoCumpleanos } from "./Cumpleanos";
import { DecoracionNavidena } from "./Navidad";
import { Navbar } from "./Navbar";
import { PaletaComandos } from "./PaletaComandos";
import { Sidebar } from "./Sidebar";

const CLAVE_COLAPSADO = "sidebar-colapsado";

function leerColapsado() {
	try {
		return localStorage.getItem(CLAVE_COLAPSADO) === "1";
	} catch {
		return false; // localStorage bloqueado (modo privado)
	}
}

export function MainLayout({ children }: { children: ReactNode }) {
	const [colapsado, setColapsado] = useState(leerColapsado);
	const [paleta, setPaleta] = useState(false);
	const [fiestasCerrado, setFiestasCerrado] = useState(false);
	const cajon = useRef<HTMLDialogElement>(null);
	useAplicarPreferencias();
	useTareasEnVivo();

	const alternar = () => {
		setColapsado(!colapsado);
		try {
			localStorage.setItem(CLAVE_COLAPSADO, colapsado ? "0" : "1");
		} catch {
			// sin persistencia: dura hasta recargar
		}
	};
	const cerrarCajon = () => cajon.current?.close();

	return (
		<div className="min-h-screen bg-fondo text-tinta">
			<aside
				className={cn(
					"fixed inset-y-0 left-0 z-40 hidden bg-lateral transition-[width] duration-200 ease-out motion-reduce:transition-none md:block",
					colapsado ? "w-14" : "w-60",
				)}
			>
				<Sidebar colapsado={colapsado} onAlternar={alternar} />
			</aside>

			{/* Móvil: el mismo menú en un cajón (<dialog>: foco atrapado, Esc y fondo inerte). */}
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: el equivalente de teclado es Esc, nativo de <dialog> */}
			<dialog
				ref={cajon}
				aria-label="Menú"
				onClick={(e) => e.target === cajon.current && cerrarCajon()}
				className={cn(
					"fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-72 max-w-[85vw] bg-lateral p-0 text-lateral-tinta backdrop:bg-zinc-950/50",
					"-translate-x-full transition-[translate,display,overlay] transition-discrete duration-200 ease-out open:translate-x-0 starting:open:-translate-x-full motion-reduce:transition-none md:hidden",
				)}
			>
				<Sidebar onNavegar={cerrarCajon} />
			</dialog>

			{/* `fixed` en vez de `sticky`: el menú no se mueve aunque la página acabe de desplazarse. */}
			<div
				className={cn(
					"flex min-h-screen min-w-0 flex-col transition-[padding] duration-200 ease-out motion-reduce:transition-none",
					colapsado ? "md:pl-14" : "md:pl-60",
				)}
			>
				<Navbar
					onAbrirMenu={() => cajon.current?.showModal()}
					onAbrirPaleta={() => setPaleta(true)}
				/>
				<main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
					{children}
				</main>
			</div>
			<PaletaComandos abierta={paleta} setAbierta={setPaleta} />
			<DecoracionNavidena onSaludoCerrado={() => setFiestasCerrado(true)} />
			<SaludoCumpleanos fiestasCerrado={fiestasCerrado} />
		</div>
	);
}
