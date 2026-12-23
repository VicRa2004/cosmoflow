import type { ObtenerPendientesParams } from "../api/tareasApi";

export type PresetVencimiento =
	"" | "vencidas" | "hoy" | "semana" | "rango" | "sin_fecha";

export type TipoFiltroPendientes =
	"" | "personal" | "organizacion" | "equipo" | "proyecto";

export type EstadoFiltroPendientes = "" | "pendiente" | "en_progreso";

export type PrioridadFiltroPendientes = "" | "baja" | "media" | "alta";

/**
 * Estado de los filtros de Pendientes.
 * `destino` codifica un ámbito concreto: `""` (cualquiera), `"o:<org>"`, `"e:<org>:<id>"` o `"p:<org>:<id>"`.
 */
export interface EstadoFiltrosPendientes {
	vencimiento: PresetVencimiento;
	venceDesde: string;
	venceHasta: string;
	tipo: TipoFiltroPendientes;
	destino: string;
	prioridad: PrioridadFiltroPendientes;
	estado: EstadoFiltroPendientes;
	tagId: string;
}

export const filtrosPendientesVacios = (): EstadoFiltrosPendientes => ({
	vencimiento: "",
	venceDesde: "",
	venceHasta: "",
	tipo: "",
	destino: "",
	prioridad: "",
	estado: "",
	tagId: "",
});

/** `AAAA-MM-DD` en hora local. */
export const diaLocal = (fecha: Date): string =>
	fecha.toLocaleDateString("sv-SE");

const sumarDias = (base: Date, dias: number): Date => {
	const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
	d.setDate(d.getDate() + dias);
	return d;
};

/** Lunes a domingo de la semana local de `hoy`. */
const limitesSemana = (hoy: Date): { desde: string; hasta: string } => {
	// getDay(): 0 = domingo, 1 = lunes, ... 6 = sábado.
	const diaSemana = hoy.getDay();
	const diasDesdeLunes = diaSemana === 0 ? 6 : diaSemana - 1;
	const lunes = sumarDias(hoy, -diasDesdeLunes);
	const domingo = sumarDias(lunes, 6);
	return { desde: diaLocal(lunes), hasta: diaLocal(domingo) };
};

export type DestinoParseado =
	| { organizacionId: number; tipoDestino: "organizacion" }
	| { organizacionId: number; equipoId: number; tipoDestino: "equipo" }
	| { organizacionId: number; proyectoId: number; tipoDestino: "proyecto" };

export const parsearDestinoPendientes = (
	destino: string,
): DestinoParseado | null => {
	if (!destino) return null;
	const [prefijo, orgStr, idStr] = destino.split(":");
	const organizacionId = Number(orgStr);
	if (!Number.isInteger(organizacionId) || organizacionId <= 0) return null;
	if (prefijo === "o") {
		return { organizacionId, tipoDestino: "organizacion" };
	}
	const id = Number(idStr);
	if (!Number.isInteger(id) || id <= 0) return null;
	if (prefijo === "e") {
		return { organizacionId, equipoId: id, tipoDestino: "equipo" };
	}
	if (prefijo === "p") {
		return { organizacionId, proyectoId: id, tipoDestino: "proyecto" };
	}
	return null;
};

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Convierte el estado de UI en los query params válidos para `GET /api/tareas/pendientes`. */
export function filtrosPendientesAParams(
	filtros: EstadoFiltrosPendientes,
	hoy: Date = new Date(),
): Omit<
	ObtenerPendientesParams,
	"pagina" | "limite" | "sinRevision" | "todas"
> {
	const params: Omit<
		ObtenerPendientesParams,
		"pagina" | "limite" | "sinRevision" | "todas"
	> = {};

	switch (filtros.vencimiento) {
		case "vencidas":
			params.venceHasta = diaLocal(sumarDias(hoy, -1));
			break;
		case "hoy": {
			const dia = diaLocal(hoy);
			params.venceDesde = dia;
			params.venceHasta = dia;
			break;
		}
		case "semana": {
			const { desde, hasta } = limitesSemana(hoy);
			params.venceDesde = desde;
			params.venceHasta = hasta;
			break;
		}
		case "rango": {
			const desdeValida = FECHA_ISO.test(filtros.venceDesde)
				? filtros.venceDesde
				: undefined;
			const hastaValida = FECHA_ISO.test(filtros.venceHasta)
				? filtros.venceHasta
				: undefined;
			// Si el usuario invirtió el rango manualmente, evitar enviar un 400 al backend.
			if (desdeValida && hastaValida && desdeValida > hastaValida) {
				params.venceDesde = desdeValida;
				params.venceHasta = desdeValida;
			} else {
				if (desdeValida) params.venceDesde = desdeValida;
				if (hastaValida) params.venceHasta = hastaValida;
			}
			break;
		}
		case "sin_fecha":
			params.sinFecha = true;
			break;
		case "":
			break;
	}

	if (filtros.tipo) {
		params.tipo = filtros.tipo;
	}

	const destino = parsearDestinoPendientes(filtros.destino);
	if (destino) {
		if (destino.tipoDestino === "organizacion") {
			params.organizacionId = destino.organizacionId;
		} else if (destino.tipoDestino === "equipo") {
			params.equipoId = destino.equipoId;
		} else {
			params.proyectoId = destino.proyectoId;
		}
	}

	if (filtros.prioridad) {
		params.prioridad = filtros.prioridad;
	}

	if (filtros.estado) {
		params.estado = filtros.estado;
	}

	const tagId = Number(filtros.tagId);
	if (filtros.tagId && Number.isInteger(tagId) && tagId > 0) {
		params.tagId = tagId;
	}

	return params;
}

export function contarFiltrosActivos(filtros: EstadoFiltrosPendientes): number {
	let total = 0;
	if (
		filtros.vencimiento &&
		(filtros.vencimiento !== "rango" ||
			filtros.venceDesde !== "" ||
			filtros.venceHasta !== "")
	) {
		total += 1;
	}
	if (filtros.tipo) total += 1;
	if (filtros.destino) total += 1;
	if (filtros.prioridad) total += 1;
	if (filtros.estado) total += 1;
	if (filtros.tagId) total += 1;
	return total;
}
