import type { RecordatorioDto } from "../api/recordatoriosApi";

const DIAS_CORTO: Record<number, string> = {
	1: "Lun",
	2: "Mar",
	3: "Mié",
	4: "Jue",
	5: "Vie",
	6: "Sáb",
	7: "Dom",
};

export function formatearRepeticion(
	r: Pick<
		RecordatorioDto,
		| "tipoRepeticion"
		| "intervalo"
		| "diasSemana"
		| "fechaInicio"
		| "fechaFin"
		| "maxRepeticiones"
	>,
): string {
	let base = "Una sola vez";

	if (r.tipoRepeticion === "diaria") {
		base = r.intervalo === 1 ? "Cada día" : `Cada ${r.intervalo} días`;
	} else if (r.tipoRepeticion === "semanal") {
		const dias = r.diasSemana
			.slice()
			.sort((a, b) => a - b)
			.map((d) => DIAS_CORTO[d] ?? String(d))
			.join(", ");
		const prefijo =
			r.intervalo === 1 ? "Cada semana" : `Cada ${r.intervalo} semanas`;
		base = dias ? `${prefijo} · ${dias}` : prefijo;
	} else if (r.tipoRepeticion === "mensual") {
		const dia = Number(r.fechaInicio.slice(8, 10));
		const prefijo =
			r.intervalo === 1 ? "Cada mes" : `Cada ${r.intervalo} meses`;
		base = `${prefijo} · día ${dia}`;
	} else if (r.tipoRepeticion === "anual") {
		base = r.intervalo === 1 ? "Cada año" : `Cada ${r.intervalo} años`;
	}

	if (r.tipoRepeticion === "una_vez") return base;
	if (r.fechaFin) return `${base} · hasta ${r.fechaFin}`;
	if (r.maxRepeticiones) return `${base} · ${r.maxRepeticiones} veces`;
	return base;
}

export function formatearFechaHoraProxima(
	iso: string | null,
	zonaHoraria: string,
): string | null {
	if (!iso) return null;
	try {
		return new Intl.DateTimeFormat("es", {
			dateStyle: "medium",
			timeStyle: "short",
			timeZone: zonaHoraria,
		}).format(new Date(iso));
	} catch {
		return new Intl.DateTimeFormat("es", {
			dateStyle: "medium",
			timeStyle: "short",
		}).format(new Date(iso));
	}
}
