export const TIPOS_REPETICION = [
	"una_vez",
	"diaria",
	"semanal",
	"mensual",
	"anual",
] as const;
export type TipoRepeticion = (typeof TIPOS_REPETICION)[number];

export interface ReglaRepeticion {
	zonaHoraria: string;
	/** Fecha local ancla `YYYY-MM-DD`. */
	fechaInicio: string;
	/** Hora local `HH:mm` (24 horas). */
	horaLocal: string;
	tipoRepeticion: TipoRepeticion;
	/** Cada cuántos días/semanas/meses/años (>= 1). */
	intervalo: number;
	/** Días ISO de la semana (1=lunes .. 7=domingo) para repetición semanal. */
	diasSemana: readonly number[];
	/** Último día local permitido `YYYY-MM-DD` (inclusive), o `null`. */
	fechaFin: string | null;
	/** Máximo total de envíos permitidos, o `null`. */
	maxRepeticiones: number | null;
}

interface PartesLocales {
	anio: number;
	mes: number;
	dia: number;
	hora: number;
	minuto: number;
	segundo: number;
}

const formateadores = new Map<string, Intl.DateTimeFormat>();

function obtenerFormateador(zona: string): Intl.DateTimeFormat {
	let fmt = formateadores.get(zona);
	if (!fmt) {
		fmt = new Intl.DateTimeFormat("en-CA", {
			timeZone: zona,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
			hourCycle: "h23",
		});
		formateadores.set(zona, fmt);
	}
	return fmt;
}

export function esZonaHorariaValida(zona: string): boolean {
	try {
		obtenerFormateador(zona);
		return true;
	} catch {
		return false;
	}
}

export function partesEnZona(fecha: Date, zona: string): PartesLocales {
	const mapa = new Map<string, string>();
	for (const parte of obtenerFormateador(zona).formatToParts(fecha)) {
		if (parte.type !== "literal") mapa.set(parte.type, parte.value);
	}
	return {
		anio: Number(mapa.get("year")),
		mes: Number(mapa.get("month")),
		dia: Number(mapa.get("day")),
		hora: Number(mapa.get("hour")) % 24,
		minuto: Number(mapa.get("minute")),
		segundo: Number(mapa.get("second")),
	};
}

export function parsearFechaIso(dia: string): [number, number, number] {
	const [anio = 1970, mes = 1, fecha = 1] = dia.split("-").map(Number);
	return [anio, mes, fecha];
}

export function parsearHoraLocal(horaLocal: string): [number, number] {
	const [hora = 0, minuto = 0] = horaLocal.split(":").map(Number);
	return [hora, minuto];
}

export function formatearFechaIso(
	anio: number,
	mes: number,
	dia: number,
): string {
	const a = String(anio).padStart(4, "0");
	const m = String(mes).padStart(2, "0");
	const d = String(dia).padStart(2, "0");
	return `${a}-${m}-${d}`;
}

