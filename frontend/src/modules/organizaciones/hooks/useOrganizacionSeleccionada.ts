import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useSyncExternalStore } from "react";
import { usePermisos } from "@/core/auth/usePermisos";
import { useOrganizacionesQuery } from "./useOrganizacionesQuery";

const CLAVE_ORG_ACTIVA = "cosmoflow:org-activa";
const RUTA_ORG_RE = /^\/organizaciones\/(\d+)(?:\/|$)/;

const suscriptores = new Set<() => void>();

function leerIdGuardado(): number | null {
	try {
		const bruto = window.localStorage.getItem(CLAVE_ORG_ACTIVA);
		if (!bruto) return null;
		const parsed = Number(bruto);
		return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
	} catch {
		return null;
	}
}

let idActual: number | null =
	typeof window !== "undefined" ? leerIdGuardado() : null;

function escribirIdGuardado(id: number) {
	if (idActual === id) return;
	idActual = id;
	try {
		window.localStorage.setItem(CLAVE_ORG_ACTIVA, String(id));
	} catch {
		// Sin persistencia en modo privado: dura hasta recargar.
	}
	for (const notificar of suscriptores) {
		notificar();
	}
}

function suscribir(notificar: () => void) {
	suscriptores.add(notificar);
	return () => {
		suscriptores.delete(notificar);
	};
}

function obtenerSnapshot() {
	return idActual;
}

/**
 * Organización activa en el sidebar y selector superior (persistida en localStorage).
 * Sincroniza con la URL si el usuario entra a `/organizaciones/$id/...`.
 */
export function useOrganizacionSeleccionada() {
	const { puede } = usePermisos();
	const habilitado = puede("organizaciones:leer");
	const location = useLocation();
	const navigate = useNavigate();
	const idGuardado = useSyncExternalStore(
		suscribir,
		obtenerSnapshot,
		() => null,
	);

	const { data, isLoading } = useOrganizacionesQuery(
		{ pagina: 1, limite: 50 },
		habilitado,
	);
	const organizaciones = data?.datos ?? [];

	const coincidencia = RUTA_ORG_RE.exec(location.pathname);
	const idEnRuta = coincidencia ? Number(coincidencia[1]) : null;

	useEffect(() => {
		if (idEnRuta && Number.isInteger(idEnRuta) && idEnRuta !== idGuardado) {
			escribirIdGuardado(idEnRuta);
		}
	}, [idEnRuta, idGuardado]);

	const organizacionActiva =
		organizaciones.find((org) => org.id === idGuardado) ??
		organizaciones[0] ??
		null;

	const seleccionarOrganizacion = (id: number) => {
		escribirIdGuardado(id);
		if (RUTA_ORG_RE.test(location.pathname) && idEnRuta !== id) {
			navigate({ to: "/organizaciones/$id", params: { id: String(id) } });
		}
	};

	return {
		habilitado,
		organizaciones,
		organizacionActiva,
		isLoading,
		seleccionarOrganizacion,
	};
}
