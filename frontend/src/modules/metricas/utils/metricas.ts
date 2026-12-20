const DIA = 86_400_000;

export const PERIODOS = [
	{ semanas: 4, etiqueta: "Últimas 4 semanas" },
	{ semanas: 12, etiqueta: "Últimas 12 semanas" },
	{ semanas: 26, etiqueta: "Últimos 6 meses" },
	{ semanas: 52, etiqueta: "Último año" },
] as const;

const aDia = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const msDe = (dia: string) => Date.parse(`${dia}T00:00:00Z`);

/** Lunes (UTC, como el backend) de la semana de `dia`. */
export const lunesDe = (dia: string) => {
	const ms = msDe(dia);
	return aDia(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DIA);
};

/** `desde`/`hasta` (incluidos) de las últimas `semanas` hasta `hoy` (AAAA-MM-DD). */
export const periodo = (semanas: number, hoy: string) => ({
	desde: aDia(msDe(hoy) - (semanas * 7 - 1) * DIA),
	hasta: hoy,
});

/** Día de hoy en la zona local, AAAA-MM-DD. */
export const hoyLocal = () => new Date().toLocaleDateString("sv-SE");

/** Cada semana del periodo con su cuenta; las que no tienen datos, a 0. */
export function semanasCompletas(
	porSemana: { semana: string; completadas: number }[],
	desde: string,
	hasta: string,
) {
	const cuenta = new Map(porSemana.map((s) => [s.semana, s.completadas]));
	const semanas: { semana: string; completadas: number }[] = [];
	for (let ms = msDe(lunesDe(desde)); ms <= msDe(hasta); ms += 7 * DIA) {
		const semana = aDia(ms);
		semanas.push({ semana, completadas: cuenta.get(semana) ?? 0 });
	}
	return semanas;
}

/** Días del periodo agrupados en columnas de semana (lunes a domingo). */
export function diasPorSemana(
	actividad: { dia: string; completadas: number }[],
	desde: string,
	hasta: string,
) {
	const cuenta = new Map(actividad.map((a) => [a.dia, a.completadas]));
	return semanasCompletas([], desde, hasta).map(({ semana }) =>
		Array.from({ length: 7 }, (_, i) => {
			const dia = aDia(msDe(semana) + i * DIA);
			const fuera = dia < desde || dia > hasta;
			return { dia, completadas: fuera ? null : (cuenta.get(dia) ?? 0) };
		}),
	);
}

/** «5 h» o, desde 2 días, «3,5 d»; `null` = «—». */
export function formatearHoras(horas: number | null) {
	if (horas === null) return "—";
	if (horas < 48) return `${Math.round(horas)} h`;
	return `${(horas / 24).toLocaleString("es-ES", { maximumFractionDigits: 1 })} d`;
}

export const formatearSemana = (semana: string) =>
	new Date(`${semana}T00:00`).toLocaleDateString("es-ES", {
		day: "numeric",
		month: "short",
	});
