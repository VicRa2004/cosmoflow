export const TIPOS_TICKET = ["falla", "solicitud", "duda"] as const;
export type TipoTicket = (typeof TIPOS_TICKET)[number];

export const ESTADOS_TICKET = [
	"abierto",
	"en_progreso",
	"esperando_cliente",
	"resuelto",
	"cerrado",
] as const;
export type EstadoTicket = (typeof ESTADOS_TICKET)[number];

export const PRIORIDADES_TICKET = ["baja", "media", "alta"] as const;
export type PrioridadTicket = (typeof PRIORIDADES_TICKET)[number];

/** Días en `resuelto` sin respuesta tras los que se cierra solo. */
export const DIAS_AUTOCIERRE = 7;
/** Días desde que se resolvió en los que el cliente puede reabrirlo. */
export const DIAS_REAPERTURA = 14;

export const haceDias = (dias: number, ahora: Date) =>
	new Date(ahora.getTime() - dias * 24 * 60 * 60 * 1000);

export interface FechasTicket {
	resueltoEn: Date | null;
	cerradoEn: Date | null;
}

/** Fechas que cambian al pasar a `estado`; volver a un estado abierto las limpia. */
export const fechasAl = (
	estado: EstadoTicket,
	ahora: Date,
): Partial<FechasTicket> => {
	if (estado === "resuelto") return { resueltoEn: ahora, cerradoEn: null };
	if (estado === "cerrado") return { cerradoEn: ahora };
	return { resueltoEn: null, cerradoEn: null };
};

export const terminado = (estado: EstadoTicket) =>
	estado === "resuelto" || estado === "cerrado";

/**
 * ¿Sigue el cliente a tiempo de reabrirlo? Cuenta desde que se resolvió; si se cerró
 * sin resolverse, desde el cierre.
 */
export function enPlazoDeReapertura(
	{ resueltoEn, cerradoEn }: FechasTicket,
	ahora: Date,
): boolean {
	const desde = resueltoEn ?? cerradoEn;
	return !desde || desde >= haceDias(DIAS_REAPERTURA, ahora);
}