export function diasEnMes(anio: number, mes: number): number {
	return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

export function sumarDiasIso(diaIso: string, deltaDias: number): string {
	const [anio, mes, dia] = parsearFechaIso(diaIso);
	return new Date(Date.UTC(anio, mes - 1, dia + deltaDias))
		.toISOString()
		.slice(0, 10);
}

/** Día de la semana ISO (1 = lunes .. 7 = domingo) de una fecha `YYYY-MM-DD`. */
export function diaSemanaIso(diaIso: string): number {
	const [anio, mes, dia] = parsearFechaIso(diaIso);
	const dow = new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay();
	return dow === 0 ? 7 : dow;
}

/** Lunes (`YYYY-MM-DD`) de la semana ISO a la que pertenece `diaIso`. */
function inicioSemanaIso(diaIso: string): string {
	return sumarDiasIso(diaIso, -(diaSemanaIso(diaIso) - 1));
}

function diasEntre(desdeIso: string, hastaIso: string): number {
	const [a1, m1, d1] = parsearFechaIso(desdeIso);
	const [a2, m2, d2] = parsearFechaIso(hastaIso);
	const ms1 = Date.UTC(a1, m1 - 1, d1);
	const ms2 = Date.UTC(a2, m2 - 1, d2);
	return Math.round((ms2 - ms1) / 86_400_000);
}

function coincideHoraLocal(
	partes: PartesLocales,
	anio: number,
	mes: number,
	dia: number,
	hora: number,
	minuto: number,
): boolean {
	return (
		partes.anio === anio &&
		partes.mes === mes &&
		partes.dia === dia &&
		partes.hora === hora &&
		partes.minuto === minuto
	);
}

/**
 * Convierte una fecha y hora local (`YYYY-MM-DD` + `HH:mm`) en una zona horaria IANA
 * a su instante UTC correspondiente.
 *
 * - Si la hora local se repite por cambio de horario (DST hacia atrás), toma la primera ocurrencia.
 * - Si la hora local no existe por salto adelante (DST spring-forward), avanza al primer
 *   instante válido posterior al salto.
 */
export function localAUtc(
	diaIso: string,
	horaLocal: string,
	zonaHoraria: string,
): Date {
	const [anio, mes, dia] = parsearFechaIso(diaIso);
	const [hora, minuto] = parsearHoraLocal(horaLocal);
	const objetivoPseudo = Date.UTC(anio, mes - 1, dia, hora, minuto, 0, 0);

	const ajustar = (ts: number): number => {
		const p = partesEnZona(new Date(ts), zonaHoraria);
		const observado = Date.UTC(
			p.anio,
			p.mes - 1,
			p.dia,
			p.hora,
			p.minuto,
			p.segundo,
			0,
		);
		return ts + (objetivoPseudo - observado);
	};

	const ts1 = ajustar(objetivoPseudo);
	const ts2 = ajustar(ts1);

	const p2 = partesEnZona(new Date(ts2), zonaHoraria);
	if (coincideHoraLocal(p2, anio, mes, dia, hora, minuto)) {
		// En DST hacia atrás puede haber una ocurrencia 60 o 30 min antes con la misma hora local.
		for (const delta of [3_600_000, 1_800_000]) {
			const anterior = ts2 - delta;
			const pAnt = partesEnZona(new Date(anterior), zonaHoraria);
			if (coincideHoraLocal(pAnt, anio, mes, dia, hora, minuto)) {
				return new Date(anterior);
			}
		}
		return new Date(ts2);
	}

	// La hora local cae en un hueco inexistente (DST spring-forward).
	// Buscamos el primer minuto exacto en que la hora observada >= objetivoPseudo.
	let lo = Math.min(ts1, ts2) - 3_600_000;
	let hi = Math.max(ts1, ts2) + 3_600_000;
	// Redondeamos a minutos exactos.
	lo = Math.floor(lo / 60_000) * 60_000;
	hi = Math.ceil(hi / 60_000) * 60_000;

	while (lo < hi) {
		const mid = Math.floor((lo + hi) / 120_000) * 60_000;
		const p = partesEnZona(new Date(mid), zonaHoraria);
		const obs = Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, 0, 0);
		if (obs >= objetivoPseudo) {
			hi = mid;
		} else {
			lo = mid + 60_000;
		}
	}
	return new Date(lo);
}

/** Obtiene la fecha local `YYYY-MM-DD` correspondiente a un instante UTC en `zonaHoraria`. */
export function fechaLocalEnZona(fecha: Date, zonaHoraria: string): string {
	const p = partesEnZona(fecha, zonaHoraria);
	return formatearFechaIso(p.anio, p.mes, p.dia);
}

/**
 * Calcula la primera ocurrencia válida para una regla al crear o editar un recordatorio.
 * - Para `una_vez`, devuelve el instante configurado (o `null` si `fechaFin` es menor que `fechaInicio`).
 * - Para reglas repetitivas, si el ancla inicial ya quedó en el pasado respecto a `ahora`,
 *   avanza al primer disparo futuro (`> ahora`) respetando `fechaFin`.
 */
export function calcularPrimeraOcurrencia(
	regla: ReglaRepeticion,
	ahora: Date,
): Date | null {
	if (regla.maxRepeticiones !== null && regla.maxRepeticiones < 1) {
		return null;
	}
	if (regla.fechaFin !== null && regla.fechaInicio > regla.fechaFin) {
		return null;
	}

	if (regla.tipoRepeticion === "una_vez") {
		return localAUtc(regla.fechaInicio, regla.horaLocal, regla.zonaHoraria);
	}

	// Para repetitivos buscamos la primera ocurrencia válida >= fechaInicio y > ahora.
	const candidataInicial = ocurrenciaEnFecha(regla, regla.fechaInicio, ahora);
	if (candidataInicial !== null) return candidataInicial;

	return calcularSiguienteDesde(regla, regla.fechaInicio, ahora, false);
}

/**
 * Calcula la siguiente ocurrencia tras un disparo (o al reactivar un recordatorio pausado).
 * Devuelve `null` cuando el recordatorio debe pasar a estado `terminado`.
 */
export function calcularSiguienteOcurrencia(
	regla: ReglaRepeticion,
	despuesDeUtc: Date,
	ocurrenciasEnviadas: number,
	ahora?: Date,
): Date | null {
	if (regla.tipoRepeticion === "una_vez") {
		return null;
	}
	if (
		regla.maxRepeticiones !== null &&
		ocurrenciasEnviadas >= regla.maxRepeticiones
	) {
		return null;
	}

	const umbral =
		ahora && ahora.getTime() > despuesDeUtc.getTime() ? ahora : despuesDeUtc;

	return calcularSiguienteDesde(regla, regla.fechaInicio, umbral, true);
}

function ocurrenciaEnFecha(
	regla: ReglaRepeticion,
	diaIso: string,
	umbralExclusivo: Date,
): Date | null {
	if (regla.fechaFin !== null && diaIso > regla.fechaFin) {
		return null;
	}
	if (regla.tipoRepeticion === "semanal") {
		const dias = diasSemanalesNormalizados(regla.diasSemana, regla.fechaInicio);
		if (!dias.includes(diaSemanaIso(diaIso))) return null;
	}
	const utc = localAUtc(diaIso, regla.horaLocal, regla.zonaHoraria);
	return utc.getTime() > umbralExclusivo.getTime() ? utc : null;
}

function diasSemanalesNormalizados(
	diasSemana: readonly number[],
	fechaInicio: string,
): number[] {
	const limpios = [...new Set(diasSemana.filter((d) => d >= 1 && d <= 7))].sort(
		(a, b) => a - b,
	);
	return limpios.length > 0 ? limpios : [diaSemanaIso(fechaInicio)];
}

function calcularSiguienteDesde(
	regla: ReglaRepeticion,
	_ancla: string,
	umbral: Date,
	_estrictamenteDespuesDeAncla: boolean,
): Date | null {
	const intervalo = Math.max(1, regla.intervalo);
	const diaRef = fechaLocalEnZona(umbral, regla.zonaHoraria);
	const [anio0, mes0, dia0] = parsearFechaIso(regla.fechaInicio);

	if (regla.tipoRepeticion === "diaria") {
		const diff = diasEntre(regla.fechaInicio, diaRef);
		let k = Math.max(0, Math.floor(diff / intervalo));
		for (let i = 0; i < 10_000; i++) {
			const dia = sumarDiasIso(regla.fechaInicio, k * intervalo);
			if (regla.fechaFin !== null && dia > regla.fechaFin) return null;
			const utc = localAUtc(dia, regla.horaLocal, regla.zonaHoraria);
			if (utc.getTime() > umbral.getTime()) return utc;
			k++;
		}
		return null;
	}

	if (regla.tipoRepeticion === "semanal") {
		const dias = diasSemanalesNormalizados(regla.diasSemana, regla.fechaInicio);
		const lunesAncla = inicioSemanaIso(regla.fechaInicio);
		const lunesRef = inicioSemanaIso(diaRef);
		const semanasDiff = Math.floor(diasEntre(lunesAncla, lunesRef) / 7);
		let s = Math.max(0, Math.floor(semanasDiff / intervalo));

		for (let i = 0; i < 10_000; i++) {
			const lunesSemana = sumarDiasIso(lunesAncla, s * intervalo * 7);
			for (const d of dias) {
				const dia = sumarDiasIso(lunesSemana, d - 1);
				if (dia < regla.fechaInicio) continue;
				if (regla.fechaFin !== null && dia > regla.fechaFin) return null;
				const utc = localAUtc(dia, regla.horaLocal, regla.zonaHoraria);
				if (utc.getTime() > umbral.getTime()) return utc;
			}
			s++;
		}
		return null;
	}

	if (regla.tipoRepeticion === "mensual") {
		const [anioR, mesR] = parsearFechaIso(diaRef);
		const mesesDiff = (anioR - anio0) * 12 + (mesR - mes0);
		let k = Math.max(0, Math.floor(mesesDiff / intervalo));
		for (let i = 0; i < 1_200; i++) {
			const totalMeses = anio0 * 12 + (mes0 - 1) + k * intervalo;
			const anio = Math.floor(totalMeses / 12);
			const mes = (totalMeses % 12) + 1;
			const diaAcotado = Math.min(dia0, diasEnMes(anio, mes));
			const dia = formatearFechaIso(anio, mes, diaAcotado);
			if (regla.fechaFin !== null && dia > regla.fechaFin) return null;
			const utc = localAUtc(dia, regla.horaLocal, regla.zonaHoraria);
			if (utc.getTime() > umbral.getTime()) return utc;
			k++;
		}
		return null;
	}

	if (regla.tipoRepeticion === "anual") {
		const [anioR] = parsearFechaIso(diaRef);
		let k = Math.max(0, Math.floor((anioR - anio0) / intervalo));
		for (let i = 0; i < 500; i++) {
			const anio = anio0 + k * intervalo;
			const diaAcotado = Math.min(dia0, diasEnMes(anio, mes0));
			const dia = formatearFechaIso(anio, mes0, diaAcotado);
			if (regla.fechaFin !== null && dia > regla.fechaFin) return null;
			const utc = localAUtc(dia, regla.horaLocal, regla.zonaHoraria);
			if (utc.getTime() > umbral.getTime()) return utc;
			k++;
		}
		return null;
	}

	return null;
}
